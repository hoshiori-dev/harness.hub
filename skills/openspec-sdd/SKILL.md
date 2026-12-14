---
name: openspec-sdd
description: >-
  [HARNESS.md] A composable, single-topic agent harness design for OpenSpec
  Spec-Driven Development (SDD) and its defensive CI/CD gates. Grounds the
  harness in OpenSpec's fluid delta-spec model, defines a three-tier mutability
  gradient across spec, design, and tasks, guides architecture-aligned spec
  layouts recorded in project knowledge, marks intentional departures from
  OpenSpec defaults (such as in-PR archiving and withheld merge gates), and
  provides ready-to-adapt verification and CI/CD reference assets, leaving
  general repository layers open.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# OpenSpec Spec-Driven Development

This file designs only the **OpenSpec Spec-Driven Development (SDD) layer**
and its **defensive CI/CD verification and approval machinery**.
It serves maintainers and teams adopting OpenSpec who want specifications
to act as minimal, durable behavioural contracts—kept aligned with the codebase's real architecture—
without crushing OpenSpec's fluid iteration under unnecessary process,
and without letting unarchived changes or unsafe fork workflows reach the default branch.
It is a reference—read from this address or handed to an agent—when designing
or revising a project's SDD workflow,
and is not loaded by agents on ordinary feature tasks.

Because hub designs compose,
this design enforces only the **minimum viable constraints** for OpenSpec SDD
and its CI/CD automation,
leaving orthogonal repository concerns to the project's own harness
or companion hub entries:

- **Governed here:**
  OpenSpec's native delta-spec model and explicit, justified harness departures;
  a collaborative observe-first decision flow with project-fact-derived defaults;
  three-tier artifact mutability (`spec` hard contract, `design` flexible high-level guidance, `tasks` autonomous agent planner);
  architecture-aligned `openspec/specs/` layouts recorded in project knowledge
  or skills;
  default exclusion of repository governance from `openspec/specs/`;
  pinned CLI hygiene and subordination of generated OpenSpec skills;
  in-PR archiving enforced by a no-standing-failure withheld archive gate;
  and optional fork-safe recorded approval automation plus ready-to-adapt assets.
- **Left to the project or companion harness:**
  general entrypoint line budgets, formatting and lint stacks,
  container sandboxing, secret scanning, dependency management,
  branching conventions, commit message syntax, issue tracker forms,
  release packaging, skill-installer isolation rules,
  and general code review outside spec gates.

These SDD decisions always stay with a human maintainer:

- adopting OpenSpec, approving the proposed `openspec/specs/` architecture map,
  and deciding whether governance changes stay spec-less;
- setting `spec` and `design` modification permissions and choosing between
  `combined` and `split` pull- or merge-request shapes;
- approving new or modified behavioural requirements (`spec`) and closing
  implementation review before archiving;
- configuring branch rulesets, required checks, protected CI tokens,
  and repository labels on the hosting platform;
- relaxing any strict validation, archive gate, or privileged workflow security bound.

## How to use this file

Weigh this design against the repository before copying any path, script, or workflow.
Start by inspecting the repository and walking through the **Collaborative Decision Flow**
with the project owner before scaffolding `openspec/` or CI files.
Pair this partial design with the project's general harness for formatting,
secret scanning, branching, commits, and code review.
Adapt the bundled reference assets into the project's own codebase;
never execute an asset in place from this entry's directory.
Nothing in this file authorises an outward action:
what an agent may push, label, or comment is settled in the project's Authority layer.

## OpenSpec Philosophy and Intentional Departures

OpenSpec is a **lightweight agreement layer** built on four principles:
*fluid not rigid* (commands are actions, not locked waterfall phases),
*iterative not waterfall* (artifacts revise naturally as implementation reveals facts),
*easy not complex* (progressive rigor: keep most specs lite unless risk demands full rigor),
and *brownfield-first* (changes express deltas against existing truth rather than rewriting monolithic PRDs).

