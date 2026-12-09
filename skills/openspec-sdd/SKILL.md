---
name: openspec-sdd
description: >-
  [HARNESS.md] A composable, single-topic agent harness design for OpenSpec
  Spec-Driven Development (SDD) and its automated CI/CD gates. Covers
  specification lifetime and product-vs-machinery boundaries, artifact role
  separation, custom schemas versus thin config rules, generated OpenSpec
  skill hygiene, a two-gate specify-to-freeze pull or merge request lifecycle,
  strict validation and withheld archive gates without standing CI failures,
  conversational versus hash-bound recorded approval, fork-safe privileged
  automation, and guardrailed local archiving, leaving general repository
  layers to the project or companion designs.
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
and guarded in pull or merge requests without leaving broken builds
or opening fork security holes.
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
  pinned OpenSpec CLI and generated skill isolation (`metadata.internal: "true"`),
  a two-gate specify-to-freeze lifecycle inside one combined change request,
  authoring rules for agent-readable specs and workflow contracts,
  and CI/CD automation covering strict validation, withheld archive checks,
  conversational or hash-bound recorded approval, fork-safe privileged triggers,
  and guardrailed local archiving.
- **Left to the project or companion harness:**
  general entrypoint line budgets and formatting/linting stacks,
  container sandboxing, secret scanning, and dependency management,
  branching models, commit message syntax, issue tracker forms,
  release packaging, and general code review matrices outside spec gates.

These SDD decisions always stay with a human maintainer:

- adopting OpenSpec SDD and choosing conversational versus hash-bound recorded approval;
- approving the pre-implementation specification package (Gate 1)
  and closing implementation review before freeze (Gate 2);
- granting or withdrawing recorded approval labels (`spec:approved` / `spec:pending`)
  and overriding spec-code drift;
- configuring branch rulesets, required checks, protected tokens,
  and repository labels on the hosting platform;
- relaxing any strict validation, archive gate, or privileged workflow security bound.

## How to use this file

Weigh this design against the repository before copying any path, script, or workflow.
Read **Context** and settle the **Open Questions** with the project owner first
(approval mode, schema location, hosting platform, archive executor,
domain granularity, and spec-less threshold) before scaffolding files.
Pair this partial design with the project's general harness for formatting,
secret scanning, branching, commits, and code review.
Paths, recipe names, labels, and workflow snippets below illustrate the decisions;
adapt them to the project's own conventions and language.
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
  or comments and must never execute request-supplied code.
- **Volatile OpenSpec CLI:**
  OpenSpec commands, flags, and generated `.agents/skills/openspec-*` templates
  evolve across releases, so harnesses pin one CLI version and verify live `--help`
  rather than trusting cached command names in prose.
- **Orthogonal repository context (left external):**
  programming language, test framework, container runtime, release cadence,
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
   cleanly instead of staying red, while the default branch never holds an active
   unarchived change.
   Enforced by the withheld archive gate on PRs and active-change failure on default-branch pushes.
4. **Privileged approval automation never executes request code and fails closed.**
   Any workflow holding a writable label/comment token checks out only the default branch,
   parses request files strictly as data, and strips `spec:approved` on hash mismatch,
   human withdrawal, timeout, or script failure.
   Enforced by workflow permission boundaries, `if: failure()` cleanup, and workflow tests.
5. **The OpenSpec CLI owns directory state; CI never runs archive bots.**
   Scaffolding and archiving run through the pinned CLI (wrapped locally to refuse open tasks),
   never by hand-creating `.openspec.yaml` or running a CI bot with `contents: write`.
   Enforced by workflow rules, local archive wrapper scripts, and absence of write tokens in CI.
6. **Generated OpenSpec skills stay pinned, internal, and subordinate to project rules.**
   CLI-generated `.agents/skills/openspec-*` directories are synced only on version bumps,
   carry `metadata.internal: "true"`, and yield to `.agents/knowledge/spec-workflow.md` on conflict.
   Enforced by the CI skill-sync drift check and internal-skill isolation check.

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
  skills/openspec-*/SKILL.md        pinned CLI-generated skills (carry metadata.internal: "true")
scripts/
  spec_changes.*                    read/check/archive/snapshot/label-plan helper (port to project language)
  mark-internal-skills.*            post-upgrade helper adding metadata.internal: "true"
.github/workflows/ or .gitlab-ci.yml
  checks + archive gate             read-only PR/MR validation and withheld archive check
  spec-labels (recorded mode only)  default-branch-scoped label & approval-record automation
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
- **Separate untrusted PR runners from privileged approval runners.**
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
  When artifact skeletons and validation checklists grow complex (for example per-skill
  trigger/outcome contracts), move them into a custom `openspec/schemas/<name>/schema.yaml`
  so `config.yaml` stays a short pointer rather than duplicating the knowledge base.
