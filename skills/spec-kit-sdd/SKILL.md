---
name: spec-kit-sdd
description: >-
  [Harness Markdown] Composable harness design for GitHub Spec Kit Spec-Driven
  Development (SDD) and its CI/CD readiness gates. Covers thin situational
  constitution.md routing (or native full constitutions), blueprint vs. free
  task permissions, post-converge cleanup (or kept snapshots), quality gates,
  and read-only or approval-locked CI templates, leaving general layers open.
  Use when designing or auditing a Spec Kit SDD harness; not for executing
  individual feature changes.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Spec Kit Spec-Driven Development

This document designs the **GitHub Spec Kit Spec-Driven Development (SDD) layer**
and its **CI/CD verification and approval machinery**.
It is reference data for designing or auditing a repository's Spec Kit workflow,
not an operational file loaded during routine feature coding.
Nothing here authorises an outward action;
permissions to push, label, or comment live in the project's own authority rules.

Because hub designs compose,
this design governs only the Spec Kit SDD layer—Spec Kit's Power Inversion model and explicit departures,
thin situational `.specify/memory/constitution.md` routing (with native full constitution optional),
developer-confirmed edit boundaries across `spec.md`, `plan.md`/`data-model.md`/`contracts/`, and `tasks.md`,
in-PR post-`converge` knowledge folding and feature cleanup (with native snapshot retention optional),
`clarify`/`analyze`/`converge` quality-gate rigor,
read-only Baseline CI with withheld readiness checks,
and optional Tier 2 hash-locked blueprint approval—and
leaves entrypoint budgets, formatting and linting, sandboxing, secret scanning, dependencies,
branching, commit style, issue forms, release packaging, skill-installer isolation,
and general code review to the project's general harness.

**Human-only SDD decisions:**
adopting Spec Kit, choosing thin situational routing vs. native full `.specify/memory/constitution.md`,
and approving edits to `constitution.md`;
confirming modification authority for `plan.md`/`data-model.md`/`contracts/` and for `tasks.md`
before automation starts;
resolving `[NEEDS CLARIFICATION]` markers, approving behavioural changes in `spec.md`,
and approving architectural or contract changes in `plan.md`/`data-model.md`/`contracts/`;
choosing `combined` vs. `split` request shapes and `cleanup` vs. `keep` snapshot disposition;
and configuring branch rulesets, `CODEOWNERS` over `.specify/` and CI scripts,
required checks, and optional Tier 2 approval labels or protected tokens.

## Premises and Design Philosophy

These topic-scoped premises shape every decision below;
re-evaluate them whenever the repository's conditions change:

- **Existing project knowledge is the source of truth:**
  teams maintaining `.agents/knowledge/` or `docs/` already carry architecture and invariants there,
  so copying rule prose into `.specify/memory/constitution.md` creates dual-source drift;
  greenfield repositories without a knowledge base may keep rules in `constitution.md` directly.
- **Asymmetric risk across Spec Kit artifacts:**
  `spec.md` defines observable What/Why acceptance boundaries,
  and `plan.md`/`data-model.md`/`contracts/` bind `Constitution Check`, schemas, and interfaces;
  `tasks.md` and `research.md` evolve during execution.
  Locking all four equally slows routine work, while letting agents silently edit blueprints undermines Spec Kit's model.
- **Brownfield decay from retained feature snapshots:**
  Spec Kit has no delta merge into living capability specs,
  so leaving completed `specs/NNN-*` directories on `{{DEFAULT_BRANCH}}` misleads future searches
  once newer features supersede them.
- **Untrusted request inputs vs. privileged automation:**
  CI checks pull and merge requests under read-only tokens without executing request-branch scripts,
  while any label or comment state machine with write scope stays isolated on the default branch.

