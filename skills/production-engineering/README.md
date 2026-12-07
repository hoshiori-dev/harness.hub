---
tags:
  - production
  - team
  - long-lived
  - github
  - gitlab
  - spec-driven
  - full-harness
---

# Production Engineering

A full-weight harness for long-lived production codebases maintained by a team,
where a bad change can affect users, corrupt data, or cost money.

## When this fits

Pick this design when several engineers (and coding agents working between task reviews
or partly unattended) share one repository over years on GitHub or GitLab,
and mistakes must be stopped by automated gates before reaching the default branch.

## How it works

All seven harness layers are filled in and backed by deterministic checks:

- **Isolated execution:** agents run in containers with scoped repository tokens
  and without production or release credentials.
- **Short entrypoint, routed knowledge:** a concise `AGENTS.md` routes agents
  to on-demand knowledge files and project skills rather than loading everything up front.
- **Fast and full verification:** a task runner exposes quick inner-loop checks
  alongside a full suite matching CI, keeping local and CI results identical.
- **Machine gates and written authority:** pre-commit hooks and CI jobs roll into one required status check,
  paired with explicit permission allow/deny rules and protected default branches.
- **Spec-driven completion and drift control:** non-trivial changes agree on a specification
  before implementation, and periodic maintenance sweeps prune stale rules.

## Full design

Read [SKILL.md](SKILL.md) for the complete reference design and open questions
to settle with your coding agent before generating repository files.
