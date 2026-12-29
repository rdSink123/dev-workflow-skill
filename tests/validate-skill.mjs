#!/usr/bin/env node
/**
 * Static validator for dev-workflow-skill (zero external dependencies).
 *
 * Verifies:
 *   1. SKILL.md frontmatter schema, description length, negative trigger, and version sync
 *   2. CHANGELOG.md has no duplicate version headings and matches package.json / tag
 *   3. Core progressive-disclosure docs stay within line budgets
 *   4. config.example.yaml contains strictly the 2 allowed keys (mode, icm_root)
 *   5. All relative Markdown links resolve to existing files on disk
 *   6. Required ICM templates exist under skills/dev-workflow/assets/icm/
 *   7. SSOT enum sync between scripts/lib/constants.mjs and references/mode-icm.md
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_CONFIG_KEYS,
  DEFAULT_ICM_ROOT,
  DEFAULT_MODE,
  DOC_LINE_BUDGETS,
  ICM_STATUSES,
  LEDGER_APPROVALS,
  MAX_DESCRIPTION_LENGTH,
  NEGATIVE_TRIGGER_SNIPPET,
  REQUIRED_ICM_TEMPLATES,
  SKILL_NAME,
} from '../skills/dev-workflow/scripts/lib/constants.mjs';
import { parseSimpleYaml } from '../skills/dev-workflow/scripts/lib/config.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKDOWN_FILES = [
  'README.md',
  'CHANGELOG.md',
  'skills/dev-workflow/SKILL.md',
  'skills/dev-workflow/references/mode-icm.md',
  'skills/dev-workflow/references/review-rules.md',
];

const errors = [];
const checks = [];

function record(ok, label, detail = '') {
  checks.push({ ok, label });
  if (!ok) {
    errors.push(detail ? `${label}: ${detail}` : label);
  }
}

/**
 * Parse the minimal YAML frontmatter subset used by SKILL.md (supports `>-` folded scalars
 * and one-level `metadata:` mapping).
 */
function parseSkillFrontmatter(markdownText) {
  const match = markdownText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    return null;
  }
  const lines = match[1].split(/\r?\n/);
  const result = { metadata: {} };
  let activeBlock = null;
  let inMetadata = false;

  for (const rawLine of lines) {
    if (activeBlock) {
      if (/^\s+/.test(rawLine)) {
        activeBlock.lines.push(rawLine.trim());
        continue;
      }
      result[activeBlock.key] = activeBlock.lines.join(' ');
      activeBlock = null;
    }

    if (!rawLine.trim()) {
      continue;
    }

    if (inMetadata) {
      if (/^\s+/.test(rawLine)) {
        const kv = rawLine.trim().match(/^([^:]+):\s*(.*)$/);
        if (kv) {
          result.metadata[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, '');
        }
        continue;
      }
      inMetadata = false;
    }

    const kv = rawLine.match(/^([^:]+):\s*(.*)$/);
    if (!kv) {
      continue;
    }
    const key = kv[1].trim();
    const val = kv[2].trim();
    if (val === '>-' || val === '>') {
      activeBlock = { key, lines: [] };
    } else if (key === 'metadata' && val === '') {
      inMetadata = true;
    } else {
      result[key] = val.replace(/^["']|["']$/g, '');
    }
  }

  if (activeBlock) {
    result[activeBlock.key] = activeBlock.lines.join(' ');
  }
  return result;
}

function countLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed ? trimmed.split(/\r?\n/).length : 0;
}

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

// 1. SKILL.md frontmatter & version alignment
const pkg = JSON.parse(readRepoFile('package.json'));
const skillText = readRepoFile('skills/dev-workflow/SKILL.md');
const changelogText = readRepoFile('CHANGELOG.md');
const modeIcmText = readRepoFile('skills/dev-workflow/references/mode-icm.md');
const fm = parseSkillFrontmatter(skillText);

record(Boolean(fm), 'SKILL.md frontmatter present');
if (fm) {
  record(fm.name === SKILL_NAME, 'SKILL.md name matches skill dir', `got "${fm.name}"`);
  const desc = fm.description || '';
  record(
    desc.length > 0 && desc.length <= MAX_DESCRIPTION_LENGTH,
    `SKILL.md description length <= ${MAX_DESCRIPTION_LENGTH}`,
    `got ${desc.length}`,
  );
  record(
    desc.includes(NEGATIVE_TRIGGER_SNIPPET),
    'SKILL.md description includes negative trigger boundary',
    `missing "${NEGATIVE_TRIGGER_SNIPPET}"`,
  );
  record(
    fm.metadata.version === pkg.version,
    'SKILL.md metadata.version matches package.json version',
    `SKILL=${fm.metadata.version}, package.json=${pkg.version}`,
  );
}

