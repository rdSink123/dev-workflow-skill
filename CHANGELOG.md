# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-29

### Added
- **Hard Invariants & Conflict Arbitration** in `SKILL.md`: 5 non-negotiable invariants (Stage 1 gate, frozen approved decisions, no silent drop of high-impact unverified risks, 2-round auto-fix cap, opt-in persistence) that external rule/config files cannot weaken.
- **Post-Approval Decision Gate**: Stage 1 approved implicit decisions form a frozen baseline; minor non-semantic additions must be tagged `post-approval-minor`, while semantic/contract-impacting additions or changes to approved entries stop execution and return to Stage 1 for re-approval (tracked with an `Approval` column and `reapproval-pending` status in ICM).
- On-demand `skills/dev-workflow/references/review-rules.md` loaded at **Stage 3**: deterministic tools first, generated-file/lockfile/`.icm/` exclusion, **T3** logical bundling, extended zero-dependency 1-hop caller/contract search (interfaces/DI tokens, routes, events/topics, config keys, barrel re-exports) with **coverage & blind-spot disclosure** (`Exact (LSP/Graph)` vs. `Best-Effort Static (grep 1-hop)` and `Unverified Consumers`), default backward-compatibility for external contracts, test-gap check, optional clean-context reviewer subagent, Reflection Pass, and **`Severity × Evidence`** filtering (`Verified` / `Plausible` / `Speculative`) — surfacing `Critical + Plausible` risks under **`Needs Human Verification`** (capped at 3) instead of silently dropping them, with safe auto-fix of `Verified` in-scope issues capped at 2 rounds.
- Opt-in rule persistence loop defaulting to **repo-scoped** user-level storage (`~/.agents/projects/<repo-slug>/project-decisions.md` and `review-rules.md`) to prevent cross-repo pollution, **global** `~/.agents/review-rules.md` for repo-agnostic guardrails only, legacy read-only fallback for `~/.agents/project-decisions.md`, and **project-level** `<repo-root>/.agents/...` reserved as optional overrides (`project > user-project > user-global > built-in`). Includes promotion gate, explicit user confirmation, deduplicated merge, and `~30`-rule hygiene check.
- **ICM Git Hygiene & Lifecycle**: bootstrap check recommending `<icm_root>/` exclusion in `.git/info/exclude` (edited only after confirmation; also documented in `config.example.yaml`), same-day workspace collision suffixes (`-02`, `-03`), `pending-approval` Stage 1 ledger drafts (promoted to `approved-in-design` in Stage 2), `Isolation: same-session` fallback note when subagents are unavailable, cross-session Resume & `_archive/` archival, `Layer 2` labeling, and extended status enum (`design-pending` | `reapproval-pending` | `approved` | `implemented` | `reviewed` | `blocked` | `abandoned` | `archived`).
- Native Plan Mode interop in Stage 1, no-test fallback verification (`build → typecheck → lint → syntax → smoke`) with `Verification Gap` disclosure, `Test Gap` surfacing in Stage 4, and sandbox write-blocked fallback for Stage 4 opt-in rule persistence.
- Zero-dependency Node.js (`>= 18`) helper scripts and template SSOT inside `skills/dev-workflow/`: `assets/icm/*.tmpl`, `scripts/lib/constants.mjs`, `scripts/lib/config.mjs`, `scripts/resolve-context.mjs`, and `scripts/icm.mjs` (`new` / `approve` / `status` / `archive` / `check`) with manual Markdown fallback.
- Root zero-dependency `package.json`, static spec validator (`tests/validate-skill.mjs`), cross-platform `node --test` suite (`tests/scripts.test.mjs`), and GitHub Actions CI (`.github/workflows/ci.yml`, Ubuntu + Windows, Node 20 & 22).

### Changed
- Upgraded task tier gating from 3 tiers (`T0 / T1 / T2`) to 4 tiers (`T0 / T1 / T2 / T3`) and separated `Tier` from `Mode` cleanly (`mode` resolution applies to **T3** only under passive config; **T2** stays inline in `chat`; **T3** under `mode: chat` never creates `.icm/`).
- Established strict **SSOT + Delta-Only** ownership across docs: `SKILL.md` owns Hard Invariants, T0–T3 gating, external config/rule hierarchy (`<repo-slug>`), and Stages 1/2/4 (with Stage 3 reduced to a thin trigger); `references/review-rules.md` exclusively owns Stage 3 review and Stage 4 persistence; `references/mode-icm.md` is delta-only for ICM layout, Git hygiene, stage contracts, status machine, and task-root ledger; `README.md` is a concise human entry and installation guide linking to those authoritative files.
- Eliminated ICM `_config/` rule duplication (replaced copied rule files with a single optional `_config/project-overrides.md`) to prevent drift against skill updates, and lifted `implicit-decisions.md` to task root `workspaces/<YYYYMMDD>-<kebab-slug>/implicit-decisions.md`.
- Extended the **Fail-Safe Rule** (`T1 → T2`, `T2 → T3`) and **Mid-Flight Escalation** (also triggers on post-approval semantic decisions or conflicts with approved Stage 1 decisions).
- Added **T3** Stage 1 diagram readability rules: file-change matrix table (`Module / File | Change Summary | Edge Cases / Rollback`), `<= 12`-node delta-focused overview using the best-fit Mermaid diagram type, optional `1–2` focused sub-diagrams (`<= 10` nodes each), and short quoted node labels.
- Added negative trigger boundaries to `SKILL.md` frontmatter `description`, removed the hardcoded `~/.agents/skills/dev-workflow/SKILL.md` path from `README.md`, and documented same-name repo override guidance via `<repo-root>/.agents/...`.

### Security
- Added `icm_root` path-safety guard requiring a relative path strictly inside `<repo-root>` (rejects absolute paths, drive prefixes, `..` traversal, escaping symlinks, and `.git`, warning and falling back to `.icm`).
- Clarified Hard Invariant #1's pre-approval write boundary (`<icm_root>/` stage artifacts only in `icm` mode), required confirmation before editing `.git/info/exclude`, and barred external rule/config files from authorizing arbitrary commands or secret exfiltration.

## [1.0.0] - 2026-12-21

### Added
- Initial release of the `dev-workflow` skill compatible with the Standard Skills CLI (`npx skills add`).
- Objective **T0 / T1 / T2** task tier classification with fail-safe escalation rules.
- 4-stage coding workflow:
  1. Confirm before execution (design plan, Mermaid flowchart, open questions, and planned implicit decisions table).
  2. Coding and commenting standards (intent-focused comments and named constants over magic literals).
  3. Post-test code review across 5 dimensions with automatic fixing and re-verification.
  4. Final delivery summary with a mandatory **Implicit Decisions** ledger.
- Mutually exclusive execution modes configurable via externalized YAML:
  - `chat` (default): lightweight inline workflow in the conversation.
  - `icm`: Interpretable Context Methodology filesystem-driven stages with a persistent `implicit-decisions.md` ledger.
- Externalized user configuration (`~/.agents/dev-workflow.yaml` and `<repo-root>/.agents/dev-workflow.yaml`) plus `config.example.yaml` so skill updates never overwrite personal settings.
