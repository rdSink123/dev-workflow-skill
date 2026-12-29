#!/usr/bin/env node
/**
 * Deterministic ICM lifecycle CLI backed by `assets/icm/*.tmpl`.
 *
 * Subcommands:
 *   new <slug> [--repo <dir>] [--date YYYYMMDD] [--home <dir>]
 *   approve <workspace-id> [--repo <dir>] [--home <dir>]
 *   status <workspace-id> <new-status> [--stage <stage>] [--repo <dir>] [--home <dir>]
 *   archive <workspace-id> [--repo <dir>] [--home <dir>]
 *   check <workspace-id> [--repo <dir>] [--home <dir>]
 *
 * Safety invariant: never modifies `.gitignore`, `.git/info/exclude`, or any
 * file outside the validated `<icm_root>/` directory.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCHIVABLE_STATUSES,
  ARCHIVE_DIR_NAME,
  COLLISION_PAD_WIDTH,
  CONTEXT_FILE_NAME,
  FROZEN_LEDGER_STATUSES,
  ICM_STAGES,
  ICM_STATUSES,
  IDENTITY_FILE_NAME,
  LEDGER_APPROVALS,
  LEDGER_FILE_NAME,
  MAX_COLLISION_SUFFIX,
  MAX_SLUG_LENGTH,
  OUTPUTS_DIR_NAME,
  STAGE_OUTPUT_FILES,
  WORKSPACES_DIR_NAME,
} from './lib/constants.mjs';
import { resolveContext } from './lib/config.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.resolve(SCRIPT_DIR, '../assets/icm');

const DATE_STAMP_RE = /^\d{8}$/;
const UNSAFE_ID_RE = /[/\\]|\.\./;
const NONE_LINE_RE = /^\s*None\s*$/im;

const STAGE_CONTRACTS = Object.freeze({
  '01-design': {
    inputs: [
      '- Task request & relevant source files',
      '- External `project-decisions.md` files (per `SKILL.md` Section 2)',
      '- Optional `<icm_root>/_config/project-overrides.md`',
    ].join('\n'),
    process: [
      '- Draft file-change matrix, trade-offs/rollback, Mermaid diagram(s), and open questions.',
      '- Populate task-root `../implicit-decisions.md` with `Approval: pending-approval` (or `None`).',
      '- Set `<icm_root>/CONTEXT.md` status to `design-pending` and stop for explicit approval.',
    ].join('\n'),
    outputs: [
      '- `./outputs/plan.md`',
      '- `../implicit-decisions.md`',
    ].join('\n'),
    checkGate: '- Explicit user confirmation received before entering `02-implement`.',
  },
  '02-implement': {
    inputs: [
      '- `../01-design/outputs/plan.md`',
      '- `../implicit-decisions.md` (frozen `approved-in-design` baseline)',
      '- Optional `<icm_root>/_config/project-overrides.md` and target source files',
    ].join('\n'),
    process: [
      '- Promote Stage 1 `pending-approval` rows to `approved-in-design` (via `icm.mjs approve`).',
      '- Implement code with intent-focused comments and named constants.',
      '- Append only non-semantic defensive details as `post-approval-minor`; stop on semantic conflicts (`reapproval-pending`).',
      '- Run deterministic verification checks and record results (or `Verification Gap`).',
    ].join('\n'),
    outputs: ['- `./outputs/change-log.md`'].join('\n'),
    checkGate: '- Verification checks pass (or `Verification Gap` recorded) and status updated to `implemented`.',
  },
  '03-review': {
    inputs: [
      '- Built-in `references/review-rules.md` and external `review-rules.md` files',
      '- `../implicit-decisions.md` and `../02-implement/outputs/change-log.md`',
      '- Code diff excluding `<icm_root>/`',
    ].join('\n'),
    process: [
      '- Prefer a fresh read-only reviewer subagent; otherwise mark `Isolation: same-session`.',
      '- Audit diff across 5 dimensions, extended 1-hop blast radius, and `Severity × Evidence` matrix.',
      '- Auto-fix only `Verified` in-scope defects (max 2 rounds); never alter `approved-in-design` entries.',
      '- Surface `Critical + Plausible` risks under `Needs Human Verification`, plus any `Verification Gap` / `Test Gap`.',
    ].join('\n'),
    outputs: ['- `./outputs/review.md`'].join('\n'),
    checkGate: '- No unresolved `Critical + Verified` blockers; status updated to `reviewed` (or `blocked` after 2 rounds).',
  },
});

const USAGE = `Usage:
  node icm.mjs new <slug> [--repo <dir>] [--date YYYYMMDD] [--home <dir>]
  node icm.mjs approve <workspace-id> [--repo <dir>] [--home <dir>]
  node icm.mjs status <workspace-id> <new-status> [--stage <stage>] [--repo <dir>] [--home <dir>]
  node icm.mjs archive <workspace-id> [--repo <dir>] [--home <dir>]
  node icm.mjs check <workspace-id> [--repo <dir>] [--home <dir>]
`;

/**
 * Load a template from `assets/icm/` and replace `{{KEY}}` placeholders.
 *
 * @param {string} templateName
 * @param {Record<string, string>} vars
 * @returns {string}
 */
