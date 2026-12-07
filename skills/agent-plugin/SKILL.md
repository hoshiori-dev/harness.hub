---
name: agent-plugin
description: >-
  [HARNESS.md] A composable, plugin-only agent harness design for an Agent
  Plugin repository (Agent Plugins 1.0.0 baseline, tracking 1.1.0) shipping
  skills, Model Context Protocol (MCP) servers, and optional client-specific
  components. Covers root-as-plugin isolation, project-chosen client scope and
  three-tier adapter derivation, weakest supported model tier, skill authoring
  and clean-context behavioral testing, portable runtime and MCP contracts,
  release archive boundaries, local real-client validation, client compatibility
  tracking, and optional spec-driven integration, while leaving general
  repository harness layers and workflows to the project or companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Agent Plugin

This file designs only the **plugin-specific layer** of an agent harness:
the boundaries, checks, and authoring rules needed to build, verify, and distribute
an Agent Plugin repository without drifting across clients, breaking on weaker models,
or leaking internal project files into users' environments.
It is written as a reference—handed to an agent by URL or path, or read by a person—when
designing or revising an Agent Plugin repository,
and is not loaded by agents on ordinary tasks.

An Agent Plugin repository differs from a normal package in three ways:
the repository root is itself the distributable plugin package
alongside the project's internal development harness;
shipped skills, scripts, and MCP servers run on users' machines
across whichever AI clients the plugin targets, whose loaders evolve over time;
and distributed skills run across varied model tiers without interactive coaching.

Because hub designs compose,
this design enforces only the **minimum viable constraints** for the Agent Plugin domain
and leaves general repository layers to the project's own harness,
companion hub entries, or dedicated layer-building skills
(for example the layer builders in `hoshiori-dev/harness.md`):

- **Governed here:** root-as-plugin vs. internal harness isolation,
  project-chosen target client scope and weakest supported model tier,
  three-tier client adapter derivation,
  plugin-wide skill budgets and capability-floor authoring craft,
  portable shipped script and MCP server contracts,
  explicit release archive boundaries,
  local real-client CLI validation and clean-context skill behavioral testing,
  client compatibility tracking,
  and optional integration with Spec-Driven Development (SDD) for shipped components.
- **Left to the project or companion harness:**
  general entrypoint line budgets and knowledge-file formatting,
  general container sandboxing and secret-scanning setup,
  internal code formatting/linting/runtime choices,
  hosting platform, CI provider, branching, commit conventions, and team governance.

These plugin-level decisions stay with a human maintainer:

- choosing target client scope, weakest supported model tier, and shipped catalogs;
- bumping the plugin version, cutting release tags, and publishing release archives;
- approving specification changes for shipped components before implementation (when SDD is adopted);
- relaxing any plugin validation, adapter-drift, or archive-boundary check.

## How to use this file

Weigh this design against the repository at hand rather than copying paths or tool names literally.
Read **Context** first and settle the open choices with the project owner
(client scope, weakest supported model tier, shipped catalogs, and whether to adopt SDD)
before scaffolding files.
Pair this partial design with the project's general engineering harness for branching,
commits, general CI, sandboxing, and secret scanning.
A plugin targeting one client natively omits cross-client adapter generation;
one shipping only skills omits MCP and packaged-agent catalogs.
Where a path, script name, or command appears below,
treat it as a concrete illustration of the underlying rule.
Nothing in this file authorises an action:
what an agent may do is settled between that agent and the person it works for.

## Context

These conditions shape every rule below;
when adapting this design into a project's own harness,
verify each condition against the repository first:

- **Cost of a wrong change: moderate inside the repository, high once installed by users.**
  A broken check script can be reverted internally,
  whereas a flawed skill misleads downstream agents on unfamiliar tasks
  and an unportable helper script or MCP command fails in users' environments
  that the repository cannot inspect or hotfix.
- **Maintenance horizon: years across moving clients.**
  Client plugin loaders, frontmatter extensions, and placeholder rules evolve continuously,
  so client workarounds require recorded verification criteria and explicit retirement triggers.
- **Target client scope: decided by the project, not preset.**
  Choose between multi-client support (building on the portable floor and deriving adapters where clients diverge),
  a chosen subset of clients,
  or a single client targeted natively.
  That decision sets which client registry rows, adapter generators,
  compatibility watch entries, and local client validators exist.
