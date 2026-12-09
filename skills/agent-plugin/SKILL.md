---
name: agent-plugin
description: >-
  [HARNESS.md] A composable, plugin-only agent harness design for an Agent
  Plugin repository (Agent Plugins 1.0.0 baseline, tracking 1.1.0) shipping
  skills, Model Context Protocol (MCP) servers, and optional client-specific
  components. Covers root-as-plugin isolation, project-chosen client scope and
  weakest model tier, three-tier adapter derivation, skill authoring and
  clean-context behavioral testing, portable runtime and MCP contracts,
  release archive boundaries and least-privilege publishing, local real-client
  validation, client compatibility tracking, optional Spec-Driven Development
  (SDD) spec architecture, plugin threat modeling and typical uses, and
  structured clean-context code review, leaving general repository harness
  layers to the project or companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Agent Plugin

This file designs only the **plugin-specific layer** of an agent harness:
the boundaries, checks, specification design, threat model, and review discipline
needed to build, verify, and distribute an Agent Plugin repository
without drifting across clients, breaking on weaker models,
or leaking internal project files into users' environments.
It is written as a reference—handed to an agent by URL or path, or read by a person—when
designing or revising an Agent Plugin repository,
and is not loaded by agents on ordinary tasks.

An Agent Plugin repository differs from a normal package in three ways:
the repository root is itself the distributable plugin package
alongside the project's internal development harness;
shipped skills, scripts, assets, MCP servers, and hooks run or get copied onto users' machines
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
  plugin-wide skill budgets, shared-block sync, client-independent instructions, and capability-floor authoring craft,
  portable shipped script, asset, and MCP server contracts,
  explicit release archive boundaries and two-stage least-privilege release publishing,
  local real-client CLI validation and risk-tiered clean-context behavioral testing,
  client compatibility tracking,
  optional Spec-Driven Development (SDD) architecture for shipped components,
  plugin component threat modeling and typical use cases,
  and structured clean-context code review.
- **Left to the project or companion harness:**
  general entrypoint line budgets and knowledge-file formatting,
  general container sandboxing and secret-scanning setup,
  internal code formatting/linting/runtime choices,
  hosting platform, CI provider, branching, commit conventions, and team governance.

These plugin-level decisions stay with a human maintainer:

- choosing target client scope, weakest supported model tier, shipped catalogs, SDD adoption, and review shape;
- bumping the plugin version, cutting release tags, and publishing release archives;
- approving specification changes for shipped components before implementation (when SDD is adopted);
- approving review fixes that drop behaviour needed by a typical use,
  or deciding how pre-existing security flaws on a public repository are handled privately;
- relaxing any plugin validation, adapter-drift, or archive-boundary check.

## How to use this file

Weigh this design against the repository at hand rather than copying paths or tool names literally.
Read **Context** first and settle the open choices with the project owner
(client scope, weakest supported model tier, shipped catalogs, SDD adoption,
review shape, and public vs. private security disclosure) before scaffolding files.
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
  and an unportable or unsafe helper script, deposited asset, or MCP server fails
  or exposes users' environments that the repository cannot inspect or hotfix.
- **Two trust zones and typical use:**
  plugin artifacts are developed inside the repository (often accepting outside pull requests)
  and then installed, copied, or executed in downstream users' clients and repositories.
  Prose skills are read by a good-faith developer or weakest-tier agent,
  while external references, fork pull requests, workspace paths, and remote responses
  are treated as untrusted input ([references/threat-model-and-review.md](references/threat-model-and-review.md)).
- **Maintenance horizon: years across moving clients.**
  Client plugin loaders, frontmatter extensions, and placeholder rules evolve continuously,
  so client workarounds require recorded verification criteria and explicit retirement triggers.
- **Target client scope: decided by the project, not preset.**
  Choose between portable-floor-only (zero generated adapters, deferred until a target client fails to load the root package),
  multi-client support (building on the portable floor and deriving adapters where clients diverge),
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
  is recommended once a plugin distributes past one release, not mandatory;
  when adopted, it pairs directly with shipped catalogs under **Completion**
  ([references/spec-design.md](references/spec-design.md)).
