---
tags:
  - agent-plugin
  - agent-skills
  - mcp
  - composable
based-on:
  - https://github.com/hoshiori-dev/harness.md
  - https://github.com/hoshiori-dev/pro-designer
  - https://github.com/hoshiori-dev/prototype-driven-development
  - https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing
  - https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing
---

# Agent Plugin

A composable harness design for repositories that ship skills,
Model Context Protocol (MCP) servers, and optional client-specific components under the Agent Plugins standard.

## What makes a plugin repository different

Most packages separate source code from build artifacts.
An Agent Plugin repository turns the repository root into the distributable plugin itself,
while the same tree holds your `AGENTS.md`, knowledge files, internal project skills,
and release scripts.
Without explicit boundaries, internal workflows leak into users' skill installers,
generated client manifests drift from portable declarations,
and skills misfire on weaker models while helper scripts or copied templates break on other people's machines.

## Scope and boundaries

This design governs only what belongs to Agent Plugins,
so you can pair it with your project's general harness or other hub entries:

- **Included:** isolating the distributable plugin root from internal project files,
  choosing target clients and a weakest supported model tier,
  deriving client adapters from one portable source and tracking workarounds,
  authoring and testing skills against that model floor alongside portable scripts and MCP servers,
  gating release archives (`dist/<name>-<version>.zip`) plus version-bump or tag-triggered publishing,
  and (optionally) Spec-Driven Development plus threat-model-grounded code review.
- **Left open:** general repository layout and entrypoint budgets,
  container sandboxing and secret scanning, formatting and lint stacks,
  hosting platforms, CI wiring, branching, commit style, and team roles.

## Questions to settle before building

Before generating files from [SKILL.md](SKILL.md), settle six choices with your coding agent:

1. **Target client scope:** portable-only with zero generated adapters, one client natively, a chosen subset,
   or multiple clients from one portable baseline with generated adapters?
2. **Weakest supported model tier:** what is the lowest-capability model that must run your shipped skills reliably?
3. **Catalogs and runtimes:** `skills/` alone, or also `mcp/`, client-specific `agents/`,
   and Agent Plugins v1.1.0 `hooks/`—and how should shipped scripts declare dependencies?
4. **Release trigger and distribution shape:** auto-release when a `plugin.json` version bump lands on the default branch,
   trigger on explicit tags, or distribute via git only—and ship the full plugin zip alone or also standalone per-skill zips with SHA-256 checksums?
5. **Spec-Driven Development:** adopt living 1-to-1 specs (`spec-anchored`), lightweight per-change specs (`spec-first`),
   or keep acceptance scenarios directly beside each skill's tests?
6. **Review shape and security disclosure:** a threat-model matrix for human review only,
   one clean-context reviewer, or parallel Implementation, Security, and Pipeline reviewers—and
   is the repository public, or private with a private security channel?

## Reference files

- [Client Scope, Compatibility, and Adapter Generation](references/client-compatibility.md):
  portable-only vs. adapted client scope, three-tier client adaptation, explicit client registry,
  root isolation, release archive and README link validation, version-bump vs. tag-triggered two-stage publishing,
  compatibility watch register, and local CLI validation.
- [Skill Authoring, Catalogs, Portability, and Behavioral Testing](references/skill-and-catalog-design.md):
  capability-floor trade-offs, leading words, client-independent instructions and shared blocks,
  plugin-wide description budgets, loading-frequency splits, inline vs. script vs. MCP boundaries,
  risk-tiered trigger and outcome evaluation, and failure-mode diagnosis.
- [Spec-Driven Development for Agent Plugins](references/spec-design.md):
  specification lifetime (`spec-anchored` vs. `spec-first`), shipped-surface vs. spec-less boundaries,
  two-tier catalog and 1-to-1 component specs, proposal/delta/design/tasks artifact roles,
  two-gate approval, freezing, and drift resolution.
- [Human-Facing Plugin README Design](references/readme-design.md) and [Copy-Paste Plugin README Template](assets/README.md.tmpl):
  audience-first README order (summary, client-ordered single-line install blocks, explicit entry points and scenarios,
  approachable `Why`/`How` rationale, component links, and license), horizontal badge rules, and packaged-README link boundaries.
- [Threat Model, Typical Uses, and Code Review](references/threat-model-and-review.md):
  two trust zones, good-faith floor-tier reading standard vs. hostile outside inputs,
  component typical-use and threat-model matrix, review shapes, clean-context briefing,
  structured finding forms, safe security disclosure, and convergence rules.
