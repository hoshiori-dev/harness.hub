---
tags:
  - agent-plugin
  - agent-skills
  - mcp
  - spec-driven
  - composable
based-on:
  - https://github.com/hoshiori-dev/harness.md
---

# Agent Plugin

A composable harness design for repositories that package skills,
MCP servers, and optional client-specific agents under the Agent Plugins standard.

## What makes a plugin repository different

In a normal package, source code lives in one directory and build output ships elsewhere.
In an Agent Plugin repository, the repository root is itself the plugin that clients install,
while the same tree holds your `AGENTS.md`, knowledge files, internal project skills,
and CI/validation scripts.
Without explicit boundaries, internal project skills show up in users' skill installers,
generated client manifests drift out of sync, and shipped helper scripts break
on someone else's machine.

## What this design covers—and what it leaves open

This entry constrains only what belongs to Agent Plugins so you can pair it
with any project-management or repository-engineering harness:

- **Covered here:** isolating the shipped plugin root from the internal harness,
  choosing your target client scope (single client, chosen subset, or multi-client)
  and weakest supported model tier, deriving client adapters from one portable source,
  1-to-1 specification pairing for shipped components, portable runtime and MCP smoke-test rules,
  release archive boundaries (`dist/<name>-<version>.zip`), local real-client validation,
  and clean-context skill behavioral testing.
- **Left to your project or a companion harness:** hosting platform (GitHub, GitLab, or none),
  branching and merge workflows, commit conventions, team structure,
  and general repository permissions.

## Decide first with your agent

Before creating files from [SKILL.md](SKILL.md), settle three questions with your coding agent:

1. **Target client scope:** are you targeting one client natively, a chosen subset,
   or multiple clients through the portable floor?
2. **Weakest supported model tier:** what is the lowest model tier that must follow
   the harness and execute your shipped skills reliably?
3. **Catalogs and runtimes:** which catalogs do you ship (`skills/`, `mcp/`,
   client-specific `agents/`, or v1.1.0 `hooks/`), and which runtimes power
   your management scripts and shipped tools?

## Detailed references

- [Client Scope, Compatibility, and Adapter Generation](references/client-compatibility.md):
  how to choose client scope, avoid workspace pollution, track client limitations,
  define the `just dist` archive boundary, and run local `clients-validate`.
- [Catalog Governance, Portability, and Behavioral Testing](references/skill-and-catalog-design.md):
  catalog-to-spec pairing, shared skill context budgets, portable script/MCP rules,
  and clean-context subagent behavioral verification.
