# ICM Execution Mode (`mode: icm`)

Loaded **only** when a task is classified as **T2** and the resolved mode is `icm`.
**T0** (read-only Q&A) and **T1** (mechanical/zero-decision edits) still bypass ICM directories completely.

This mode implements the same 4-stage quality standards from `SKILL.md` using **Interpretable Context Methodology (ICM)**: structured directories, lean stage contracts (`CONTEXT.md`), human review gates, and a persistent `implicit-decisions.md` ledger.

## 1. Root & Directory Layout

Read `icm_root` from the active config file (default: `.icm`). Bootstrap the layout on first use inside the project:

```text
<icm_root>/
├── IDENTITY.md                                 # Layer 0: workspace map & global boundaries
├── CONTEXT.md                                  # Layer 1: task routing & active workspace index
├── _config/                                    # Layer 3: reusable immutable rules
│   ├── coding-rules.md                         # Stage 2 commenting & named-constant rules
│   ├── review-rules.md                         # Stage 3 5-dimension review checklist
│   └── implicit-decisions-rules.md             # Stage 4 disclosure categories & table schema
└── workspaces/
    └── <YYYYMMDD>-<kebab-slug>/                # Isolated workspace per T2 task
        ├── CONTEXT.md                          # Task objective, status, and stage routing
        ├── 01-design/
        │   ├── CONTEXT.md                      # Stage 1 contract (inputs, process, outputs, gate)
        │   └── outputs/
        │       ├── plan.md                     # Design plan, Mermaid flowchart, open questions
        │       └── implicit-decisions.md       # Persistent ledger (created here, updated later)
        ├── 02-implement/
        │   ├── CONTEXT.md                      # Stage 2 contract
        │   └── outputs/
        │       └── change-log.md               # Implemented files, constants added, test notes
        └── 03-review/
            ├── CONTEXT.md                      # Stage 3/4 contract
            └── outputs/
                └── review.md                   # 5-dimension review findings, fixes, re-test results
```

## 2. Bootstrap Templates (Create Only If Missing)

Keep bootstrap files concise and grounded in the project:

- **`<icm_root>/IDENTITY.md`**: State project purpose, global agent constraints (never bypass the `01-design` human gate), and pointer to `CONTEXT.md`.
- **`<icm_root>/CONTEXT.md`**: Routing table mapping each workspace directory under `workspaces/` to its current stage and status (`design-pending` | `approved` | `implemented` | `reviewed`).
- **`_config/coding-rules.md`**: Intent-focused comments ("why", invariants, edge cases), public API docstrings, and named constants for business templates/defaults/formats/thresholds.
- **`_config/review-rules.md`**: The 5 review dimensions — Correctness & Edge Cases, Error Handling, Security & Data Safety, Readability/Comments/Constants, Scope Discipline — plus auto-fix and re-verification rules.
- **`_config/implicit-decisions-rules.md`**: The 5 audit categories (naming/concatenation, defaults/thresholds, formatting/precision, null/empty fallbacks, implicit business assumptions) and the ledger table schema.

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

### Stage 1 — `01-design` (Human Review Gate)
1. Create `workspaces/<YYYYMMDD>-<kebab-slug>/` and its `CONTEXT.md`.
2. Write `01-design/CONTEXT.md`, then produce:
   - `01-design/outputs/plan.md` containing the design plan, Mermaid flowchart (quoted special-char labels, no HTML), verification plan, and open questions on real business boundaries.
   - `01-design/outputs/implicit-decisions.md` using the persistent ledger schema below (write `None` if no implicit decisions are planned).
3. Update `<icm_root>/CONTEXT.md` status to `design-pending`.
4. **Hard Gate**: Present a brief pointer and summary of `plan.md`, `implicit-decisions.md`, and open questions in chat. Wait for explicit user approval before entering `02-implement`.

### Stage 2 — `02-implement`
1. After user approval, update `<icm_root>/CONTEXT.md` status to `approved`, then read only the task's `01-design/outputs/plan.md`, `01-design/outputs/implicit-decisions.md`, `_config/coding-rules.md`, and the target source files.
2. Implement code with intent-focused comments and named constants (no magic business literals).
3. Run tests/builds/checks until green.
4. Append any newly introduced implicit decisions to `01-design/outputs/implicit-decisions.md` (with `Stage` set to `02-implement`).
5. Record changed files, extracted constants, and test output in `02-implement/outputs/change-log.md`, and update status to `implemented`.

### Stage 3 & 4 — `03-review` (Clean Context Verification & Delivery)
1. Read only `_config/review-rules.md`, `_config/implicit-decisions-rules.md`, `01-design/outputs/implicit-decisions.md`, `02-implement/outputs/change-log.md`, and the changed code / diff.
2. Audit the diff across all 5 review dimensions **and** verify every business template/default/fallback in code matches `implicit-decisions.md`.
3. Write findings and proposed fixes to `03-review/outputs/review.md`.
4. Automatically fix valid issues (updating `implicit-decisions.md` with `Stage` set to `03-review` if a fix introduces or adjusts a rule) and re-run verification checks.
5. Update `<icm_root>/CONTEXT.md` status to `reviewed`.
6. Reply concisely in chat with links to `plan.md`, `change-log.md`, `review.md`, and `implicit-decisions.md` (or state `None` if the ledger has no entries).

## 5. Persistent Ledger Schema (`implicit-decisions.md`)

```markdown
# Implicit Decisions Ledger

| Detail | Rule & Example | Stage | Location |
| :--- | :--- | :--- | :--- |
| Export filename | `{module}_{yyyyMMdd}_{seq}.csv`, e.g., `orders_20261221_01.csv` | 01-design | `src/export.ts` |
```

If no implicit decisions were introduced across any stage, keep an explicit line: `None`.
