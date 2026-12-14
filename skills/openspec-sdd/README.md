---
tags:
  - openspec
  - spec-driven-development
  - ci-cd
  - composable
based-on:
  - https://github.com/hoshiori-dev/harness.md
  - https://github.com/hoshiori-dev/pro-designer
  - https://github.com/ryan-minato/skills
  - https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing
  - https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing
---

# OpenSpec Spec-Driven Development

A composable harness design for repositories that use OpenSpec to write
and approve specifications before writing code,
keep living specs accurate across releases,
and enforce two-gate checks in CI.

## Why OpenSpec needs harness guardrails

Installing the OpenSpec CLI and generating its default skills won't protect
a repository by themselves.
By default, `openspec archive` only warns when tasks in `tasks.md` remain
unchecked.
Naive CI setups add two more headaches:
blocking checks fail for days while a pull or merge request waits for
implementation review,
and label-writing workflows run on untrusted fork code with writable tokens.

This design closes those gaps inside a single pull or merge request:

1. **Draft for Gate 1:**
   Your first push opens a draft carrying `proposal.md`, delta `specs/`,
   and optional `design.md`—no `tasks.md` or implementation code yet.
   Once a maintainer closes Gate 1 (in conversation or by adding `spec:approved`),
   you write `tasks.md`, build the change, verify every scenario, and mark the
   request ready while the change stays unarchived.
2. **Hold merge without red builds:**
   While implementation review runs, CI stays green and holds back the
   required merge check (`checks / spec-archived` on GitHub, or a blocked
   manual `spec:archive` job on GitLab).
   Once Gate 2 review closes, the implementer archives locally with the
   guarded `spec_changes` script, commits the frozen record, and unblocks merge.
   Pushes to the default branch still fail if any active change remains unarchived.
3. **Keep fork code away from write tokens:**
   Read-only validation runs on PR or MR runners.
   Workflows that write `spec:*` labels only ever run code from the default
   branch (`pull_request_target` on GitHub, or scheduled default-branch runs
   on GitLab) and never check out or execute fork code.

## Scope and boundaries

This entry governs only the OpenSpec workflow, artifact roles, pinned CLI
hygiene, and CI/CD gates,
so you can pair it with your project's own harness or other entries in this hub.
Formatting, linters, container sandboxes, secret scanning, branching models,
commit syntax, and general code review stay with your repository.

## Choices to settle with your agent

Give your coding agent the URL or path of [SKILL.md](SKILL.md)—you don't need
to copy the entry into your repository.
Before it scaffolds `openspec/`, `.agents/knowledge/spec-workflow.md`, the
`spec_changes` helper script, and your CI config, agree on five points:

1. **Conversational (Tier A) vs. hash-bound recorded approval (Tier B).**
   Solo maintainers and small trusted teams can approve Gate 1 in PR comments
   or agent sessions.
   Multi-approver teams or unattended agents should pick Tier B: a maintainer
   adds `spec:approved`, CI hashes the spec package (excluding `tasks.md`),
   and any later spec edit automatically drops the label back to `spec:pending`.
   *(On GitHub this reacts immediately; on GitLab, scheduled default-branch
   runs introduce a short cron delay.)*
2. **Thin `openspec/config.yaml` vs. custom schema.**
   Start with short per-artifact `rules:` in `openspec/config.yaml`,
   and only move to a custom schema under `openspec/schemas/` if repeated
   catalog entries (such as plugins or skills) need rigid templates that
   outgrow `config.yaml`.
3. **Who archives.**
   The implementer runs the local archive script on the branch after Gate 2
   by default; restrict archiving to a maintainer if contributors shouldn't
   edit `openspec/specs/` directly.
4. **Capability domains vs. 1-to-1 component pairing.**
   Apps and services usually group specs by capability.
   Component catalogs (like plugin or skill repos) can require a 1-to-1 match
   in CI so a PR that adds or deletes a component can't merge unless its spec
   updates in the same change.
5. **Major internal changes.**
   Skip OpenSpec for routine CI, script, and doc edits,
   or allow `skip_specs: true` change records in `.openspec.yaml` (proposal,
   design, and tasks without delta specs) when a big internal refactor needs
   recorded architectural tradeoffs.

## Starter CI/CD templates

The YAML and JSON files under `assets/` are starter templates to copy into
your repo and adapt by replacing their placeholders.
Because repositories use different scripting languages, `spec_changes` isn't
bundled here; your agent writes it in Node, Python, or Deno from the contract
in [Automated CI/CD and Guardrail Architecture](references/ci-cd-automation.md),
which also lists every placeholder.

- **GitHub read-only checks (Tiers A and B):**
  [spec-checks.yml](assets/github/spec-checks.yml)
- **GitHub Tier B labels and definitions:**
  [spec-labels.yml](assets/github/spec-labels.yml),
  [labels-spec.json](assets/github/labels-spec.json)
- **GitLab CI and label definitions (Tiers A and B):**
  [spec-ci.yml](assets/gitlab/spec-ci.yml),
  [labels-spec.json](assets/gitlab/labels-spec.json)

## Reference files

Read these alongside [SKILL.md](SKILL.md) while building the setup:

- [Lifecycle, Schema, and Artifact Design](references/lifecycle-and-artifacts.md):
  domain layout, artifact boundaries, custom schemas vs. `openspec/config.yaml`,
  the two-gate loop, and spec authoring rules.
- [Automated CI/CD and Guardrail Architecture](references/ci-cd-automation.md):
  approval tiers, in-job path filtering, base-checkout archive checks on GitHub
  and blocked manual gates on GitLab, fork-safe label automation, the
  `spec_changes` contract, and placeholder docs.
