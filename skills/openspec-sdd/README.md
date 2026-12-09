---
tags:
  - openspec
  - spec-driven-development
  - ci-cd
  - composable
based-on:
  - https://github.com/hoshiori-dev/harness.md
  - https://github.com/hoshiori-dev/pro-designer
  - https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing
  - https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing
---

# OpenSpec Spec-Driven Development

A composable harness design for repositories using OpenSpec to specify behaviour
before coding, enforce two human gates in pull or merge requests, and automate
validation, archive checks, and approval tracking in CI.

## Why OpenSpec needs harness guardrails

Installing the OpenSpec CLI and generating default slash-command skills does not
protect a repository on its own. Default `openspec archive` commands only warn
when tasks remain unfinished, generated workflow skills lack internal markers and
leak into public skill installers, and naive CI checks either turn pull requests
red while waiting for review or expose write tokens to fork code.

This design turns OpenSpec into a closed loop from proposal to frozen living
spec:

- **Boundary:** product behaviour lives in `openspec/specs/`, while internal
  harness scripts, CI, and docs stay spec-less (or use `skip_specs: true`
  when a recorded design is useful).
- **Two gates in one request:** humans review the proposal, delta specs, and
  design before any `tasks.md` or code exists, then review the working result
  before the implementer freezes the archive commit.
- **No standing CI failure:** an unarchived change withholds the required
  archive check cleanly instead of blocking with a red build, while the default
  branch rejects any active unarchived change.
- **Fork-safe automation:** read-only validation runs on pull requests, whereas
  any workflow writing `spec:*` labels runs solely from the default branch and
  never checks out or executes request code.

## Scope and boundaries

This entry covers only OpenSpec SDD and its CI/CD automation, so you can combine
it with your project's own harness or other hub entries:

- **Included:** `spec-anchored` domain layout, strict artifact role
  separation, `openspec/config.yaml` versus custom schemas, pinned CLI and
  generated-skill isolation, agentic authoring rules for specs and contracts,
  the two-gate specify-to-freeze loop, withheld archive gates for GitHub and
  GitLab, conversational vs. hash-bound recorded approval, and a guardrailed
  local archive script.
- **Left open:** formatting and lint stacks, container sandboxes, secret
  scanning, branching models, commit conventions, and general code review rules.

## Choices to settle before scaffolding

Before adapting [SKILL.md](SKILL.md) into your repository, decide six things with
your coding agent:

1. **Approval mode:** lightweight conversational approval in pull requests and
   sessions, or hash-bound `spec:approved` label automation for teams and
   unattended agents?
2. **Artifact rules:** keep concise `rules:` inside `openspec/config.yaml`, or
   promote strict domain skeletons into a custom schema under
   `openspec/schemas/`?
3. **Hosting platform:** map CI gates to GitHub Actions (`checks / spec-archived`
   and `pull_request_target`) or GitLab CI (blocking manual `spec:archive` job
   and scheduled `spec:labels`)?
4. **Archive executor:** let the implementer run the guardrailed archive command
   after review closes (default), or restrict archiving to a maintainer?
5. **Domain pairing:** enforce 1-to-1 correspondence between shipped components
   and living spec directories in CI, or organize domains by capability alone?
6. **Spec-less changes:** send all internal CI, script, and doc edits straight to
   review without an OpenSpec record, or require `skip_specs: true` records for
   larger internal changes?

## Reference files

- [Lifecycle, Schema, and Artifact Design](references/lifecycle-and-artifacts.md):
  domain layout, `proposal` / `specs` / `design` / `tasks` contracts, custom
  schemas vs. `config.yaml`, the two-gate workflow, and agentic authoring rules.
- [Automated CI/CD and Guardrail Architecture](references/ci-cd-automation.md):
  tier comparison, inside-job path filtering, base-checkout tamper-resistant
  withheld archive checks for GitHub and GitLab, fork-safe `spec:*` label
  automation, and the guardrailed local `spec_changes` contract.