GitHub Spec Kit revolves around **the Power Inversion** (`code serves specifications`),
**constitutional governance** (`.specify/memory/constitution.md` checked twice inside `/speckit.plan`
and cross-checked by `/speckit.analyze`),
**executable staged artifacts** (`constitution` -> `specify` -> `clarify` -> `plan` -> `checklist` -> `tasks` -> `analyze` -> `implement` -> `converge`),
and extensibility through **extensions**, **presets**, **workflows**, **overlays**, and **bundles**.
This harness keeps that staged model intact while resolving its dual-source, brownfield-rot,
and deterministic-CI gaps through five explicit choices:

| Area | Spec Kit default | This harness choice | Position and trade-off |
| --- | --- | --- | --- |
| **Constitution** | Prose clauses and SemVer inside `.specify/memory/constitution.md` | **Thin situational routing table** ("when touching X -> read knowledge file Y") + mandatory-load header; native full text kept as greenfield option | **Intentional departure:** prevents duplicating `.agents/knowledge/` or `docs/`; subordinate `/speckit.constitution` or override via a preset |
| **Blueprint edits (`plan.md`, `data-model.md`, `contracts/`)** | Human-reviewed blueprint before tasks; `research.md` is background | **Human pre-confirmation before edits** (`research.md` free); always confirm or relax with the developer | **Follows Spec Kit:** protects `Constitution Check` integrity and contracts while allowing per-repo relaxation |
| **Tasks (`tasks.md`)** | Generated traceable manifest (`[US*]`, `converge` Phase N) | **Free agent ticking, splitting (`T004a`/`T004b`), and safe reordering**, keeping `[US*]` tags and `converge` items without silent scope cuts; always confirm with the developer | **Intentional departure:** protects agent autonomy while blocking hidden requirement drops |
| **Post-`converge` feature dir** | Retain `specs/NNN-*` snapshots permanently | **Default `cleanup`:** run `converge`, fold durable truth into knowledge, and `git rm -rf specs/<feature>/` in-PR (pair with `--timestamp`); **`keep`** optional | **Intentional departure:** avoids stale brownfield snapshots; post-merge `converge` requires `keep` |
| **Quality gates and Tier 2** | Most quality commands optional; no native CI gate | **`clarify` conditional required; `analyze` and `converge` default required; `checklist` risk-based**; Baseline read-only CI + optional **approval-only** hash lock (`progress` labels omitted) | Adds deterministic readiness checks while keeping CI read-only by default and scoping Tier 2 strictly to blueprint approval |

## Setup Considerations and Policy Calibration

Adapting this design starts from observable repository facts rather than asking the maintainer
to confirm details already visible in git, CI configuration, or directory layout.
This design does not apply when an `openspec/` workspace already governs the repository
(where `openspec-sdd` applies instead), unless the team plans to replace OpenSpec.

### 1. Observable repository facts

Relevant read-only inputs from the target repository include:
`.specify/` (installed templates, presets, extensions, workflows/overlays) and `specs/` naming (`NNN-` vs. `YYYYMMDD-HHMMSS-`);
existing knowledge directories (`.agents/knowledge/`, `docs/`);
hosting platform, `.github/workflows/` or `.gitlab-ci.yml`, `CODEOWNERS`, and protected branch (`{{DEFAULT_BRANCH}}`);
repository scripting environment (Python 3.10+, `git`, plus `jq`/`curl`/`gh` if Tier 2 is used);
and risk/trust signals (external forks, public APIs, schema migrations, or async/unattended agent runs).

### 2. Open policy choices and project-fact defaults

Blueprint (`plan.md`/`data-model.md`/`contracts/`) and `tasks.md` authorities are explicit maintainer decisions in every setup.
The remaining open choices pair a repository-derived default with its trade-off so they can be settled together:

1. **Constitution style:**
   *Default:* thin situational routing table with mandatory-load instruction when knowledge or docs exist.
   *Alternative:* native Spec Kit full constitution for early greenfield repositories with no knowledge base (`AGENTS.md` points back to it).
2. **`plan.md`, `data-model.md`, and `contracts/` authority *(always ask)*:**
   *Default:* human pre-confirmation before edits (`research.md` remains free background notes).
   *Alternative:* risk-based updates (reversible internal details reported at review) or `--spec-only` Tier 2 locking for solo or fast-moving repos.
