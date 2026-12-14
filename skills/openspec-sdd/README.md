---
tags:
  - openspec
  - spec-driven-development
  - ci-cd
  - composable
based-on:
  - https://github.com/Fission-AI/OpenSpec
  - https://github.com/github/spec-kit
  - https://github.com/hoshiori-dev/harness.md
  - https://github.com/hoshiori-dev/pro-designer
  - https://github.com/ryan-minato/skills
  - https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing
  - https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing
---

# OpenSpec Spec-Driven Development

A composable harness design for repositories using OpenSpec to keep long-lived behavioral contracts in `openspec/specs/`,
match specs to real codebase modules,
and block unarchived changes in CI without keeping PR builds red during review.

## How this setup works with OpenSpec

OpenSpec runs `propose`, `apply`, and `archive` as separate actions while keeping living specs (`openspec/specs/`) apart from active change folders (`openspec/changes/<id>/`).
Locking every document equally breaks that workflow, while letting CI bots push archive commits to `main` requires CI write tokens.
This setup preserves OpenSpec's flexibility where it helps and adds guardrails where team repos tend to break.

Before writing a spec, your agent inspects your project modules and shows you a proposed `openspec/specs/` tree to adjust and confirm.
It then records that layout in your project's knowledge files so nobody hunts for specs later.
Untouched legacy modules are never backfilled,
and repository governance stays out of `openspec/specs/` by default.

Each artifact follows its own edit rule.
Delta specs (`specs/`) hold minimal observable requirements and need human sign-off before the contract changes.
`design.md` captures high-level trade-offs rather than step-by-step code edits:
by default, an agent updates `design.md` when a better approach turns up and reports why,
or asks first in high-risk repos.
As for `tasks.md`, the agent splits, reorders, or rewrites its checklist freely as coding moves along.

Changes archive on the feature branch once code review finishes
(or in the final implementation PR when using split spec-first PRs),
so CI never pushes archive commits directly to `main`.
On GitHub, a read-only `archive-verdict` job checks out the base branch and inspects the PR commits without running PR code.
A second check job sets its reported name from that verdict: it reports passing as `checks / awaiting-archive` while a change stays open, keeping CI green during review,
and switches to `checks / spec-archived`—the check name required by branch protection—once archiving finishes.
On GitLab in combined mode, a manual `.post` job puts unarchived merge requests into a blocked pipeline state under **Pipelines must succeed**.

Require both strict validation and the archive check before merging.
That read-only archive check forms the **Baseline** tier and uses zero write tokens.
Public or multi-approver repos can add optional **Tier 2** automation on the default branch to record maintainer `spec:approved` sign-off in a workflow comment and sync `spec:*` labels.
Because the approval hash ignores `tasks.md` and `design.md` by default,
routine task edits or design updates will not invalidate a `spec` sign-off.
The archived label confirms that the delta matches the approved change.
A maintainer checks the resulting living specs before merging.

Code formatting, linting, container sandboxing, secret scanning,
commit conventions, and general code review stay outside this entry so it composes with your repository's existing harness.

## Repository footprint and decisions

For either a new OpenSpec setup or an existing `openspec/` repo,
pointing your agent at [SKILL.md](SKILL.md) sets up or updates three parts:
a workflow guide at `.agents/knowledge/spec-workflow.md` (plus an optional project skill),
GitHub Actions or GitLab CI workflow files,
and an archive/gate script adapted from [assets/spec_changes.py](assets/spec_changes.py),
which runs on Python 3.10+ directly or serves as a spec to port to your repository's scripting language.

Your agent inspects your host config, `openspec/` directory, and project risk signals first,
then proposes defaults for six decisions before editing files:

1. **Spec directory map:** which `openspec/specs/` tree matches your modules, and whether to record it in `.agents/knowledge/spec-workflow.md`, a project skill, or both.
2. **Governance boundary:** whether harness docs, CI files, linting, and repo scripts stay outside `openspec/specs/` (default, using `skip_specs: true` only for spec-less major refactors).
3. **Design edit policy:** whether agents update `design.md` when a better approach turns up and report afterward (default for normal risk), or ask for prior human approval alongside `spec`.
4. **PR shape:** single `combined` PRs from proposal through archive (default), or `split` PRs where spec-only PRs with zero completed tasks merge first.
5. **CI tier:** the Baseline read-only archive gate (default), or opt-in Tier 2 label and approval-comment tracking.
6. **Archiving workflow:** whether the implementer or only a maintainer runs the branch archive step after review, and whether to run `spec_changes.py` in Python or port it.

## References and starter assets

- [SKILL.md](SKILL.md): full `HARNESS.md` design and agent decision flow.
- [references/openspec-model-and-design.md](references/openspec-model-and-design.md): OpenSpec model comparison, edit rules per artifact, and spec layout guide.
- [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md): Baseline vs. Tier 2 CI design, GitHub/GitLab setup, and `spec_changes.py` contract.
- [assets/spec_changes.py](assets/spec_changes.py): standalone Python 3.10+ helper for `status`, `check`, `archive`, and Tier 2 planning.
- [assets/github/spec-checks.yml](assets/github/spec-checks.yml), [assets/github/spec-labels.yml](assets/github/spec-labels.yml), [assets/github/labels-spec.json](assets/github/labels-spec.json): GitHub Actions validation, archive gate, and Tier 2 label templates.
- [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml), [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json): GitLab CI pipeline fragment and label definitions.
