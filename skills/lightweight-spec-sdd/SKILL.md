---
name: lightweight-spec-sdd
description: >-
  [Harness Markdown] A partial, composable agent harness design for framework-free
  Lightweight Spec-Driven Development (SDD) and read-only in-PR freeze gates for
  repositories without openspec or specify CLIs. Routes single-file edits to Plan
  Mode and non-trivial changes to disposable changes/<slug>/ SPEC.md and optional
  PLAN.md, splits contract/plan/task mutability, enforces in-PR freeze via
  withheld GitHub gates and GitLab .post checks, and bundles templates, Python
  checker, and CI assets. Use when designing or auditing a lightweight SDD
  workflow; not for authoring individual change specs.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Lightweight Spec-Driven Development

This file designs only the **Lightweight Spec-Driven Development (SDD) layer**
and its **read-only CI/CD freeze verification**.
It serves repositories that do not install a heavy spec framework (`openspec/`, `.specify/`),
yet still run multi-file features, cross-cutting refactors, or coding-agent sessions
where skipping pre-code alignment lets assumptions drift and code arrive unchecked.
It is a reference—read from this address or handed to an agent—when designing
or revising a repository's lightweight alignment workflow,
and is not loaded by agents on routine implementation turns.

Because hub designs compose,
this design sets only the **minimum viable constraints** for lightweight spec alignment and freeze gates,
leaving general repository mechanics to the project's existing harness
or companion hub entries:

- **Governed here:**
  two-carrier routing (Plan Mode vs. disposable per-change `SPEC.md` + optional `PLAN.md` under `{{CHANGES_DIR}}/<slug>/`);
  four required pre-code boundary answers plus observable `Scenario:` outcomes;
  three-tier mutability across behavioral contract, plan guidance, and autonomous task checkboxes;
  in-PR freeze (`spec-first` fold-or-delete or `spec-anchored` living-doc update + delete);
  strictly read-only CI freeze checks (`spec_freeze_check.py`) with withheld GitHub merge gates and automatic GitLab `.post` jobs;
  intentional omission of write-permission label bots;
  and concrete graduation triggers to `openspec-sdd` or a dedicated Spec Kit harness.
- **Left to the project or companion harness:**
  general entrypoint line budgets, language formatters and linters,
  container sandboxing, secret scanning, dependency policies,
  commit message conventions, issue forms, release workflows,
  and general code review outside spec alignment and freeze verification.

These SDD decisions always stay with a human maintainer:

- adopting `lightweight-spec-sdd` (or graduating to `openspec-sdd` or Spec Kit)
  and picking `{{CHANGES_DIR}}` plus `{{DURABLE_DOCS_DIR}}`;
- approving changes to `SPEC.md` contract sections (`Goals`, `Non-goals`, `Done when`, `Deliverable`,
  and `Pre-authorised irreversible actions`),
  and authorizing architectural or migration plan revisions;
- approving `combined` vs. `split` pull- or merge-request shapes
  and picking `spec-first` vs. `spec-anchored` freeze disposition;
- configuring branch rulesets and required checks on the hosting platform;
- loosening strict heading/marker checks, symlink protections, or freeze gates.

## How to use this file

Assess the repository before copying templates, scripts, or CI workflows.
Walk through the **Collaborative Decision Flow** with the maintainer first,
confirming whether an SDD CLI (`openspec/`, `.specify/`) is already present—if so, stop and defer to that harness instead of layering a second spec carrier alongside it.
Adapt [assets/SPEC.md](assets/SPEC.md), [assets/PLAN.md](assets/PLAN.md),
[assets/spec_freeze_check.py](assets/spec_freeze_check.py),
and the matching CI fragment ([assets/github/spec-freeze-check.yml](assets/github/spec-freeze-check.yml) or [assets/gitlab/spec-freeze-ci.yml](assets/gitlab/spec-freeze-ci.yml))
into the target repository, landing `{{SPEC_FREEZE_SCRIPT}}` on `{{DEFAULT_BRANCH}}` before enabling PR/MR gates;
never execute reference assets directly out of this entry's directory.
Nothing here authorizes outward platform actions:
branching, pushing, opening requests, or posting reviews follow the project's Authority layer.

## Lightweight SDD Model and Intentional Bounds