3. **`tasks.md` authority *(always ask)*:**
   *Default:* free agent ticking, splitting, and dependency-safe reordering while preserving `[US*]` and `converge` coverage.
   *Alternative:* Spec Kit locked manifest for regulated or audit-heavy teams requiring sign-off before splitting or removing tasks.
4. **Post-`converge` lifecycle (`{{LIFECYCLE}}`):**
   *Default:* `cleanup` (run `converge` -> fold durable truths into knowledge -> delete `specs/<feature>/` in-PR, using `--timestamp` naming).
   *Alternative:* `keep` (retain `specs/NNN-*` snapshots marked `Superseded by:` when overtaken, treating project knowledge as current single source of truth).
5. **Request shape (`{{SPEC_SHAPE}}`):**
   *Default:* `combined` (single PR/MR aligns, implements, converges, folds, and cleans up before ready).
   *Alternative:* `split` (PR 1 merges approved `spec.md`/`plan.md` with zero ticked tasks; PR 2 implements, converges, and cleans up).
6. **CI governance tier:**
   *Default (Baseline):* read-only `checks / spec` + withheld `checks / spec-ready` (or GitLab `.post` `spec:ready`), zero write tokens.
   *Alternative (Tier 2 opt-in):* approval-only `spec:pending` / `spec:approved` hash lock over `spec.md`, `plan.md`, `data-model.md`, and `contracts/**` (plus `--spec-only` opt-out).

## Core Invariants and Repository Footprint

Six invariants hold across the Spec Kit SDD layer:

1. **Thin constitution without dual-source drift (default).**
   `.specify/memory/constitution.md` routes situational reading into authoritative knowledge rather than duplicating prose rules,
   unless the team explicitly chose native full constitution for a greenfield repository.
   Enforced by the mandatory-load header, `CODEOWNERS`, and `spec_kit_features.py check` requiring non-empty `constitution.md`.
2. **No silent behaviour or blueprint drift.**
   `spec.md` edits require human agreement;
   `plan.md`, `data-model.md`, and `contracts/` follow the agreed rule (default human pre-confirmation).
   Enforced by `/speckit.analyze`, human review, and optional Tier 2 blueprint hash locking.
3. **Autonomous tasks with preserved traceability.**
   Agents tick, split (`T004a`/`T004b`), and reorder `tasks.md` freely inside agreed boundaries
   without silently dropping `[US*]` stories or `/speckit.converge` gap phases.
   Enforced by agent instructions, excluding `tasks.md` from Tier 2 hashes, and PR review.
4. **Quality-gate sequencing before implementation and cleanup.**
   `[NEEDS CLARIFICATION]` markers trigger `/speckit.clarify` before planning;
   `/speckit.analyze` gates coding;
   `/speckit.converge` closes implementation gaps before cleanup (`cleanup`) or before marking ready (`keep`).
   Sequencing is verified in review;
   `spec_kit_features.py check` enforces `plan.md ## Constitution Check`, zero open clarifications, and `cleanup`/`keep` completion.
5. **Clean brownfield default (`cleanup`).**
   Under default `cleanup`, `specs/<feature>/` folds durable truth into knowledge and leaves the PR (`git rm -rf`)
   before merging onto `{{DEFAULT_BRANCH}}` (with `--timestamp` naming preventing `NNN` reuse).
   Enforced by `checks / spec-ready` (GitHub) / `spec:ready` (GitLab) and default-branch `check --all`.
6. **Tamper-resistant, read-only-first CI.**
   Baseline checks run read-only without executing request-branch scripts (GitHub base-SHA checkout;
   GitLab target-project `git show` extraction), reject symlinks and gitlinks,
   and never grant automated commit/push rights onto `{{DEFAULT_BRANCH}}`.
   Enforced by `spec_kit_features.py` git-tree/API guards and `CODEOWNERS`.

Typical file footprint (omit Tier 2 files in Baseline mode):