Its native engine separates **living truth** (`openspec/specs/<capability>/spec.md`)
from **isolated change folders** (`openspec/changes/<id>/`),
models change edits as `ADDED` / `MODIFIED` / `REMOVED` / `RENAMED` delta specs,
and drives authoring through a YAML-defined artifact dependency graph (known as the **OPSX** action schema, exposed to sessions via generated `/opsx:*` slash commands),
where `specs` and `design` both depend on `proposal` in parallel and feed `tasks` → `apply`.
The OpenSpec CLI supplies deterministic scaffolding, DAG state, validation, and archive folding,
while remaining VCS-neutral (never committing, branching, or pushing on its own).
Unlike feature-snapshot tools such as Spec Kit—which store numbered `specs/NNN-name/` snapshots
beside a global constitution without a built-in living-spec merge or structural validator—
or IDE-locked workflows, OpenSpec keeps one living capability truth across time.

A harness should work **with** OpenSpec's grain rather than fighting it.
Where this design departs from an OpenSpec default, it states the departure, premise, and cost:

| Aspect | OpenSpec Native Model | This Harness Default | Standing & Premise |
|---|---|---|---|
| **Truth vs. change model** | `openspec/specs/` living truth + `changes/` deltas + OPSX action DAG | Kept unchanged | Faithful to OpenSpec |
| **CLI owns files** | `openspec new/status/validate/archive` manage structure | Kept unchanged (wrapped locally for safety) | Faithful to OpenSpec |
| **Brownfield non-backfilling** | Specify only capabilities a change creates or modifies | Kept unchanged | Faithful to OpenSpec |
| **Artifact mutability** | Fluid revision of upstream artifacts during `apply` | **Differentiated three-tier gradient** (`spec` gated, `design` flexible by default, `tasks` free) | Protects living truth (`specs/`) without slowing `design` or `tasks` |
| **Archive timing** | Official team guide leans toward post-merge archiving | **Intentional departure: in-PR archiving + defensive withheld archive gate** | Post-merge CI archive bots require `contents: write` / branch-protection bypass and add security surface; in-PR archiving keeps `main` clean without write bots (post-merge manual archiving remains an explicit opt-in departure) |
| **Early `tasks.md` generation** | The `/opsx:propose` slash command drafts `proposal`, `specs`, `design`, and `tasks` together | In baseline conversational mode, keep early drafts as non-binding; in recorded-hash mode, exclude `tasks.md` (and by default `design.md`) from the approval hash | Prevents task edits from invalidating human contract approval |

## Collaborative Decision Flow

Always inspect the repository before asking questions.
Never ask the user to confirm facts already visible in git, CI config, or directory layout.

### 1. Observe from the repository

Read without writing:
- Hosting platform and default branch (`git remote -v`, `git symbolic-ref refs/remotes/origin/HEAD`).
- Existing `openspec/` directory, `openspec/config.yaml`, custom schemas, pinned CLI version, and generated skills.
- Existing CI workflows (`.github/workflows/` or `.gitlab-ci.yml`) and any summary gate job.
- Repository management-script language and toolchain (Python, Node/TypeScript, Deno, etc.).
- Project risk and trust signals: public vs. private visibility, fork contributors, external downstream consumers,
  data migrations, security-critical surfaces, or autonomous/unattended agent runs.

### 2. Design and present the `openspec/specs/` architecture map

Before creating any spec, inspect the repository's real modules, bounded contexts,
APIs, or shipped component catalogs.
Draft a concrete proposed `openspec/specs/` directory tree and domain boundary rules—explaining
what belongs in each domain and confirming no untouched legacy module will be backfilled—and
**show this proposed layout to the user for adjustment and approval**.
Once agreed, record the taxonomy and ownership rules in `.agents/knowledge/spec-workflow.md`
(and/or a project skill) so future agents and humans always know where each spec lives.

### 3. Settle open policy choices with project-fact defaults

Batch any remaining decisions that repo evidence did not settle,
always stating one **recommended default derived from the project's facts** and one-sentence trade-offs:

