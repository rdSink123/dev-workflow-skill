---
name: dev-workflow
description: >-
  Enforces a disciplined 4-stage engineering workflow (confirm plan with flowchart,
  comment and extract constants while coding, test and auto-fix code review, and
  disclose implicit business decisions) with T0/T1/T2 tier gating and configurable
  chat or ICM execution modes. Use for any coding, implementation, refactoring, or
  file-modification task.
license: MIT
metadata:
  version: "1.0.0"
---

# Dev Workflow

A portable, disciplined engineering workflow that prevents silent business assumptions, keeps human approval gates explicit, and supports two mutually exclusive execution modes: lightweight inline `chat` (default) and filesystem-driven `icm`.

## 1. Task Tier Classification (Evaluate First)

Classify every incoming request using objective criteria before acting:

| Tier | Name | Objective Criteria | Required Action |
| :--- | :--- | :--- | :--- |
| **T0** | Read-Only / Pure Q&A | Zero side effects: no file edits, no writes, no stateful commands (explanations, lookups, brainstorming, review advice). | Skip this workflow completely and answer directly. |
| **T1** | Mechanical / Zero-Decision Edit | Must satisfy **ALL**: (1) zero behavioral or logic change (typos, formatting/whitespace alignment, minor comment wording, or verbatim literal replacement specified by the user); (2) zero implicit decisions; (3) single-file, low-risk, easily reversible (no config, auth, dependencies, or schema). | Execute directly without plan, flowchart, confirmation, or ICM directories. Briefly report the exact change and verify formatting/syntax. |
| **T2** | Standard Workflow | Triggered by **ANY**: behavioral/logic change (even 1 line), multi-file change, config/API/dependency/permission/schema change, external side effect (deleting files, running mutating scripts, publishing), or any unspecified business detail or design choice. | Resolve execution mode (Section 2) and run all 4 stages. |

**Fail-Safe Rule**: Never downgrade a task based on small line count or perceived simplicity. Whenever unsure between **T1** and **T2**, always escalate to **T2**.

**Explicit User Override**: Only skip the Stage 1 approval gate when the user explicitly instructs you to skip confirmation (for example, "skip confirmation" or "proceed without asking"). Stages 2–4 still apply.

## 2. Mode Resolution (T2 Only — Mutually Exclusive)

Resolve the single active mode using this priority order (first match wins):

1. **Explicit prompt instruction** (e.g., "use icm mode" or "use chat mode").
2. **Project-level config**: `<repo-root>/.agents/dev-workflow.yaml`.
3. **Global personal config**: `~/.agents/dev-workflow.yaml`.
4. **Built-in default**: `chat`.

> User configuration lives **outside** the skill folder so `npx skills update` or `git pull` never overwrites personal settings. See [`config.example.yaml`](./config.example.yaml) for the schema.

Mode dispatch:
- **`mode: chat`** (default): Follow Section 3 inline in the conversation. Do **not** read `references/mode-icm.md` and do **not** create ICM directories.
- **`mode: icm`**: Read and strictly follow [`references/mode-icm.md`](./references/mode-icm.md) instead of inline chat delivery. Apply the same 4-stage quality standards with filesystem-backed contracts and a persistent ledger.

Do **not** mix both modes for the same task unless the user explicitly asks.

## 3. Core 4-Stage Workflow (Default `chat` Mode)

### Stage 1 — Confirm Before Execution

Before editing files or executing mutating commands:
1. **Design Plan**: State affected files, intended behavior changes, and key verification steps.
2. **Mermaid Flowchart**: Include a concise `flowchart TD` or `flowchart LR` diagram. Quote any node label containing special characters (parentheses, brackets, punctuation) and avoid HTML tags inside labels.
3. **Planned Implicit Decisions Table**: List any minor business details you plan to decide autonomously using the schema below (write `None` if none apply):

   | Detail | Rule & Example | Location |
   | :--- | :--- | :--- |
   | Export filename | `{module}_{yyyyMMdd}_{seq}.csv`, e.g., `orders_20261221_01.csv` | `src/export.ts` |

4. **Open Questions**: Explicitly surface real business boundaries, destructive actions, or ambiguous requirements requiring user judgment.
5. **Hard Gate**: Stop and wait for explicit user confirmation before making changes.

### Stage 2 — Coding & Commenting Standards

- **Comment intent, not syntax**: Write well-structured, readable comments explaining *why*, invariants, edge-case constraints, and non-obvious business logic. Do not add comments that merely restate the code.
- **Public surface docs**: Add concise docstrings/JSDoc comments to new or changed public functions, classes, and modules where appropriate.
- **No magic literals for business rules**: Extract naming/concatenation templates, default values, date/number formats, truncation lengths, retry counts, and thresholds into named constants or configuration entries rather than scattering raw literals.

### Stage 3 — Test & Post-Test Code Review

1. Run relevant tests, builds, linters, or verification checks until they pass.
2. Review all changed code across **5 dimensions**:
   - **Correctness & Edge Cases**: Off-by-one errors, null/empty inputs, boundary values, state transitions.
   - **Error Handling**: Silent failures, swallowed exceptions, unclear error messages, cleanup/rollback gaps.
   - **Security & Data Safety**: Input validation, injection risks, leaked secrets/paths, unintended destructive operations.
   - **Readability, Comments & Constants**: Clear structure, intent-focused comments, business rules extracted as named constants.
   - **Scope Discipline**: No unrequested refactors, dead code, or accidental edits outside task scope.
3. Report each finding and its proposed solution in chat, **automatically fix** valid issues, and re-run verification checks after fixing.

### Stage 4 — Delivery & Implicit Decisions Ledger

Conclude with a concise summary containing:
1. Changed files and verification results.
2. Final **Implicit Decisions** table (`Detail | Rule & Example | Location`) audited across these **5 categories**:
   - **Naming & concatenation rules**: Templates, separators, prefixes/suffixes, and a concrete example.
   - **Defaults & thresholds**: Default status/sort/page size, timeouts, retries, truncation limits.
   - **Formatting & precision**: Date/timezone, rounding, casing, whitespace trimming.
   - **Null/empty & edge-case fallbacks**: Default text, fallback values, degradation behavior.
   - **Implicit business assumptions**: Deduplication keys, priority ordering, idempotency strategy.

If coding introduced no new implicit decisions, explicitly state `None` under the table heading.