```text
.specify/
  memory/constitution.md       thin situational routing table (default) or full constitution (greenfield); CODEOWNERS protected
  feature.json                 optional Spec Kit active-feature override
  templates/ / presets/        Spec Kit templates, custom thin-constitution preset, optional workflows/extensions
specs/
  YYYYMMDD-HHMMSS-slug/        active feature under default cleanup (or NNN-slug/ under keep)
    spec.md                    What/Why contract; [NEEDS CLARIFICATION] cleared before readiness
    plan.md                    blueprint + mandatory ## Constitution Check section
    data-model.md              schema/entity contract (in default Tier 2 lock)
    contracts/                 API/protocol contracts (in default Tier 2 lock)
    research.md                Phase 0 findings (free background, excluded from Tier 2 lock)
    tasks.md                   phased [P]/[US*] checklist + converge Phase N (excluded from Tier 2 lock)
scripts/spec_kit_features.py   adapted assets/spec_kit_features.py (stdlib Python, executable)
.github/workflows/ or ci/      adapted github/spec-checks.yml (+ optional spec-labels.yml) or gitlab/spec-ci.yml
```

## Constitution Routing, Artifact Authority, and Knowledge

- **Situational `constitution.md` and `/speckit.constitution` hygiene:**
  keep a short header instructing agents to open every matched knowledge file
  and treat its non-negotiable rules as `MUST` constraints before marking `Constitution Check` or `/speckit.analyze` complete.
  Subordinate default `/speckit.constitution` (or override via a Spec Kit **preset**)
  so boilerplate SemVer clauses do not overwrite the routing table.
- **Knowledge as single source of truth:**
  store architecture, invariants, security boundaries, and API/data rules in `.agents/knowledge/` or `docs/`,
  and record the repository's chosen `--lifecycle`, `--shape`, blueprint/task authorities, and Tier 2 settings
  in project knowledge or `AGENTS.md` without repeating rule prose.
  Under `cleanup`, fold durable knowledge and update `constitution.md` routing in the same PR that deletes `specs/<feature>/`;
  under `keep`, mark overtaken snapshots `Superseded by:` when newer work replaces them.
- **Feature discovery and naming:**
  Spec Kit resolves active features via `SPECIFY_FEATURE`, branch naming, or `.specify/feature.json`.
  Use `--timestamp` (`YYYYMMDD-HHMMSS-short-name`) with `cleanup` so deleting merged folders never causes `NNN` sequence collisions.
- **Human vs. agent authority:**
  humans own `constitution.md`, `spec.md` behaviour changes, `plan.md`/`data-model.md`/`contracts/` changes (unless explicitly relaxed),
  `cleanup`/`keep` and `combined`/`split` choices, and adding/withdrawing `spec:approved`.
  Agents autonomously append `research.md`, maintain `tasks.md` within agreed traceability boundaries,
  run `/speckit.analyze` and `/speckit.converge`, and draft knowledge updates plus `git rm -rf specs/<feature>/` cleanup for review.

Read [references/spec-kit-model-and-design.md](references/spec-kit-model-and-design.md)
for Spec Kit's native model, a starter thin-constitution table, four-layer mutability calibration,
`cleanup` vs. `keep` tradeoffs, and the quality-gate rigor matrix.

## Feature Lifecycle, Quality Gates, and Local Verification

In the default **`combined` + `cleanup`** workflow:

1. **Specify and Clarify:**
   create `specs/<timestamp>-<slug>/spec.md` via `/speckit.specify` and resolve every `[NEEDS CLARIFICATION]` marker
   or key scope ambiguity via `/speckit.clarify` before planning.
2. **Plan and Confirm Blueprint:**
   produce `plan.md` (with `## Constitution Check`), `data-model.md`, `contracts/`, and `research.md`
   after reading all knowledge files routed by `constitution.md`, and obtain human confirmation.
   Run `/speckit.checklist` on high-risk security, compliance, or public-API features.
3. **Tasks and Analyze:**
   generate `tasks.md` and run `/speckit.analyze` before coding
   to confirm cross-artifact consistency and constitution alignment.