1. **Project governance exclusion:**
   *Default:* keep agent harness docs, CI workflows, linters, templates, and repo scripts out of `openspec/specs/`
   (ordinary PRs skip OpenSpec; major internal refactors may use `skip_specs: true` change records).
   Ask whether any internal tooling itself ships as a product requiring living specs.
2. **Mutability permissions for `spec` and `design`:**
   - `spec` (and `proposal` capability scope): *Default:* human agreement required before changing agreed contracts
     (bidirectional autonomous edits only if the user explicitly opts in for rapid internal prototyping).
   - `design`: derive the recommended default from Step 1 risk signals—recommend
     **modify first when a clearly better approach appears and report with rationale on completion**
     for typical projects,
     or **human pre-approval before changing `design.md`** when the repo carries high architectural irreversibility
     (schema migrations, public wire formats, security boundaries).
   - `tasks`: fixed as zero-cost agent-owned execution planning (no human approval needed to reorder, split, or rewrite steps).
3. **Pull- or merge-request shape (`combined` vs. `split`):**
   *Default:* `combined` (proposal, implementation, and archive travel in one request).
   Offer `split` (a pure-spec request with zero completed tasks merges first, followed by implementation requests
   until the final request archives) when multi-week features or separate spec/code owners warrant it.
4. **CI/CD governance tier (Baseline vs. Recorded Approval):**
   *Default (Baseline):* strict OpenSpec validation + withheld archive gate (`zero write tokens`),
   with human contract approval recorded conversationally.
   Recommend **Opt-in Recorded Approval** (`spec:pending` / `spec:approved` / `spec:archived` label state machine)
   when the repository accepts external fork PRs, uses asynchronous multi-approver reviews, or runs unattended agents;
   when chosen, derive whether `design.md` is excluded from the approval hash (default) or included (`--lock-design`)
   from decision 2 above.
5. **Who archives after review:**
   *Default:* implementer archives on the branch via the guarded local script once implementation review closes
   (and the branch holder or maintainer archives fork PRs); alternative is maintainer-only archiving.
6. **Script adaptation:**
   adapt [assets/spec_changes.py](assets/spec_changes.py) directly when the project uses Python 3.10+,
   or treat it as the specification to port into the project's existing management-script language.

## Context

These topic-scoped premises shape every decision below;
re-evaluate them whenever a project's conditions shift:

- **Living contracts past one release:**
  downstream users or future agents rely on stable behaviour across sessions,
  making `openspec/specs/` the durable behavioural truth.
  Throwaway experiments skip formal living specs until kept.
- **Asymmetric risk across artifacts:**
  only `specs/` deltas merge into permanent system truth (`openspec/specs/`),
  whereas `design.md` and `tasks.md` are change-local scaffolding that archive into history.
  Locking all artifacts equally punishes empirical learning during coding.
- **Untrusted PR inputs vs. privileged automation:**
  CI validates pull or merge requests from contributors or forks using read-only tokens,
  while any label/comment state machine with write access must remain isolated on the default branch.
- **Volatile OpenSpec CLI:**
  OpenSpec subcommands, flags, and generated skill templates evolve across releases,
  so harnesses pin one version and read live `--help` rather than relying on stale prose caches.
- **Orthogonal repository context (left external):**
  language runtime, test frameworks, containers, release publishing,
  and general team workflows belong to the project's general harness.

## Invariants

1. **Living specs hold minimal observable contracts; governance stays out unless chosen.**
   `openspec/specs/` specifies only *what* the system must observably do (like TDD outcome expectations),
   free of internal implementation steps, and excludes repository harness/CI machinery by default.
   Enforced by artifact rules, strict validation, and the agreed domain scope table.
2. **Three-tier mutability protects `spec` without handcuffing `design` or `tasks`.**
   Agents revise `tasks.md` freely at zero cost, follow the project's `design` rule
   (defaulting to modify-and-report when a clearly better option emerges),
   and obtain human agreement before altering agreed `spec` contracts or capability scope;
   completion is judged against executable `spec` scenarios, never by deleting tasks.
   Enforced by `.agents/knowledge/spec-workflow.md` and optional hash-bound CI checks.
