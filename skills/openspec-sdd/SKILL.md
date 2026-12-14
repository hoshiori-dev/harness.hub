---
name: openspec-sdd
description: >-
  [HARNESS.md] A composable, single-topic agent harness design for OpenSpec
  Spec-Driven Development (SDD) and its automated CI/CD gates. Covers
  specification lifetime and product-versus-machinery boundaries, artifact role
  separation, custom schemas versus thin config rules, pinned OpenSpec CLI and
  generated skill hygiene, a two-gate specify-to-freeze pull or merge request
  lifecycle, strict validation and withheld archive checks without standing CI
  failures, conversational versus hash-bound recorded approval, fork-safe
  privileged automation, guarded local archiving, and starter GitHub Actions
  and GitLab CI templates, leaving general repository layers to the project
  or companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# OpenSpec Spec-Driven Development

This file designs only the **OpenSpec Spec-Driven Development (SDD) layer**
and its **automated CI/CD verification and approval machinery**.
It serves teams and solo maintainers who want specifications written
and approved before implementation,
kept accurate across releases through living specs (`openspec/specs/`),
and checked in pull or merge requests without leaving standing red builds
or exposing write tokens to fork code.
It is a reference—read from this address or handed to an agent—when
designing or revising a project's SDD workflow,
and is not loaded by agents on ordinary feature tasks.

Because hub designs compose,
this design enforces only the **minimum viable constraints** for OpenSpec SDD
and its CI/CD automation,
leaving general repository concerns to the project's own harness
or companion hub entries:

- **Governed here:**
  spec-anchored living specs versus spec-less repository machinery,
  strict role separation across proposal, delta specs, design, and post-approval tasks,
  `openspec/config.yaml` versus custom OpenSpec schemas,
  pinned OpenSpec CLI hygiene and subordination of generated OpenSpec skills,
  a two-gate specify-to-freeze lifecycle inside one combined change request,
  authoring rules for agent-readable specs and workflow contracts,
  and CI/CD automation covering strict validation, withheld archive checks,
  conversational or hash-bound recorded approval, fork-safe privileged triggers,
  and guarded local archiving.
- **Left to the project or companion harness:**
  general entrypoint line budgets and formatting or linting stacks,
  container sandboxing, secret scanning, and dependency management,
  branching models, commit message syntax, issue tracker forms,
  release packaging, skill-installer isolation rules (when shipping skills),
  and general code review matrices outside spec gates.

These SDD decisions always stay with a human maintainer:

- adopting OpenSpec SDD and choosing conversational versus hash-bound recorded approval;
- approving the pre-implementation specification package (Gate 1)
  and closing implementation review before freeze (Gate 2);
- granting or withdrawing recorded approval labels (`spec:approved` or `spec:pending`)
  and deciding how to resolve spec-code drift;
- configuring branch rulesets, required checks, protected tokens,
  and repository labels on the hosting platform;
- relaxing any strict validation, archive gate, or privileged workflow security bound.

## How to use this file

Weigh this design against the repository before copying any path, script, or workflow.
Read **Context** and settle the **Open Questions** with the project owner first
(approval mode, schema location, archive executor, domain granularity,
and spec-less threshold) before scaffolding files.
Pair this partial design with the project's general harness for formatting,
secret scanning, branching, commits, and code review.
Paths, recipe names, labels, and starter workflow templates under `assets/`
(linked from [references/ci-cd-automation.md](references/ci-cd-automation.md))
are reference copies: adapt them to the project's own conventions and language,
and replace every `{{PLACEHOLDER}}` before committing.
Nothing in this file authorises an outward action:
what an agent may push, label, or comment is settled in the project's Authority layer.

## Context

These topic-scoped premises justify every decision below;
re-evaluate them whenever a project's conditions shift:

- **Maintenance past one release cycle:**
  downstream users or future agents rely on stable behaviour after the author's
  session ends, so living specs (`spec-anchored`) outlive individual pull requests.
  Throwaway prototypes skip formal living specs and adopt OpenSpec only once kept.
