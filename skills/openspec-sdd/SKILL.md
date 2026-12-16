---
name: openspec-sdd
description: >-
  [Harness Markdown] Composable harness design for OpenSpec Spec-Driven
  Development (SDD) and defensive CI/CD archive gates. Covers fluid delta
  specs, spec/design/tasks mutability tiers, architecture-aligned spec
  layouts, in-PR archive gates, and fork-safe label automation, leaving general
  layers open. Use when designing or auditing an OpenSpec SDD workflow; not for
  authoring individual feature changes or routine coding.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# OpenSpec Spec-Driven Development

This document designs the **OpenSpec Spec-Driven Development (SDD) layer**
and its **defensive CI/CD verification and approval machinery**.
It is reference data for designing or auditing a project's SDD workflow,
not an operational file loaded during routine feature coding.
Nothing here authorises an outward action;
permissions to push, label, or comment are set in the project's own authority rules.

Because hub designs compose,
this design governs only the OpenSpec SDD layer—delta-spec conventions and explicit harness departures,
an observe-first setup flow, three-tier artifact mutability (`spec` / `design` / `tasks`),
architecture-aligned `openspec/specs/` layouts, default exclusion of repository governance,
pinned CLI hygiene, in-PR archiving with a withheld archive gate,
and optional fork-safe recorded approval automation—and
leaves entrypoint budgets, formatting/linting, sandboxing, secret scanning, dependencies,
branching, commit style, issue forms, release packaging, skill-installer isolation,
and general code review to the project's general harness.

**Human-only SDD decisions:**
adopting OpenSpec, approving the proposed `openspec/specs/` architecture map,
and deciding whether governance changes stay spec-less;
setting `spec`/`design` edit policies and `combined` vs. `split` request shapes;
approving behavioural requirements (`spec`) and closing implementation review before archiving;
configuring branch rulesets, required checks, protected CI tokens, and platform labels;
and relaxing any strict validation, archive gate, or privileged workflow security bound.

## Premises and Design Philosophy

These topic-scoped premises shape every decision below;
re-evaluate them whenever the project's conditions change:

- **Living contracts past one release:**
  downstream users or future agents rely on stable behaviour across sessions,
  making `openspec/specs/` durable behavioural truth;
  throwaway experiments skip living specs until kept.
- **Asymmetric risk across artifacts:**
  only `specs/` deltas merge into permanent truth (`openspec/specs/`),
  while `design.md` and `tasks.md` are change-local scaffolding that archive into history.
  Locking all three equally punishes empirical learning during coding.
- **Untrusted PR inputs vs. privileged automation:**
  CI validates pull or merge requests from forks under read-only tokens,
  while any label or comment state machine with write scope stays isolated on the default branch.
- **Volatile OpenSpec CLI:**
  subcommands, flags, and generated skills evolve across releases,
  so harnesses pin one version and read live `--help` rather than caching flags in prose.

OpenSpec is a lightweight agreement layer built on four principles:
*fluid not rigid* (actions rather than locked waterfall phases),
*iterative not waterfall* (artifacts revise as coding reveals facts),
*easy not complex* (progressive rigor),
and *brownfield-first* (changes express deltas against existing truth instead of rewriting monolithic PRDs).
Its engine separates **living truth** (`openspec/specs/<capability>/spec.md`)
from **isolated change folders** (`openspec/changes/<id>/`),
models edits as `ADDED` / `MODIFIED` / `REMOVED` / `RENAMED` delta specs,
and drives authoring via a YAML-defined artifact dependency graph
(the **OPSX** action schema, exposed via generated `/opsx:*` commands),
where `specs` and `design` depend on `proposal` in parallel and feed `tasks` -> `apply`.
The CLI supplies deterministic scaffolding, DAG status, validation, and archive folding while staying VCS-neutral.
Unlike feature-snapshot tools such as Spec Kit—which store numbered `specs/NNN-name/` snapshots
beside a global constitution without a native living-spec merge or structural validator—OpenSpec
maintains one living capability truth across time.

Where this harness departs from an OpenSpec default, the departure and its premise are explicit:

