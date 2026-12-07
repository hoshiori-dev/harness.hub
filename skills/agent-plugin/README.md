---
tags:
  - agent-plugin
  - agent-skills
  - mcp
  - composable
based-on:
  - https://github.com/hoshiori-dev/harness.md
  - https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing
  - https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing
---

# Agent Plugin

A composable harness design for repositories that ship skills,
MCP servers, and optional client-specific components under the Agent Plugins standard.

## What makes a plugin repository different

Most packages separate source code from build artifacts.
An Agent Plugin repository turns the repository root into the distributable plugin itself,
while the same tree holds your `AGENTS.md`, knowledge files, internal project skills,
and release scripts.
Without clear boundaries, internal project workflows leak into users' skill installers,
generated client manifests drift away from portable declarations,
and helper scripts or skills built on one model fail on weaker models or other people's machines.

## Scope and boundaries

This design governs only what is specific to Agent Plugins so you can combine it
with your project's own harness or companion entries:

- **Included:** isolating the shipped root plugin from internal project workflows,
  choosing target client scope and the weakest supported model tier,
  deriving client adapters mechanically from one portable source,
  writing and evaluating skills against a chosen model floor with risk-tiered behavioral tests,
  deciding between inline logic, bundled scripts, and MCP servers,
  tracking client workarounds and archive boundaries (`dist/<name>-<version>.zip`),
  and optionally pairing shipped components 1-to-1 with Spec-Driven Development (SDD).
- **Left open:** general repository layout and entrypoint budgets,
  container sandboxing and secret scanning, formatting and lint stacks,
  hosting platforms, CI wiring, branching, commit style, and team roles.

## Questions to settle before building

Before generating files from [SKILL.md](SKILL.md), decide four things with your coding agent:

1. **Target client scope:** one client natively, a chosen subset, or multiple clients on the portable floor?
2. **Weakest supported model tier:** which lowest model tier must follow and run your shipped skills reliably?
3. **Catalogs and runtimes:** `skills/` alone, or also `mcp/`, client-specific `agents/`, v1.1.0 `hooks/`,
   plus how shipped helper scripts declare dependencies?
4. **Optional SDD adoption:** pair shipped components 1-to-1 with specs (recommended for stable releases),
   or track acceptance scenarios directly beside each skill's tests?

## Reference files

- [Client Scope, Compatibility, and Adapter Generation](references/client-compatibility.md):
  client scope trade-offs, three-tier adapter generation, explicit client registries,
  root isolation and `dist` archive boundaries, compatibility watch registers, and local CLI validation.
- [Skill Authoring, Catalogs, Portability, and Behavioral Testing](references/skill-and-catalog-design.md):
  capability-floor trade-offs, instruction patterns, plugin-wide description budgeting,
  loading-frequency file splits, inline vs. script vs. MCP boundaries, optional SDD pairing,
  risk-tiered clean-context evaluation, and failure-mode diagnosis.