- **Single change request per feature:**
  proposal, implementation, and archive travel through one pull or merge request
  so reviewers see intent, diff, and frozen spec together without juggling split requests.
- **Untrusted external pull requests and mixed agent tiers:**
  CI runs on contributions from forks or weaker-tier agents that misread stale prose
  or attempt to skip gates, while privileged workflows hold tokens that write labels
  or comments and must never execute pull- or merge-request code.
- **Volatile OpenSpec CLI:**
  OpenSpec commands, flags, and generated `.agents/skills/openspec-*` templates
  evolve across releases, so harnesses pin one CLI version and verify live `--help`
  rather than trusting cached command names in prose.
- **Orthogonal repository context (left external):**
  programming language, test framework, container runtime, hosting provider choice,
  and general team governance belong to the project's general harness.

## Invariants

1. **Product behaviour lives in living specs; repository machinery stays spec-less.**
   Shipped product surfaces live under `openspec/specs/`, while internal harness docs,
   CI workflows, linters, and generated files are governed by deterministic checks
   (or `skip_specs: true` records when design history is warranted)
   so specs never duplicate mechanical rules.
   Enforced by the domain scope table and strict OpenSpec checks.
2. **One source of truth per artifact role; tasks follow Gate 1 approval.**
   Proposal, delta specs, design, and tasks each hold distinct information,
   and `tasks.md` is written or finalised only after Gate 1 closes
   so adding or ticking tasks never invalidates spec approval.
   Enforced by artifact rules, pre-approval review, and package hashing that excludes `tasks.md`.
3. **No standing CI failure while waiting for review or archive.**
   A valid change request awaiting archive withholds the required archive check name
   instead of failing red, while the default branch never holds an active
   unarchived change.
   Enforced by the withheld archive gate on PRs/MRs and active-change failure on default-branch pushes.
4. **Privileged approval automation never executes request code and fails closed.**
   Any workflow holding a writable label/comment token checks out only the default branch,
   parses request files strictly as data, authenticates the comment author on bot approval records,
   and strips `spec:approved` on hash mismatch, human withdrawal, timeout, or script failure.
   Enforced by workflow permission boundaries, author-filtered record parsing,
   `if: failure()` cleanup, and workflow tests.
5. **The OpenSpec CLI owns directory state; CI never runs archive bots.**
   Scaffolding and archiving run through the pinned CLI (wrapped locally to refuse open tasks),
   never by hand-creating `.openspec.yaml` or running a CI bot with `contents: write`.
   Enforced by workflow rules, local archive wrapper scripts, and absence of write tokens in CI.
6. **Generated OpenSpec skills stay pinned and subordinate to project rules.**
   CLI-generated `.agents/skills/openspec-*` directories are synced only on CLI version bumps
   and yield to `.agents/knowledge/spec-workflow.md` wherever the tool's generic flow conflicts
   with project gates.
   Enforced by the CI skill-sync drift check and `spec-workflow.md` precedence.

## File Structure

Paths below show the SDD boundary; omit custom schemas or label workflows
when a project chooses defaults or conversational approval:

```text
openspec/
  config.yaml                       thin project context, schema pointer, apply/archive guidance
  schemas/<name>/schema.yaml        optional custom schema when artifact rules outgrow config.yaml
  specs/<domain>/spec.md            living authoritative behaviour (edited only via archive)
  changes/<slug>/                   active change: .openspec.yaml, proposal.md, design.md, specs/, tasks.md
  changes/archive/<date>-<slug>/    immutable historical record of merged changes
.agents/
  knowledge/spec-workflow.md        single authoritative SDD policy and CI contract for agents
  skills/openspec-*/SKILL.md        pinned CLI-generated skills (kept in sync with the CLI version)
scripts/
  spec_changes.*                    single helper for status, check, archive, approval, and label plans
.github/workflows/ or .gitlab-ci.yml
  checks + archive gate             read-only PR/MR validation and withheld archive check
  spec-labels (recorded mode only)  default-branch-scoped label and approval-record automation
```

## Environment