function renderTemplate(templateName, vars) {
  const templatePath = path.join(TEMPLATES_DIR, templateName);
  let output = fs.readFileSync(templatePath, 'utf8');
  for (const [key, value] of Object.entries(vars)) {
    output = output.split(`{{${key}}}`).join(value);
  }
  return output;
}

function getTodayCompact() {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function getTodayIso() {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeSlug(rawSlug) {
  if (!rawSlug || UNSAFE_ID_RE.test(rawSlug)) {
    throw new Error(`Invalid workspace slug: "${rawSlug}"`);
  }
  const normalized = rawSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
  if (!normalized) {
    throw new Error(`Slug "${rawSlug}" is empty after normalization.`);
  }
  return normalized;
}

function assertSafeWorkspaceId(workspaceId) {
  if (!workspaceId || UNSAFE_ID_RE.test(workspaceId) || workspaceId === '.' || workspaceId === ARCHIVE_DIR_NAME) {
    throw new Error(`Invalid workspace ID: "${workspaceId}"`);
  }
}

/**
 * Check read-only whether `.gitignore` or `.git/info/exclude` already ignores `icmRoot`.
 *
 * @param {string} repoRoot
 * @param {string} icmRootRel
 * @returns {boolean}
 */
function isIcmRootExcluded(repoRoot, icmRootRel) {
  const normalized = icmRootRel.replace(/\\/g, '/').replace(/\/+$/, '');
  const baseName = normalized.split('/')[0];
  const candidateFiles = [
    path.join(repoRoot, '.gitignore'),
    path.join(repoRoot, '.git', 'info', 'exclude'),
  ];

  for (const filePath of candidateFiles) {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const cleaned = line.trim().replace(/^\//, '').replace(/\/+$/, '');
      if (!cleaned || cleaned.startsWith('#')) {
        continue;
      }
      if (cleaned === normalized || cleaned === baseName) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Pick a collision-free workspace ID for the given date and slug across active and archived folders.
 *
 * @param {string} workspacesDir
 * @param {string} archiveDir
 * @param {string} dateStamp
 * @param {string} slug
 * @returns {string}
 */
function allocateWorkspaceId(workspacesDir, archiveDir, dateStamp, slug) {
  const baseId = `${dateStamp}-${slug}`;
  const existsAnywhere = (id) =>
    fs.existsSync(path.join(workspacesDir, id)) || fs.existsSync(path.join(archiveDir, id));

  if (!existsAnywhere(baseId)) {
    return baseId;
  }
  for (let n = 2; n <= MAX_COLLISION_SUFFIX; n += 1) {
    const candidate = `${baseId}-${String(n).padStart(COLLISION_PAD_WIDTH, '0')}`;
    if (!existsAnywhere(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Exceeded maximum same-day collision suffix (-${MAX_COLLISION_SUFFIX}) for ${baseId}.`);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Update or append a workspace entry in `<icm_root>/CONTEXT.md`.
 */
function upsertRootRoutingRow(rootContextPath, workspaceId, stage, status, updatedDate, archived = false) {
  const linkTarget = archived
    ? `./${WORKSPACES_DIR_NAME}/${ARCHIVE_DIR_NAME}/${workspaceId}/${CONTEXT_FILE_NAME}`
    : `./${WORKSPACES_DIR_NAME}/${workspaceId}/${CONTEXT_FILE_NAME}`;
  const newRow = `| [\`${workspaceId}\`](${linkTarget}) | \`${stage}\` | \`${status}\` | ${updatedDate} |`;

  const content = fs.readFileSync(rootContextPath, 'utf8');
  const rowPattern = new RegExp(`^\\|\\s*\\[\`${escapeRegExp(workspaceId)}\`\\].*$`, 'm');

  if (rowPattern.test(content)) {
    fs.writeFileSync(rootContextPath, content.replace(rowPattern, newRow), 'utf8');
    return;
  }
  const separator = content.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(rootContextPath, `${content}${separator}${newRow}\n`, 'utf8');
}

/**
 * Read `Current Stage` and `Status` metadata from a workspace `CONTEXT.md`.
 */
function readWorkspaceMeta(taskContextPath) {
  const text = fs.readFileSync(taskContextPath, 'utf8');
  const stageMatch = text.match(/^- \*\*Current Stage\*\*:\s*`([^`]+)`/m);
  const statusMatch = text.match(/^- \*\*Status\*\*:\s*`([^`]+)`/m);
  return {
    stage: stageMatch ? stageMatch[1] : null,
    status: statusMatch ? statusMatch[1] : null,
  };
}

/**
 * Update `Current Stage` and `Status` lines in a workspace `CONTEXT.md`.
 */
function updateWorkspaceMeta(taskContextPath, { stage, status }) {
  let text = fs.readFileSync(taskContextPath, 'utf8');
  if (stage) {
    text = text.replace(/^- \*\*Current Stage\*\*:\s*`[^`]+`/m, `- **Current Stage**: \`${stage}\``);
  }
  if (status) {
    text = text.replace(/^- \*\*Status\*\*:\s*`[^`]+`/m, `- **Status**: \`${status}\``);
  }
  fs.writeFileSync(taskContextPath, text, 'utf8');
}

/**
 * Parse data rows from a Markdown table in `implicit-decisions.md`.
 */
function parseLedgerRows(markdownText) {
  const rows = [];
  const lines = markdownText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('|')) {
      continue;
    }
    const cells = trimmed
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length === 0) {
      continue;
    }
    // Skip header and alignment separator rows.
    if (cells[0].toLowerCase() === 'detail' || cells.every((c) => /^:?-{2,}:?$/.test(c))) {
      continue;
    }
    rows.push({ lineIndex: i, cells });
  }
  return rows;
}

function parseCommonOptions(argv) {
  const positional = [];
  const options = {
    repoDir: process.cwd(),
    homeDir: os.homedir(),
    date: null,
    stage: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--repo' && i + 1 < argv.length) {
      options.repoDir = argv[++i];
    } else if (arg === '--home' && i + 1 < argv.length) {
      options.homeDir = argv[++i];
    } else if (arg === '--date' && i + 1 < argv.length) {
      options.date = argv[++i];
    } else if (arg === '--stage' && i + 1 < argv.length) {
      options.stage = argv[++i];
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  return { positional, options };
}

function getIcmPaths(options) {
  const absRepo = path.resolve(options.repoDir);
  if (!fs.existsSync(absRepo) || !fs.statSync(absRepo).isDirectory()) {
    throw new Error(`Repository directory does not exist: ${absRepo}`);
  }
  const ctx = resolveContext({ repoDir: absRepo, homeDir: options.homeDir });
  const icmDir = ctx.icmRootResolved;
  const workspacesDir = path.join(icmDir, WORKSPACES_DIR_NAME);
  const archiveDir = path.join(workspacesDir, ARCHIVE_DIR_NAME);
  const rootContextPath = path.join(icmDir, CONTEXT_FILE_NAME);
  return { ctx, icmDir, workspacesDir, archiveDir, rootContextPath };
}

function cmdNew(rawSlug, options) {
  const slug = sanitizeSlug(rawSlug);
  const dateStamp = options.date || getTodayCompact();
  if (!DATE_STAMP_RE.test(dateStamp)) {
    throw new Error(`Invalid --date "${dateStamp}". Expected YYYYMMDD.`);
  }

  const { ctx, icmDir, workspacesDir, archiveDir, rootContextPath } = getIcmPaths(options);
  fs.mkdirSync(workspacesDir, { recursive: true });

  const identityPath = path.join(icmDir, IDENTITY_FILE_NAME);
  if (!fs.existsSync(identityPath)) {
    fs.writeFileSync(identityPath, renderTemplate('IDENTITY.md.tmpl', { REPO_SLUG: ctx.repoSlug }), 'utf8');
  }
  if (!fs.existsSync(rootContextPath)) {
    fs.writeFileSync(rootContextPath, renderTemplate('ROOT_CONTEXT.md.tmpl', { ICM_ROOT: ctx.icmRoot }), 'utf8');
  }

  const workspaceId = allocateWorkspaceId(workspacesDir, archiveDir, dateStamp, slug);
  const workspaceDir = path.join(workspacesDir, workspaceId);
  fs.mkdirSync(workspaceDir, { recursive: true });

  fs.writeFileSync(
    path.join(workspaceDir, CONTEXT_FILE_NAME),
    renderTemplate('TASK_CONTEXT.md.tmpl', {
      WORKSPACE_ID: workspaceId,
      SLUG: slug,
      STAGE: '01-design',
      STATUS: 'design-pending',
    }),
    'utf8',
  );
  fs.writeFileSync(path.join(workspaceDir, LEDGER_FILE_NAME), renderTemplate('IMPLICIT_DECISIONS.md.tmpl', {}), 'utf8');

  for (const stage of ICM_STAGES) {
    const stageDir = path.join(workspaceDir, stage);
    fs.mkdirSync(path.join(stageDir, OUTPUTS_DIR_NAME), { recursive: true });
    const contract = STAGE_CONTRACTS[stage];
    fs.writeFileSync(
      path.join(stageDir, CONTEXT_FILE_NAME),
      renderTemplate('STAGE_CONTEXT.md.tmpl', {
        STAGE_NAME: stage,
        INPUTS: contract.inputs,
        PROCESS: contract.process,
        OUTPUTS: contract.outputs,
        CHECK_GATE: contract.checkGate,
      }),
      'utf8',
    );
  }

  upsertRootRoutingRow(rootContextPath, workspaceId, '01-design', 'design-pending', getTodayIso(), false);

  const gitExcludeConfigured = isIcmRootExcluded(ctx.repoRoot, ctx.icmRoot);
  return {
    ok: true,
    workspaceId,
    workspaceDir,
    icmRoot: ctx.icmRoot,
    status: 'design-pending',
    gitExcludeConfigured,
    recommendedExcludeEntry: `${ctx.icmRoot}/`,
    warnings: ctx.warnings,
  };
}

function cmdApprove(workspaceId, options) {
  assertSafeWorkspaceId(workspaceId);
  const { workspacesDir, rootContextPath } = getIcmPaths(options);
  const workspaceDir = path.join(workspacesDir, workspaceId);
  const taskContextPath = path.join(workspaceDir, CONTEXT_FILE_NAME);
  const ledgerPath = path.join(workspaceDir, LEDGER_FILE_NAME);

  if (!fs.existsSync(taskContextPath)) {
    throw new Error(`Workspace not found: ${workspaceId}`);
  }

  let promotedRows = 0;
  if (fs.existsSync(ledgerPath)) {
    const content = fs.readFileSync(ledgerPath, 'utf8');
    const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
    const lines = content.split(/\r?\n/);
    const rows = parseLedgerRows(content);

    // Promote only the dedicated Approval column (index 3) so descriptions mentioning
    // "pending-approval" are never accidentally rewritten.
    for (const row of rows) {
      if (row.cells.length >= 5 && row.cells[3] === 'pending-approval') {
        row.cells[3] = 'approved-in-design';
        lines[row.lineIndex] = `| ${row.cells.join(' | ')} |`;
        promotedRows += 1;
      }
    }
    if (promotedRows > 0) {
      fs.writeFileSync(ledgerPath, lines.join(lineEnding), 'utf8');
    }
  }

  updateWorkspaceMeta(taskContextPath, { stage: '02-implement', status: 'approved' });
  upsertRootRoutingRow(rootContextPath, workspaceId, '02-implement', 'approved', getTodayIso(), false);

  return { ok: true, workspaceId, stage: '02-implement', status: 'approved', promotedRows };
}

function cmdStatus(workspaceId, newStatus, options) {
  assertSafeWorkspaceId(workspaceId);
  if (!ICM_STATUSES.includes(newStatus)) {
    throw new Error(`Invalid status "${newStatus}". Allowed: ${ICM_STATUSES.join(', ')}`);
  }
  if (options.stage && !ICM_STAGES.includes(options.stage)) {
    throw new Error(`Invalid stage "${options.stage}". Allowed: ${ICM_STAGES.join(', ')}`);
  }

  const { workspacesDir, rootContextPath } = getIcmPaths(options);
  const workspaceDir = path.join(workspacesDir, workspaceId);
  const taskContextPath = path.join(workspaceDir, CONTEXT_FILE_NAME);
  if (!fs.existsSync(taskContextPath)) {
    throw new Error(`Workspace not found: ${workspaceId}`);
  }

  const meta = readWorkspaceMeta(taskContextPath);
  const stage = options.stage || meta.stage || '01-design';
  updateWorkspaceMeta(taskContextPath, { stage, status: newStatus });
  upsertRootRoutingRow(rootContextPath, workspaceId, stage, newStatus, getTodayIso(), false);

  return { ok: true, workspaceId, stage, status: newStatus };
}

function cmdArchive(workspaceId, options) {
  assertSafeWorkspaceId(workspaceId);
  const { workspacesDir, archiveDir, rootContextPath } = getIcmPaths(options);
  const sourceDir = path.join(workspacesDir, workspaceId);
  const targetDir = path.join(archiveDir, workspaceId);
  const sourceContextPath = path.join(sourceDir, CONTEXT_FILE_NAME);

  if (!fs.existsSync(sourceContextPath)) {
    throw new Error(`Active workspace not found: ${workspaceId}`);
  }
  const meta = readWorkspaceMeta(sourceContextPath);
  if (!ARCHIVABLE_STATUSES.includes(meta.status)) {
    throw new Error(
      `Cannot archive workspace "${workspaceId}" with status "${meta.status}". Allowed: ${ARCHIVABLE_STATUSES.join(', ')}`,
    );
  }
  if (fs.existsSync(targetDir)) {
    throw new Error(`Archive target already exists: ${targetDir}`);
  }

  fs.mkdirSync(archiveDir, { recursive: true });
  fs.renameSync(sourceDir, targetDir);

  const archivedContextPath = path.join(targetDir, CONTEXT_FILE_NAME);
  const finalStage = meta.stage || '03-review';
  updateWorkspaceMeta(archivedContextPath, { stage: finalStage, status: 'archived' });
  upsertRootRoutingRow(rootContextPath, workspaceId, finalStage, 'archived', getTodayIso(), true);

  return { ok: true, workspaceId, status: 'archived', archivedDir: targetDir };
}

function cmdCheck(workspaceId, options) {
  assertSafeWorkspaceId(workspaceId);
  const { workspacesDir } = getIcmPaths(options);
  const workspaceDir = path.join(workspacesDir, workspaceId);
  const taskContextPath = path.join(workspaceDir, CONTEXT_FILE_NAME);
  const ledgerPath = path.join(workspaceDir, LEDGER_FILE_NAME);
  const errors = [];
  const warnings = [];

  if (!fs.existsSync(taskContextPath)) {
    return { ok: false, workspaceId, status: null, errors: [`Workspace not found: ${workspaceId}`], warnings };
  }

  const meta = readWorkspaceMeta(taskContextPath);
  if (!ICM_STATUSES.includes(meta.status)) {
    errors.push(`Invalid or missing workspace status: "${meta.status}"`);
  }

  if (!fs.existsSync(ledgerPath)) {
    errors.push(`Missing task-root ledger: ${LEDGER_FILE_NAME}`);
  } else {
    const ledgerText = fs.readFileSync(ledgerPath, 'utf8');
    const rows = parseLedgerRows(ledgerText);
    const hasExplicitNone = NONE_LINE_RE.test(ledgerText);

    if (rows.length === 0 && !hasExplicitNone) {
      warnings.push('Ledger has no entries and no explicit "None" line.');
    }

    for (const row of rows) {
      if (row.cells.length < 5) {
        errors.push(`Ledger line ${row.lineIndex + 1}: expected 5 columns (Detail | Rule & Example | Stage | Approval | Location).`);
        continue;
      }
      const approval = row.cells[3];
      if (!LEDGER_APPROVALS.includes(approval)) {
        errors.push(`Ledger line ${row.lineIndex + 1}: invalid Approval value "${approval}".`);
      }
      if (FROZEN_LEDGER_STATUSES.includes(meta.status) && approval === 'pending-approval') {
        errors.push(`Ledger line ${row.lineIndex + 1}: "pending-approval" is not allowed when status is "${meta.status}".`);
      }
    }
  }

  const requiredFiles = [];
  if (FROZEN_LEDGER_STATUSES.includes(meta.status)) {
    requiredFiles.push(STAGE_OUTPUT_FILES.design);
  }
  if (meta.status === 'implemented' || meta.status === 'reviewed') {
    requiredFiles.push(STAGE_OUTPUT_FILES.implement);
  }
  if (meta.status === 'reviewed') {
    requiredFiles.push(STAGE_OUTPUT_FILES.review);
  }

  for (const relOutput of requiredFiles) {
    if (!fs.existsSync(path.join(workspaceDir, relOutput))) {
      errors.push(`Missing required output file for status "${meta.status}": ${relOutput}`);
    }
  }

  return { ok: errors.length === 0, workspaceId, status: meta.status, errors, warnings };
}

function main() {
  const { positional, options } = parseCommonOptions(process.argv.slice(2));
  if (options.help || positional.length === 0) {
    process.stdout.write(USAGE);
    return;
  }

  const [subcommand, arg1, arg2] = positional;
  let result;

  if (subcommand === 'new') {
    result = cmdNew(arg1, options);
  } else if (subcommand === 'approve') {
    result = cmdApprove(arg1, options);
  } else if (subcommand === 'status') {
    result = cmdStatus(arg1, arg2, options);
  } else if (subcommand === 'archive') {
    result = cmdArchive(arg1, options);
  } else if (subcommand === 'check') {
    result = cmdCheck(arg1, options);
  } else {
    throw new Error(`Unknown subcommand: "${subcommand}"\n${USAGE}`);
  }

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
}
