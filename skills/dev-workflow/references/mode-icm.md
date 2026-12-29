# ICM Execution Mode (`mode: icm`)

Loaded **only** when a task is classified as **T3** and the resolved mode is `icm` (or when the user explicitly requests `icm` mode in the prompt).
**T0–T2** under passive config and **T3** under `mode: chat` never create `.icm/` directories.

Implements the 4-stage quality standards and Hard Invariants from [`../SKILL.md`](../SKILL.md) using **Interpretable Context Methodology (ICM)**: structured directories, lean stage contracts (`CONTEXT.md`), human review gates, and a task-root `implicit-decisions.md` ledger.

## 1. Root & Directory Layout

Read `icm_root` from the active config file (default: `.icm`), enforcing the **Path safety** guard in [`../SKILL.md`](../SKILL.md) Section 2 (relative path strictly inside `<repo-root>`; warn and fall back to `.icm` if invalid). Never duplicate built-in skill rules (`SKILL.md` or `references/review-rules.md`) inside `_config/`—only store optional project-specific overrides.

> **Optional CLI helper**: When Node (`>= 18`) and shell execution are available, prefer `node <skill-dir>/scripts/icm.mjs` (`new` | `approve` | `status` | `archive` | `check`), backed by `../assets/icm/*.tmpl`, for deterministic scaffolding and ledger promotion; otherwise create/update the files below manually.

```text
<icm_root>/
├── IDENTITY.md                                 # Layer 0: workspace map & global boundaries
├── CONTEXT.md                                  # Layer 1: task routing & active workspace index
├── _config/                                    # Layer 3: optional project-specific addenda only
│   └── project-overrides.md                    # Optional; create only if project addenda exist
└── workspaces/
    ├── _archive/                               # Optional archive for retired workspaces
    └── <YYYYMMDD>-<kebab-slug>/                # If exists, append -02, -03, ... (e.g., -02)
        ├── CONTEXT.md                          # Layer 2: task objective, status, and stage routing
        ├── implicit-decisions.md               # Task-root ledger (Stage 1 baseline + minor appends)
        ├── 01-design/
        │   ├── CONTEXT.md                      # Stage 1 contract (inputs, process, outputs, gate)
        │   └── outputs/
        │       └── plan.md                     # Design plan, change table, Mermaid, open questions
        ├── 02-implement/
        │   ├── CONTEXT.md                      # Stage 2 contract
        │   └── outputs/
        │       └── change-log.md               # Implemented files, constants added, test notes
        └── 03-review/
            ├── CONTEXT.md                      # Stage 3/4 contract
            └── outputs/
                └── review.md                   # Review findings, Needs Human Verification, fixes, re-tests
```

## 2. Bootstrap Templates & Git Hygiene (Create Only If Missing)

- **Git Ignore / Exclude Check**: On first bootstrap in a target repo, check whether `<icm_root>/` is already ignored in `.gitignore` or `.git/info/exclude`. If not, recommend adding `<icm_root>/` to `.git/info/exclude` (only edit `.git/info/exclude` after user confirmation; keep team `.gitignore` clean unless asked) so ICM artifacts are never committed or mixed into review diffs.
- **`<icm_root>/IDENTITY.md`**: Project purpose, global agent constraints (never bypass `01-design` or Hard Invariants), and pointer to `CONTEXT.md`.
- **`<icm_root>/CONTEXT.md`**: Routing table mapping each workspace directory under `workspaces/` to its current stage and status:
  `design-pending` | `reapproval-pending` | `approved` | `implemented` | `reviewed` | `blocked` | `abandoned` | `archived`.
- **`_config/project-overrides.md`** *(optional)*: Create only when project-specific overrides exist. Never copy built-in rules from `SKILL.md` or `references/review-rules.md` into `_config/` to avoid version drift.

## 3. Stage Contract Template (`CONTEXT.md`)

Every numbered stage folder (`01-design`, `02-implement`, `03-review`) uses a focused contract:

```markdown
# Stage: <NN-name>

## Inputs (Read Only These)
- <explicit relative paths needed for this stage>

## Process
- <concise ordered steps>

## Outputs
- <exact output file paths>

## Check Gate
- <validation required before advancing to the next stage>
```

## 4. Stage Execution Protocol

> **Inheritance Rule (Delta-Only)**: All stage quality standards (file-change matrix, backward-compatibility expectation, Mermaid limits/formatting, coding/commenting/constant rules, Post-Approval Decision Gate semantics, Stage 3 review/filtering/auto-fix mechanics, and Stage 4 5-category audit & persistence) inherit strictly from [`../SKILL.md`](../SKILL.md) and [`./review-rules.md`](./review-rules.md). This section specifies **only** ICM file I/O, stage contracts, status transitions, and ledger updates.

