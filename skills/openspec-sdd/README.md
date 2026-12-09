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
and approve specifications before code,
keep living specs accurate across releases,
and enforce two-gate pull-request automation in CI.

## Why OpenSpec needs harness guardrails

Installing the OpenSpec CLI and generating its default skills does not
protect a repository on its own.
Default `openspec archive` commands merely warn when tasks remain unfinished,
and naive CI setups either turn pull requests red while a change awaits
implementation review or expose write tokens to code from a fork.

This design closes those gaps without slowing down routine engineering work:

- **Two gates in one pull or merge request:**
  maintainers approve the proposal, delta specs, and optional design before any
  `tasks.md` or code exists,
  then review the finished work before the implementer creates the archive
  commit.
- **Withheld archive checks instead of standing red builds:**
  while a change awaits review, CI stays green and withholds the required
  merge check (`checks / spec-archived` on GitHub or a blocked manual
  `spec:archive` job on GitLab);
  pushes to the default branch still fail if any unarchived change remains.
- **Fork-safe automation:**
  read-only validation runs on pull requests,
  whereas any workflow that writes `spec:*` labels runs only from the default
  branch and never checks out or executes pull- or merge-request code.

## Scope and boundaries

This entry covers only the OpenSpec SDD layer and its CI/CD automation,
so you can pair it with your project's own harness or other hub entries.
It governs the boundary between shipped product specs (`openspec/specs/`)
and spec-less repository machinery;
artifact role rules across proposals, delta specs, designs, and tasks;
pinned CLI and generated-skill alignment;
two-gate review and guarded local archiving;
and CI checks for strict validation, withheld archive gates, and approval state.
Formatting, lint stacks, container sandboxes, secret scanning, branching models,
commit syntax, and general code review stay outside this entry.

## Choices to settle before scaffolding

Before adapting [SKILL.md](SKILL.md) for your repository,
settle five policy decisions with your coding agent:

1. **Conversational vs. hash-bound recorded approval:**
   choose conversational approval in PRs or sessions for solo maintainers and
   small trusted teams;
   choose recorded `spec:approved` label automation when multiple approvers or
   unattended agents require CI to invalidate approval automatically on spec
   edits.
2. **Thin `openspec/config.yaml` vs. custom schema:**
   start with short per-artifact `rules:` in `openspec/config.yaml`,
   and promote to a custom schema under `openspec/schemas/` only once repeated
   components share rigid scenario skeletons that outgrow config prose.
3. **Who archives after review finishes:**
   let the implementer run the guarded local archive script on the branch
   (default),
   or restrict archiving to a maintainer when contributors should not touch
   living specs directly.
4. **Capability domains vs. 1-to-1 component pairing:**
   use capability domains for apps and libraries,
   or enforce 1-to-1 pairing between shipped components and living spec
   directories in CI so an added or deleted component cannot merge without
   updating its spec.
5. **Major internal changes:**
   skip OpenSpec records for all internal CI, script, and doc work,
   or allow `skip_specs: true` records (proposal, design, and tasks without
   delta specs) when a large internal refactor needs recorded trade-offs.

For CI wiring, [Automated CI/CD and Guardrail Architecture](references/ci-cd-automation.md)
maps these checks to both GitHub Actions and GitLab CI,
so follow the section that matches your repository host.

## Reference files

- [Lifecycle, Schema, and Artifact Design](references/lifecycle-and-artifacts.md):
  domain layout choices, role separation across `proposal`, `specs`, `design`,
  and `tasks`, custom schemas vs. `openspec/config.yaml`, the two-gate
  specify-to-freeze workflow, and agent authoring discipline.
- [Automated CI/CD and Guardrail Architecture](references/ci-cd-automation.md):
  approval tier tradeoffs, in-job path filtering, base-checkout archive checks
  that resist tampering on GitHub and GitLab, fork-safe `spec:*` label
  automation, and the guarded local `spec_changes` script contract.
