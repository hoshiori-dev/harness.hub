---
tags:
  - spec-driven-development
  - spec-kit
  - ci-cd
  - composable
---

# Spec Kit Spec-Driven Development

GitHub Spec Kit reverses the usual relationship between docs and code:
specifications, constitution gates, and technical blueprints lead the work, and coding agents execute against them.
Out of the box, Spec Kit runs on LLM commands alone.
That leaves gaps once teams maintain a codebase long-term, hand implementation across sessions, or review external pull requests.

`spec-kit-sdd` closes those gaps without fighting Spec Kit's model.
Instead of duplicating architecture rules from your knowledge base into `.specify/memory/constitution.md`,
`constitution.md` defaults to a short situational index routing agents to matching knowledge files before compliance checks.
Early repos without a knowledge base can still keep Spec Kit's native full constitution.

Authority boundaries follow clear ownership across layers.
Behavioral specs (`spec.md`) and engineering blueprints (`plan.md`, `data-model.md`, `contracts/`) stay under human pre-confirmation by default,
while `tasks.md` remains flexible so agents can tick, split, and reorder steps without deleting tracked stories or convergence work.
Your agent confirms both the blueprint rule and the task rule with your team before setup.

Once `/speckit.converge` closes implementation drift, the default workflow folds long-lived rules back into project knowledge and deletes `specs/<feature>/` cleanly in the PR alongside `--timestamp` folder names.
Teams wanting Spec Kit's native snapshot history can switch to `--lifecycle keep`.
To enforce readiness in CI, [assets/spec_kit_features.py](assets/spec_kit_features.py) powers read-only checks
(`checks / spec-ready` withheld under `checks / spec-in-progress` on GitHub, and fail-closed `.post` `spec:ready` on GitLab),
plus an optional Tier 2 approval lock (`spec:pending` / `spec:approved`) over `spec.md`, `plan.md`, `data-model.md`, and `contracts/`.

General formatting, sandboxing, commits, and routine review stay with your project.
Start by reviewing [SKILL.md](SKILL.md) with your agent and confirming the open choices,
then adapt the references and starter assets below:

- [references/spec-kit-model-and-design.md](references/spec-kit-model-and-design.md): constitution routing, four-layer authority matrix, quality-gate rigor, and `cleanup` vs. `keep` tradeoffs.
- [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md): Baseline read-only gates, Tier 2 approval locking, GitLab target-branch verification, and placeholder reference.
- Starter assets: [assets/spec_kit_features.py](assets/spec_kit_features.py),
  [assets/github/spec-checks.yml](assets/github/spec-checks.yml),
  [assets/github/spec-labels.yml](assets/github/spec-labels.yml),
  [assets/github/labels-spec.json](assets/github/labels-spec.json),
  [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml),
  and [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json).