- **Weakest supported model tier: decided by the project, not preset.**
  Name the lowest model capability tier that must execute shipped skills reliably.
  Evaluating against that floor prevents authoring only on frontier-model priors;
  however, setting the floor artificially low forces step-by-step micro-choreography
  that bloats context and can make stronger reasoning models rigid.
  Reserve prescriptive steps for fragile or ordered operations,
  and state constraints plus *why* wherever judgement remains.
- **Package contract:** Agent Plugins v1.0.0 as the published portable floor,
  tracking the v1.1.0 Working Draft where forward compatibility helps (`hooks.json` / `hooks/`, `assets/icon.*`),
  with Agent Skills (`SKILL.md`) for skills and Model Context Protocol (MCP) for tool servers.
- **Specification workflow: optional and recommended.**
  Spec-Driven Development (SDD—writing and approving component specs before coding)
  is recommended for stable shipped plugins, not mandatory;
  when adopted, it pairs directly with shipped catalogs under **Completion**.
- **Orthogonal context (external to this design):**
  team size, trust model for external contributions, hosting platform, and general repository cadence
  belong to the project's general harness.

## Invariants

1. **One portable source of truth; generated client adapters are never hand-edited.**
   Client manifests, local marketplace manifests, and translated MCP configs
   are derived mechanically from portable declarations
   and guarded by a generation drift check (`gen --check`).
2. **The shipped plugin surface and the internal project harness stay isolated.**
   Shipped skills live under `skills/`,
   internal project skills live outside `skills/` with `metadata.internal: "true"` and zero name collision,
   and release archives use an explicit inclusion/exclusion boundary so internal harness files never ship to users.
3. **Shipped runtime code and assets are portable and self-contained.**
   Bundled scripts and MCP servers declare their own runtime prerequisites,
   use `${PLUGIN_ROOT}` (the installed plugin directory),
   `${PLUGIN_DATA}` (the persistent plugin-data directory), or component-relative paths only,
   follow a non-interactive CLI contract,
   and leak no repository-only paths or maintainer hosts.
4. **Shipped skills target the declared model floor and use risk-tiered behavioral verification.**
   Skill instructions are calibrated to the weakest supported model tier,
   pruned of duplicates, stale notes, and default-known filler while keeping rare-branch guardrails,
   and verified with clean-context subagent evaluation scaled to change risk
   rather than assumed from CI syntax checks or stronger-model priors.

## Style

The repository follows a **root-as-plugin** layout:
the repository root is itself a valid Agent Plugin package
so clients and local installers can load it directly without a separate build step.

- **Explicit client registry over directory scanning.**
  Declare supported clients and their file footprints in one code module
  (for example a `SUPPORTED_CLIENTS` table) instead of scanning `com.*` directories on disk,
  so unsupported or forgotten client folders fail validation loudly.
- **Three-tier client adaptation.**
  1) Keep manifests, skills, and MCP configs portable whenever targeted clients agree.
  2) Mechanically generate client adapters from portable declarations when a targeted client expects another path, manifest name, or transport label, and fail loudly if a declared feature has no target representation.
  3) Keep hand-written reverse-domain directories (`com.<vendor>.<client>/`) only for client-specific components outside the portable floor (such as packaged agents).
  Read [references/client-compatibility.md](references/client-compatibility.md)
  when deciding client scope, designing adapters, setting the release archive boundary,
  or recording client workarounds.
- **Management code vs. shipped runtime code.**
  Internal generators, validators, and archive builders run only in development/CI
  and follow the repository's own language and test conventions.
  Shipped helpers run on users' machines:
  separate one-off inline code, on-demand skill `scripts/` (with inline dependencies or documented `PATH` tools and skill `compatibility`),
  and session-wide `mcp/` servers by persistence, state, and context budget—see [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md).
- **Capability-floor skill authoring.**
  Design shipped skills to extend capability or bound variance for the weakest supported model tier
  without micro-choreographing judgements that stronger models handle from clear constraints and *why*.
  Partition trigger territory and shared description caps across the whole plugin catalog,
  split `references/` by loading frequency rather than topic taxonomy,
  and prune duplicates, stale text, and default-known filler while keeping rare-branch guardrails.
  Read [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md)
  when authoring or reviewing shipped skills, setting shared description budgets,
  choosing inline logic vs. skill scripts vs. MCP servers, adopting optional SDD pairing,
  or running risk-tiered behavioral verification.

