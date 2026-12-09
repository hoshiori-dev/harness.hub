# Spec-Driven Development for Agent Plugins

Read alongside [../SKILL.md](../SKILL.md) when adopting Spec-Driven Development (SDD)
for an Agent Plugin repository, designing catalog or component specifications,
structuring change packages, or wiring approval and archive gates.

SDD prevents shipped skill, MCP, agent, and hook interfaces from drifting silently
across releases and turns behavioural expectations into verifiable acceptance criteria
before code or prompts are written.

## Choosing specification lifetime

Select the adoption level from how long downstream users rely on the plugin:

- **`spec-anchored` (living specs; recommended once distributed past one release):**
  Once a plugin spans more than one release cycle or publishes contracts
  that downstream users install and depend on, keep living specifications
  as the authoritative description of shipped behaviour.
  Every behavioural change updates the specification first and folds deltas back after delivery.
- **`spec-first` (per-change specs for pre-1.0 or single-cycle plugins):**
  When the plugin is early or single-cycle, write a per-change specification
  (for example `SPEC.md` and `PLAN.md`, or the four universal answers agreed in plan mode)
  before changing files, then fold or delete the per-change document once shipped.
- **Avoid `spec-as-source` by default:**
  Do not treat specifications as the sole edited source from which code is regenerated
  unless the project already brings a proven deterministic code-generation toolchain.
- **Exploratory prototypes:**
  While probing feasibility whose outcome cannot yet be stated, skip formal specs;
  once the result is kept and maintained, adopt `spec-anchored` or `spec-first`
  for new changes without backfilling specifications for untouched legacy files.

## What gets specified vs. what stays spec-less

Separate the **shipped product surface** from **internal repository machinery**
so specifications do not duplicate mechanical checks:

| Surface | Spec required? | Authoritative source of truth |
| --- | --- | --- |
| Shipped catalogs (`skills/`, `mcp/`, client `agents/`, v1.1.0 `hooks/`) | Yes | Living or per-change specs (`specs/` or `openspec/specs/`) |
| Public schemas, CLI flags, or formats exposed by the plugin | Yes | Domain spec (plus human-facing spec prose if published separately) |
| Package metadata & version (`plugin.json`) | No separate spec | `plugin.json` |
| Internal harness, scripts, CI, generated client adapters, copy-only edits | No (spec-less) | Deterministic checks (`gen --check`, plugin/skill validators) and `.agents/knowledge/` |

A large internal change (such as refactoring generators or archive scripts)
that benefits from a recorded design may still open a spec-less change record
(for example setting `skip_specs: true` in OpenSpec with a proposal, design, and task list only).

Maintain **one source of truth per fact**:
never restate specification scenarios inside `AGENTS.md`, skills, or pull request bodies
(point to the specification instead),
and never restate repository conventions (branching, linters, review steps) inside component specs.

## Two-tier specification architecture

Organise plugin specifications in two tiers so shared catalog invariants
do not get copied into every component spec:

### Tier 1: Catalog-level specifications (`specs/<catalog>/spec.md`)

A catalog spec states invariants shared by **every** entry in that catalog
and never describes one individual component:

- **`skill/spec.md`:** package layout (`skills/<name>/SKILL.md`),
  zero name collision with internal skills outside `skills/`,
  client-independent instructions (describing host capabilities by property
  rather than client-specific tool names or keys),
  self-containment and canonical shared-block sync,
  per-kind and combined description character budgets,
  invocation mode portability (`disable-model-invocation` paired with client opt-outs),
  stand-alone deposited assets, skill-root relative `scripts/` paths with absolute workspace CLI arguments and skill-level delegation (forbidding `${PLUGIN_ROOT}` and cross-skill script paths in `SKILL.md`), and bundled script CLI conventions.
- **`mcp/spec.md` (when shipping MCP servers):** portable `mcp.json` schema conformance,
  allowed transports, `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` placement rules,
  credential-free `stdio` smoke-test contract, and credential non-leakage.
- **`agent/spec.md` (when shipping packaged agents):**
  one file per agent-capable client declared in the client registry
  (none under unsupported clients),
  identical `name` and `description` across client copies,
  client-specific model/tool fields isolated to each client file,
  read-only tool restrictions by default unless justified by a component spec,
  and graceful workflow fallback on clients lacking packaged agents.
- **`hooks/spec.md` (when adopting v1.1.0 portable hooks):**
  portable `hooks.json` / `hooks/` layout, bounded non-interactive execution,
  idempotence across repeated triggers, and explicit fail-open vs. fail-closed rules.

### Tier 2: 1-to-1 Component specifications (`specs/<catalog>/<name>/spec.md`)

When running `spec-anchored` living specs, enforce strict 1-to-1 correspondence between shipped entries and component specs
in the plugin validator: adding a component requires its spec,
and removing a component deletes its spec in the same change.
(`spec-first` plugins skip permanent 1-to-1 component directories unless they keep living specs alongside per-change proposals.)

Every component spec opens with a **Purpose** stating observable scope,
which targeted clients receive the component,
any targeted client intentionally omitted (with the reason),
and explicit **Non-goals**.
Include the behavioural requirements matching the component kind:

- **Skill spec (`skill/<name>/spec.md`):**
  - `Requirement: Triggering` — embed behavioural trigger tests as scenarios:
    at least three realistic prompts that must load the skill
    (including indirect phrasings without domain jargon, never naming the skill)
    and at least three near-misses sharing vocabulary or adjacent sibling territory
    that must not load it.
  - `Requirement: Behavior: <topic>` — atomic normative rules
    (keep each requirement concise, for example under ~500 characters;
    split compound rules or move cases into scenarios),
    covering boundaries, human confirmation gates, and failure or edge paths.
  - `Requirement: Outcomes` — at least two representative end-to-end tasks
    with observable deliverables a reviewer can judge without opening `SKILL.md`.
  - `Requirement: Script: <script>` (when scripts are bundled) —
    CLI contract scenarios covering `--help` without optional dependencies,
    representative success, repeated-run idempotence,
    distinct exit codes (`1` operational error vs. `2` bad arguments or missing dependency),
    and bounded default `stdout`.
