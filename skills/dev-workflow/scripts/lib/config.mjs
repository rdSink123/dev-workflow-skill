/**
 * External config resolution, repo-slug derivation, and icm_root path-safety guard.
 *
 * All I/O tolerates missing or sandbox-blocked paths silently so global user
 * configs under ~/.agents/ never crash tasks running inside restricted sandboxes.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALLOWED_CONFIG_KEYS,
  ALLOWED_MODES,
  CONFIG_DIR_NAME,
  CONFIG_FILE_NAME,
  DEFAULT_ICM_ROOT,
  DEFAULT_MODE,
  DEFAULT_REPO_SLUG,
  FORBIDDEN_ICM_SEGMENTS,
  PROJECTS_DIR_NAME,
  PROJECT_DECISIONS_FILE,
  REVIEW_RULES_FILE,
} from './constants.mjs';

const WINDOWS_DRIVE_PREFIX_RE = /^[a-zA-Z]:/;
const SPLIT_SEGMENTS_RE = /[/\\]+/;

/**
 * Strip an unquoted inline YAML comment (`# ...`) while preserving `#` inside quotes.
 *
 * @param {string} rawValue
 * @returns {string}
 */
function stripInlineComment(rawValue) {
  let quoteChar = null;
  for (let i = 0; i < rawValue.length; i += 1) {
    const ch = rawValue[i];
    if (quoteChar) {
      if (ch === quoteChar && rawValue[i - 1] !== '\\') {
        quoteChar = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quoteChar = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(rawValue[i - 1]))) {
      return rawValue.slice(0, i).trim();
    }
  }
  return rawValue.trim();
}

/**
 * Remove matching outer single or double quotes from a scalar YAML value.
 *
 * @param {string} value
 * @returns {string}
 */
function unquoteScalar(value) {
  if (value.length >= 2) {
    if (value.startsWith('"') && value.endsWith('"')) {
      return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    if (value.startsWith("'") && value.endsWith("'")) {
      return value.slice(1, -1).replace(/''/g, "'");
    }
  }
  return value;
}

/**
 * Parse a minimal top-level `key: value` YAML file without external dependencies.
 *
 * Because `dev-workflow.yaml` intentionally supports only two scalar keys
 * (`mode` and `icm_root`), rejecting nested structures and reporting unknown keys
 * keeps parsing predictable and safe.
 *
 * @param {string} text
 * @returns {{ data: Record<string, string>, unknownKeys: string[], parseErrors: string[] }}
 */
export function parseSimpleYaml(text) {
  const data = {};
  const unknownKeys = [];
  const parseErrors = [];
  const lines = text.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    if (/^\s+/.test(rawLine)) {
      parseErrors.push(`Line ${lineNo}: unexpected indentation`);
      continue;
    }

    const colonIndex = trimmed.indexOf(':');
    if (colonIndex <= 0) {
      parseErrors.push(`Line ${lineNo}: expected "key: value"`);
      continue;
    }

    const key = trimmed.slice(0, colonIndex).trim();
    const rawValue = stripInlineComment(trimmed.slice(colonIndex + 1));
    if (!ALLOWED_CONFIG_KEYS.includes(key)) {
      unknownKeys.push(key);
      continue;
    }
    data[key] = unquoteScalar(rawValue);
  }

  return { data, unknownKeys, parseErrors };
}

/**
 * Resolve the enclosing Git repository root, falling back to `startDir`.
 *
 * @param {string} startDir
 * @returns {string}
 */
export function resolveRepoRoot(startDir) {
  const absStart = path.resolve(startDir);
  try {
    const topLevel = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: absStart,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (topLevel) {
      return path.resolve(topLevel);
    }
  } catch {
    // Non-git workspace or git binary unavailable: fall back to the requested directory.
  }
  return absStart;
}

/**
 * Derive a lowercase kebab-case `<repo-slug>` from the repository root directory name.
 *
 * @param {string} repoRoot
 * @returns {string}
 */
export function computeRepoSlug(repoRoot) {
  const baseName = path.basename(path.resolve(repoRoot));
  const slug = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || DEFAULT_REPO_SLUG;
}

/**
 * Normalize a filesystem path for prefix comparisons across platforms.
 *
 * @param {string} targetPath
 * @returns {string}
 */
