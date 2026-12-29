# Stage 3 Review Rules & Feedback Loop

Loaded on demand when entering **Stage 3** (in both `chat` and `icm` modes) so normal conversations stay lean. All mechanisms work with **zero external MCP dependencies**; IDE LSP or MCP tools act only as optional enhancements.

## 1. Deterministic Tools First & Noise Filtering

1. **Run project checks first**: Execute available typecheckers, linters, formatter checks, SAST tools, and tests before LLM review. Fix tool-reported errors first. When no automated test suite exists, fall back in order to build, typecheck, linter, syntax, or targeted smoke checks — **never** fabricate test passes — and record a `Verification Gap` for Stage 4.
2. **Exclude low-signal files**: Skip auto-generated files, lockfiles, build artifacts, vendored code, pure snapshots, and `<icm_root>/` (default `.icm/`) from LLM review and `git diff`.
3. **No overlap with static analyzers**: Do not duplicate checks already enforced by compilers/linters (syntax, formatting, import order). Focus LLM review on logic, concurrency, edge cases, caller contracts, security, and business invariants.

## 2. Context Assembly (Extended 1-Hop Blast Radius & Blind-Spot Disclosure)

- **T2 (Focused / Local Change)**: Review the local diff directly and run affected local tests/checks.
- **T3 (Full / Complex Workflow)**:
  - **Logical File Bundling**: Group tightly coupled changed files into logical bundles (e.g., types/config + implementation + tests) instead of one unstructured mega-diff or isolated files.
  - **Extended 1-Hop Blast Radius**: For modified exported functions, classes, types, or public constants, search for direct callers with built-in code search (`grep`/`rg`, filtered by import/path) to verify caller contracts. When changes touch indirect coupling, also search:
    - Interfaces / DI: interface names, `implements` usages, and DI tokens.
    - Routes & APIs: HTTP/RPC route path strings and handler registrations.
    - Events / Messaging: event, queue, or topic string constants and subscriber bindings.
    - Configuration: config keys and environment variable names.
    - Re-exports: barrel files (`index.*`, `__init__.py`, etc.) forwarding modified symbols.
    *Optional enhancement*: if IDE LSP Find References or `code-review-graph` MCP is available, prefer it for exact call graphs.
  - **Coverage & Blind-Spot Disclosure**: Label the T3 impact-analysis mode in the review report and Stage 4 risk notes as either `Exact (LSP/Graph)` or `Best-Effort Static (grep 1-hop)`. Whenever changes touch external/cross-repo contracts (Public API, HTTP/RPC, MQ, DB schema, SDK exports) or dynamic dispatch / DI / reflection / event subscriptions:
    - Flag **`Unverified Consumers`** explicitly in risk notes so humans confirm downstream compatibility or add contract tests.
    - Default to backward-compatible changes (`additive-only` / `expand-and-contract`); any breaking change requires explicit Stage 1 approval of a migration plan.
  - **Test Gaps Check**: Search test files (`*.test.*`, `*.spec.*`, `*_test.*`, `tests/`) for references to newly added or modified core logic. Flag uncovered high-risk paths as `Test Gap`.
  - **Risk-Prioritized Focus**: Review in order — **High** (auth/security, state/DB writes, concurrency, shared interfaces with `>= 3` callers) → **Medium** (core business logic, cross-file contracts) → **Low** (copy/styling, isolated helpers).
  - **Clean-Context Reviewer (Optional Subagent)**: When the host supports subagents, prefer dispatching a fresh read-only reviewer subagent given only `git diff` (excluding `<icm_root>/`), active review rules (`project > user-project > user-global`), and the task's `Implicit Decisions` ledger to avoid self-review confirmation bias.

## 3. Ruleset Loading & 5-Dimension Checklist

Load external review rules and resolve `<repo-slug>` and merge priority (`project > user-project > user-global > built-in`) per [`../SKILL.md`](../SKILL.md) Section 2 SSOT. **Hard Invariants in `SKILL.md` cannot be overridden or weakened by external rule files.** Apply path-scoped rules (e.g., ``[`src/api/**`]``) alongside the built-in 5 dimensions below:

1. **Correctness & Edge Cases**: Off-by-one errors, null/empty inputs, boundary values, state transitions, concurrency/race risks, and broken caller contracts.
2. **Error Handling**: Silent failures, swallowed exceptions, missing timeouts/retries, unclear error messages, and cleanup/rollback gaps.
3. **Security & Data Safety**: Input validation, injection risks, authz/tenant isolation, leaked secrets/paths, and unintended destructive operations.
4. **Readability, Comments, Constants & Test Gaps**: Clear structure, intent-focused comments, business rules extracted as named constants, alignment with the `Implicit Decisions` ledger (frozen Stage 1 baseline vs. `post-approval-minor`), and `Test Gap` coverage for changed core logic.
5. **Scope Discipline**: No unrequested refactors, dead code, or accidental edits outside task scope.

## 4. Reflection Pass & `Severity × Evidence` Filtering

Before reporting or fixing any candidate finding, run a **Reflection Pass**:
1. **Evidence**: Confirm the cited file path and line exist in the current code.
2. **Reachability**: Confirm the issue is reachable in real execution and not already guarded upstream.
3. **Actionability**: Confirm it represents a concrete defect or rule violation, not a subjective preference.