## File Structure

Paths below mark the plugin and plugin-harness boundary;
general repository, CI, and hosting files belong to the project's own harness.
Omit unchosen catalogs (`mcp/`, `com.*/`) and unchosen client adapters.

```text
plugin.json                       hand-written portable manifest (Agent Plugins 1.0.0; single source)
mcp.json                          optional hand-written portable MCP declaration
hooks.json  hooks/                optional portable hooks (Agent Plugins 1.1.0 Working Draft)
assets/icon.png                   optional portable plugin icon (1.1.0 Working Draft)
skills/<name>/SKILL.md            shipped skills (plus optional references/, scripts/, assets/)
mcp/<name>/                       optional bundled MCP server code and launch smoke tests
com.<vendor>.<client>/            optional client-specific components + generated client configs (only when needed)
.claude-plugin/                   generated Claude Code manifest/marketplace (when targeted; never hand-edit)
.agents/plugins/marketplace.json  generated Codex local marketplace manifest (when targeted; never hand-edit)
mcp_config.json                   generated Antigravity MCP adapter (transitional, when targeted; never hand-edit)
.agents/
  knowledge/                      plugin knowledge files (client-matrix, compatibility-watch, skill-quality)
  skills/                         project-internal workflow skills (metadata.internal: "true"; symlinked if needed)
specs/ or openspec/               optional SDD catalog rules and 1-to-1 shipped component specs (when SDD adopted)
scripts/                          internal generators, plugin/budget validators, release archive builder
```

## Environment

Keep general container sandboxing, base runtimes, and repository credentials in the project's Environment layer.
Add these plugin-specific constraints:

- **Install only chosen target client CLIs locally.**
  Place only the CLIs of the targeted clients (for example `claude`, `codex`, `agy`)
  in the local validation environment solely to test plugin loading, validation, and archive round-trips.
  Keep interactive sessions on the maintainer's own login; store no client credential in the repository.
- **Isolate untrusted plugin execution.**
  Never run unreviewed contributed scripts, bundled MCP servers, or client loaders inside an environment holding repository write tokens or logged-in client sessions;
  inspect and validate untrusted changes in a credential-free tree using the default branch's own validators.

## Knowledge

Keep entrypoint line budgets, routing conventions, and general development knowledge in the project's Knowledge layer.
Add these plugin-specific knowledge boundaries:

- **Single shared entrypoint without `CLAUDE.md` collision.**
  Prefer a single root `AGENTS.md` and avoid placing a competing root `CLAUDE.md` alongside it when targeted clients (such as Claude Code) read `AGENTS.md` or warn on duplicate root files.
- **Plugin-specific knowledge files:**
  - `client-matrix`: verified loading behaviour, install/validate commands, client versions, and official docs per targeted client;
  - `compatibility-watch`: active workarounds, re-check commands, and retirement triggers ([references/client-compatibility.md](references/client-compatibility.md));
  - `skill-quality`: declared weakest supported model tier, shared description budget limits, and behavioral rubric conventions ([references/skill-and-catalog-design.md](references/skill-and-catalog-design.md));
  - `spec-workflow` (when SDD is adopted): catalog-to-spec pairing and approval/archive lifecycle.
- **Internal plugin skills.**
  Keep recurring internal workflows (such as scaffolding or removing a shipped component) outside `skills/` with `metadata.internal: "true"` and client symlinks where needed so external skill installers never surface them.

## Feedback

Beyond the repository's general lint and unit-test suite, run plugin-specific verification in increasing cost:

1. **Adapter drift & structural checks (fast):**
   verify generated client adapters match portable sources (`gen --check`),
   internal skills carry `metadata.internal: "true"` with zero name collisions,
   and shipped skill descriptions stay within per-skill and combined context caps.