// 2. CHANGELOG.md headings & optional git tag match
const versionHeadings = [...changelogText.matchAll(/^## \[([^\]]+)\]/gm)].map((m) => m[1]);
const seenVersions = new Set();
const duplicateVersions = [];
for (const ver of versionHeadings) {
  if (seenVersions.has(ver)) {
    duplicateVersions.push(ver);
  }
  seenVersions.add(ver);
}
record(
  duplicateVersions.length === 0,
  'CHANGELOG.md has no duplicate version headings',
  `duplicates: ${duplicateVersions.join(', ')}`,
);
record(
  versionHeadings[0] === pkg.version,
  'CHANGELOG.md top version matches package.json version',
  `CHANGELOG=${versionHeadings[0]}, package.json=${pkg.version}`,
);

const refName = process.env.GITHUB_REF_NAME || '';
if (/^v\d+\.\d+\.\d+/.test(refName)) {
  const tagVersion = refName.slice(1);
  record(
    tagVersion === pkg.version,
    'Git tag matches package.json / SKILL.md version',
    `tag=${tagVersion}, package.json=${pkg.version}`,
  );
}

// 3. Line budgets
for (const [relPath, budget] of Object.entries(DOC_LINE_BUDGETS)) {
  const actual = countLines(readRepoFile(relPath));
  record(actual <= budget, `${relPath} line budget (${actual}/${budget})`, `exceeded ${budget}`);
}

// 4. config.example.yaml strict 2-key schema check
const cfgText = readRepoFile('skills/dev-workflow/config.example.yaml');
const cfgParsed = parseSimpleYaml(cfgText);
const cfgKeys = Object.keys(cfgParsed.data).sort();
const expectedKeys = [...ALLOWED_CONFIG_KEYS].sort();
record(
  cfgParsed.parseErrors.length === 0,
  'config.example.yaml has no parse errors',
  cfgParsed.parseErrors.join('; '),
);
record(
  cfgParsed.unknownKeys.length === 0,
  'config.example.yaml has no unknown keys',
  cfgParsed.unknownKeys.join(', '),
);
record(
  JSON.stringify(cfgKeys) === JSON.stringify(expectedKeys),
  'config.example.yaml contains strictly mode and icm_root',
  `got [${cfgKeys.join(', ')}]`,
);
record(cfgParsed.data.mode === DEFAULT_MODE, 'config.example.yaml default mode is chat');
record(cfgParsed.data.icm_root === DEFAULT_ICM_ROOT, 'config.example.yaml default icm_root is .icm');

// 5. Relative Markdown links
const linkRe = /\[[^\]]+\]\((\.\.?\/[^)#]+)\)/g;
let brokenLinks = [];
for (const relDoc of MARKDOWN_FILES) {
  const fullDoc = path.join(REPO_ROOT, relDoc);
  const docDir = path.dirname(fullDoc);
  const text = fs.readFileSync(fullDoc, 'utf8');
  for (const match of text.matchAll(linkRe)) {
    const targetRel = match[1];
    const targetAbs = path.resolve(docDir, targetRel);
    if (!fs.existsSync(targetAbs)) {
      brokenLinks.push(`${relDoc} -> ${targetRel}`);
    }
  }
}
record(brokenLinks.length === 0, 'All relative Markdown links resolve', brokenLinks.join('; '));

// 6. Required ICM templates
const templatesDir = path.join(REPO_ROOT, 'skills/dev-workflow/assets/icm');
const missingTemplates = REQUIRED_ICM_TEMPLATES.filter(
  (name) => !fs.existsSync(path.join(templatesDir, name)),
);
record(missingTemplates.length === 0, 'All required ICM templates exist', missingTemplates.join(', '));

// 7. SSOT enum sync with mode-icm.md
const missingStatuses = ICM_STATUSES.filter((s) => !modeIcmText.includes(`\`${s}\``));
record(missingStatuses.length === 0, 'mode-icm.md lists all ICM statuses', missingStatuses.join(', '));
const missingApprovals = LEDGER_APPROVALS.filter((a) => !modeIcmText.includes(`\`${a}\``));
record(missingApprovals.length === 0, 'mode-icm.md lists all ledger Approval values', missingApprovals.join(', '));

// 8. Zero external dependencies invariant in package.json
const hasDeps = Boolean(pkg.dependencies || pkg.devDependencies || pkg.optionalDependencies);
record(!hasDeps, 'package.json has zero external dependencies');

for (const check of checks) {
  const marker = check.ok ? 'PASS' : 'FAIL';
  process.stdout.write(`[${marker}] ${check.label}\n`);
}

if (errors.length > 0) {
  process.stderr.write(`\nValidation failed (${errors.length} issue(s)):\n`);
  for (const err of errors) {
    process.stderr.write(`  - ${err}\n`);
  }
  process.exit(1);
}

process.stdout.write(`\nAll ${checks.length} static validation checks passed.\n`);