function normalizeForCompare(targetPath) {
  const normalized = path.resolve(targetPath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * Find the deepest existing ancestor path so symlink checks work before creation.
 *
 * @param {string} targetPath
 * @returns {string}
 */
function findDeepestExistingPath(targetPath) {
  let current = path.resolve(targetPath);
  while (true) {
    try {
      fs.lstatSync(current);
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        return current;
      }
      current = parent;
    }
  }
}

/**
 * Check whether `candidate` stays strictly inside `base` (never equal to `base`).
 *
 * @param {string} base
 * @param {string} candidate
 * @returns {boolean}
 */
function isStrictlyInside(base, candidate) {
  const rel = path.relative(normalizeForCompare(base), normalizeForCompare(candidate));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Check whether `candidate` is equal to or nested inside `base`.
 *
 * @param {string} base
 * @param {string} candidate
 * @returns {boolean}
 */
function isInsideOrEqual(base, candidate) {
  const rel = path.relative(normalizeForCompare(base), normalizeForCompare(candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Validate `icm_root` as a safe relative subdirectory strictly inside `<repo-root>`.
 *
 * Rejects absolute paths, Windows drive prefixes, UNC paths, null bytes, `..`
 * traversal, `.git` segments (case-insensitive), the repo root itself (`.`),
 * and symlinks/junctions escaping `<repo-root>`. Invalid values warn and fall
 * back to `.icm`.
 *
 * @param {string} repoRoot
 * @param {unknown} rawIcmRoot
 * @returns {{ valid: boolean, relative: string, resolved: string, warning: string | null }}
 */
export function validateIcmRoot(repoRoot, rawIcmRoot) {
  const absRepo = path.resolve(repoRoot);
  const fallback = (reason) => ({
    valid: false,
    relative: DEFAULT_ICM_ROOT,
    resolved: path.resolve(absRepo, DEFAULT_ICM_ROOT),
    warning: `Invalid icm_root (${JSON.stringify(rawIcmRoot)}): ${reason}. Falling back to "${DEFAULT_ICM_ROOT}".`,
  });

  if (typeof rawIcmRoot !== 'string') {
    return fallback('must be a non-empty relative path string');
  }
  const trimmed = rawIcmRoot.trim();
  if (!trimmed) {
    return fallback('path is empty');
  }
  if (trimmed.includes('\0')) {
    return fallback('contains null byte');
  }
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('\\') ||
    WINDOWS_DRIVE_PREFIX_RE.test(trimmed) ||
    path.isAbsolute(trimmed)
  ) {
    return fallback('absolute or drive-prefixed paths are forbidden');
  }

  const segments = trimmed.split(SPLIT_SEGMENTS_RE).filter(Boolean);
  for (const seg of segments) {
    const lowerSeg = seg.toLowerCase();
    if (FORBIDDEN_ICM_SEGMENTS.includes(lowerSeg)) {
      return fallback(`forbidden path segment "${seg}"`);
    }
  }

  const candidate = path.resolve(absRepo, trimmed);
  if (!isStrictlyInside(absRepo, candidate)) {
    return fallback('must resolve to a subdirectory strictly inside repo root');
  }

  // Follow symlinks on the deepest existing path to catch junction/symlink escapes.
  try {
    const realRepo = fs.realpathSync(absRepo);
    const deepestExisting = findDeepestExistingPath(candidate);
    const realExisting = fs.realpathSync(deepestExisting);
    if (!isInsideOrEqual(realRepo, realExisting)) {
      return fallback('escapes repo root via symlink or junction');
    }
  } catch (err) {
    return fallback(`unable to verify canonical path (${err.code || err.message})`);
  }

  const normalizedRel = path.relative(absRepo, candidate).split(path.sep).join('/');
  return {
    valid: true,
    relative: normalizedRel,
    resolved: candidate,
    warning: null,
  };
}

/**
 * Safely read and parse a YAML config file, silently tolerating missing or sandboxed files.
 *
 * @param {string} filePath
 * @returns {{ status: 'loaded' | 'missing' | 'unreadable', path: string, data: Record<string, string>, warnings: string[] }}
 */
function readConfigFile(filePath) {
  let content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    const status = err && err.code === 'ENOENT' ? 'missing' : 'unreadable';
    return { status, path: filePath, data: {}, warnings: [] };
  }

  const { data, unknownKeys, parseErrors } = parseSimpleYaml(content);
  const warnings = [];
  if (unknownKeys.length > 0) {
    warnings.push(`Ignored unknown config keys in ${filePath}: ${unknownKeys.join(', ')}`);
  }
  for (const errMsg of parseErrors) {
    warnings.push(`Config parse issue in ${filePath} (${errMsg})`);
  }
  return { status: 'loaded', path: filePath, data, warnings };
}

/**
 * Return the subset of candidate paths that exist and are readable as regular files.
 *
 * @param {string[]} candidates
 * @returns {string[]}
 */
function filterReadableFiles(candidates) {
  const existing = [];
  for (const filePath of candidates) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        existing.push(filePath);
      }
    } catch {
      // Missing or sandbox-blocked paths are skipped silently by design.
    }
  }
  return existing;
}