4. **Implement and Converge:**
   tick, split, and reorder `tasks.md` freely while preserving `[US*]` and convergence traceability;
   after coding and tests pass, run `/speckit.converge` against final code and close any appended `## Phase N: Convergence` gaps.
5. **Fold, Clean Up, and Verify:**
   fold durable rules into project knowledge (updating `constitution.md` routing if new files were added),
   delete `specs/<feature>/` (`git rm -rf`) in the same PR (or finish all `tasks.md` checkboxes under `keep`),
   and verify locally before marking ready:
   - during authoring: `python3 scripts/spec_kit_features.py status --base {{DEFAULT_BRANCH}} --head HEAD`
   - before ready (`cleanup`): `python3 scripts/spec_kit_features.py check --base {{DEFAULT_BRANCH}} --head HEAD --lifecycle cleanup --shape {{SPEC_SHAPE}}`
   - before ready (`keep`): `python3 scripts/spec_kit_features.py check --base {{DEFAULT_BRANCH}} --head HEAD --lifecycle keep --shape {{SPEC_SHAPE}}`

A feature change is done when all `[NEEDS CLARIFICATION]` markers are cleared,
`/speckit.analyze` and `/speckit.converge` have run cleanly,
verification tests covering `spec.md` scenarios pass after the final edit,
`cleanup` deleted `specs/<feature>/` after folding durable truths (or `keep` finished all `tasks.md` items and marked superseded snapshots),
the readiness gate is green, and (if Tier 2 is enabled) `spec:approved` stands on every request that introduces or modifies locked blueprint files
(in `split` mode, PR 1 holds the blueprint approval while implementation PR 2 re-triggers Tier 2 only if it edits locked blueprint files).

## Defensive CI/CD Gates and Reference Assets

- **GitHub Baseline (`spec-checks.yml`):**
  `checks / spec` runs `check --lifecycle {{LIFECYCLE}} --shape {{SPEC_SHAPE}}` on PRs touching Spec Kit/harness paths,
  failing red (`exit 2`) on missing `spec.md`/`plan.md`, missing `## Constitution Check`, missing/empty `constitution.md`,
  open clarifications, or unsafe symlinks/gitlinks while warning green (`exit 1`) on pending cleanup or open tasks;
  on `{{DEFAULT_BRANCH}}` pushes it runs `check --all` where any non-zero exit fails red.
  `checks / readiness-verdict` runs unconditionally on default-branch PRs (including code-only `split` PR 2s),
  checks out `base.sha` cleanly without running PR code,
  and drives dynamic `checks / spec-ready` vs. `checks / spec-in-progress` outside any summary `gate` job's `needs:`;
  draft and stacked PRs always report `checks / spec-in-progress` (green).
  Require both `checks / spec` and `checks / spec-ready` in the ruleset.
