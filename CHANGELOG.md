# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