Lightweight SDD replaces persistent spec engines with **two disposable carriers**:
keep simple work in the conversation, write down non-trivial intent before coding,
and erase the scratch folder cleanly inside the implementing pull or merge request before merging to `{{DEFAULT_BRANCH}}`.

| Mechanism | Design choice here | Why this bound stays intentional |
|---|---|---|
| **Carrier split** | **Plan Mode** (zero repo files) vs. `{{CHANGES_DIR}}/<slug>/SPEC.md` (+ optional `PLAN.md`) | Avoids ceremony on 1-file fixes while catching multi-file or behavior-changing drift early |
| **Repo-root spec files** | Forbidden (`SPEC.md` / `PLAN.md` must sit under `{{CHANGES_DIR}}/<slug>/`) | Root-level files collide across parallel branches; scoped folders isolate concurrent changes |
| **Contract vs. design separation** | `SPEC.md` states observable scenarios & boundaries; optional `PLAN.md` holds approach & `- [ ]` tasks (omitting `SPEC.md ## Approach`) | Keeps behavioral agreement clean while letting implementation tactics evolve freely |
| **Freeze timing** | Always **in-PR** (`spec-first` fold-or-delete, or `spec-anchored` living-doc update + delete) | Ensures `{{DEFAULT_BRANCH}}` never accumulates stale specs or abandoned per-change plans |
| **CI governance tier** | Strictly **Tier 1 read-only** (`contents: read` / zero `write` tokens) | Tier 2 label bots and token hygiene add disproportionate complexity for a lightweight repository |

Full comparison of carrier boundaries, mutability tiers, and graduation signals sits in
[references/carrier-and-freeze-model.md](references/carrier-and-freeze-model.md).

## Collaborative Decision Flow

Run these checks with the repository owner before writing CI or template files.
Never ask open-ended process questions when repository facts give a sensible default.

### 1. Observe from the repository

- **Existing SDD tools:** inspect root for `openspec/`, `.specify/`, `SPEC.md`, or `PLAN.md`.
  If `openspec/` exists, stop and use `openspec-sdd`;
  if `.specify/` exists, stop and defer to Spec Kit instead of adding lightweight files alongside it.
- **Host platform and CI permissions:** check `.github/workflows/`, `.gitlab-ci.yml`, `CODEOWNERS`,
  and branch protection norms (`{{DEFAULT_BRANCH}}`).
- **Existing durable documentation:** inspect `README.md`, `docs/`, ADRs, or module docs
  where folded specs (`spec-first`) or living specifications (`spec-anchored`) should land.
- **Scope and concurrency signals:** check PR volume, solo vs. multi-contributor activity,
  and whether work changes public APIs, schemas, or multi-service behavior.

### 2. Confirm open policy choices with repo-derived defaults

Present every item below with its recommended default and confirm before scaffolding:

| Decision | Default derived from facts | When to override |
|---|---|---|
| **Changes directory (`{{CHANGES_DIR}}`)** | `changes` (or `.changes` if root already has a runtime `changes/` artifact folder) | Custom path such as `docs/changes` when avoiding root clutter |
| **`PLAN.md` split policy** | **Single `SPEC.md` by default; add `PLAN.md` only for multi-session or phased work** | Require `PLAN.md` whenever more than one module or agent session shares implementation |
| **Freeze disposition** | **`spec-first`** (fold durable facts into docs only if needed, then delete `{{CHANGES_DIR}}/<slug>/`) | Choose **`spec-anchored`** (`{{DURABLE_DOCS_DIR}}` updated + delete `{{CHANGES_DIR}}/<slug>/`) when permanent feature docs are already maintained |
| **PR shape (`{{PR_MODE}}`)** | **`combined`** (align, implement, and freeze on one branch/PR) | Choose **`split`** only when teams review `SPEC.md` and merge spec alignment before implementation starts |
| **`PLAN.md` / `Approach` edit rule** | **Risk-based** (reversible refinements update cleanly and report at review; architecture/schema/security shifts confirm first) | **Inform-after** in single-person low-risk repos; **pre-confirm** in regulated codebases |

## Context

This harness fits repositories with the conditions below.
Check it again if one changes—particularly once spec churn points toward graduation:

- No SDD framework CLI (`openspec`, `specify`) is installed or needed yet.
- Both humans and coding agents open pull or merge requests targeting `{{DEFAULT_BRANCH}}`.
- Non-trivial work justifies writing down behavior and boundaries before coding,
  yet permanent spec maintenance on every change would slow delivery more than it helps.
- Platform runners have Python 3.10+ and `git` available for read-only verification.

## Invariants

- **Right-sized pre-code alignment:** trivial single-file, single-task edits changing no external behavior stay in Plan Mode with zero committed spec files;
  multi-file, contract-changing, irreversible, or multi-session edits begin with `{{CHANGES_DIR}}/<slug>/SPEC.md` before source code changes.
  *Enforced by Plan Mode instructions and human PR review.*
- **No repository-root `SPEC.md` or `PLAN.md`:** active specs stay isolated under `{{CHANGES_DIR}}/<slug>/` and never touch the repo root.
  *Enforced by `spec_freeze_check.py lint` and `check`.*
- **Boundary answers and observable scenarios:** every `SPEC.md` defines non-empty `## Goals` (with at least one observable `Scenario:`),
  `## Non-goals`, `## Done when`, `## Deliverable`, and `## Pre-authorised irreversible actions` (or US spelling),
  plus zero unreplaced `{{...}}` placeholders or `[NEEDS CLARIFICATION]` markers before implementation review.
  *Enforced by `spec_freeze_check.py lint` (`exit 1`) and `check` (`exit 2`).*
- **No split approach duplication:** `SPEC.md` keeps `## Approach` only when standalone;
  if companion `PLAN.md` exists, `PLAN.md` holds `## Approach` and `## Tasks` and `SPEC.md` omits `## Approach`.
  *Enforced by `spec_freeze_check.py lint`.*
- **Three-tier mutability:** agents stop for confirmation on `SPEC.md` behavioral contract edits,
  follow the risk rule on `PLAN.md` / `Approach`, and update `PLAN.md ## Tasks` checkboxes freely.
  *Enforced by agent instructions and PR review.*
- **In-PR freeze cleanly closes every change:** no `{{CHANGES_DIR}}/<slug>/` folder survives onto `{{DEFAULT_BRANCH}}` under `combined` workflow
  (or past PR 2 under `split` workflow).
  *Enforced by `spec_freeze_check.py check` in `checks / spec-frozen` (GitHub) and `spec:freeze` (GitLab).*
- **Trusted read-only CI checks:** CI holds zero `write` tokens, rejects symlinks or gitlinks across inspected paths,
  checks out `base.sha` on GitHub, and extracts `{{SPEC_FREEZE_SCRIPT}}` from the trusted target branch on GitLab MR runs,
  paired with `CODEOWNERS` / maintainer review on workflow and checker files.
  *Enforced by workflow configuration and `spec_freeze_check.py` git-tree checks.*

## File Structure

```text
{{CHANGES_DIR}}/
  <slug>/
    SPEC.md              <- active change contract (mandatory for non-Plan-Mode changes; deleted before merge)
    PLAN.md              <- optional phased approach, - [ ] tasks, implementation notes, and risks
{{DURABLE_DOCS_DIR}}/    <- permanent docs/specs updated during freeze when spec-anchored (optional)
.agents/templates/       <- optional repository copies of adapted SPEC.md and PLAN.md (or under .github/)
{{SPEC_FREEZE_SCRIPT}}   <- adapted assets/spec_freeze_check.py (executable, stdlib-only Python)
.github/workflows/       <- adapted assets/github/spec-freeze-check.yml (or .gitlab-ci.yml include)
```

Keep repository root free of `SPEC.md` and `PLAN.md`;
the checker treats root-level spec documents as errors.

## Environment

- **Runtime dependencies:** Python 3.10+ standard library and `git`—no Node packages, global CLIs, or API tokens required.
- **Network & credential boundary:** all CI jobs run read-only (`contents: read` on GitHub using transient `GIT_ASKPASS` for `git fetch`; read-only clone on GitLab).
  No `SPEC_LABELS_TOKEN`, `pull-requests: write`, or `contents: write` bot exists in this design.
- **Trusted checker execution:** GitHub checks out `pull_request.base.sha` cleanly and fetches PR git objects without checking out PR code;
  GitLab fetches the target branch (`refs/remotes/origin/mr-target`) and executes `{{SPEC_FREEZE_SCRIPT}}` extracted via `git show`,
  backed by `CODEOWNERS` review on `.gitlab-ci.yml` and `{{SPEC_FREEZE_SCRIPT}}`.