- **Pin the OpenSpec CLI and disable non-deterministic chatter.**
  Pin one OpenSpec CLI version in the project's toolchain manifest or task runner
  so local checks, generated skills, and CI match identically.
  Export non-interactive, telemetry-free defaults (`OPENSPEC_NO_UPDATE_CHECK=1`,
  `OPENSPEC_TELEMETRY=0`, `DO_NOT_TRACK=1`, `PAGER=cat`, `NO_COLOR=1`)
  in both the task runner and CI so network checks or pagers never hang unattended runs.
- **Query live `--help` instead of trusting prose caches.**
  Require agents to run `openspec --help` and subcommand `--help` once per session
  before scaffolding or archiving, because flags and generated skill names shift across releases.
- **Separate untrusted PR/MR runners from privileged approval runners.**
  Run `openspec validate` on read-only pull-request runners with `contents: read`,
  while any writable label or comment token runs exclusively from a trusted default-branch
  checkout that reads PR/MR contents as raw git objects or REST API data without executing them.

## Knowledge

- **One authoritative `spec-workflow.md` contract.**
  Store precedence, domain scope, approval mode, archive executor, CI job names,
  and state labels in `.agents/knowledge/spec-workflow.md`,
  routed from the project entrypoint with an explicit "Read when" condition.
  Precedence is: explicit user instruction → `.agents/knowledge/spec-workflow.md` → documented defaults.
- **Keep `openspec/config.yaml` thin; promote mature rules to a custom schema.**
  Start with `openspec/config.yaml` holding concise project context, `rules:` per artifact,
  and `operations.apply`/`operations.archive` pointers to `spec-workflow.md`.
  When artifact skeletons and validation checklists grow complex (for example per-component
  trigger/outcome contracts), move them into a custom `openspec/schemas/<name>/schema.yaml`
  so `config.yaml` stays a short pointer rather than duplicating the knowledge base.
- **Author specs and contracts with agent discipline.**
  Keep one source of truth per meaning across `AGENTS.md`, `spec-workflow.md`, and `openspec/`:
  point tracker issues and pull requests at the branch change directory instead of copying spec text,
  split reference files by loading frequency with explicit `Read when` triggers,
  keep *why* alongside judgement-bearing bounds, pair prohibitions with positive targets,
  and prune stale notes and model-floor no-ops.
- **Keep generated OpenSpec skills aligned with project rules.**
  Update `.agents/skills/openspec-*` only through a dedicated CLI sync command when bumping the
  pinned version.
  Where OpenSpec's generic generated skills conflict with project gates
  (for example archiving before review or skipping task verification),
  `.agents/knowledge/spec-workflow.md` explicitly overrides them.
  *(If the repository distributes public skills to external installers alongside `.agents/skills/`,
  pair this design with the project's or plugin harness's internal-skill marker rule.)*

Read [references/lifecycle-and-artifacts.md](references/lifecycle-and-artifacts.md)
when designing domain granularity, artifact templates, custom OpenSpec schemas,
or running the two-gate specify-to-freeze workflow.

## Feedback

- **Strict validation cadence.**
  Run `openspec validate --all --strict --no-interactive` after every artifact edit,
  before opening or updating the draft review package, before marking the request ready,
  and immediately after archiving.
- **Read-only status and approval inspection.**
  Provide local read-only subcommands on the project's `spec_changes` helper
  (such as `status --base <base> --head HEAD` and `approval <pr>` in recorded mode)
  so agents inspect unarchived changes, open tasks, and live approval records
  without mutating remote labels or comments.
- **Guarded local archive script.**
  Because bare `openspec archive <name> --yes` merely warns when `tasks.md` has unticked boxes,
  wrap archiving in `spec_changes archive` so it refuses open tasks, empty `tasks.md` (zero ticked tasks),
  or uncommitted/untracked paths under `openspec/`,
  automatically adds `--skip-specs` when `.openspec.yaml` sets `skip_specs: true`,
  runs strict validation, and restores tracked `openspec/` files to `HEAD` while deleting newly created
  untracked paths under `openspec/` if any step fails—leaving commit creation to the project's normal commit workflow.