### Stage 1 — `01-design` (Human Review Gate)
1. Read established conventions per [`../SKILL.md`](../SKILL.md) Section 2.
2. Create `workspaces/<YYYYMMDD>-<kebab-slug>/` (appending `-02`, `-03`, etc. on same-day collision) and its `CONTEXT.md`.
3. Write `01-design/CONTEXT.md`, then produce:
   - `01-design/outputs/plan.md` meeting [`../SKILL.md`](../SKILL.md) Stage 1 (**T3**) standards.
   - Task-root `implicit-decisions.md` using Section 5 (`Stage: 01-design`, `Approval: pending-approval`; write `None` if none apply).
4. Update `<icm_root>/CONTEXT.md` status to `design-pending`.
5. **Hard Gate**: Share a brief pointer and summary of `plan.md`, `implicit-decisions.md`, and open questions in chat (pre-approval writes stay strictly inside `<icm_root>/`; project/source files remain read-only). Wait for explicit user approval before entering `02-implement`.

### Stage 2 — `02-implement`
1. Update status to `approved`, promote Stage 1 `pending-approval` rows in task-root `implicit-decisions.md` to `approved-in-design` (frozen), then read only `01-design/outputs/plan.md`, task-root `implicit-decisions.md`, optional `_config/project-overrides.md`, and target source files.
2. Implement and verify code per [`../SKILL.md`](../SKILL.md) Stage 2.
3. Map the **Post-Approval Decision Gate** to ICM files:
   - `approved-in-design` entries in `implicit-decisions.md` remain **frozen** (read-only).
   - Allowed minor non-semantic additions append to task-root `implicit-decisions.md` with `Stage: 02-implement` and `Approval: post-approval-minor`.
   - Semantic/contract-impacting additions or conflicts with `approved-in-design` entries: **stop immediately**, set status to `reapproval-pending`, and return to `01-design`.
4. Record changed files, extracted constants, and test output in `02-implement/outputs/change-log.md`, and update status to `implemented`.

### Stage 3 & 4 — `03-review` (Clean Context Verification & Delivery)
1. Load [`./review-rules.md`](./review-rules.md), external review rules per [`../SKILL.md`](../SKILL.md) Section 2, optional `_config/project-overrides.md`, task-root `implicit-decisions.md`, `02-implement/outputs/change-log.md`, and the code diff **excluding `<icm_root>/`**.
2. Run **T3** Stage 3 verification and review per [`./review-rules.md`](./review-rules.md) (preferring a fresh read-only reviewer subagent; if subagents are unavailable, record `Isolation: same-session` at the top of `review.md` or run `03-review` in a fresh session via `<icm_root>/CONTEXT.md`), and write findings, coverage disclosure, and proposed fixes to `03-review/outputs/review.md`.
3. During safe auto-fixes, never alter an `approved-in-design` entry (only append `post-approval-minor` defensive additions with `Stage: 03-review`). Set status to `reapproval-pending` if a fix requires design/contract/approved-rule changes, or `blocked` if unresolved after 2 rounds.
4. Update `<icm_root>/CONTEXT.md` status to `reviewed` once resolved.
5. Reply concisely in chat with links to `plan.md`, `change-log.md`, `review.md`, and task-root `implicit-decisions.md` (or `None`), plus any `Verification Gap`, `Test Gap`, `Needs Human Verification`, or `Unverified Consumers` items. Follow Section 6 of [`./review-rules.md`](./review-rules.md) for optional opt-in persistence.

## 5. Persistent Ledger Schema (`implicit-decisions.md`)

Allowed `Approval` values: `pending-approval` (unapproved Stage 1 draft) | `approved-in-design` (frozen after Stage 1 approval) | `post-approval-minor` (non-semantic defensive detail added in Stage 2/3).

```markdown
# Implicit Decisions Ledger

| Detail | Rule & Example | Stage | Approval | Location |
| :--- | :--- | :--- | :--- | :--- |
| Export filename | `{module}_{yyyyMMdd}_{seq}.csv`, e.g., `orders_20261221_01.csv` | 01-design | approved-in-design | `src/export.ts` |
```

If no implicit decisions were introduced across any stage, keep an explicit line: `None`.

## 6. Cross-Session Resume & Archival

- **Resume**: In a new session, read `<icm_root>/CONTEXT.md`, locate the active workspace and status, load only that stage's `CONTEXT.md` and listed inputs, and continue without recreating finished artifacts.
- **Archival**: Move retired (`reviewed` or `abandoned`) workspaces to `<icm_root>/workspaces/_archive/<YYYYMMDD>-<kebab-slug>/` and mark status `archived` in `<icm_root>/CONTEXT.md`.
