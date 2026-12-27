---
tags:
  - spec-driven-development
  - lightweight-spec
  - ci-cd
  - composable
---

# Lightweight Spec-Driven Development

When a codebase doesn't run `openspec` or `specify`, coding agents tend toward one of two extremes:
either they skip written alignment and drift off target across multiple files,
or teams drop heavy spec templates on one-line bugfixes until everyone routes around the process.

This entry keeps lightweight specs short-lived and deletes them before merge.
It splits pre-code alignment into two paths with no CLI dependencies:

1. **Plan Mode** covers single-file, one-task edits that change no observable contract, committing zero spec files to git.
2. **Per-change `SPEC.md` (with optional `PLAN.md`)** lives temporarily under `{{CHANGES_DIR}}/<slug>/` (default `changes/<slug>/`) for multi-file features, schema or API shifts, irreversible operations, and multi-session handoffs.

Each `SPEC.md` pairs observable `Scenario:` outcomes with four boundary answers (`Non-goals`, `Done when`, `Deliverable`, and `Pre-authorised irreversible actions`),
giving agents clear stopping criteria before anyone touches code.
Edit rules follow who owns each layer: `SPEC.md`'s behavioral contract stays locked unless the human agrees to change it.
For `PLAN.md` (or standalone `SPEC.md ## Approach`), agents update reversible implementation details and confirm first before shifting architecture, schemas, or security boundaries.
Agents manage task checkboxes in `PLAN.md` on their own.

Instead of leaving stale spec folders behind after release, the default `combined` workflow freezes each change inside its implementing pull or merge request
(while optional `split` mode merges `SPEC.md` first and freezes it in the follow-up PR).
Before marking the PR ready, the contributor folds any durable behavior notes into existing docs—or a chosen living-docs folder under `spec-anchored`—and removes `changes/<slug>/`.
Unlike heavier SDD harnesses, `lightweight-spec-sdd` needs no write-token label bots.
Its stdlib Python checker (`spec_freeze_check.py`) runs in read-only CI jobs:
on GitHub it keeps `checks / awaiting-freeze` green until ready while withholding the required `checks / spec-frozen` gate;
on GitLab it runs `spec:freeze` fail-closed in `.post`.
Both paths block stray root spec files, unreplaced tokens, unresolved clarification markers, and symlinks or gitlinks.

Point your coding agent at [SKILL.md](SKILL.md) to walk through your repository defaults first.
General formatting, sandboxing, commits, and code review stay with your project.

- [references/carrier-and-freeze-model.md](references/carrier-and-freeze-model.md): carrier split, mutability gradient, freeze disposition, and signals for graduating to OpenSpec or Spec Kit.
- [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md): read-only CI architecture, `spec_freeze_check.py` exit codes, placeholder list, and rollout steps.
- Starter assets: [assets/SPEC.md](assets/SPEC.md), [assets/PLAN.md](assets/PLAN.md), [assets/spec_freeze_check.py](assets/spec_freeze_check.py), [assets/github/spec-freeze-check.yml](assets/github/spec-freeze-check.yml), and [assets/gitlab/spec-freeze-ci.yml](assets/gitlab/spec-freeze-ci.yml).
