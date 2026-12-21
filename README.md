# dev-workflow-skill

A disciplined, portable AI coding workflow skill that enforces approval gates, clean intent-focused comments, post-test code review with auto-fixing, and **transparent disclosure of implicit business decisions** — without silently hiding minor rules like naming templates, defaults, or fallbacks.

Supports two **mutually exclusive** execution modes via externalized config:
- **`chat`** (default): Lightweight inline workflow inside the conversation.
- **`icm`**: Filesystem-driven **Interpretable Context Methodology (ICM)** workflow with stage contracts (`CONTEXT.md`) and a persistent `implicit-decisions.md` ledger.

## Task Tier Gating

| Tier | Criteria | Behavior |
| :--- | :--- | :--- |
| **T0** | Pure read-only Q&A (zero side effects) | Skip skill completely, answer directly. |
| **T1** | Mechanical / zero-decision edit (typos, whitespace, minor comment wording, verbatim literal replacement; single-file, low-risk) | Edit directly without plan, flowchart, or confirmation; briefly report change. |
| **T2** | Any behavioral change (even 1 line), multi-file edits, config/API/dependency/schema changes, external side effects, or unspecified business details | Run full 4-stage workflow in the active mode (`chat` or `icm`). |

**Fail-Safe**: Never downgrade based on line count alone. When unsure between T1 and T2, always escalate to T2.

## The 4-Stage Workflow

1. **Confirm Before Execution** — Design plan, Mermaid flowchart, planned `Implicit Decisions` table, and open questions on real business boundaries. Hard gate waiting for user confirmation.
2. **Coding & Commenting Standards** — Comments explaining *why* and invariants; business templates, defaults, formats, and thresholds extracted as named constants.
3. **Test & Post-Test Code Review** — Verify tests pass, review changed code across 5 dimensions (correctness, error handling, security, readability/constants, scope discipline), auto-fix issues, and re-verify.
4. **Delivery & Implicit Decisions Ledger** — Report verification results and final `Implicit Decisions` table (`Detail | Rule & Example | Location`), or explicitly state `None`.

## Installation (Standard Skills CLI)

Replace `<owner>` with the GitHub username hosting this repository:

```bash
npx skills add <owner>/dev-workflow-skill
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

For any coding, implementation, refactoring, or file-modification task (skip for pure read-only Q&A), first read and strictly follow the `dev-workflow` skill (`~/.agents/skills/dev-workflow/SKILL.md`). For any non-mechanical change (T2), never edit files or execute mutating actions before presenting the design plan and flowchart and getting user confirmation.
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

> **Tip**: Even with `mode: icm`, T0 and T1 tasks remain lightweight and never create ICM directories.

## Repository Structure

```text
dev-workflow-skill/
├── README.md
├── CHANGELOG.md
├── LICENSE
└── skills/
    └── dev-workflow/
        ├── SKILL.md
        ├── config.example.yaml
        └── references/
            └── mode-icm.md
```

## License

[MIT](./LICENSE)