| Aspect | OpenSpec Native Model | This Harness Default | Rationale and Premise |
|---|---|---|---|
| **Truth vs. change model** | `openspec/specs/` living truth + `changes/` deltas + OPSX DAG | Kept unchanged | Works with OpenSpec's grain |
| **CLI owns files** | `openspec new/status/validate/archive` manage structure | Kept unchanged (wrapped locally for safety) | Deterministic structure + atomic guardrails |
| **Brownfield non-backfilling** | Specify only capabilities a change creates or modifies | Kept unchanged | Avoids speculative spec debt on untouched legacy code |
| **Artifact mutability** | Fluid revision of upstream artifacts during `apply` | **Three-tier gradient** (`spec` gated, `design` flexible by default, `tasks` free) | Protects living truth (`specs/`) without slowing `design` or `tasks` |
| **Archive timing** | Team guide leans toward post-merge archiving | **Intentional departure: in-PR archiving + withheld archive gate** | Post-merge archive bots require `contents: write` / branch-protection bypass; in-PR archiving keeps `main` clean with zero write bots (post-merge manual archiving remains an explicit opt-in) |
| **Early `tasks.md` generation** | `/opsx:propose` drafts `proposal`, `specs`, `design`, and `tasks` together | Non-binding in Baseline; excluded from approval hash in Tier 2 (along with `design.md` by default) | Prevents routine task edits from invalidating human contract approval |

## Collaborative Setup Flow

Inspect the repository before asking questions;
never ask the user to confirm facts visible in git, CI config, or directory layout.

### 1. Observe from the repository

Read without modifying files:
hosting platform and default branch (`git remote -v`, `git symbolic-ref refs/remotes/origin/HEAD`);
existing `openspec/` directory, `openspec/config.yaml`, custom schemas, pinned CLI version, and generated skills;
existing CI workflows (`.github/workflows/` or `.gitlab-ci.yml`) and any summary gate job;
repository scripting language (Python, Node/TypeScript, Deno, etc.);
and risk/trust signals (public vs. private visibility, fork contributors, external consumers,
data migrations, security-critical surfaces, or unattended agent runs).

### 2. Design and confirm the `openspec/specs/` architecture map

Inspect real modules, bounded contexts, APIs, or shipped component catalogs.
Draft a concrete proposed `openspec/specs/` tree with domain boundary rules—confirming
untouched legacy modules will not be backfilled—and present it to the human maintainer for approval.
Record the agreed taxonomy and ownership rules in `.agents/knowledge/spec-workflow.md`
(and optionally a project skill) so every future session knows where specs live.

### 3. Settle open policy choices with project-fact defaults

Batch remaining unresolved choices, stating one recommended default derived from observed repo facts
and its trade-off:

1. **Governance exclusion:**
   *Default:* keep harness docs, CI workflows, linters, templates, and repo scripts out of `openspec/specs/`
   (ordinary repo-maintenance PRs skip OpenSpec; major internal refactors may use `skip_specs: true`).
   Ask whether any internal tooling ships as a product needing living specs.
2. **Mutability permissions for `spec` and `design`:**
   - `spec` (and `proposal` capability scope): *Default:* human agreement required before altering agreed contracts
     (bidirectional autonomous edits only on explicit opt-in for rapid internal prototyping).
   - `design`: recommend **modify first when a clearly better approach appears and report rationale on completion**
     for typical repos, or **human pre-approval** when high architectural irreversibility applies
     (schema migrations, public wire formats, security boundaries).
   - `tasks`: fixed as zero-cost agent-owned execution planning.
3. **Request shape (`combined` vs. `split`):**
   *Default:* `combined` (proposal, implementation, and archive in one PR/MR).
   Offer `split` (pure-spec request with zero completed tasks merges first, followed by implementation requests
   until the final request archives) when multi-week features or separate spec/code owners warrant it.
4. **CI/CD governance tier (Baseline vs. Tier 2 Recorded Approval):**
   *Default (Baseline):* strict OpenSpec validation + withheld archive gate (zero write tokens),
   with contract approval recorded conversationally.
   Recommend **Tier 2 Recorded Approval** (`spec:pending` / `spec:approved` / `spec:archived` labels)
   for repos accepting fork PRs, async multi-approver reviews, or unattended agents;
   derive whether `design.md` is excluded from the approval hash (default) or included (`--lock-design`) from choice 2.
5. **Archive executor:**
   *Default:* implementer archives on the branch via the guarded local script once implementation review closes
   (branch holder or maintainer archives fork PRs); alternative is maintainer-only archiving.