3. **Spec layout mirrors real architecture and is recorded in project knowledge.**
   The `openspec/specs/` hierarchy is designed to match actual codebase domains, confirmed with the user,
   and documented in `.agents/knowledge/spec-workflow.md` (and/or a project skill);
   untouched legacy modules are never backfilled.
   Enforced during setup and entropy sync checks.
4. **In-PR archiving with a waiting state in combined mode.**
   Changes archive on their branch before merging toward the default branch (under `combined`,
   or once implementation starts under `split`), using a withheld required archive gate
   that stays green while waiting in combined mode; CI holds no `contents: write` archive bot.
   Enforced by the archive gate and read-only validation jobs.
5. **Runtime falsifiability and immediate drift resolution.**
   Every requirement carries scenarios verifiable by running tests, commands, or observable checks
   (never by reading diffs); any mismatch between `openspec/specs/` and live code is an active falsehood
   resolved before further work on that domain.
   Enforced by verification rules and pre-change spec checks.
6. **Privileged recorded-approval automation never executes request code and fails closed.**
   When Tier 2 recorded approval is enabled, label/comment jobs run solely from the default branch,
   parse request metadata strictly as data, authenticate comment authors, reject symlinks or submodules,
   and attempt to remove `spec:approved` on mismatch, withdrawal or failure.
   A failed sync requires human reconciliation before merge.
   Enforced by workflow permissions, author-filtered record parsing, and `if: failure()` guards.

## File Structure

Paths below show the SDD boundary; omit Tier 2 label files in Baseline mode
and omit custom schemas when using `spec-driven` with `openspec/config.yaml`:

```text
openspec/
  config.yaml                       thin project context, schema pointer, apply/archive guidance
  schemas/<name>/schema.yaml        optional custom schema when fixed domain skeletons emerge
  specs/<domain>/spec.md            architecture-aligned living truth (edited only via archive)
  changes/<slug>/                   active change: .openspec.yaml, proposal.md, design.md, specs/, tasks.md
  changes/archive/<date>-<slug>/    historical record of completed changes
.agents/
  knowledge/spec-workflow.md        authoritative contract: spec layout map, mutability rules, CI facts
  skills/<optional-spec-skill>/     optional project skill routing agents to the spec layout & workflow
  skills/openspec-*/SKILL.md        pinned CLI-generated skills (kept synced with CLI version)
scripts/
  spec_changes.*                    adapted helper for status, check, archive, approval, and label plans
.github/workflows/ or .gitlab-ci.yml
  openspec-checks / spec-ci         read-only validation + withheld archive gate (Baseline)
  spec-labels (Tier 2 only)         default-branch-scoped label and approval-record automation
```

## Environment

- **Pin the OpenSpec CLI and suppress interactive chatter.**
  Pin one OpenSpec CLI version in the project's toolchain or lockfile so local checks,
  generated skills, and CI match. Export `OPENSPEC_NO_UPDATE_CHECK=1`, `OPENSPEC_TELEMETRY=0`,
  `DO_NOT_TRACK=1`, `PAGER=cat`, and `NO_COLOR=1` in task runners and CI.
- **Verify live CLI syntax instead of caching flags in prose.**
  Agents run `openspec --help` and subcommand `--help` in-session before scaffolding or archiving,
  because CLI flags and generated skill names evolve across releases.
- **Isolate untrusted PR execution from privileged tokens.**
  Run strict validation and archive verdict checks under `contents: read`;
  run any writable label/comment automation exclusively on trusted default-branch code
  reading PR/MR trees via REST API or raw git plumbing without checking out head code.

## Knowledge