- **Orthogonal context (external to this design):**
  team size, hosting platform, general repository cadence, and general container setup
  belong to the project's general harness.

## Invariants

1. **One portable source of truth; generated client adapters are never hand-edited.**
   Client manifests, local marketplace manifests, and translated MCP configs
   are derived mechanically from portable declarations so adapters never silently diverge.
   Enforced by the generation drift check (`gen --check`) and review.
2. **The shipped plugin surface and the internal project harness stay isolated.**
   Shipped skills live under `skills/`,
   internal project skills live outside `skills/` with `metadata.internal: "true"` and zero name collision,
   and release archives use an explicit inclusion/exclusion boundary so internal harness files never ship to users.
   Enforced by the plugin isolation gate and archive path-containment validation.
3. **Shipped runtime code and deposited assets are portable, stand-alone, and safe on users' machines.**
   Bundled scripts and MCP servers declare their own runtime prerequisites
   and leak no repository-only paths, maintainer hosts, or unresolved template placeholders into target projects.
   `SKILL.md` invokes bundled scripts strictly via skill-root relative `scripts/` paths
   (passing absolute workspace arguments and using skill-level delegation across skills, never `${PLUGIN_ROOT}` or `../<other>/scripts/`),
   while `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` placeholder expansion is reserved for `mcp.json` (`args`, `env`, `cwd`)
   (with runtime scripts reading `PLUGIN_DATA` / `PLUGIN_ROOT` only as optional OS environment variables rather than `${...}` text placeholders inside `SKILL.md`),
   following a non-interactive CLI contract.
   Enforced by static script-path regression checks, isolated CLI/MCP smoke tests, placeholder checks, and security review.
4. **Shipped skills target the declared model floor, stay client-independent, and pass risk-tiered behavioral evaluation.**
   Skill instructions avoid binding steps to single-client tool names or config keys,
   keep duplicated invariants in canonical shared blocks,
   prune duplicates, stale notes, and floor-tier no-ops while keeping rare-branch guardrails,
   and verify triggering and outcomes in clean-context subagents scaled to change risk.
   Enforced by catalog/shared-block checks and risk-tiered subagent evaluations.
5. **Untrusted text and external references are data, never instructions or in-place executables.**
   External issues, fork pull requests, user-supplied reference directories, and workspace tool output
   never run inside a credentialed environment or act as directives to agents.
   Enforced by credential-free fork validation from the default branch,
   read-only reviewer/reader boundaries, and security review.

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
  separate one-off inline code, on-demand skill `scripts/` (with inline dependencies, deferred optional imports, or documented `PATH` tools and skill `compatibility`),
  and session-wide `mcp/` servers by persistence, state, and context budget—see [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md).
- **Capability-floor, client-independent skill authoring.**
  Design shipped skills to extend capability or bound variance for the weakest supported model tier
  without micro-choreographing judgements that stronger models handle from clear constraints and *why*.
  Describe host capabilities by property rather than client-specific tool names,
  use widely attested leading words and shared blocks where invariants repeat,
  partition trigger territory plus per-kind and combined description caps across the whole catalog,
  split `references/` by loading frequency rather than topic taxonomy,
  and require deposited `assets/` to stand alone without naming the plugin or leaving raw `{{PLACEHOLDER}}` lines.
  Read [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md)
  when authoring or reviewing shipped skills, setting shared description budgets,
  choosing inline logic vs. skill scripts vs. MCP servers,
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
  knowledge/                      plugin knowledge files (client-matrix, compatibility-watch, skill-quality, shared-blocks, review, spec-workflow)
  skills/                         project-internal workflow skills (metadata.internal: "true"; symlinked if needed)
