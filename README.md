# dev-workflow-skill

A disciplined, portable AI coding workflow skill that enforces approval gates, clean intent-focused comments, post-test code review with auto-fixing, and **transparent disclosure of implicit business decisions** — without silently hiding minor rules like naming templates, defaults, or fallbacks.

Supports two **mutually exclusive** execution modes via externalized config:
- **`chat`** (default): Lightweight inline workflow inside the conversation.
- **`icm`**: Filesystem-driven **Interpretable Context Methodology (ICM)** workflow with stage contracts (`CONTEXT.md`) and a persistent `implicit-decisions.md` ledger.

## Task Tier Gating

| Tier | Scope | Behavior |
| :--- | :--- | :--- |
| **T0** | Pure read-only Q&A | Skip workflow; answer directly. |
| **T1** | Mechanical, zero-decision edit | Edit directly and verify syntax/formatting. |
| **T2** | Focused, local change | Streamlined 4-stage workflow inline in `chat`. |
| **T3** | Full or complex task | Full 4-stage workflow in `chat` or `icm`. |

See [`SKILL.md`](./skills/dev-workflow/SKILL.md) Section 1 for objective classification, Fail-Safe, and Mid-Flight Escalation rules.

## The 4-Stage Workflow

Protected by **5 Hard Invariants** defined in [`SKILL.md`](./skills/dev-workflow/SKILL.md):

1. **Confirm** — Design plan, Mermaid diagram(s), planned `Implicit Decisions` baseline, and open questions before editing.
2. **Implement** — Intent-focused comments, named constants, and the Post-Approval Decision Gate.
3. **Test & Review** — Deterministic checks, extended caller/contract review, `Severity × Evidence` filtering, and bounded auto-fix.
4. **Deliver** — Verification results, blind-spot/risk notes, final `Implicit Decisions` table, and optional opt-in persistence.

## Authoritative References

- [`skills/dev-workflow/SKILL.md`](./skills/dev-workflow/SKILL.md) — Hard Invariants, T0–T3 gating, external config/rule hierarchy (`<repo-slug>`), and Stages 1, 2, and 4.
- [`skills/dev-workflow/references/review-rules.md`](./skills/dev-workflow/references/review-rules.md) — Stage 3 review mechanics, `Severity × Evidence` matrix, and Stage 4 rule persistence protocol.
- [`skills/dev-workflow/references/mode-icm.md`](./skills/dev-workflow/references/mode-icm.md) — ICM directory layout, Git hygiene, stage contracts, status machine, and task-root ledger schema.

## Installation (Standard Skills CLI)

```bash
npx skills add rdSink123/dev-workflow-skill
```

### Checking & Updating

```bash
npx skills check
npx skills update
```

Watch **Releases** on GitHub (`Watch → Custom → Releases`) to get notified when new semantic versions are published (tracked in [CHANGELOG.md](./CHANGELOG.md)).

## Global Rule Snippet (2 Lines)

Add this thin trigger rule to your AI tool's global rules file so the skill runs reliably across every coding task without bloating your context window:

```markdown
# Global Rules

For any coding, implementation, refactoring, or file-modification task (skip for pure read-only Q&A), first activate and strictly follow the `dev-workflow` skill. For any non-mechanical change (T2/T3), never edit project/source files or execute mutating actions before presenting the design plan and flowchart and getting user confirmation.
```

Common global rule file locations:
- **Antigravity**: `~/.gemini/GEMINI.md`
- **Claude Code**: `~/.claude/CLAUDE.md`
- **Codex**: `~/.codex/AGENTS.md`
- **Per-repository**: `<repo-root>/AGENTS.md`

## Configuration (Externalized — Safe Across Updates)

Personal configuration is stored **outside** the skill folder so `npx skills update` or `git pull` never overwrites it. Copy [`skills/dev-workflow/config.example.yaml`](./skills/dev-workflow/config.example.yaml) to:

- **Global personal config**: `~/.agents/dev-workflow.yaml`
- **Project-level override**: `<repo-root>/.agents/dev-workflow.yaml`

```yaml
mode: chat        # "chat" (default) | "icm"
icm_root: ".icm"  # Used only when mode is "icm"
```

**Resolution priority**: `Explicit prompt instruction > Project config > Global config > chat`

> **Tip**: Even with `mode: icm` configured, T0, T1, and T2 tasks never create `.icm/` directories from passive config (only T3 tasks with `mode: icm`, or an explicit prompt override such as `"use icm mode"`, activate ICM). T3 tasks under `mode: chat` also never create `.icm/` directories.

Optional persistent review rules and project decisions live under `~/.agents/` (with optional `<repo-root>/.agents/` overrides, never overwritten by skill updates). See [`SKILL.md`](./skills/dev-workflow/SKILL.md) Section 2 for path hierarchy and merge priority, and [`review-rules.md`](./skills/dev-workflow/references/review-rules.md) Section 6 for the opt-in persistence protocol.

## Repository Structure

```text
dev-workflow-skill/
├── .github/workflows/
│   └── ci.yml
├── package.json
├── README.md
├── CHANGELOG.md
├── LICENSE
├── tests/
│   ├── validate-skill.mjs
│   └── scripts.test.mjs
└── skills/
    └── dev-workflow/
        ├── SKILL.md
        ├── config.example.yaml
        ├── assets/icm/
        │   └── *.tmpl
        ├── scripts/
        │   ├── lib/
        │   │   ├── constants.mjs
        │   │   └── config.mjs
        │   ├── resolve-context.mjs
        │   └── icm.mjs
        └── references/
            ├── mode-icm.md
            └── review-rules.md
```

## Local Validation

Zero external dependencies (requires Node.js `>= 18`):

```bash
npm test            # Run static validation + script unit tests
npm run validate    # Check frontmatter, line budgets, links, YAML, enums, and version sync
npm run test:scripts
```

## License

[MIT](./LICENSE)