2. **Shipped script & MCP smoke tests:**
   exercise every changed helper script in isolation for `--help` with a usage example,
   representative success, repeated-run idempotence, non-zero exit with actionable diagnostics on invalid arguments,
   and bounded default summaries for large outputs;
   for bundled local `stdio` servers declared in `mcp.json`, launch in a credential-free environment using their exact `command`, `args`, `env`, and `cwd`
   (expanding `${PLUGIN_ROOT}` to the repository root and `${PLUGIN_DATA}` to a disposable temporary directory),
   verify `tools/list` schemas, and automatically invoke only read-only or fixture/dry-run-safe tools
   (validate remote `streamable-http` / `sse` entries structurally—or against an isolated mock endpoint—rather than calling live external endpoints blindly,
   and report any skipped mutating or auth-gated tools/endpoints as unverified).
3. **Local real-client CLI & archive validation (`clients-validate`):**
   run every targeted client's built-in validator and safe local install/uninstall checks against **both** the working tree and the unpacked release archive (`dist/<name>-<version>.zip`).
   Because client CLIs require local installations and logins, CI cannot substitute for this step.
4. **Risk-tiered behavioral skill verification on the weakest supported model tier:**
   scale clean-context subagent runs to change risk:
   run full trigger, sibling near-miss, and rubric-graded outcome evaluations on the floor tier
   (adding a bare-model or prior-version baseline where applicable, plus a strong-tier spot check when adding heavy prescriptive steps)
   for new skills, trigger rewrites, workflow restructures, or lower model floors;
   run targeted scenario regressions for localized edits;
   and record explicit skip reasons for pure typo or non-behavioural metadata changes
   (see [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md)).

Explicitly report as unverified whenever `clients-validate`, behavioral skill testing, or interactive client UX was not run;
never infer them from green CI.

## Gates

Enforce these plugin-specific deterministic checks locally and in CI, leaving formatting, secret scanning, and commit/PR mechanics to the project's Gates layer:

- **Adapter drift gate (`gen --check`):** fails whenever hand-edited generated files differ from portable declarations.
- **Plugin isolation & catalog gate:** checks `skills/` vs. internal `metadata.internal: "true"` isolation, relative links, shared description character budgets, client registry coverage, release archive inclusion/exclusion rules, and symlink/resolved-path containment (rejecting symlinks or paths escaping the allowed distributable payload on both source and unpacked archive).
- **Version monotonicity gate:** ensures `plugin.json#version` stays valid Semantic Versioning (SemVer) and never decreases against the target branch, and—when changed relative to the target branch or during release tagging—collides with no existing release tag.
- **Optional SDD gates (when SDD is adopted):** enforces 1-to-1 pairing between shipped components and specs, and blocks integrating shipped changes while component spec deltas remain unarchived.

Deliberately not gated mechanically:
interactive skill judgement in live client UIs and human prose quality;
handle those through subagent behavioral evaluation and review.

## Authority

General commit, branch, and repository permissions follow the project's Authority layer.
Within the plugin layer:

- **Never hand-edit generated client files.**
  Edit portable declarations (`plugin.json`, `mcp.json`, client extensions) and regenerate adapters with the generator command.
- **Human-only release and version authority.**
  Agents and CI may build local or ephemeral `dist/<name>-<version>.zip` archives for validation.
  Ordinary changes leave `plugin.json#version` untouched;
  bumping `plugin.json#version`, cutting release tags, and publishing release archives happen only on explicit human direction.
- **Human-only spec approval (when SDD is adopted).**
  Agents may draft and revise component spec proposals, implement approved tasks, and archive finished specs,
  but recording spec approval before changing shipped behaviour belongs solely to a human maintainer.

## Completion

### Recommended pattern: Spec-Driven Development (SDD) for shipped components

SDD is recommended—not mandatory—when a plugin reaches ongoing distribution and breaking skill or tool interfaces affects downstream users.
If the project adopts SDD (using OpenSpec or a lightweight proposal directory; see [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md) for `1-to-1` layout conventions), follow this lifecycle:

1. **Pair catalogs and shipped components 1-to-1 with specs:** keep shared catalog rules and one living behavioural spec per shipped skill, MCP server, packaged agent, and optional v1.1.0 hook.
2. **Propose and approve before changing shipped behaviour:** draft the spec delta first and pause for human approval before modifying files under `skills/`, `mcp/`, `hooks/` (`hooks.json`), or client `agents/`.
3. **Keep internal-only work lightweight:** changes confined to internal build scripts or project docs skip shipped component spec approval.
4. **Archive before integration:** once verified and reviewed, fold the completed delta into the living component spec so specs stay aligned with shipped code.