- **GitLab Baseline (`spec-ci.yml`):**
  `spec:check` (skipping its path filter when `SHAPE == "split"`) and automatic `.post` `spec:ready` detect fork MRs,
  fetch the target branch directly from the target project repository via transient `GIT_ASKPASS`
  (failing closed rather than falling back to a fork's `origin`),
  and execute `SPEC_KIT_SCRIPT` extracted via `git show` so **Pipelines must succeed** blocks unfinished MRs.
- **Code-only implementation PRs in `split` mode:**
  both CI workflows pass `--head-ref` and `--pr-body-env PR_BODY` so PR 2 binds its active feature via touched `specs/<feature>/` paths,
  `Spec-Feature: <name>` in the request body, a matching source branch name, or local `--feature`;
  unrelated code-only PRs stay exempt (`Spec-Feature: none` opts out explicitly when not touching `specs/`).
- **Optional Tier 2 approval-only labels (`spec-labels.yml` / `spec:labels`):**
  manages `spec:pending` and `spec:approved` (plus optional `spec:skipped`),
  deliberately omitting task-progress labels (finished `cleanup` features leave the PR, and `checks / spec-in-progress` already covers open work).
  It hashes **`spec.md`, `plan.md`, `data-model.md`, and `contracts/**`**—excluding `tasks.md` and `research.md`,
  with `--spec-only` opt-out—binds records to `head.sha`, `merge_base`, and `base_ref`,
  never executes PR/MR code (GitHub `pull_request_target` on `default_branch`; GitLab default-branch scheduled `SPEC_LABELS_TOKEN`),
  and preserves `spec:approved` when an already-approved PR deletes `specs/<feature>/` in its closing commit under `cleanup`
  (revoking on blueprint mutation beforehand, or on deletion under `keep`).
  In `split` mode, spec PR 1 carries `spec:approved` and implementation PR 2 skips Tier 2 (or takes `spec:skipped`) unless it edits locked blueprint files.
- **Tamper protection:**
  list `.specify/`, CI workflows/includes, and `scripts/spec_kit_features.py` in `CODEOWNERS` / required maintainer approvals.
- **Deliberately not mechanically gated:**
  whether `constitution.md` routing points to the right knowledge files,
  whether `spec.md` stays free of implementation leakage,
  and whether `/speckit.analyze` or `/speckit.converge` ran thoughtfully—judge those in PR review and execution evidence.

Read [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md)
for full Baseline vs. Tier 2 architecture, exit codes, `split` resolution rules, placeholders, and rollout order.
All bundled assets below are **reference copies** to adapt into the target repository
(landing `{{SPEC_KIT_SCRIPT}}` on `{{DEFAULT_BRANCH}}` before enabling PR/MR checks)—never run them in place:

- [assets/spec_kit_features.py](assets/spec_kit_features.py): Python 3.10+ stdlib helper (`status`, `check`, `snapshot`, `labels`, `approval`) with `--lifecycle cleanup|keep`, `--shape combined|split`, `--spec-only`, `--feature`/`--head-ref`/`--pr-body-env`, constitution checks, and symlink/gitlink guards.
- [assets/github/spec-checks.yml](assets/github/spec-checks.yml): GitHub Actions Baseline validation and base-checkout withheld `checks / spec-ready` gate.
- [assets/github/spec-labels.yml](assets/github/spec-labels.yml): GitHub Actions Tier 2 fork-safe `pull_request_target` approval-only workflow.
- [assets/github/labels-spec.json](assets/github/labels-spec.json): GitHub `spec:pending` / `spec:approved` / `spec:skipped` label definitions.
- [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml): GitLab CI fragment for fork-safe `spec:check`, automatic `.post` `spec:ready`, and default-branch scheduled `spec:labels`.
- [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json): GitLab `spec:pending` / `spec:approved` / `spec:skipped` label definitions.

## Keeping Specs and Tooling in Sync

Maintain four sync pairs:

- project knowledge (`.agents/knowledge/` / `docs/`) <-> `.specify/memory/constitution.md` routing table (or native full constitution);
- `{{DEFAULT_BRANCH}}` cleanliness <-> `check --all --lifecycle {{LIFECYCLE}} --shape {{SPEC_SHAPE}}` (`cleanup` + `combined` blocks orphaned dirs; `split` validates pure-spec PR 1 snapshots);
- overtaken historical snapshots under `keep` <-> `Status: Implemented` / `Superseded by:` headers;
- installed Spec Kit CLI version and presets/extensions <-> adapted `scripts/spec_kit_features.py`, CI workflows, and `CODEOWNERS` rules.

## Sources

- `github/spec-kit` (<https://github.com/github/spec-kit>) — `spec-driven.md`, Power Inversion, `Constitution Check`, staged `/speckit.*` commands (`clarify`, `analyze`, `checklist`, `converge`), `--timestamp` naming, presets, extensions, workflows, overlays, and bundles.
- `hoshiori-dev/harness.md` (<https://github.com/hoshiori-dev/harness.md>) — Harness Markdown format rules.
- `hoshiori-dev/harness.hub` (`openspec-sdd`, <https://github.com/hoshiori-dev/harness.hub/blob/main/skills/openspec-sdd/SKILL.md>) — dynamic withheld readiness check pattern, base-checkout isolation, and SHA-bound Tier 2 approval snapshot design.