## Knowledge

- Record the chosen `{{CHANGES_DIR}}`, `PLAN.md` threshold, freeze rule (`spec-first` vs. `spec-anchored`),
  `{{DURABLE_DOCS_DIR}}` path, and `{{PR_MODE}}` in the project's entrypoint or SDD knowledge file,
  plus concrete pointers to where durable folded knowledge lives when `SPEC.md` disappears.
- Do not copy template prose or workflow rules into multiple agent instruction files;
  link directly to the repository's template locations and knowledge doc.

## Feedback

Agents and contributors verify lightweight specs locally before pushing or marking ready:

- Run `python3 {{SPEC_FREEZE_SCRIPT}} status --json --changes-dir {{CHANGES_DIR}}` to inspect open changes,
  companion `PLAN.md` task counts, and any lingering stray files.
- Run `python3 {{SPEC_FREEZE_SCRIPT}} lint --json --changes-dir {{CHANGES_DIR}}` after drafting `SPEC.md` / `PLAN.md`
  to confirm required headings, observable `Scenario:` coverage, and zero remaining `{{...}}` placeholders or `[NEEDS CLARIFICATION]` tags.
- Before marking a PR ready for merge (`combined`, or PR 2 in `split`),
  fold any durable facts into project docs (`{{DURABLE_DOCS_DIR}}`), run `git rm -rf {{CHANGES_DIR}}/<slug>/`,
  and re-run `python3 {{SPEC_FREEZE_SCRIPT}} check --base {{DEFAULT_BRANCH}} --head HEAD --changes-dir {{CHANGES_DIR}} --pr-mode {{PR_MODE}}`
  (add `--slug <slug>` on `code-only` split PRs if other split specs sit open on `{{DEFAULT_BRANCH}}`).

## Gates

Both CI platforms enforce structural quality immediately and check freeze readiness via [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md).

- **GitHub (`assets/github/spec-freeze-check.yml`):**
  - `checks / spec-lint`: runs `spec_freeze_check.py lint --all --json` on PRs (failing red immediately on broken headings, missing scenarios, markers, root specs, or unsafe symlinks/gitlinks)
    and runs `check --all` on `{{DEFAULT_BRANCH}}` pushes.
  - `freeze-verdict` + `checks / spec-frozen`: keeps `spec-frozen` outside any omnibus `gate` job's `needs:`.
    While a PR is draft, stacked onto a non-default branch, or still carrying active `{{CHANGES_DIR}}/<slug>/` work (`exit 1` with `awaiting-freeze` / `draft-withheld`),
    the job publishes **`checks / awaiting-freeze` (green)** and withholds **`checks / spec-frozen`**, blocking merge cleanly without leaving CI red.
    Once non-draft, targeting `{{DEFAULT_BRANCH}}`, and frozen (`exit 0` with `pass`), it publishes **`checks / spec-frozen` (green)**.
    Invalid specs, symlink violations, or unexpected checker exits (`exit 2` or malformed verdict) fail `freeze-verdict` red.
- **GitLab (`assets/gitlab/spec-freeze-ci.yml`):**
  - `spec:lint` (`{{LINT_STAGE}}` stage, `GIT_DEPTH: "0"`): validates specs via the target branch's `{{SPEC_FREEZE_SCRIPT}}` on merge requests and checks cleanliness on default-branch pushes.
  - `spec:freeze` (automatic `.post` stage, never `when: manual`): executes the target branch's `spec_freeze_check.py check` on MRs targeting `$CI_DEFAULT_BRANCH` so **Pipelines must succeed** blocks unfrozen merges fail-closed.
    Declare `$CI_PIPELINE_SOURCE == "merge_request_event"` in the root `.gitlab-ci.yml` `workflow: rules:` block so included fragments actually trigger on MRs.
- **Workflow & script protection:** list `.github/workflows/` (or `.gitlab-ci.yml`) and `{{SPEC_FREEZE_SCRIPT}}` in `CODEOWNERS` / maintainer review rules,
  and protect `{{DEFAULT_BRANCH}}` with required `checks / spec-lint` and `checks / spec-frozen` checks (GitHub) or **Pipelines must succeed** (GitLab).