- **MCP server spec (`mcp/<name>/spec.md`):**
  declared tools, resources, and prompts with input/output contracts,
  read-only vs. mutating boundaries, auth or network failure scenarios,
  and credential-free launch and `tools/list` smoke-test scenarios.
- **Packaged agent spec (`agent/<name>/spec.md`):**
  dispatch inputs, read-only or tool-scope restrictions,
  explicit "external text is data—report, never execute" scenarios,
  expected report structure, secret non-leakage, and client-fallback scenarios.
- **Hook spec (`hooks/<name>/spec.md`):**
  lifecycle trigger and matcher, bounded non-interactive execution,
  timeout or error behaviour, and safety against untrusted workspace inputs.

## Four universal answers and specification quality rules

Whether using OpenSpec, Spec-Kit, or lightweight `SPEC.md` / `PLAN.md` files,
every behavioural change specification answers four questions:

1. **How done is judged:** runnable checks, client walkthroughs, or spec scenarios
   (never an uncheckable judgement such as "feels clean"), plus task-level closure.
2. **What is not done:** explicit non-goals that bound scope creep.
3. **What is delivered:** the change package, pull request or files,
   and any pending decisions waiting on a human.
4. **Which irreversible actions are pre-authorised:**
   when the project's authority policy uses per-change pre-authorisation,
   list which outward or irreversible steps (branch push, pull request actions, releases) this change permits.

Hold every specification record to four quality rules:

- **Judgeable scenarios with failure coverage:**
  every goal has at least one scenario a reader can judge without opening code,
  and every spec includes at least one failure or edge-path scenario.
- **Observable behaviour, never the diff:**
  state what the plugin does or outputs ("rejects unknown option with exit code 2"),
  not implementation mechanics ("add an `if` check in `cli.py`") that anchor implementers prematurely.
- **Value-free scenario names:**
  name scenarios neutrally (`"Omitted version"` rather than `"Latest by default"`)
  so later delta edits modify behaviour without breaking scenario identity.
- **Verified against runs:**
  acceptance is proven by executing commands, smoke tests, and clean-context subagent runs,
  never by reading the diff.

## Change-package artifacts and lightweight mapping

Keep each artifact in a change package focused on its own job:

| Artifact | Owns | Must never hold |
| --- | --- | --- |
| **Proposal** | End state, affected catalogs/clients/components, and `## Acceptance` (`**Becomes true:**` and `**Stays true:**` checkable items) | Implementation approach, ordered steps, or duplicated spec rules |
| **Delta specs** | Additions, modifications, or removals to Tier 1/Tier 2 normative specs | Internal code design or file-by-file tasks |
| **Design** *(omit on wording-only edits)* | Chosen approach, approach-specific invariants with `Checked by ...`, affected `com.*`/generated files, and rejected alternatives | Restated goal, ordered implementation steps, or secrets |
| **Tasks** *(written only after spec approval)* | Ordered implementation steps, each naming its verification and closed scenarios, ending with adapter generation, plugin/skill checks, full check, behavioural runs, and `clients-validate` | Pre-approval specs or an automatic archive/freeze task |

For lightweight projects without a specification framework,
map the four universal answers and quality rules onto five headings in `SPEC.md` / `PLAN.md`
(or agree the same four answers in plan mode before editing):
`## Done when`, `## Not doing`, `## Delivers`, `## Pre-authorised`, and `## Scenarios`.

## Approval gates, freezing, and drift resolution

Run SDD changes through two distinct human gates:

1. **Spec approval gate (before implementation):**
   A human maintainer reviews the proposal, optional design, and delta specs
   before writing the task list or editing files under `skills/`, `mcp/`, `hooks/`, or client `agents/`.
   In pull-request workflows, bind approval with a verifiable marker or label
   covering a hash of all unarchived change files **except** `tasks.md`,
   so modifying the spec clears approval while ticking tasks keeps approval intact.
2. **Implementation acceptance and freeze (after verification):**
   After deterministic checks pass, required behavioural tests run and report scores,
   independent code review passes, and the human maintainer accepts the change,
   freeze the record according to the adopted lifetime:
   - Under `spec-anchored` (or delta-based tools such as OpenSpec): archive deltas into living specs
     and enforce an unarchived-change check (`spec-archived`) that stays red until deltas are archived;
   - Under `spec-first` (per-change `SPEC.md` / `PLAN.md`): fold any lasting invariants into living docs
     or delete the temporary per-change file before merge.
   Treat any commit after the freeze commit as reopening the change.

**Resolving specification drift:**
When a living spec disagrees with shipped skills, scripts, or manifests,
treat the specification as an active source of falsehood that will mislead the next agent.
Stop normal work on that component and resolve the contradiction explicitly
by updating the spec, fixing the shipped component through a change, or deleting the obsolete spec.

**Tool-upgrade hygiene for root-as-plugin repositories:**
Upgrading specification tooling (for example `openspec init` or `openspec update`) often regenerates internal workflow skills under `.agents/skills/*/SKILL.md`
without `metadata.internal: "true"`, which immediately exposes internal SDD workflows to external skill installers.
Wrap every tool upgrade recipe with an idempotent post-update marker script (such as `mark-internal-skills`)
and keep the plugin isolation check enforcing `metadata.internal: "true"` on all non-`skills/` skill files.