- **Author specs and contracts with agentic discipline.**
  Apply one-source-of-truth discipline across `AGENTS.md`, `spec-workflow.md`, and `openspec/`:
  never duplicate spec scenarios into tracker issues or PR bodies (link the change directory instead),
  split references by loading frequency with explicit `Read when` triggers,
  keep *why* alongside judgement-bearing bounds, pair prohibitions with positive targets,
  and prune stale notes and model-floor no-ops.
- **Protect external installers from internal OpenSpec skills.**
  Because `openspec init` or `openspec update` writes `.agents/skills/openspec-*/SKILL.md`
  without `metadata.internal: "true"`, wrap every CLI update command with an idempotent
  `mark-internal-skills` script and verify the marker in CI.
  Where OpenSpec's generic generated skills conflict with project rules
  (for example archiving before review or skipping task verification),
  `spec-workflow.md` explicitly overrides them.

Read [references/lifecycle-and-artifacts.md](references/lifecycle-and-artifacts.md)
when designing domain granularity, artifact templates, custom OpenSpec schemas,
or running the two-gate specify-to-freeze workflow.

## Feedback

- **Strict validation cadence.**
  Run `openspec validate --all --strict --no-interactive` after every artifact edit,
  before opening or updating the draft review package, before marking the request ready,
  and immediately after archiving.
- **Read-only status and approval inspection.**
  Provide local read-only inspection commands (for example `spec_changes status --base <base> --head HEAD`
  and `spec_approval <pr>`) so agents observe unarchived changes, open tasks,
  and live approval-record status without mutating remote labels or comments.
- **Guardrailed local archive script.**
  Because bare `openspec archive <name> --yes` only warns when `tasks.md` has unticked boxes,
  wrap archiving in a local script that refuses open tasks or dirty `openspec/` trees,
  automatically adds `--skip-specs` when `.openspec.yaml` sets `skip_specs: true`,
  runs strict validation, and restores `openspec/` to `HEAD` if any step fails.
- **Verify behaviour by execution, never by diff inspection.**
  Execute every scenario and Acceptance check against running outputs
  (tests, CLI invocations, or clean-context subagents for skill prompts),
  and explicitly report any unverified or environment-missing check rather than guessing pass status.

## Gates