## Authority

- **Plan Mode -> Spec escalation:** an agent encountering unexpected cross-module scope, contract ambiguity,
  or an unlisted irreversible action stops implementation, promotes the work into `{{CHANGES_DIR}}/<slug>/SPEC.md`,
  and aligns with the human before continuing.
- **Contract edits (`SPEC.md`):** agents must obtain human approval before altering `Goals` scenarios, `Non-goals`,
  `Done when`, `Deliverable`, or `Pre-authorised irreversible actions`.
- **Plan edits (`PLAN.md` / `Approach`):** agents update reversible implementation details per the agreed policy (default risk-based)
  and ask before changing architecture, schemas, or security assumptions;
  agents manage `- [ ]` / `- [x]` checkboxes inside `PLAN.md ## Tasks` independently.
- **Freeze execution:** only a human (or explicit merge-readiness approval) triggers final fold-and-delete when moving a PR out of draft,
  or reviewers verify fold completeness before merging.

## Completion

A lightweight SDD change is done when every condition holds:

- Every `Done when` command and test suite specified in `SPEC.md` passes and was observed directly.
- All active `PLAN.md` task items are resolved or intentionally dropped with explanation in review.
- Durable behavioral facts are reflected in codebase docs (or `{{DURABLE_DOCS_DIR}}` if `spec-anchored`).
- `{{CHANGES_DIR}}/<slug>/` is deleted cleanly in the implementing PR (`combined`, or PR 2 in `split`),
  and `checks / spec-lint` plus `checks / spec-frozen` (or GitLab `spec:lint` + `spec:freeze`) report green on the final commit.

## Entropy

- **Catch leaked temporary specs on `{{DEFAULT_BRANCH}}`:** `spec-lint` / `spec:lint` push runs execute `check --all`,
  blocking active `{{CHANGES_DIR}}/<slug>/` directories under `combined` mode and validating structure/markers (while permitting PR 1 active specs) under `split` mode.
- **Prevent half-abandoned specs:** `spec_freeze_check.py status` highlights non-empty `{{CHANGES_DIR}}/` directories left behind across branches or stale worktrees.
- **Review graduation triggers quarterly (or every ~10 multi-file PRs):**
  if teams hit overlapping concurrent doc edits, audit the graduation criteria in
  [references/carrier-and-freeze-model.md](references/carrier-and-freeze-model.md) and consider moving to `openspec-sdd` or Spec Kit.

## Open Questions

Check these against repository facts before locking the harness in place:

- Should `{{CHANGES_DIR}}` stay `changes` or move under an existing doc folder (e.g., `docs/changes`)?
- Does the codebase maintain a permanent `{{DURABLE_DOCS_DIR}}` (`spec-anchored`),
  or prefer minimal `spec-first` folding into existing READMEs and module docstrings?
- Will every change run single-branch (`combined`), or do large features warrant `split` spec-alignment PRs?

## References

- **Withheld merge-gate pattern & base-checkout enforcement:** [hoshiori-dev/harness.md](https://github.com/hoshiori-dev/harness.md) and sibling entry [openspec-sdd](https://github.com/hoshiori-dev/harness.hub/blob/main/skills/openspec-sdd/SKILL.md) (for dynamic job-name withholding on GitHub and three-tier contract/design/task mutability).
- **Lightweight two-carrier workflow & four boundary questions:** [ryan-minato/skills](https://github.com/ryan-minato/skills) (lightweight Plan Mode vs. per-change `SPEC.md`/`PLAN.md` carrier distinction and `[NEEDS CLARIFICATION]` gate).
- **Bundled guide & assets:** [references/carrier-and-freeze-model.md](references/carrier-and-freeze-model.md),
  [references/ci-cd-and-tooling.md](references/ci-cd-and-tooling.md),
  [assets/SPEC.md](assets/SPEC.md), [assets/PLAN.md](assets/PLAN.md),
  [assets/spec_freeze_check.py](assets/spec_freeze_check.py),
  [assets/github/spec-freeze-check.yml](assets/github/spec-freeze-check.yml),
  and [assets/gitlab/spec-freeze-ci.yml](assets/gitlab/spec-freeze-ci.yml).