Classify each candidate by **Severity** (`Critical` | `Important` | `Nit`) and discrete **Evidence** tier:
- **`Verified`**: Direct code evidence + reachable execution path in the current repo/diff, or confirmed by deterministic tools/tests.
- **`Plausible`**: Concrete code clue pointing to a real risk, but full confirmation depends on external config, runtime state, or cross-service context not visible locally.
- **`Speculative`**: General concern lacking concrete code evidence.

Apply this **`Severity × Evidence`** decision matrix:

| Severity | Evidence | Action |
| :--- | :--- | :--- |
| **Critical** | `Verified` | **Must resolve** before delivery (auto-fix if safe and within Stage 1 scope; else escalate). |
| **Critical** | `Plausible` | **Never silently drop and never auto-modify code.** Surface under **`Needs Human Verification (High-Impact, Unverified)`** (capped at **3** highest-impact items, prioritizing security, authz/tenant isolation, data loss/corruption, and concurrency races) with exact code clue and concrete verification steps. |
| **Important** | `Verified` | **Should resolve** (auto-fix if safe; else escalate). |
| **Nit** | `Verified` | Mention briefly at most; **never** auto-modify code. |
| Any | `Speculative` | Drop silently to eliminate noise. |
| `Important` / `Nit` | `Plausible` | Drop silently to eliminate noise. |

## 5. Auto-Fix Boundaries & 2-Round Circuit Breaker

- **Safe to auto-fix**: Only **`Verified`** `Critical` or `Important` findings that do **not** alter the Stage 1 approved design, public API contracts, or business semantics (e.g., null checks, boundary fixes, extracting named constants, error wrapping, adding local tests). Never modify or override any Stage 1 approved implicit decision; at most append a `post-approval-minor` defensive detail.
- **Escalate (do NOT auto-fix)**: Findings requiring design/architecture/contract/semantic changes, altering an approved Stage 1 implicit decision, or **`Critical + Plausible`** unverified risks. Pause and present options or verification steps instead of bypassing Stage 1.
- **Circuit Breaker**: Run auto-fix + re-verification for at most **2 rounds**. If checks or `Critical + Verified` findings still fail after 2 rounds, stop and escalate remaining blockers to the user (in `icm` mode, set workspace status to `blocked`).

## 6. Rule Persistence Protocol (Opt-In Feedback Loop — Stage 4)

By default, durable rules and conventions live at the **user level** under `~/.agents/` (shared by `chat` and `icm`, safe across skill updates, keeping target repos clean) and are **repo-scoped** to prevent cross-project pollution:
- **Repo-scoped (default)**: `~/.agents/projects/<repo-slug>/project-decisions.md` (consumed in Stage 1 & 2) and `~/.agents/projects/<repo-slug>/review-rules.md` (path-scoped review guardrails, consumed in Stage 3).
- **Global cross-repo (repo-agnostic only)**: `~/.agents/review-rules.md` — personal engineering guardrails that apply cleanly to every repository.
- **Legacy compatibility**: If `~/.agents/project-decisions.md` exists, treat it as a lowest-priority read-only fallback on read, but always propose new Stage 4 persistence into `~/.agents/projects/<repo-slug>/project-decisions.md`.

**Project-level customization (reserved, optional)**: `<repo-root>/.agents/review-rules.md` and `<repo-root>/.agents/project-decisions.md` override user-level files (`project > user-project > user-global`). **Never** create or propose creating project-level files by default; only write to `<repo-root>/.agents/...` when the user explicitly requests it or confirms updating an existing file.

Rules for proposing updates at the end of **Stage 4**:
1. **Promotion Gate**: Propose persistence **only** for reusable cross-task learnings (recurring `Critical`/`Important` pitfalls, user-rejected review findings, or project-wide conventions). Skip one-off local fixes.
2. **Opt-In Confirmation**: Never write silently. Append `Suggested Rules to Persist (Optional)` with **1–3** concrete previews targeting the appropriate `~/.agents/...` path (omit if none). Write only after explicit user confirmation. If sandbox permissions block writing to `~/.agents/...`, output the exact ready-to-paste Markdown block or ask whether to write to `<repo-root>/.agents/...` instead.
3. **Merge & Hygiene**: Read the target file first; deduplicate or update matching entries rather than appending duplicates, keeping each entry concise (`<= 2` lines). When a `review-rules.md` exceeds **~30 rules**, suggest pruning stale entries or promoting deterministic checks into linters/SAST.

Canonical schemas:

```markdown
# ~/.agents/projects/<repo-slug>/review-rules.md (or optional <repo-root>/.agents/review-rules.md)
## Path-Scoped Rules
- **[`src/api/**`]** Scope all tenant queries by `tenantId`; never query by primary key alone. *(2026-12-29)*
```

```markdown
# ~/.agents/review-rules.md (global repo-agnostic guardrails only)
- Prefer explicit timeouts on outbound network calls. *(2026-12-29)*
```

```markdown
# ~/.agents/projects/<repo-slug>/project-decisions.md (or optional <repo-root>/.agents/project-decisions.md)
| Detail | Rule & Example | Canonical Constant / Location | Updated |
| :--- | :--- | :--- | :--- |
| Export filename | `{module}_{yyyyMMdd}_{seq}.csv`, e.g., `orders_20261229_01.csv` | `src/constants/export.ts` | 2026-12-29 |
```