Projects that skip SDD keep behavioural acceptance cases beside each skill's test suite and track supported clients in the client registry.

### Plugin done criteria

Beyond the project's general completion criteria, a plugin change is ready only when:

- adapter drift, plugin/budget validation, script CLI tests, and MCP smoke tests are green;
- local `clients-validate` passed on both working tree and unpacked release archive (or is explicitly marked unverified);
- behavioural skill evaluation matches the change's risk tier—recording prompts, observation method, solver tier, baseline if run, scores, and any isolation degradation or skip reason;
- review checked shipped scripts, MCP commands, and archive boundaries for unintended leakage on users' machines.

## Entropy

- **Plugin keep-in-sync contracts:**
  - `plugin.json`, `mcp.json`, or `com.*/agents/` <-> generated client adapters (enforced by `gen --check`);
  - shipped components <-> README listings (and component specs when SDD is adopted);
  - observed client loader behaviour or workarounds <-> `client-matrix` and `compatibility-watch`.
- **Workaround retirement loop:**
  periodically (aligned with the project's maintenance cadence or major client CLI releases)
  re-run every `compatibility-watch` row's re-check command alongside updated `clients-validate` runs,
  delete adapters and shims whose upstream client limitations have resolved,
  and remove retired rows.

## Open Questions

Settle these project choices before scaffolding files:

- **Target client scope:** multi-client on the portable floor, a chosen subset, or one client targeted natively?
- **Weakest supported model tier:** which lowest model tier must follow and execute shipped skills reliably?
- **Shipped catalogs:** `skills/` only, or also `mcp/`, client-specific `agents/`, and v1.1.0 `hooks/` or `assets/icon.*`?
- **Spec-Driven Development:** adopt optional 1-to-1 spec governance for shipped components (OpenSpec or lightweight proposals), or keep acceptance tests directly with each skill?
- **Shipped runtime model:** inline dependency headers (such as PEP 723 + `uv`) or a documented executable on the user's `PATH`?
- **Companion repository harness:** which general harness entry, layer builders, or team conventions govern formatting, secrets, CI, branching, and review?

## References

- `hoshiori-dev/harness.md`: the `HARNESS.md` format specification, layer separation, root-as-plugin layout, explicit client registry, adapter generation (`gen`), `client-matrix`, and `compatibility-watch`:
  <https://github.com/hoshiori-dev/harness.md>
- `ryan-minato/skills` (`great-skill-writing`): value test (`context provision` + `output restriction`), instruction patterns, upfront trigger-signal scanning, information hierarchy, pruning discipline, non-interactive script CLI conventions, clean-context floor-solver vs. capable-grader separation, and symptom-to-cause failure-mode diagnosis:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>
- `ryan-minato/skills` (`agentic-writing`): splitting files by loading frequency (weighing tool-call round trips), keeping *why* on judgement-bearing rules, treating `--help` and schemas as live truth instead of stale prose caches, pairing anti-prior prohibitions with positive replacements, and explicit placeholders for caller inputs:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>
- Agent Plugins Specification v1.0.0: published portable package, manifest, skill, MCP, and reverse-domain extension contract:
  <https://agent-plugins.org/specification>
- Agent Plugins Specification v1.1.0 Working Draft: upcoming portable `hooks.json` / `hooks/`, `assets/icon.*`, and conformance checklists:
  <https://raw.githubusercontent.com/agentplugins/agent-plugins-spec/refs/heads/main/spec/1.1.0.md>
- Agent Skills Specification: `SKILL.md` frontmatter, directory layout, and progressive disclosure rules:
  <https://agentskills.io/specification>
- Claude Code Plugins documentation: `.claude-plugin/` manifests, marketplaces, hooks, and packaged agents:
  <https://code.claude.com/docs/en/plugins/overview.md>
- OpenAI / Codex Plugins documentation: `plugin.json`, skills, MCP servers, and Codex plugin packaging:
  <https://developers.openai.com/plugins.md>
- Antigravity Plugins documentation: plugin bundles, skills, MCP, custom agents, and hooks:
  <https://antigravity.google/docs/plugins.md>