6. **Script adaptation:**
   adapt [assets/spec_changes.py](assets/spec_changes.py) directly on Python 3.10+,
   or use it as the specification to port into the repository's existing scripting language.

## Core Invariants and Repository Footprint

Six invariants hold across the SDD layer:

1. **Minimal observable living specs; governance excluded by default.**
   `openspec/specs/` states only observable outcomes (free of internal steps) and excludes repo harness/CI machinery unless opted in.
2. **Three-tier mutability protects `spec` without slowing `design` or `tasks`.**
   Agents revise `tasks.md` freely, follow the project's `design` rule, and get human agreement before altering `spec` contracts;
   completion is judged by executable `spec` scenarios, never by deleting tasks.
3. **Architecture-aligned layout recorded in project knowledge.**
   The confirmed `openspec/specs/` tree mirrors real codebase domains in `.agents/knowledge/spec-workflow.md`
   and never backfills untouched legacy modules.
4. **In-PR archiving with a green waiting state in combined mode.**
   Changes archive on their branch before merging, enforced by a withheld required archive gate with no `contents: write` CI archive bot.
5. **Runtime falsifiability and immediate drift resolution.**
   Every requirement scenario is verified by execution (never diff inspection);
   any `openspec/specs/` vs. code mismatch halts domain work until resolved.
6. **Privileged recorded-approval automation never executes request code and fails closed.**
   Tier 2 label/comment jobs run only from the default branch, parse metadata as data, authenticate comment authors,
   reject symlinks/submodules, and attempt to remove `spec:approved` on mismatch, withdrawal, or failure
   (requiring human reconciliation before merge if sync fails).

Typical SDD file footprint (omit Tier 2 files in Baseline mode and custom schemas when `config.yaml` suffices):

```text
openspec/
  config.yaml                       thin project context, schema pointer, apply/archive guidance
  schemas/<name>/schema.yaml        optional custom schema when repeated domain skeletons emerge
  specs/<domain>/spec.md            architecture-aligned living truth (updated only via archive)
  changes/<slug>/                   active change: .openspec.yaml, proposal.md, design.md, specs/, tasks.md
  changes/archive/<date>-<slug>/    immutable historical record of completed changes
.agents/
  knowledge/spec-workflow.md        authoritative contract: spec layout map, mutability rules, CI facts
  skills/<optional-spec-skill>/     optional project skill routing agents to spec layout and workflow
  skills/openspec-*/SKILL.md        pinned CLI-generated skills (synced with pinned CLI version)
scripts/
  spec_changes.*                    adapted helper for status, check, archive, approval, and label plans
.github/workflows/ or .gitlab-ci.yml
  openspec-checks / spec-ci         read-only validation + withheld archive gate (Baseline)
  spec-labels (Tier 2 only)         default-branch-scoped label and approval-record automation
```

## Artifact Authority, Knowledge, and CLI Hygiene

- **One authoritative workflow contract:**
  store the confirmed `openspec/specs/` map, domain ownership table, governance exclusion choice,
  `spec`/`design`/`tasks` edit rules, PR shape, archive executor, and CI gate names
  in `.agents/knowledge/spec-workflow.md`, routed from the repo entrypoint with a clear `Read when` trigger.
- **Thin `openspec/config.yaml`:**
  hold concise project `context:`, per-artifact `rules:`, and `operations.apply`/`operations.archive`
  pointers to `.agents/knowledge/spec-workflow.md`;
  promote to `openspec/schemas/<name>/schema.yaml` only when repeated patterns outgrow config rules.
- **Single source of truth and precedence:**
  issues and PRs link to the branch change directory rather than duplicating spec prose.
  When generated `.agents/skills/openspec-*` instructions conflict with `.agents/knowledge/spec-workflow.md`
  (such as pre-review archiving or unchecked tasks), the project contract wins.
  Repositories distributing public skills from `skills/` pair this with their plugin/hub isolation rule
  so generated `.agents/skills/` stay hidden from external installers.
- **Pinned CLI and non-interactive environment:**
  pin one OpenSpec CLI version in the toolchain or lockfile so local checks, generated skills, and CI match.
  Export `OPENSPEC_NO_UPDATE_CHECK=1`, `OPENSPEC_TELEMETRY=0`, `DO_NOT_TRACK=1`, `PAGER=cat`, and `NO_COLOR=1`
  in task runners and CI.
  Agents run `openspec --help` and subcommand `--help` in-session rather than relying on cached CLI flags.