- **Verify behaviour by execution, never by diff inspection.**
  Execute every scenario and Acceptance check against running outputs
  (tests, CLI invocations, or clean-context subagent prompts when evaluating skill deliverables),
  and report any unverifiable or environment-missing check explicitly rather than inferring a pass.

## Gates

Run these deterministic SDD checks locally and in CI (adapt job names to the project's CI layout):

- **Strict OpenSpec and skill-sync gate (`checks / spec`):**
  runs strict validation on every spec and change, warns on active PR changes awaiting freeze,
  fails on any active unarchived change pushed to the default branch,
  and regenerates `.agents/skills/openspec-*` against the pinned CLI to fail on drift
  (filtering paths *inside* the job rather than with workflow-level `on.paths:`
  so required summary gate jobs never hang).
- **Withheld required archive gate (`checks / spec-archived` or `spec:archive`):**
  evaluates whether a pull or merge request targeting the default branch leaves
  any related OpenSpec change unarchived, running the **base commit's** copy of `spec_changes`
  over fetched git objects without checking out the PR head (preventing a PR from weakening its own gate),
  and running `--all --no-validate` on default-branch pushes so an unarchived active change never passes silently.
  When unarchived changes remain—or while a draft PR awaits readiness, with `ready_for_review` and
  `converted_to_draft` triggers enabled—the gate withholds the required status without turning red,
  blocking merge until the final archive commit lands.
- **Optional 1-to-1 domain pairing gate:**
  when the project enforces 1-to-1 correspondence between shipped components and living specs
  (such as `skills/<name>/` ↔ `openspec/specs/skills/<name>/spec.md`),
  run that check whenever shipped components OR `openspec/` change so unspec'd components
  never slip past spec-path filtering.
- **Hash-bound approval state gate (recorded mode only):**
  maintains mutually exclusive state labels (`spec:pending`, `spec:approved`, `spec:archived`,
  plus optional `spec:skipped` including `skip_specs: true` records), verifies write-permission approvers,
  binds approval in one **author-authenticated** bot comment to a hash of each own unarchived change's blobs
  (excluding `tasks.md`) plus referenced living specs, refuses symlinks and submodules,
  re-reads head and label history before recording (TOCTOU guard),
  and fails closed on mismatch, forged comments, truncated API listings, withdrawal, or error.
- **Deliberately not gated mechanically:**
  whether requirements are well-scoped, whether scenarios genuinely test failure paths,
  and live interactive UX or agent behavioural quality;
  leave those to Gate 1 human review, runtime verification, and Gate 2 closing.

Read [references/ci-cd-automation.md](references/ci-cd-automation.md)
when wiring GitHub Actions or GitLab CI workflows from the starter templates,
selecting conversational versus recorded approval,
or implementing the `spec_changes` helper script.

## Authority

- **Human-only specification gates.**
  Agents may explore, draft proposals, write delta specs and designs,
  and implement approved tasks,
  but only a human maintainer closes Gate 1 (spec approval)
  and Gate 2 (implementation review before freeze).
- **Agents read state labels and never write them.**
  In recorded mode, `spec:*` labels and the bot approval record comment belong solely
  to the maintainer's label action and the automated label workflow;
  agents inspect state read-only and queue missing human approvals as pending decisions.
- **Archive role policy.**
  Default to the implementer archiving on the branch after Gate 2 closes via the guarded
  local script, with a named maintainer (or branch holder on forks) archiving when the branch
  is outside direct push scope.
  CI never runs archive bots, holds `contents: write`, or accepts comment commands.
- **Pre-authorised outward actions and host settings.**
  Proposals list pre-authorised outward writes (branch push, opening or updating the draft request);
  enabling branch rulesets, required checks, protected CI tokens, and syncing label definitions
  stay human-only.

## Completion

- **Two-gate specify-to-freeze loop in one request:**
  1. **Propose and Clarify:** scaffold via CLI, settle ambiguities into the spec (no open `[NEEDS CLARIFICATION]`),
     push, and open a draft request carrying proposal, delta specs, and optional design (no `tasks.md` yet).
  2. **Gate 1 (Approval):** stop for human approval (recorded `spec:approved` label or documented conversational closing).
  3. **Reconcile, Tasks, and Implement:** reconcile review threads, write ordered `tasks.md` mapping every task to scenarios,
     implement task by task keeping strict validation green; stop and re-approve if code must deviate from the spec.
  4. **Verify and Ready (Unarchived):** run every scenario and Acceptance check, mark request ready while changes remain unarchived.
  5. **Gate 2 and Freeze:** after human review closes, reconcile threads, run the guarded archive command,
     commit the archive on the branch using the project's commit workflow,
     and confirm strict validation passes and the archive gate reports green.
- **Post-archive immutability and drift resolution:**
  never edit `openspec/changes/archive/`; any commit after the archive commit reopens review.
  Treat any disagreement between living `openspec/specs/` and shipped code as an active falsehood:
  halt feature work on that component and update the spec, fix the code through a new change,
  or remove the obsolete spec first.

## Entropy

- **Keep-in-sync contracts:**
  - pinned OpenSpec CLI version ↔ generated `.agents/skills/openspec-*` (CI drift check);
  - living `openspec/specs/` ↔ shipped product behaviour (two-gate archive and drift rule);
  - `.agents/knowledge/spec-workflow.md` ↔ CI job names, required check names, label taxonomy,
    and `openspec/config.yaml` or custom schemas (harness self-check);
  - tracker objects (issues and pull/merge requests) ↔ branch change record links (no copied spec text).
- **Upgrade and drift maintenance:**
  whenever upgrading the OpenSpec CLI, re-run skill sync in one dedicated change,
  re-verify command syntax via `--help`, and review `openspec/config.yaml` or custom schemas against new CLI rules.

## Open Questions

Settle these project choices with the owner before scaffolding files:

- **Approval mode:** conversational approval in PR/session (solo or small trusted team)
  or hash-bound recorded approval via `spec:approved` label automation (multi-approver or unattended agents)?
- **Artifact rule placement:** concise `rules:` inside `openspec/config.yaml` alone,
  or a custom `openspec/schemas/<name>/schema.yaml` once component skeletons grow fixed?
- **CI platform mapping:** how should the read-only validation, withheld archive gate,
  and (if recorded) default-branch-scoped label automation map onto the project's existing CI host
  (GitHub Actions, GitLab CI, or another)?
- **Who archives:** implementer archives locally after Gate 2 closes (default),
  or maintainer-only archiving?
- **Domain scope and pairing:** strict 1-to-1 domain-to-component pairing enforced by CI,
  or capability-based living domains without 1-to-1 file pairing?
- **Spec-less threshold:** straight PR (`spec:skipped`) for all internal/CI/doc edits,
  or `skip_specs: true` change records for major internal refactors?

## References

- `hoshiori-dev/harness.md`: two-gate OpenSpec lifecycle, artifact role separation, `skip_specs: true` repository changes, GitHub and GitLab withheld archive gates, fork-safe `pull_request_target` / scheduled GitLab label automation, and guarded `spec_changes.py` archive wrapper:
  <https://github.com/hoshiori-dev/harness.md>
- `hoshiori-dev/pro-designer`: lightweight conversational approval tier, 1-to-1 `openspec/specs/` pairing inside `checks / gate`, post-update internal-skill marking, and non-interactive telemetry-free defaults:
  <https://github.com/hoshiori-dev/pro-designer>
- `ryan-minato/skills`: custom `openspec/schemas/` skeleton, thin `config.yaml`, base-checkout tamper-resistant `archive-verdict`, stacked-PR scoping, main-spec-aware package hashing, author-authenticated approval records, inside-job path filtering, and pinned skill-sync drift checks:
  <https://github.com/ryan-minato/skills>
- `ryan-minato/skills` (`great-skill-writing`): value test (context provision and output restriction), one default per decision, model-floor authoring, validation loops, and pruning passes:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>
- `ryan-minato/skills` (`agentic-writing`): splitting files by loading frequency, explicit `Read when` context pointers, keeping *why* on judgement-bearing rules, positive framing, one source of truth per meaning, and treating live `--help` as truth instead of prose caches:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>