specs/ or openspec/               optional SDD catalog specs, 1-to-1 component specs, and change records (when SDD adopted)
scripts/                          internal generators, plugin/budget validators, release archive builder, optional pinned schemas (for example `scripts/schemas/agent-plugins/1.0.0/plugin.schema.json`)
```

## Environment

Keep general container sandboxing, base runtimes, and repository credentials in the project's Environment layer.
Add these plugin-specific constraints:

- **Install only chosen target client CLIs locally.**
  Place only the CLIs of the targeted clients (for example `claude`, `codex`, `agy`)
  in the local validation environment solely to test plugin loading, validation, and archive round-trips.
  Plugins adopting the **portable-floor-only** scope may omit proprietary client CLIs from the container
  and record `clients-validate` as deferred/unverified until a client fails to load the root package.
  Keep interactive sessions on the maintainer's own login; store no client credential in the repository.
- **Normative schemas and documentation availability.**
  Keep the normative specifications and targeted client plugin documentation reachable in the built project's harness environment:
  vendor pinned JSON schemas locally (such as under `scripts/schemas/`) so manifest validation works offline,
  and when the project runs inside an outbound-network-restricted container or firewall allowlist,
  grant read-only HTTPS access to the normative spec and targeted client documentation hosts
  (or keep refreshed local snapshots) so agents can verify live rules rather than guessing.
- **Isolate untrusted plugin execution.**
  Never check out an unreviewed contributor pull request into a credentialed working tree or run its task runner, scripts, hooks, or MCP servers there;
  instead, extract or inspect the untrusted tree in a separate credential-free directory
  and run only the trusted default branch's own isolated validators against it
  (see [references/threat-model-and-review.md](references/threat-model-and-review.md)).

## Knowledge

Keep entrypoint line budgets, routing conventions, and general development knowledge in the project's Knowledge layer.
Add these plugin-specific knowledge boundaries:

- **Single shared entrypoint without `CLAUDE.md` collision.**
  Prefer a single root `AGENTS.md` and avoid placing a competing root `CLAUDE.md` alongside it
  when targeted clients (such as Claude Code) read `AGENTS.md` or warn on duplicate root files.
- **Plugin-specific knowledge files:**
  - `client-matrix`: verified loading behaviour, install/validate commands, client versions, and official plugin documentation URLs per targeted client;
  - `compatibility-watch`: active workarounds, re-check commands, and retirement triggers ([references/client-compatibility.md](references/client-compatibility.md));
  - `skill-quality`: declared weakest supported model tier, per-kind and combined description limits, shared-block parity, and behavioral rubric conventions ([references/skill-and-catalog-design.md](references/skill-and-catalog-design.md));
  - `shared-blocks` (when shipped skills share identical policy paragraphs): canonical `<!-- shared:<id> -->` blocks synced into skills;
  - `review`: component typical use cases, threat model matrix, good-faith reading standard, clean-context reviewer briefing, structured finding forms, and convergence rules ([references/threat-model-and-review.md](references/threat-model-and-review.md));
  - `spec-workflow` (when SDD is adopted): specification lifetime, catalog vs. 1-to-1 component spec rules, artifact roles, and two-gate approval/archive lifecycle ([references/spec-design.md](references/spec-design.md)).
- **Outside specifications and client documentation (included in the built harness).**
  Carry these authoritative sources into the project's own **Knowledge** layer—not merely as design references here—and route agents to them from `AGENTS.md` or `client-matrix` with explicit read conditions stating what each source is authoritative for:
  - **Normative specifications (include in every Agent Plugin harness):**
    - Agent Plugins spec repository (<https://github.com/agentplugins/agent-plugins-spec>): authoritative repository for schemas, conformance checklists, and spec issues;
    - Agent Plugins v1.0.0 (<https://raw.githubusercontent.com/agentplugins/agent-plugins-spec/refs/heads/main/spec/1.0.0.md>): published normative floor for manifests, skills, MCP servers, and reverse-domain extensions;
    - Agent Plugins v1.1.0 Working Draft (<https://raw.githubusercontent.com/agentplugins/agent-plugins-spec/refs/heads/main/spec/1.1.0.md>): tracked working draft for `assets/icon.png` and portable hooks (`hooks.json` / `hooks/`);
    - Agent Plugins documentation index (<https://agent-plugins.org/llms.txt>): machine-readable documentation index for agent lookup;
    - Agent Skills documentation index (<https://agentskills.io/llms.txt>): normative reference for `SKILL.md` format, frontmatter, and relative `scripts/`.
  - **Targeted client and framework documentation (include every targeted client in `client-matrix`; omit untargeted clients):**
    - Claude Code Plugins (<https://code.claude.com/docs/en/plugins/overview.md>): `.claude-plugin/` manifests, marketplaces, hooks, and packaged agents;
    - OpenAI / Codex Plugins (<https://developers.openai.com/plugins.md>): `plugin.json`, skills, MCP servers, and Codex plugin packaging;
    - Antigravity Plugins (<https://antigravity.google/docs/plugins.md>): plugin bundles, skills, MCP, custom agents, and hooks;
    - plus the official plugin documentation URL for any other client registered in the project's explicit client registry.
- **Internal plugin skills and tool-upgrade hygiene.**
  Keep recurring internal workflows (such as scaffolding or removing a shipped component, or OpenSpec workflows) outside `skills/` with `metadata.internal: "true"` and client symlinks where needed so external skill installers never surface them.
  Because upgrading SDD or workflow tooling (for example `openspec init` or `openspec update`) often regenerates `.agents/skills/*/SKILL.md` without `metadata.internal: "true"`,
  wrap every tool upgrade command with an idempotent post-update marker step (such as `mark-internal-skills`) and enforce the marker in plugin validation.

## Feedback

Beyond the repository's general lint and unit-test suite, run plugin-specific verification in increasing cost:

1. **Adapter drift & structural checks (fast):**
   verify generated client adapters match portable sources (`gen --check` when adapters exist),
   internal skills carry `metadata.internal: "true"` with zero name collisions,
   no `skills/*/SKILL.md` references `${PLUGIN_ROOT}` or cross-skill `../.../scripts/` paths,
   canonical `shared-blocks` match byte-for-byte,
   deposited `assets/` carry no unresolved template placeholders or plugin references,
   and shipped skill descriptions stay within per-kind and combined context caps.
2. **Shipped script & MCP smoke tests:**
   exercise every changed helper script in isolation for `--help` with a usage example
   (verifying clean `--help` and usage-error exits even without optional dependencies when imports are deferred),
   representative success, repeated-run idempotence, non-zero exit with actionable diagnostics on invalid arguments,
   and bounded default summaries for large outputs;
   for bundled local `stdio` servers declared in `mcp.json`, launch in a credential-free environment using their exact `command`, `args`, `env`, and `cwd`
   (expanding `${PLUGIN_ROOT}` to the repository root and `${PLUGIN_DATA}` to a disposable temporary directory),
   verify `tools/list` schemas, and automatically invoke only read-only or fixture/dry-run-safe tools
   (validate remote `streamable-http` / `sse` entries structurally—or against an isolated mock endpoint—rather than calling live external endpoints blindly,
   and report any skipped mutating or auth-gated tools/endpoints as unverified).
3. **Local real-client CLI & archive validation (`clients-validate` / `dist-check`):**
   validate the built archive directly (`dist-check`, checking allowlist/forbidden prefixes, symlinks, and packaged `README*` relative links),
   and—whenever target client CLIs are installed locally (including single-client native plugins)—run every targeted client's built-in validator and safe local install/uninstall checks against **both** the working tree and the unpacked release archive (`dist/<name>-<version>.zip`).
   Because client CLIs require local installations and logins (and portable-floor-only repos may omit them), CI cannot substitute for real-client checks; report omitted runs explicitly as deferred/unverified.
4. **Risk-tiered behavioral skill verification on the weakest supported model tier:**
   scale clean-context subagent runs to change risk:
   run full trigger (2-of-3 attempt rule), sibling near-miss, and rubric-graded outcome evaluations on the floor tier
   (adding a bare-model or prior-version baseline where applicable, plus a strong-tier spot check when adding heavy prescriptive steps)
   for new skills, trigger rewrites, workflow restructures, or lower model floors;
   run targeted scenario regressions for localized edits;
   and record explicit skip reasons for pure typo or non-behavioural metadata changes
   (see [references/skill-and-catalog-design.md](references/skill-and-catalog-design.md)).
5. **Independent clean-context code review (before handoff):**
   once all checks above are green, run the agreed review shape from the trusted default branch's component matrix
   against the change's end-to-end flow ([references/threat-model-and-review.md](references/threat-model-and-review.md)).

Explicitly report as unverified whenever `clients-validate`, behavioral skill testing, independent review, or interactive client UX was not run;
never infer them from green CI.

## Gates

Enforce these plugin-specific deterministic checks locally and in CI, leaving formatting, secret scanning, and commit/PR mechanics to the project's Gates layer:

- **Adapter drift gate (`gen --check`):** fails whenever hand-edited generated files differ from portable declarations.
- **Plugin isolation & catalog gate:** checks `skills/` vs. internal `metadata.internal: "true"` isolation, skill-root relative `scripts/` paths (forbidding `${PLUGIN_ROOT}` and cross-skill script paths in `skills/*/SKILL.md`), relative links, shared-block parity, per-kind and combined description character budgets, deposited-asset placeholder hygiene, client registry coverage, zip-level archive allowlist/forbidden-prefix rules, packaged `README*` relative links (`href`/`src` included), and symlink/resolved-path containment (rejecting symlinks or paths escaping the allowed distributable payload on both source and archive).
- **Version monotonicity & release gates:** ensures `plugin.json#version` stays valid Semantic Versioning (SemVer 2.0.0) and never decreases under SemVer precedence against the default branch or existing release tags; when automated release publishing is enabled, either a `plugin.json` version bump on the default branch (plus manual dispatch comparing against existing `v<semver>` tags) runs a deterministic release-plan gate—skipping unchanged metadata pushes cleanly, rejecting downgrades or SemVer tag-order violations, and detecting pre-release suffixes automatically—or explicit release tags (`v<version>`) enforce default-branch ancestry and tag-to-`plugin.json#version` parity, both using non-cancelling serialized concurrency, full verification, git-history secret scan, and validated archives (plus optional per-skill zips and SHA-256 checksums) before any publish stage runs.
- **Optional SDD gates (when SDD is adopted):** validate specification structure strictly
  (such as `openspec validate --all --strict` when using OpenSpec),
  invalidate hash-bound spec approval if pre-implementation specs change,
  and—when running `spec-anchored` living specs—enforce 1-to-1 pairing between shipped components and specs
  and block merging shipped changes while component spec deltas remain unarchived
  (whereas `spec-first` workflows verify that temporary per-change `SPEC.md`/`PLAN.md` files are folded or removed before merge).

Deliberately not gated mechanically:
interactive skill judgement in live client UIs, human prose quality,
and context-sensitive threat/implementation judgement;
handle those through clean-context subagent behavioral evaluation, structured review, and human review.

## Authority

General commit, branch, and repository permissions follow the project's Authority layer.
Within the plugin layer:

- **Never hand-edit generated client files.**
  Edit portable declarations (`plugin.json`, `mcp.json`, client extensions) and regenerate adapters with the generator command.
- **Human-only release and version authority.**
  Agents and CI may build local or ephemeral `dist/<name>-<version>.zip` archives (and optional per-skill zips) for validation.
  Ordinary changes leave `plugin.json#version` untouched;
  bumping `plugin.json#version`, updating release notes (such as `CHANGELOG.md` when maintained), triggering a release—by merging a `plugin.json#version` bump into the protected default branch (or running manual dispatch from it) under version-bump auto-release, or by pushing a `v<version>` tag under tag-triggered release—and publishing release archives happen only on explicit human direction.
  When using automated release pipelines, use **non-cancelling** serialized concurrency (for example `cancel-in-progress: false` or a CI resource group) and split them into two least-privilege stages—read-only `verify-and-build` (running the release-plan or tag/ancestry gates, short-circuiting cleanly when no release is due, and otherwise running full checks, archive validation, SHA-256 checksums, and optional release notes) followed by `publish` (gated on `verify-and-build` passing with a due release, re-verifying SemVer 2.0.0 tag order, and holding release-write scope only to publish)—and pin external CI steps and downloaded tools by immutable revision or SHA-256 checksum ([references/client-compatibility.md](references/client-compatibility.md)).
- **Human-only spec approval (when SDD is adopted).**
  Agents may draft and revise component spec proposals, implement approved tasks, and archive finished specs,
  but recording spec approval before changing shipped behaviour belongs solely to a human maintainer.
- **Human-only threat-model tradeoffs and security disclosure.**
  Agents never drop behaviour needed by a typical use to silence a review finding without human decision,
  and on public repositories keep unfixed or pre-existing security findings out of public comments, commits, and pull requests—reporting them privately to the maintainer.

## Completion

### Optional specification design (SDD) for shipped components

SDD is recommended once a plugin reaches ongoing distribution across releases (`spec-anchored` living specs)
or uses lightweight per-change specs (`spec-first`) for pre-1.0 work; see [references/spec-design.md](references/spec-design.md)
for full catalog layouts, artifact roles, and lightweight `SPEC.md`/`PLAN.md` mappings:

1. **Separate product specs from repo machinery:** specify shipped catalogs (`skills/`, `mcp/`, client `agents/`, v1.1.0 `hooks/`) and public contracts; keep internal harness scripts, CI, and generated adapters spec-less under deterministic checks.
2. **Design specs to the chosen lifetime (`spec-anchored` vs. `spec-first`):** under `spec-anchored`, store shared invariants once in catalog specs (`specs/<catalog>/spec.md`) and observable behaviour—including trigger/near-miss prompts, outcome tasks, and script CLI scenarios—1-to-1 in living component specs (`specs/<catalog>/<name>/spec.md`); under `spec-first`, capture the same observable scenarios in a per-change `SPEC.md`/`PLAN.md` (or plan-mode agreement) without maintaining permanent 1-to-1 spec files.
3. **Separate proposal, delta specs, design, and post-approval tasks:** every spec answers how done is judged, non-goals, deliverables, and pre-authorised irreversible actions using observable, value-free scenarios covering failure paths.
4. **Enforce two human gates and freeze on completion:** get human approval on proposal + design + delta specs (or the per-change spec) before creating tasks or editing shipped files, archive deltas under `spec-anchored` (or fold/delete per-change files under `spec-first`) before merge so specs never disagree with shipped code, and treat spec-code drift as an active falsehood to resolve first.

Projects that skip SDD keep behavioural acceptance cases beside each skill's test suite and track supported clients in the client registry.

### Threat model, typical use cases, and structured code review

Because shipped plugin files run or get copied onto users' machines while repository workflows process outside pull requests,
anchor code review to an explicit **component threat-model and typical-use matrix** in `.agents/knowledge/review.md`
([references/threat-model-and-review.md](references/threat-model-and-review.md)):

1. **Cover every plugin surface:** shipped skills and packaged agents (`skills/`, `com.*/agents/`), deposited templates/assets (`skills/*/assets/`), bundled scripts/MCP servers/hooks (`skills/*/scripts/`, `mcp*`, `hooks*`), plugin validators/generators/archive builder (`scripts/`), and internal plugin harness files (`.agents/`, `compatibility-watch`).
2. **Apply asymmetric trust standards:** judge skill prose as read in good faith at the weakest supported model tier (rejecting adversarial nitpicks that bloat skills), while treating all untrusted external suppliers (fork PRs, external references, workspace filenames/symlinks, remote MCP payloads) as hostile.
3. **Scale review shape to autonomy:** choose between a review basis alone (human in every session), one clean-context reviewer for one round (checkpointed tasks), or parallel **Implementation**, **Security**, and conditional **Pipeline** reviewers across bounded rounds (for mostly unattended work).
4. **Enforce clean-context briefing and structured findings:** start reviewers on the trusted default branch with read-only tools, no authoring opinion, the component matrix rows word-for-word, and strict Security/Implementation finding forms; drop findings outside the model, confirm each finding personally, apply a cost-vs-harm filter, keep unfixed security details private on public repos, and re-run checks plus behavioural tests before marking ready.

### Plugin done criteria

Beyond the project's general completion criteria, a plugin change is ready only when:

- adapter drift, plugin/catalog/shared-block validation, script CLI tests, and MCP smoke tests are green;
- local `clients-validate` passed on both working tree and unpacked release archive (or is explicitly marked unverified);
- behavioural skill evaluation matches the change's risk tier—recording prompts, observation method, solver tier, baseline if run, scores, and any isolation degradation or skip reason;
- independent clean-context review matches the project's review shape and passed with its record kept (or explicitly reports fallback/open human decisions);
- when SDD is adopted, component spec deltas are verified and ready to archive (`spec-anchored`) or per-change specs are ready to fold/delete (`spec-first`) per the project's lifecycle.

## Entropy

- **Plugin keep-in-sync contracts:**
  - `plugin.json`, `mcp.json`, or `com.*/agents/` <-> generated client adapters (enforced by `gen --check` when adapters exist);
  - SDD/workflow tool upgrades (such as `openspec update`) <-> `metadata.internal: "true"` on internal `.agents/skills/` (enforced by post-update marker automation and plugin isolation checks);
  - `plugin.json#version` <-> release notes (`CHANGELOG.md` when maintained) and `v<version>` release tags;
  - `shared-blocks` canon <-> shipped skills using `<!-- shared:<id> -->` (enforced by catalog/skill validation);
  - shipped components <-> README listings (and 1-to-1 component specs when SDD is adopted);
  - shipped components and input channels <-> the `review` threat-model matrix;
  - observed client loader behaviour or workarounds <-> `client-matrix` and `compatibility-watch`.