Read [references/openspec-model-and-design.md](references/openspec-model-and-design.md)
for the OpenSpec vs. Spec Kit comparison, three-tier artifact calibration, architecture-aligned taxonomy rules,
thin config vs. custom schemas, and falsifiability craft.

## Specify-to-Archive Lifecycle and Local Verification

In the default **`combined`** lifecycle:

1. **Explore and Propose:**
   optionally explore first, scaffold via `openspec new change <slug>`,
   and draft minimal observable `specs/`, `proposal.md`, and optional `design.md` (omitted when trivial).
2. **Contract Alignment:**
   obtain human agreement on `proposal` scope and `specs/` (plus `design` if pre-approved),
   keeping `spec` open to reality checks if implementation uncovers impossible assumptions.
3. **Autonomous Planning and Implementation:**
   maintain `tasks.md` freely, implement work with tests in logical groups,
   update `design.md` per the agreed rule, and keep `openspec validate --all --strict --no-interactive` green.
4. **Runtime Verification and Ready (Unarchived):**
   verify every `spec` scenario by execution (explicitly reporting anything unexecuted as unverified),
   then mark the PR/MR ready while the change stays unarchived so the withheld archive gate holds merge cleanly.
5. **Review Closing and In-PR Archive:**
   once review closes, reconcile comments and run `spec_changes archive`
   (because `openspec archive <name> --yes` only warns on open tasks, the wrapper refuses open tasks
   or dirty `openspec/` trees, passes `--skip-specs` when `.openspec.yaml` sets `skip_specs: true`,
   validates strictly, restores `openspec/` atomically on failure, and commits when given `--message`).
   Require strict validation and the archive gate to pass;
   a maintainer reviews the resulting living specs against the agreed delta before merge
   (Tier 2's `spec:archived` label verifies the delta hash, not the resulting living specs).

In the optional **`split`** lifecycle,
a pure-spec request (zero ticked tasks) merges while the change remains active in `openspec/changes/`;
implementation requests are then held by the archive gate once tasks begin until the final request archives.

**Post-archive immutability and drift:**
never edit `openspec/changes/archive/`; any commit after the archive commit reopens review.
When living `openspec/specs/` disagrees with live code, halt feature work on that domain
and fix the code, open a delta change, or retire obsolete capabilities with `retire_capabilities: true`.

## Defensive CI/CD Gates and Reference Assets

Isolate untrusted PR execution from privileged tokens:
run strict validation and archive verdicts under `contents: read`,
and run any writable label/comment automation exclusively on trusted default-branch code
reading PR/MR trees via REST API or raw git plumbing without checking out head code.

- **Strict validation and optional skill-sync drift gate (`checks / spec` / `spec:check`):**
  uses in-job diff filtering (never workflow-level `on.paths:`, which stalls required summary checks)
  to run `spec_changes check` (`openspec validate --all --strict --no-interactive`):
  exit `2` (validation or tool error) fails red;
  exit `1` (`awaiting-archive` / `draft-withheld`) warns on PRs while leaving merge blocking to the archive gate;
  default-branch pushes fail if any blocking active change remains outside `archive/`.
  Optionally re-runs generated skill sync to catch CLI drift.
- **Withheld required archive gate (`checks / spec-archived` / `spec:archive`):**
  on GitHub PRs targeting the default branch, checks out the **base commit**,
  fetches PR head objects without checkout, and runs the base branch's `spec_changes check --no-validate`
  with `--shape combined|split` and `--draft` (withholding on drafts so a draft pass never carries over).
  A carrier job reports green `checks / awaiting-archive` while waiting,
  switching to required `checks / spec-archived` once archived.
  On GitLab combined mode, a `.post` manual job with `allow_failure: false` puts the pipeline
  into *blocked* state under **Pipelines must succeed** (protect CI files and helper with required owner review;
  GitLab split mode fails while implementation awaits archive).
- **Optional Tier 2 hash-bound approval tracking (`spec-labels`):**
  maintains `spec:pending`, `spec:approved`, `spec:archived` (and optional `spec:skipped`),
  verifies write-permission approvers, binds approval in one author-authenticated bot comment
  to a deterministic hash of own unarchived changes + target living specs
  (excluding `tasks.md`, and excluding `design.md` unless `--lock-design` is enabled),
  verifies clean `spec:approved` -> `spec:archived` transitions via change-blob hashes,
  rejects symlinks or submodules, and fails closed (`if: failure()`) on mismatch or withdrawal.
  Only humans add or withdraw `spec:approved`; agents read labels without writing them,
  and CI never pushes archive commits or runs comment commands.
- **Deliberately not mechanically gated:**
  whether `spec` requirements are minimal and non-prescriptive, whether scenarios cover failure modes,
  and whether a `design.md` change was justified; judge those via human review and runtime evidence.

Read [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md)
for full Baseline vs. Tier 2 CI architecture, placeholder mappings, and rollout order.
All bundled assets below are **reference copies** to adapt into the target repository under an agreed plan—never run them in place:

- [assets/spec_changes.py](assets/spec_changes.py): standalone Python 3.10+ helper (`status`, `check`, `archive`, `snapshot`, `labels`, `approval`) with `--shape combined|split`, `--lock-design`, symlink rejection, and atomic archive rollback.
- [assets/github/spec-checks.yml](assets/github/spec-checks.yml): GitHub Actions Baseline validation and base-checkout withheld archive gate.
- [assets/github/spec-labels.yml](assets/github/spec-labels.yml): GitHub Actions Tier 2 fork-safe `pull_request_target` label and approval-record workflow.
- [assets/github/labels-spec.json](assets/github/labels-spec.json): GitHub `spec:*` label definitions.
- [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml): GitLab CI fragment for `spec:check`, blocked manual `spec:archive`, and Tier 2 default-branch scheduled `spec:labels`.
- [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json): GitLab `spec:*` label definitions.

## Keeping Specs and Tooling in Sync

Maintain four explicit sync pairs:

- codebase architecture <-> recorded `openspec/specs/` layout in `.agents/knowledge/spec-workflow.md` (and/or project skill);
- living `openspec/specs/` <-> shipped product behaviour (in-PR archive + immediate drift rule);
- pinned OpenSpec CLI version <-> generated `.agents/skills/openspec-*` + `openspec/config.yaml` / custom schemas;
- `.agents/knowledge/spec-workflow.md` <-> CI job names, required check names, and label taxonomy.

Re-evaluate the `openspec/specs/` domain tree whenever major subsystems appear,
and re-run `openspec --help` plus skill sync whenever bumping the pinned OpenSpec CLI version.

## Sources

- `Fission-AI/OpenSpec` (<https://github.com/Fission-AI/OpenSpec>) — native SDD philosophy
  (`fluid / iterative / easy / brownfield-first`), `specs/` vs. `changes/` model, Delta Specs,
  OPSX YAML-schema DAG, `skip_specs: true`, `retire_capabilities: true`, and team workflow.
- `github/spec-kit` (<https://github.com/github/spec-kit>) — contrasting feature-snapshot SDD model
  (`constitution` + numbered `specs/NNN-name/` without native delta merge or structural validator).
- `hoshiori-dev/harness.md` (<https://github.com/hoshiori-dev/harness.md>) — withheld archive gate
  (`checks / spec-archived` / `awaiting-archive`), GitLab blocking manual `.post` gate,
  fork-safe `pull_request_target` / scheduled GitLab label automation, and guarded archiving.
- `hoshiori-dev/pro-designer` (<https://github.com/hoshiori-dev/pro-designer>) — conversational Baseline tier,
  telemetry-free task-runner defaults, and optional 1-to-1 component spec pairing.
- `ryan-minato/skills` (<https://github.com/ryan-minato/skills>) — `combined` vs. `split` PR shapes,
  base-checkout `archive-verdict`, stacked-PR own-change scoping, author-authenticated approval records,
  in-job path filtering, and skill-sync drift detection.
- `ryan-minato/skills` (`great-skill-writing`, <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>) — value test, one default per decision, weakest-model-floor calibration, validation loops, and pruning.
- `ryan-minato/skills` (`agentic-writing`, <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>) — splitting files by loading frequency, explicit `Read when` triggers, keeping *why* on judgement rules, positive framing, single source of truth, and live `--help` over prose caches.