Run these deterministic SDD checks locally and in CI (adapt job names to the project's CI layout):

- **Strict OpenSpec & skill-sync gate (`checks / spec`):**
  runs strict validation on every spec and change, warns on active PR changes awaiting freeze,
  fails on any active unarchived change pushed to the default branch,
  and regenerates `.agents/skills/openspec-*` against the pinned CLI to fail on drift
  (filtering spec paths *inside* the job rather than with workflow-level `on.paths:`
  so required aggregator gates never hang).
- **Withheld required archive gate (`checks / spec-archived` or `spec:archive`):**
  evaluates whether a pull or merge request targeting the default branch leaves
  any related OpenSpec change unarchived, running the **base commit's** copy of the check script
  over fetched git objects without checking out the PR head (preventing a PR from weakening its own gate).
  When unarchived changes remain—or while the PR is still a draft—the gate withholds the required
  status cleanly without turning red, blocking merge until the final archive commit lands.
- **Optional 1-to-1 domain pairing gate:**
  when the project enforces 1-to-1 correspondence between shipped components and living specs
  (such as `skills/<name>/` ↔ `openspec/specs/skills/<name>/spec.md`),
  fail validation whenever a component lacks a spec or an orphan spec remains.
- **Hash-bound approval state gate (recorded mode only):**
  maintains mutually exclusive state labels (`spec:pending`, `spec:approved`, `spec:archived`,
  plus optional `spec:skipped`), verifies write-permission approvers, binds approval
  in one bot comment to a hash of all unarchived change blobs (excluding `tasks.md`)
  plus referenced living specs, refuses symlinks/submodules, and fails closed on mismatch or error.
- **Deliberately not gated mechanically:**
  whether requirements are well-scoped, whether scenarios genuinely test failure paths,
  and live interactive UX or agent behavioural quality;
  leave those to Gate 1 human review, clean-context verification, and Gate 2 closing.

Read [references/ci-cd-automation.md](references/ci-cd-automation.md)
when wiring GitHub Actions or GitLab CI workflows, selecting conversational vs. recorded approval,
or implementing the `spec_changes` and `spec_approval` scripts.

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
- **Archive executor policy.**
  Default to the implementer archiving on the branch after Gate 2 closes via the guardrailed
  local script, with a named maintainer (or branch owner on forks) archiving when the branch
  is outside direct push scope.
  CI never runs archive bots, holds `contents: write`, or accepts comment commands.
- **Pre-authorised outward actions and host settings.**
  Proposals list pre-authorised outward writes (branch push, opening/updating the draft request);
  enabling branch rulesets, required checks, protected CI tokens, and syncing label definitions
  stay human-only.

## Completion

- **Two-gate specify-to-freeze loop in one request:**
  1. **Propose & Clarify:** scaffold via CLI, settle ambiguities into the spec (no open `[NEEDS CLARIFICATION]`),
     push, and open a draft request carrying proposal, delta specs, and optional design (no `tasks.md` yet).
  2. **Gate 1 (Approval):** stop for human approval (recorded `spec:approved` label or documented conversational closing).
  3. **Reconcile, Tasks & Implement:** reconcile review threads, write ordered `tasks.md` mapping every task to scenarios,
     implement task by task keeping strict validation green; stop and re-approve if code must deviate from the spec.
  4. **Verify & Ready (Unarchived):** run every scenario and acceptance check, mark request ready while changes remain unarchived.
  5. **Gate 2 & Freeze:** after human review closes, reconcile threads, run the guardrailed archive command,
     commit the freeze on the branch, confirm strict validation passes and the archive gate reports green.
- **Post-archive immutability and drift resolution:**
  never edit `openspec/changes/archive/`; any commit after the archive commit reopens review.
  Treat any disagreement between living `openspec/specs/` and shipped code as an active falsehood:
  halt feature work on that component and update the spec, fix the code through a new change,
  or remove the obsolete spec first.

## Entropy

- **Keep-in-sync contracts:**
  - pinned OpenSpec CLI version ↔ generated `.agents/skills/openspec-*` + `metadata.internal: "true"` (CI drift check);
  - living `openspec/specs/` ↔ shipped product behaviour (two-gate archive + drift rule);
  - `.agents/knowledge/spec-workflow.md` ↔ CI job names, required check names, label taxonomy, and `openspec/config.yaml` / custom schemas (harness self-check);
  - PR/issue templates ↔ `Spec:` / `Phase:` / `Approval:` links pointing to the branch record without copying spec text.
- **Upgrade & drift maintenance:**
  whenever upgrading the OpenSpec CLI, re-run skill sync + `mark-internal-skills` in one dedicated change,
  re-verify command syntax via `--help`, and review `openspec/config.yaml` or custom schemas against new CLI rules.

## Open Questions

Settle these six decisions with the project owner before scaffolding files:

- **Approval mode:** conversational approval in PR/session (solo or small trusted team)
  or hash-bound recorded approval via `spec:approved` label automation (multi-approver or unattended agents)?
- **Artifact rule placement:** `openspec/config.yaml` `rules:` alone,
  or a custom `openspec/schemas/<name>/schema.yaml` for strict component-level skeletons?
- **Hosting platform and CI mapping:** GitHub (`pull_request` + withheld `checks / spec-archived` + `pull_request_target` labeler),
  GitLab (`merge_request_event` + blocking manual `.post` `spec:archive` + default-branch scheduled `spec:labels`), or another host?
- **Archive executor:** implementer archives locally after Gate 2 closes (default),
  or maintainer-only archiving?
- **Domain scope & pairing:** strict 1-to-1 domain-to-component pairing enforced by CI,
  or capability-based living domains without 1-to-1 file pairing?
- **Spec-less threshold:** straight PR (`spec:skipped`) for all internal/CI/doc edits,
  or `skip_specs: true` change records for major internal refactors?

## References

- `hoshiori-dev/harness.md`: two-gate OpenSpec lifecycle, artifact role separation, `skip_specs: true` repository changes, GitHub & GitLab withheld archive gates, fork-safe `pull_request_target` / scheduled GitLab label automation, and guardrailed `spec_changes.py` archive wrapper:
  <https://github.com/hoshiori-dev/harness.md>
- `hoshiori-dev/pro-designer`: lightweight conversational approval tier, 1-to-1 `openspec/specs/` pairing in `checks / gate`, post-`openspec update` `mark-internal-skills` automation, and non-interactive telemetry-free defaults:
  <https://github.com/hoshiori-dev/pro-designer>
- `ryan-minato/skills` (`great-skill-writing`): value test (context provision and output restriction), one default per decision, model-floor authoring, validation loops, pruning passes, and repository-level OpenSpec advances (custom `openspec/schemas/` skeleton, base-checkout tamper-resistant `archive-verdict`, stacked-PR scoping, main-spec-aware package hashing, inside-job path filtering, and pinned skill-sync drift checks):
  <https://github.com/ryan-minato/skills/tree/main/skills/core/great-skill-writing>
- `ryan-minato/skills` (`agentic-writing`): splitting files by loading frequency, explicit `Read when` context pointers, keeping *why* on judgement-bearing rules, positive framing, one source of truth per meaning, and treating live `--help` as truth instead of prose caches:
  <https://github.com/ryan-minato/skills/tree/main/skills/core/agentic-writing>
