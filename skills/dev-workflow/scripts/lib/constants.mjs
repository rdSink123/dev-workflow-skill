/**
 * Shared constants for the dev-workflow skill scripts and static validator.
 *
 * Centralizing defaults, enums, thresholds, and budgets here ensures runtime
 * scripts and repository validation checks never drift apart.
 */

export const SKILL_NAME = 'dev-workflow';

export const DEFAULT_MODE = 'chat';
export const ALLOWED_MODES = Object.freeze(['chat', 'icm']);

// User configuration intentionally stays strictly limited to these two keys.
export const ALLOWED_CONFIG_KEYS = Object.freeze(['mode', 'icm_root']);

export const DEFAULT_ICM_ROOT = '.icm';
export const DEFAULT_REPO_SLUG = 'workspace';

export const MAX_SLUG_LENGTH = 64;
export const MAX_COLLISION_SUFFIX = 99;
export const COLLISION_PAD_WIDTH = 2;

export const CONFIG_DIR_NAME = '.agents';
export const CONFIG_FILE_NAME = 'dev-workflow.yaml';
export const PROJECTS_DIR_NAME = 'projects';
export const PROJECT_DECISIONS_FILE = 'project-decisions.md';
export const REVIEW_RULES_FILE = 'review-rules.md';

export const WORKSPACES_DIR_NAME = 'workspaces';
export const ARCHIVE_DIR_NAME = '_archive';
export const OUTPUTS_DIR_NAME = 'outputs';
export const IDENTITY_FILE_NAME = 'IDENTITY.md';
export const CONTEXT_FILE_NAME = 'CONTEXT.md';
export const LEDGER_FILE_NAME = 'implicit-decisions.md';

export const STAGE_OUTPUT_FILES = Object.freeze({
  design: '01-design/outputs/plan.md',
  implement: '02-implement/outputs/change-log.md',
  review: '03-review/outputs/review.md',
});

// Path segments that must never appear inside icm_root to prevent traversal or .git mutation.
export const FORBIDDEN_ICM_SEGMENTS = Object.freeze(['..', '.git']);

export const ICM_STAGES = Object.freeze(['01-design', '02-implement', '03-review']);

export const ICM_STATUSES = Object.freeze([
  'design-pending',
  'reapproval-pending',
  'approved',
  'implemented',
  'reviewed',
  'blocked',
  'abandoned',
  'archived',
]);

export const ARCHIVABLE_STATUSES = Object.freeze(['reviewed', 'abandoned']);
export const FROZEN_LEDGER_STATUSES = Object.freeze(['approved', 'implemented', 'reviewed']);

export const LEDGER_APPROVALS = Object.freeze([
  'pending-approval',
  'approved-in-design',
  'post-approval-minor',
]);

export const REQUIRED_ICM_TEMPLATES = Object.freeze([
  'IDENTITY.md.tmpl',
  'ROOT_CONTEXT.md.tmpl',
  'TASK_CONTEXT.md.tmpl',
  'STAGE_CONTEXT.md.tmpl',
  'IMPLICIT_DECISIONS.md.tmpl',
]);

// Line budgets keep progressive-disclosure docs lean in LLM context windows.
export const DOC_LINE_BUDGETS = Object.freeze({
  'skills/dev-workflow/SKILL.md': 120,
  'skills/dev-workflow/references/mode-icm.md': 125,
  'skills/dev-workflow/references/review-rules.md': 120,
});

export const MAX_DESCRIPTION_LENGTH = 1024;
export const NEGATIVE_TRIGGER_SNIPPET = 'Skip for pure read-only';