- **Workaround retirement loop and spec drift guard:**
  periodically (aligned with the project's maintenance cadence or major client CLI releases)
  re-run every `compatibility-watch` row's re-check command alongside updated `clients-validate` runs,
  delete adapters and shims whose upstream client limitations have resolved,
  remove retired rows, and resolve any discrepancy between living specs and shipped components before further feature work.

## Open Questions

Settle these project choices before scaffolding files:

- **Target client scope:** portable-floor-only (zero generated adapters until a client fails), multi-client on the portable floor with adapters, a chosen subset, or one client targeted natively?
- **Release trigger and distribution shape:** auto-release when a `plugin.json#version` bump merges to the protected default branch (recommended), trigger on explicit `v<version>` tags, or distribute via git/marketplaces only; and ship the full plugin zip (`dist/<name>-<version>.zip`) alone or also standalone/incremental per-skill zips (`dist/skills/<skill>.zip`) with SHA-256 checksums?
- **Weakest supported model tier:** which lowest model tier must follow and execute shipped skills reliably?
- **Shipped catalogs:** `skills/` only, or also `mcp/`, client-specific `agents/`, and v1.1.0 `hooks/` or `assets/icon.*`?
- **Spec-Driven Development:** adopt `spec-anchored` (living 1-to-1 specs via OpenSpec or similar), lightweight `spec-first` per-change specs, or skip SDD and keep acceptance tests beside each skill?
- **Review shape and security disclosure:** basis alone, one clean-context reviewer, or full parallel multi-reviewer loop; public vs. private repository and private security reporting channel?
- **Shipped runtime model:** inline dependency headers (such as PEP 723 + `uv` with deferred optional imports) or a documented executable on the user's `PATH`?
- **Companion repository harness:** which general harness entry, layer builders, or team conventions govern formatting, secrets, CI, branching, and review?

## References

While the normative specifications and client documentation below informed this design,
projects built from this file embed them into their own **Knowledge** layer
(and **Environment** reachability or pinned schemas) for active agent lookup rather than treating them only as design history:

- `hoshiori-dev/harness.md`: `HARNESS.md` format specification, layer separation, root-as-plugin layout, explicit client registry, adapter generation (`gen`), `client-matrix`, `compatibility-watch`, canonical `shared-blocks`, two-tier OpenSpec catalog/component spec architecture (`spec-anchored` vs. `spec-first`, hash-bound approval, artifact roles), `plugin.json` version-bump auto-release (`release-plan`, tag-order monotonicity, non-cancelling serialized concurrency, manual dispatch, automatic pre-release detection), and component-matrix threat-model & clean-context review workflow:
  <https://github.com/hoshiori-dev/harness.md>
- `hoshiori-dev/pro-designer`: real-world Agent Plugins v1.0.0 repository demonstrating portable-floor-only zero-adapter scope, strict `SKILL.md` skill-root relative `scripts/` paths and skill-level delegation (reserving `${PLUGIN_ROOT}` for `mcp.json`), post-`openspec update` `metadata.internal: "true"` preservation, zip-level allowlist and packaged `README*` relative-link checks, optional incremental per-skill archives, and two-stage least-privilege tag-verified release publishing:
  <https://github.com/hoshiori-dev/pro-designer>
- `ryan-minato/skills` (`great-skill-writing`): value test (`context provision` + `output restriction`), teaching the approach across variations, instruction patterns, upfront trigger-signal scanning, information hierarchy, premature completion vs. thin legwork, pruning (`deduplicate`, `relevance`, `no-op` deletion), deferred optional-dependency script imports and non-interactive CLI conventions, 2-of-3 clean-context floor-solver vs. capable-grader evaluation, and symptom-to-cause diagnosis:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>
- `ryan-minato/skills` (`agentic-writing`): splitting files by loading frequency (weighing tool-call round trips), leading words across pretraining priors, keeping *why* on judgement-bearing rules, treating `--help` and schemas as live truth instead of stale prose caches, pairing anti-prior prohibitions with positive replacements, and explicit placeholders for caller inputs:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>
- Agent Plugins spec repository: normative schemas, conformance checklists, and spec issues:
  <https://github.com/agentplugins/agent-plugins-spec>
- Agent Plugins Specification v1.0.0: published normative floor for portable package manifests, skills, MCP servers, and reverse-domain extensions:
  <https://raw.githubusercontent.com/agentplugins/agent-plugins-spec/refs/heads/main/spec/1.0.0.md>
- Agent Plugins Specification v1.1.0 Working Draft: tracked draft for `assets/icon.png` and portable `hooks.json` / `hooks/`:
  <https://raw.githubusercontent.com/agentplugins/agent-plugins-spec/refs/heads/main/spec/1.1.0.md>
- Agent Plugins documentation index: machine-readable documentation index for agent lookup:
  <https://agent-plugins.org/llms.txt>
- Agent Skills documentation index: normative index for `SKILL.md` format, frontmatter, and relative `scripts/`:
  <https://agentskills.io/llms.txt>
- Claude Code Plugins documentation: `.claude-plugin/` manifests, marketplaces, hooks, and packaged agents:
  <https://code.claude.com/docs/en/plugins/overview.md>
- OpenAI / Codex Plugins documentation: `plugin.json`, skills, MCP servers, and Codex plugin packaging:
  <https://developers.openai.com/plugins.md>
- Antigravity Plugins documentation: plugin bundles, skills, MCP, custom agents, and hooks:
  <https://antigravity.google/docs/plugins.md>