/**
 * Resolve execution mode, safe icm_root, and existing external rule/decision files.
 *
 * Priority: explicitMode > project config > global config > built-in defaults.
 *
 * @param {{ repoDir?: string, explicitMode?: string | null, homeDir?: string }} [options]
 */
export function resolveContext({
  repoDir = process.cwd(),
  explicitMode = null,
  homeDir = os.homedir(),
} = {}) {
  const repoRoot = resolveRepoRoot(repoDir);
  const repoSlug = computeRepoSlug(repoRoot);
  const warnings = [];

  const projectCfgPath = path.join(repoRoot, CONFIG_DIR_NAME, CONFIG_FILE_NAME);
  const globalCfgPath = path.join(homeDir, CONFIG_DIR_NAME, CONFIG_FILE_NAME);
  const projectCfg = readConfigFile(projectCfgPath);
  const globalCfg = readConfigFile(globalCfgPath);
  warnings.push(...projectCfg.warnings, ...globalCfg.warnings);

  let mode = DEFAULT_MODE;
  let modeSource = 'default';

  const modeCandidates = [
    { source: 'prompt', value: explicitMode },
    { source: 'project', value: projectCfg.data.mode },
    { source: 'global', value: globalCfg.data.mode },
  ];

  for (const candidate of modeCandidates) {
    if (candidate.value === null || candidate.value === undefined || candidate.value === '') {
      continue;
    }
    const normalizedMode = String(candidate.value).trim().toLowerCase();
    if (ALLOWED_MODES.includes(normalizedMode)) {
      mode = normalizedMode;
      modeSource = candidate.source;
      break;
    }
    warnings.push(`Ignoring invalid mode "${candidate.value}" from ${candidate.source} config.`);
  }

  const rawIcmRoot =
    projectCfg.data.icm_root !== undefined
      ? projectCfg.data.icm_root
      : globalCfg.data.icm_root !== undefined
        ? globalCfg.data.icm_root
        : DEFAULT_ICM_ROOT;

  const icmCheck = validateIcmRoot(repoRoot, rawIcmRoot);
  if (icmCheck.warning) {
    warnings.push(icmCheck.warning);
  }

  // Listed in SSOT merge priority order (highest to lowest).
  const decisionFiles = filterReadableFiles([
    path.join(repoRoot, CONFIG_DIR_NAME, PROJECT_DECISIONS_FILE),
    path.join(homeDir, CONFIG_DIR_NAME, PROJECTS_DIR_NAME, repoSlug, PROJECT_DECISIONS_FILE),
    path.join(homeDir, CONFIG_DIR_NAME, PROJECT_DECISIONS_FILE),
  ]);

  const reviewRuleFiles = filterReadableFiles([
    path.join(repoRoot, CONFIG_DIR_NAME, REVIEW_RULES_FILE),
    path.join(homeDir, CONFIG_DIR_NAME, PROJECTS_DIR_NAME, repoSlug, REVIEW_RULES_FILE),
    path.join(homeDir, CONFIG_DIR_NAME, REVIEW_RULES_FILE),
  ]);

  return {
    repoRoot,
    repoSlug,
    mode,
    modeSource,
    icmRoot: icmCheck.relative,
    icmRootResolved: icmCheck.resolved,
    icmRootWarning: icmCheck.warning,
    configSources: {
      project: { path: projectCfg.path, status: projectCfg.status },
      global: { path: globalCfg.path, status: globalCfg.status },
    },
    decisionFiles,
    reviewRuleFiles,
    warnings,
  };
}