- **Record the agreed architecture map and contract in one place.**
  Store the approved `openspec/specs/` directory layout, domain ownership table,
  governance exclusion choice, `spec`/`design`/`tasks` mutability rules, PR shape,
  archive executor, and CI gate names in `.agents/knowledge/spec-workflow.md`
  (and optionally expose a concise project skill for spec lookup/creation),
  routed from the entrypoint with a clear `Read when` condition.
- **Keep `openspec/config.yaml` thin.**
  Use `openspec/config.yaml` for concise project `context:`, per-artifact `rules:`,
  and `operations.apply`/`operations.archive` pointers to `.agents/knowledge/spec-workflow.md`.
  Promote to a custom `openspec/schemas/<name>/schema.yaml` only when repeated component patterns
  require fixed skeletons that outgrow config rules.
- **Single source of truth across tracker and code.**
  Tracker issues and pull/merge requests link to the branch change directory rather than duplicating spec prose.
  When generated `.agents/skills/openspec-*` instructions conflict with `.agents/knowledge/spec-workflow.md`
  (such as pre-review archiving or unchecked tasks), the project contract wins.
  *(Repositories that distribute public skills from `skills/` pair this with their plugin/hub isolation rule
  so generated `.agents/skills/` stay hidden from external installers.)*

Read [references/openspec-model-and-design.md](references/openspec-model-and-design.md)
when aligning the `openspec/specs/` taxonomy with codebase architecture,
calibrating `spec` / `design` / `tasks` boundaries, or writing schemas and contracts.

## Feedback

- **Strict validation cadence.**
  Run `openspec validate --all --strict --no-interactive` after writing or updating `proposal.md` or delta `specs/`,
  before review, and immediately after archiving.
- **Read-only inspection and guarded local archiving.**
  Use the project's `spec_changes` helper for `status --base <ref> --head HEAD`
  and (in Tier 2) read-only `approval` checks.
  Because `openspec archive <name> --yes` only warns on open tasks,
  run `spec_changes archive` so it refuses open tasks or dirty `openspec/` trees,
  passes `--skip-specs` when `.openspec.yaml` sets `skip_specs: true`,
  validates strictly, and restores `openspec/` atomically if archiving or validation fails.
- **Prove behaviour by execution.**
  Verify every requirement scenario against running tests, CLI commands, or observable outputs—
  never by diff inspection—and report any unexecuted check explicitly as unverified.

## Gates

