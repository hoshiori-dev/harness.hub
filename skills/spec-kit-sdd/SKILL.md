---
name: spec-kit-sdd
description: >-
  [HARNESS.md] A composable, single-topic agent harness design for GitHub Spec Kit
  Spec-Driven Development (SDD) and its CI/CD readiness gates. Grounds the harness
  in Spec Kit's Power Inversion and Constitution Check model, keeps constitution.md
  as a thin situational routing table backed by project knowledge by default (with
  native full constitution as an alternative), confirms plan-blueprint vs. free task
  permissions across spec/plan/data-model/contracts/tasks, defaults to post-converge
  in-PR knowledge folding and feature cleanup with native keep-snapshots optional,
  enforces clarifier/analyze/converge quality gates, and bundles stdlib tooling and
  read-only or approval-locked CI templates, leaving general repository layers open.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Spec Kit Spec-Driven Development

This file designs only the **GitHub Spec Kit Spec-Driven Development (SDD) layer**
and its **CI/CD verification and approval machinery**.
It serves maintainers and teams adopting Spec Kit (`.specify/` and `specs/<feature>/`)
who want constitutional governance without duplicating project knowledge,
clear edit boundaries across specs, technical blueprints, and tasks,
clean brownfield maintenance instead of stale snapshot buildup,
and deterministic PR/MR readiness checks without bots pushing commits to main.
It is a reference—read from this address or handed to an agent—
when designing or revising a repository's Spec Kit harness,
and is not loaded by agents on routine feature work.

Because hub designs compose,
this design enforces only the **minimum viable constraints**
for Spec Kit SDD and its CI/CD automation,
leaving orthogonal repository concerns
to the project's existing harness or companion hub entries:

- **Governed here:**
  Spec Kit's Power Inversion model and agreed product-harness boundaries;
  a thin situational `.specify/memory/constitution.md` routing table by default (preserving Spec Kit's native full constitution as an explicit greenfield option);
  mandatory developer-confirmed authority rules across `spec.md`, `plan.md` + `data-model.md` + `contracts/`, and autonomous `tasks.md`;
  in-PR post-converge knowledge folding and feature cleanup by default (`--lifecycle cleanup`, paired with `--timestamp` naming) alongside Spec Kit's native snapshot-retention option (`--lifecycle keep`);
  clarity/analyze/converge quality-gate rigor;
  read-only Baseline CI with withheld readiness gates;
  and optional Tier 2 hash-locked blueprint approval (`spec:pending` / `spec:approved`, omitting task-progress label noise).
- **Left to the project or companion harness:**
  general entrypoint line budgets, formatters and language linters,
  container sandboxing, secret scanning, dependency management,
  branching conventions, commit message style, issue tracker forms,
  release packaging, skill-installer rules,
  and general code review outside Spec Kit gates.

These SDD decisions always stay with a human maintainer:

- adopting Spec Kit, choosing thin situational routing vs. native full `.specify/memory/constitution.md`,
  and approving edits to `constitution.md`;
- settling modification authority for `plan.md` + `data-model.md` + `contracts/` and for `tasks.md`
  with the developer before automation starts;
- approving `[NEEDS CLARIFICATION]` resolutions, behavioral changes in `spec.md`,
  and architectural/contract changes in `plan.md` + `data-model.md` + `contracts/`;
- choosing `combined` vs. `split` PR shape and `cleanup` (default) vs. `keep` (alternative) snapshot disposition;
- configuring branch rulesets, `CODEOWNERS` over `.specify/` and CI scripts, required checks, and optional Tier 2 approval labels or protected tokens.

## How to use this file

Assess the repository before copying paths, scripts, or workflows.
Inspect existing documentation and walk through the **Collaborative Decision Flow** with the maintainer
before configuring `.specify/` or adding CI files;
stop and defer to OpenSpec (`openspec-sdd`) if an `openspec/` workspace already governs the repo unless the team intends to replace it.
Pair this partial design with the project's general harness for formatting, secret scanning, commits, and code review.
Adapt [assets/spec_kit_features.py](assets/spec_kit_features.py) and the matching CI assets
([assets/github/](assets/github/spec-checks.yml), [assets/gitlab/](assets/gitlab/spec-ci.yml)) into the repository,
landing `{{SPEC_KIT_SCRIPT}}` on `{{DEFAULT_BRANCH}}` before enabling PR/MR checks;
never run reference assets straight out of this entry's directory.
Nothing here authorizes outward platform actions:
branching, pushing, opening requests, or adding labels follow the project's Authority layer.

## Spec Kit Philosophy and Design Decisions

GitHub Spec Kit revolves around **the Power Inversion** (`code serves specifications`),
**constitutional governance** (`.specify/memory/constitution.md` checked twice inside `/speckit.plan` and re-verified by `/speckit.analyze`),
**executable staged artifacts** (`specify` -> `clarify` -> `plan` -> `checklist` -> `tasks` -> `analyze` -> `implement` -> `converge`),
and extensibility via **extensions**, **presets**, **workflows**, **overlays**, and **bundles**.

Spec Kit has strong LLM quality commands but introduces dual-source tension with existing project knowledge,
lacks deterministic CI checks, and leaves historical snapshots untouched after merge.
This harness settles five explicit alignments and intentional departures (full rationale in [references/spec-kit-model-and-design.md](references/spec-kit-model-and-design.md)):

| Area | Spec Kit default | This harness choice | Position & trade-off |
|---|---|---|---|
| **Constitution** | Prose rules + SemVer clauses inside `.specify/memory/constitution.md` | **Thin situational routing table** ("when touching X -> read knowledge file Y") + mandatory-load header; native full constitution kept as greenfield option | **Intentional departure:** prevents duplicating `.agents/knowledge/` or `docs/`; subordinate `/speckit.constitution` or use a preset so rules aren't re-expanded |
| **Blueprint edits (`plan.md`, `data-model.md`, `contracts/`)** | Human-reviewed architectural blueprint before tasks; `research.md` is background | **Follow Spec Kit default:** human pre-confirmation before edits (always ask user to confirm or relax) | **Follows Spec Kit:** protects `Constitution Check` integrity and interface contracts while allowing explicit per-repo relaxation |
| **Tasks (`tasks.md`)** | Generated traceable manifest (`[US*]`, `converge` Phase N) | **Free agent ticking, splitting (`T004a`/`T004b`), and safe reordering**, keeping `[US*]` tags and `converge` items without silent scope cuts (always confirm with user) | **Intentional departure:** avoids throttling agent autonomy while blocking hidden requirement drops |
| **Post-converge feature dir** | Retain `specs/NNN-*` snapshots permanently | **Default cleanup (`cleanup`):** run `converge`, fold durable truths into knowledge, and `git rm -rf specs/<feature>/` in-PR (pair with `--timestamp`); **`keep` preserved as explicit option** | **Intentional departure:** prevents stale snapshots from misleading brownfield searches; disables post-merge `converge` unless `keep` is chosen |
| **Quality gates & Tier 2** | Most quality commands optional; no native CI gate | **`clarify` conditional required; `analyze` & `converge` default required; `checklist` risk-based**; Baseline read-only CI + optional **approval-only** hash lock (`progress` labels omitted) | Adds deterministic readiness checks while keeping CI read-only by default and scoping Tier 2 strictly to blueprint approval |

## Collaborative Decision Flow

Inspect repository signals first, then present every open design choice with its recommended default.

### 1. Observe from the repository

- **Spec Kit layout & existing knowledge:** inspect `.specify/` (installed templates, presets, extensions, workflows/overlays), `specs/` naming (`NNN-` vs. `YYYYMMDD-HHMMSS-`), `.agents/knowledge/`, and `docs/`.
- **Platform & security surface:** inspect `.github/workflows/`, `.gitlab-ci.yml`, `CODEOWNERS`, protected branches (`{{DEFAULT_BRANCH}}`), and external fork contribution activity.
- **Change velocity & risk profile:** check whether changes alter public APIs, schemas, or multi-service contracts, and whether code reviews happen synchronously or across async sessions.

### 2. Confirm mandatory & project-derived choices

Always confirm the artifact authority rules (`plan` blueprint and `tasks.md`) explicitly with the developer; present defaults derived from repository facts for every row:

| Choice | Default | Alternatives / When to override |
|---|---|---|
| **Constitution style** | **Thin situational routing table** (with mandatory-load instruction) when knowledge/docs exist | **Native Spec Kit full constitution** for greenfield repos with no knowledge base (`AGENTS.md` points to it) |
| **`plan.md`, `data-model.md`, `contracts/` authority** *(always ask)* | **Human pre-confirmation before edits** (`research.md` remains free background notes) | Relax to risk-based updates (internal reversible details reported at review) or `--spec-only` lock for solo / fast-moving repos |
| **`tasks.md` authority** *(always ask)* | **Free agent ticking, splitting, and safe reordering** (preserving `[US*]` & `converge` scope) | Spec Kit locked manifest (strict audit/compliance teams requiring sign-off before removing/splitting tasks) |
| **Post-converge lifecycle (`{{LIFECYCLE}}`)** | **`cleanup`** (run `converge` -> fold durable truths to knowledge -> delete `specs/<feature>/` in-PR; use **`--timestamp`** naming) | **`keep`** (preserve `specs/NNN-*` snapshots + mark `Superseded by:` when replaced + treat knowledge base as current single source of truth) |
| **PR shape (`{{SPEC_SHAPE}}`)** | **`combined`** (single PR aligns, implements, converges, folds, and cleans up before ready) | **`split`** (PR 1 merges approved `spec`+`plan`; PR 2 implements, converges, and cleans up) |
| **CI governance tier** | **Baseline (read-only)** (`checks / spec`, withheld `checks / spec-ready`, or GitLab `.post`) | **Opt-in Tier 2 approval lock** (`spec:pending` / `spec:approved` over `spec`+`plan`+`data-model`+`contracts/**`; optional `--spec-only` opt-out) |

## Context

This harness fits repositories with the conditions below.
Check it again if one changes:

- Spec Kit (`.specify/` + `specs/<feature>/`) drives feature design and implementation.
- Humans and coding agents open PRs or MRs targeting `{{DEFAULT_BRANCH}}`.
- Specifications must prevent implementation drift and brownfield doc rot without locking agents out of routine coding autonomy.
- CI runners have Python 3.10+, `git`, and (only if Tier 2 is enabled) `jq` / `curl` / `gh`.

## Invariants

- **Thin constitution without dual-source drift (default):** `.specify/memory/constitution.md` routes situational reading into authoritative project knowledge rather than copying prose rules,
  unless the team explicitly chose native full constitution for a greenfield repo.
  *Enforced by `.specify/memory/constitution.md` meta-instruction, `CODEOWNERS`, and `spec_kit_features.py check` verifying non-empty constitution.*
- **No silent blueprint or behavior drift:** `spec.md` changes require human agreement; `plan.md`, `data-model.md`, and `contracts/` follow the agreed rule (default human pre-confirmation).
  *Enforced by `/speckit.analyze`, human review, and optional Tier 2 blueprint hash lock (`spec:approved` -> `spec:pending`).*
- **Autonomous tasks with preserved traceability:** agents tick, split (`T004a`/`T004b`), and reorder `tasks.md` freely inside agreed boundaries without silently dropping `[US*]` stories or `/speckit.converge` gap phases.
  *Enforced by agent instructions, excluding `tasks.md` from Tier 2 hashes, and PR review.*
- **Mandatory Spec Kit check discipline:** `[NEEDS CLARIFICATION]` markers trigger `/speckit.clarify` before planning;
  `/speckit.analyze` gates coding; `/speckit.converge` closes implementation gaps before cleanup (`cleanup`) or before marking ready (`keep`).
  *Quality-gate sequencing is checked during PR review; `spec_kit_features.py check` enforces `plan.md ## Constitution Check`, 0 open clarifications, and `cleanup`/`keep` completion.*
- **Clean brownfield default (`cleanup`):** `specs/<feature>/` folders fold durable truth into knowledge and leave the PR (`git rm -rf`) before merging onto `{{DEFAULT_BRANCH}}` (with `--timestamp` naming avoiding `NNN` reuse),
  unless the repository explicitly runs `--lifecycle keep`.
  *Enforced by `checks / spec-ready` (GitHub) / `spec:ready` (GitLab) and default-branch `check --all`.*
- **Tamper-resistant CI:** workflows run baseline checks read-only without executing PR branch scripts (GitHub base-SHA checkout; GitLab target-branch `git show` script extraction),
  reject symlinks/gitlinks, and never grant automated commit/push rights onto `{{DEFAULT_BRANCH}}`.
  *Enforced by `spec_kit_features.py` git-tree/API guards and repository `CODEOWNERS`.*

## File Structure

```text
.specify/
  memory/constitution.md    <- thin situational routing table (default) or full constitution (greenfield option); CODEOWNERS protected
  feature.json              <- optional Spec Kit active-feature override
  templates/ / presets/     <- Spec Kit templates, custom thin-constitution preset, optional workflows/extensions
specs/
  YYYYMMDD-HHMMSS-slug/     <- active Spec Kit feature under default cleanup lifecycle (or NNN-slug/ under keep)
    spec.md                 <- What/Why contract; [NEEDS CLARIFICATION] cleared before readiness
    plan.md                 <- blueprint + mandatory ## Constitution Check section
    data-model.md           <- schema/entity contract (included in default Tier 2 lock)
    contracts/              <- API/protocol contracts (included in default Tier 2 lock)
    research.md             <- Phase 0 findings (appendable background, excluded from Tier 2 lock)
    tasks.md                <- phased [P]/[US*] checklist + converge Phase N items (excluded from Tier 2 lock)
scripts/spec_kit_features.py <- adapted assets/spec_kit_features.py (stdlib Python, executable)
.github/workflows/          <- adapted assets/github/spec-checks.yml (+ optional spec-labels.yml)
```

## Environment

- **Spec Kit CLI & extensions:** run installed `.specify/` commands/presets consistently; subordinate `/speckit.constitution` when using thin situational routing so full boilerplate rules do not overwrite the routing table.
- **CI privilege surface:** Baseline is 100% read-only (`contents: read`). Optional Tier 2 uses **only** `pull-requests: write` on GitHub `pull_request_target` (from `default_branch`, never checking out PR code) or masked default-branch scheduled `SPEC_LABELS_TOKEN` (Developer role) on GitLab.
- **Feature discovery order:** `SPECIFY_FEATURE` / branch naming / `.specify/feature.json`. Under `--lifecycle cleanup`, configure `--timestamp` feature naming.

## Knowledge

- Store authoritative architecture, invariants, security boundaries, and API/data rules in project knowledge (`.agents/knowledge/` or `docs/`), indexed situationally from `.specify/memory/constitution.md`.
- Record the repository's selected `--lifecycle` (`cleanup` vs. `keep`), `--shape` (`combined` vs. `split`), artifact edit authorities (`plan` blueprint vs. `tasks.md`), and optional Tier 2 settings in project knowledge or `AGENTS.md` without duplicating rule text.
- Whenever a `--lifecycle cleanup` PR folds durable knowledge out of `specs/<feature>/`, update the target knowledge doc and `constitution.md` routing table in that same PR; under `keep`, also mark replaced snapshots `Superseded by:`.

## Feedback

Agents verify local Spec Kit state with adapted `{{SPEC_CHANGES_COMMAND}}` (`scripts/spec_kit_features.py`):

- **During authoring:** run `python3 scripts/spec_kit_features.py status --base {{DEFAULT_BRANCH}} --head HEAD` to inspect touched features, `[NEEDS CLARIFICATION]` counts, and `tasks.md` completion.
- **Quality checks before PR ready (`combined` or `split` PR 2):**
  1. Complete `/speckit.converge` and resolve any remaining `[NEEDS CLARIFICATION]` items.
  2. Under default **`cleanup`**: update durable knowledge + `constitution.md` routing (if needed), remove `specs/<feature>/`, and verify:
     `python3 scripts/spec_kit_features.py check --base {{DEFAULT_BRANCH}} --head HEAD --lifecycle cleanup --shape {{SPEC_SHAPE}}`.
  3. Under alternative **`keep`**: finish all `tasks.md` checkboxes (including any `Convergence` phase) and verify:
     `python3 scripts/spec_kit_features.py check --base {{DEFAULT_BRANCH}} --head HEAD --lifecycle keep --shape {{SPEC_SHAPE}}`.

## Gates

Full workflow setup, placeholders, and exit codes live in [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md).

- **GitHub Baseline ([assets/github/spec-checks.yml](assets/github/spec-checks.yml)):**
  - `checks / spec`: runs `check --lifecycle {{LIFECYCLE}} --shape {{SPEC_SHAPE}}` on PRs touching Spec Kit/harness paths
    (failing red `exit 2` on structural errors, missing `constitution.md` / `Constitution Check`, open clarifications, or unsafe symlinks/gitlinks, while keeping `exit 1` green with a warning while cleanup or tasks stay pending),
    and runs `check --all` on `{{DEFAULT_BRANCH}}` pushes (where any non-zero exit fails CI red).
  - `checks / readiness-verdict` -> dynamic `checks / spec-ready` / `checks / spec-in-progress`: checks out `base.sha` cleanly without executing PR code. Keeps `spec-in-progress` green while awaiting cleanup/tasks, draft, or stacked onto a non-default base; flips to `checks / spec-ready` once ready. Require both `checks / spec` and `checks / spec-ready` in the ruleset.
- **GitLab Baseline ([assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml)):**
  - `spec:check` + automatic `.post` `spec:ready`: extract `SPEC_KIT_SCRIPT` from fetched target branch `refs/remotes/origin/mr-target` (`git show`), enforcing fail-closed completion under **Pipelines must succeed**.
- **Optional Tier 2 Approval Labels ([assets/github/spec-labels.yml](assets/github/spec-labels.yml), [assets/github/labels-spec.json](assets/github/labels-spec.json), [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json)):**
  - Only implements **`spec:pending` / `spec:approved`** (plus optional `spec:skipped`), locking SHA-256 over **`spec.md`, `plan.md`, `data-model.md`, and `contracts/**`** (excluding `tasks.md` and `research.md`; add `--spec-only` to lock `spec.md` alone).
  - Under `--lifecycle cleanup`, deleting an already-approved `specs/<feature>/` directory in the closing commit preserves `spec:approved` cleanly while mutating blueprint files beforehand revokes back to `spec:pending`.
- **Tamper protection:** list `.specify/`, CI workflows/includes, and `scripts/spec_kit_features.py` in `CODEOWNERS` / required maintainer approval rules.

## Authority

- **Human-only:** adopting/revising `constitution.md` (and choosing thin routing vs. native full text), approving `spec.md` behavior edits, authorizing `plan.md` / `data-model.md` / `contracts/` edits (unless explicitly relaxed by project policy), setting `cleanup` vs. `keep` and `combined` vs. `split`, and adding/withdrawing `spec:approved`.
- **Agent-autonomous:** appending `research.md`, updating `tasks.md` (ticking, splitting, dependency-safe reordering while retaining `[US*]` and `converge` gaps), running `/speckit.analyze` and `/speckit.converge`, and drafting knowledge updates + `git rm -rf specs/<feature>/` cleanup for human PR review.

## Completion

A Spec Kit feature change is done when every condition holds:

- `/speckit.clarify` resolved all `[NEEDS CLARIFICATION]` markers, `/speckit.analyze` verified cross-artifact alignment, and `/speckit.converge` ran cleanly against final code.
- Verification commands and tests proving `spec.md` scenarios pass cleanly after final code edits.
- Under default **`cleanup`**: durable rules live in project knowledge (with `constitution.md` routing updated if needed) and `specs/<feature>/` is deleted inside the PR (`checks / spec-ready` or `spec:ready` green).
- Under alternative **`keep`**: `tasks.md` reaches 0 open checkboxes (`>= 1` done, including convergence tasks) and any overtaken historical snapshots carry `Superseded by:`.
- If Tier 2 approval is enabled: `spec:approved` stands valid (matching locked blueprint hash or clean closing deletion under `cleanup`).

## Entropy

- **Guard `{{DEFAULT_BRANCH}}` against orphaned snapshots (`cleanup`):** `push` runs execute `check --all --lifecycle {{LIFECYCLE}} --shape {{SPEC_SHAPE}}`
  so uncleaned feature directories under `combined` + `cleanup` fail CI red if they slip into `{{DEFAULT_BRANCH}}`,
  while pure-spec PR 1 snapshots under `split` still pass structural checks.
- **Audit knowledge-vs-constitution drift:** verify `constitution.md` stays a thin situational index matching live `.agents/knowledge/` / `docs/` paths (or verify native constitution alignment if using full constitution).
- **Prevent brownfield rot under `keep`:** periodically audit `specs/` for un-marked overtaken snapshots (`Status: Implemented` / `Superseded by:`).

## Open Questions

Confirm these against repository conditions before writing `.specify/` or CI config:

- Should `.specify/memory/constitution.md` use default thin situational routing into existing knowledge, or is this an early greenfield repo preferring native full constitution?
- Does the team confirm strict pre-approval on `plan.md` + `data-model.md` + `contracts/` and autonomous `tasks.md` updates, or customize either tier?
- Will the repository adopt default `cleanup` (with `--timestamp` naming) or native `keep` snapshots, `combined` or `split` PRs, and Baseline read-only or Tier 2 blueprint approval?

## References

- **Official methodology & toolkit:** [github/spec-kit](https://github.com/github/spec-kit) (`spec-driven.md`, Power Inversion, `Constitution Check`, `clarify` / `analyze` / `converge`, `--timestamp`, presets/extensions/workflows).
- **Format specification & sibling SDD reference:** [hoshiori-dev/harness.md](https://github.com/hoshiori-dev/harness.md) (`HARNESS.md` format rules) and sibling entry `openspec-sdd` in `hoshiori-dev/harness.hub` (withheld readiness checks and SHA-bound Tier 2 approval pattern).
- **Bundled guide & assets:** [references/spec-kit-model-and-design.md](references/spec-kit-model-and-design.md),
  [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md),
  [assets/spec_kit_features.py](assets/spec_kit_features.py),
  [assets/github/spec-checks.yml](assets/github/spec-checks.yml),
  [assets/github/spec-labels.yml](assets/github/spec-labels.yml),
  [assets/github/labels-spec.json](assets/github/labels-spec.json),
  [assets/gitlab/spec-ci.yml](assets/gitlab/spec-ci.yml),
  and [assets/gitlab/labels-spec.json](assets/gitlab/labels-spec.json).