Enforce these deterministic gates locally and in CI
(all reference assets below are adapted into the project's own codebase under an agreed plan and never run in place):

- **Strict validation and optional skill-sync drift gate (`checks / spec` / `spec:check`):**
  uses in-job diff filtering (never workflow-level `on.paths:` that would stall summary gates)
  to run `spec_changes check` (`openspec validate --all --strict --no-interactive`):
  exit `2` (validation or tool error) fails CI red;
  exit `1` (`awaiting-archive` / `draft-withheld`) emits a warning on PRs while leaving merge blocking to the archive gate;
  and default-branch pushes fail whenever blocking active changes remain outside `archive/`.
  Optionally re-runs generated skill sync in CI to detect CLI drift.
- **Withheld required archive gate (`checks / spec-archived` or `spec:archive`):**
  on GitHub PRs targeting the default branch, checks out the **base commit**,
  fetches the PR head as git objects without checking it out,
  and runs the base branch's `spec_changes check --no-validate`
  with the chosen `--shape` (`combined` blocks any active own change;
  `split` allows change-only requests with zero ticked tasks and blocks once implementation begins)
  and `--draft` (withholding on drafts so a draft pass never carries over on ready transition).
  Under GitHub, a carrier job reports `checks / awaiting-archive` while waiting
  (green run, merge blocked waiting for required `checks / spec-archived`);
  under GitLab combined mode, a `.post` manual job with `allow_failure: false`
  puts the pipeline in *blocked* state under **Pipelines must succeed**.
  GitLab uses the MR pipeline checkout. Protect the CI files and helper with required owner review.
  Its optional split mode reports failure while implementation awaits archive.
- **Optional Tier 2 hash-bound approval tracking (`spec-labels`):**
  maintains `spec:pending`, `spec:approved`, `spec:archived` (and optional `spec:skipped`),
  verifies write-permission approvers, binds approval in one **author-authenticated** bot comment
  to a deterministic hash of own unarchived changes + target living specs
  (excluding `tasks.md`, and excluding `design.md` by default unless `--lock-design` is enabled),
  verifies clean `spec:approved` → `spec:archived` transition via change-blob hashes,
  refuses symlinks or submodules, and fails closed on any mismatch or human withdrawal.
- **Deliberately not gated mechanically:**
  whether `spec` requirements are minimal and non-prescriptive, whether scenarios cover key failure modes,
  and whether a `design.md` change was clearly justified;
  handle those via human review and runtime test evidence.

Read [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md)
when mapping the Baseline or Tier 2 gates onto CI and adapting these bundled reference assets:

- [assets/spec_changes.py](assets/spec_changes.py): standalone Python 3.10+ helper (`status`, `check`, `archive`, `snapshot`, `labels`, `approval`) with `--shape combined|split`, `--lock-design`, symlink rejection, and atomic archive rollback.
- [assets/github/spec-checks.yml](assets/github/spec-checks.yml): GitHub Actions Baseline validation + base-checkout withheld archive gate (`{{PLACEHOLDER}}` tokens documented in the CI reference).
- [assets/github/spec-labels.yml](assets/github/spec-labels.yml): GitHub Actions Tier 2 fork-safe `pull_request_target` label and approval-record workflow.
- [assets/github/labels-spec.json](assets/github/labels-spec.json): GitHub `spec:*` label definitions.
- [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml): GitLab CI fragment for `spec:check`, blocked manual `spec:archive`, and Tier 2 default-branch scheduled `spec:labels`.
- [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json): GitLab `spec:*` label definitions.

## Authority

- **Differentiated artifact authority:**
  - `spec` (and `proposal` capability scope): human agreement required before modifying agreed contracts
    (unless the project explicitly configures bidirectional autonomy).
  - `design`: agent follows the agreed rule—by default, edits `design.md` when a clearly better approach emerges
    and reports the change with rationale at delivery (or asks before editing when configured as pre-approved).
  - `tasks`: completely agent-owned; agents add, split, reorder, or rewrite tasks freely without asking.
- **Human-only gates and host settings:**
  only humans approve `spec` contracts, close implementation reviews, add/withdraw `spec:approved`,
  or configure branch rulesets, required checks, protected tokens, and labels on the platform.
  Agents read `spec:*` labels without writing them.
- **Archive execution without CI write bots:**
  archive execution follows the agreed executor (implementer on same-repo branch via `spec_changes archive`,
  or branch holder / maintainer on forks). CI never pushes archive commits or runs comment commands.

## Completion

- **Fluid specify-to-archive lifecycle (`combined` default):**
  1. **Explore and Propose:** optionally explore first, scaffold via `openspec new change <slug>`,
     draft minimal observable `specs/`, `proposal.md`, and optional `design.md` (omitted when trivial).
  2. **Contract Alignment:** obtain human agreement on `proposal` scope and `specs/` (and `design` if pre-approved),
     while `spec` remains open to reality checks if implementation uncovers impossible assumptions.
  3. **Autonomous Planning and Implementation:** agent maintains `tasks.md` freely, implements work with tests
     in each logical group, updates `design.md` per the project's mutability rule, and keeps `openspec validate --strict` green.
  4. **Runtime Verification and Ready (Unarchived):** verify every `spec` scenario by execution,
     mark the PR/MR ready while the change stays unarchived (withheld archive gate holds merge cleanly).
  5. **Review Closing and In-PR Archive:** once review closes, reconcile comments, run `spec_changes archive`
     (which checks tasks, archives, validates, and commits when given `--message`).
     Require strict validation and the archive check to pass.
     A maintainer reviews the final living specs against the agreed delta before merge.
     Tier 2 records approval of the delta. The archived label cannot certify the resulting living specs.
- **Optional `split` lifecycle:**
  a pure-spec request (zero ticked tasks) merges while the change stays active in `openspec/changes/`;
  implementation requests remain held by the archive gate once tasks begin until the final request archives the change.
- **Post-archive immutability and drift resolution:**
  never edit `openspec/changes/archive/`. Any commit after the archive commit reopens review.
  When living `openspec/specs/` disagrees with live code, halt feature work on that domain and fix the code,
  open a delta change to update the spec, or retire obsolete capabilities with `retire_capabilities: true`.

## Entropy

- **Keep-in-sync contracts:**
  - codebase architecture ↔ recorded `openspec/specs/` structure map in `.agents/knowledge/spec-workflow.md` (and/or project skill);
  - living `openspec/specs/` ↔ shipped product behaviour (in-PR archive + drift rule);
  - pinned OpenSpec CLI version ↔ generated `.agents/skills/openspec-*` + `openspec/config.yaml` / custom schemas;
  - `.agents/knowledge/spec-workflow.md` ↔ CI job names, required check names, and label taxonomy.
- **Maintenance cadence:**
  re-evaluate the `openspec/specs/` domain tree whenever new major subsystems appear,
  and re-run `openspec --help` plus skill sync whenever bumping the pinned OpenSpec CLI version.

## Open Questions

Before scaffolding files, settle the items below that repository inspection did not already resolve:

- **Architecture-aligned `openspec/specs/` map:** does the proposed domain tree match how the team thinks about modules and capabilities, and where in `.agents/knowledge/` or project skills should it live?
- **Governance exclusion:** confirm keeping harness, CI, script, and doc changes out of `openspec/specs/` (with `skip_specs: true` optional for major internal refactors).
- **Mutability defaults:** confirm human-gated `spec` contracts and the project-risk-derived `design` rule (modify-and-report vs. pre-approval).
- **Request shape (`combined` vs. `split`) and archive executor (implementer vs. maintainer).**
- **CI tier:** Baseline validation + withheld archive gate (default), or Tier 2 fork-safe recorded `spec:*` approval automation (and whether `--lock-design` or `spec:skipped` applies)?
- **Script adaptation:** adopt `assets/spec_changes.py` directly or port it to the repository's management-script language?

## References

- `Fission-AI/OpenSpec`: native SDD philosophy (`fluid / iterative / easy / brownfield-first`), `specs/` vs. `changes/` model, Delta Specs, OPSX YAML-schema DAG, `skip_specs: true`, `retire_capabilities: true`, and team workflow:
  <https://github.com/Fission-AI/OpenSpec>
- `github/spec-kit`: contrasting feature-snapshot SDD model (`constitution` + numbered `specs/NNN-name/` + `converge` without native delta merge or validator):
  <https://github.com/github/spec-kit>
- `hoshiori-dev/harness.md`: withheld archive gate (`checks / spec-archived` / `awaiting-archive`), GitLab blocking manual `.post` gate, fork-safe `pull_request_target` / scheduled GitLab label automation, and guarded archiving:
  <https://github.com/hoshiori-dev/harness.md>
- `hoshiori-dev/pro-designer`: conversational baseline tier, telemetry-free task-runner defaults, and optional 1-to-1 component spec pairing:
  <https://github.com/hoshiori-dev/pro-designer>
- `ryan-minato/skills` (`sdd` and `meta-spec-workflow` + repository CI): `combined` vs. `split` PR shapes, base-checkout `archive-verdict`, stacked-PR own-change scoping, author-authenticated approval records, inside-job path filtering, and skill-sync drift detection:
  <https://github.com/ryan-minato/skills>
- `ryan-minato/skills` (`great-skill-writing`): value test, one default per decision, weakest-model-floor calibration, validation loops, and pruning:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>
- `ryan-minato/skills` (`agentic-writing`): splitting files by loading frequency, explicit `Read when` triggers, keeping *why* on judgement rules, positive framing, one source of truth per meaning, and live `--help` over prose caches:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>
