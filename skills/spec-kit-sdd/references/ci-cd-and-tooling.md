# Defensive CI/CD, Readiness Gates, and Reference Tooling

Read alongside [../SKILL.md](../SKILL.md) when wiring GitHub Actions or GitLab CI gates,
configuring `--lifecycle cleanup|keep` and `--shape combined|split`,
enabling Tier 2 hash-bound approval labels,
or adapting [../assets/spec_kit_features.py](../assets/spec_kit_features.py).

## 1. Two CI/CD Governance Tiers (Why `progress` Labels Are Excluded)

| Dimension | Baseline (Default) | Tier 2: Recorded Approval Lock (Opt-in) |
|---|---|---|
| **Best fit** | Solo maintainers, interactive PR reviews, read-only CI teams | Multi-approver async repos, external forks, unattended coding agents |
| **Readiness gate** | Structural/constitution lint + withheld GitHub `checks / spec-ready` (GitLab `.post` `spec:ready`) across `cleanup` or `keep` | Same read-only readiness gate |
| **Contract & blueprint authority** | Enforced via PR review and `CODEOWNERS` | Adds `spec:approved` / `spec:pending` labels backed by author-verified REST snapshot & SHA-256 hash lock over `spec.md`, `plan.md`, `data-model.md`, and `contracts/**` (plus `--spec-only` opt-out) |
| **Privilege surface** | **Strictly read-only** (`contents: read` / zero `write` tokens) | Adds `pull-requests: write` (GitHub `pull_request_target` on default branch) or masked protected `SPEC_LABELS_TOKEN` (GitLab default-branch schedule) |
| **Files adapted** | `spec_kit_features.py` + `github/spec-checks.yml` (or `gitlab/spec-ci.yml`) | Baseline + `github/spec-labels.yml` (or `spec:labels`) + `labels-spec.json` |

*Deliberate omission of task-progress labels (`spec:not-started` / `spec:in-progress` / `spec:done`):*
under the default `cleanup` lifecycle, finished features leave the PR cleanly rather than sitting in `spec:done`;
even under `keep`, draft state plus `checks / spec-in-progress` already exposes open tasks without introducing write tokens or extra label API calls.

## 2. Baseline Gates: Health Lint and Withheld Readiness

### Structural & constitution validation (`checks / spec` or `spec:check`)

- **NUL-delimited path filtering:** compute `git diff -z --name-only --no-renames` against merge-base and match via `grep -zEq "$SPEC_PATH_REGEX"` so renamed or moved Spec Kit files never skip verification.
- **Health rules checked automatically:**
  - Every touched present feature includes `spec.md` and `plan.md`, and `plan.md` contains `## Constitution Check`.
  - Spec Kit documents (`spec.md`, `plan.md`, `tasks.md`) placed inside a non-conforming `specs/<child>/` directory fail `check` (`exit 2`),
    while non-feature helper directories without those documents (such as `specs/shared/`) remain allowed.
  - When Spec Kit features or `.specify/` exist or change, `.specify/memory/constitution.md` exists and is non-empty.
  - Zero `[NEEDS CLARIFICATION]` markers remain outside fenced code blocks (unless `--ignore-clarifications`).
  - Optional `--strict-headings` checks core template headings across `spec.md`, `plan.md`, and `tasks.md`.
- **Clean exit separation:**
  - `exit 0` (`verdict: "pass"`): valid artifacts and lifecycle/shape requirements satisfied.
  - `exit 1` (`verdict: "in-progress"` or `"draft-withheld"`): valid so far, awaiting `cleanup` deletion (or task completion under `keep`); `checks / spec` emits a warning and stays green while readiness holds merge.
  - `exit 2` (`verdict: "invalid"` / symlink or gitlink violation / missing constitution / tool failure): **fails CI red**.
  - On default-branch `push` (`check --all`), `exit 1` also fails CI red under `combined` + `cleanup` if uncleaned feature folders slipped into `{{DEFAULT_BRANCH}}`.

### Lifecycle & PR shape matrix (`--lifecycle` x `--shape`)

| Lifecycle | `combined` (default) | `split` (optional) |
|---|---|---|
| **`cleanup` (default)** | PR 1 aligns, implements, runs `converge`, folds to knowledge, and deletes `specs/<feature>/`; passes only once touched feature dirs are deleted on `HEAD` | Pure-spec PR 1 (all changed files inside `specs/`, `done == 0`, 0 clarifications) passes; PR 2 touching code binds its active feature via touched `specs/<feature>/` paths, `Spec-Feature: <feature>` in the PR body, `--feature`, or matching PR source branch name (`--head-ref`) and must delete `specs/<feature>/` before ready (unrelated concurrent code-only PRs remain exempt, with `Spec-Feature: none` opting a branch out when not touching `specs/`) |
| **`keep` (alternative)** | Same PR implements until `tasks.md` has `>= 1` task, `0` open `- [ ]` checkboxes (including `Convergence` phases), and `0` clarifications; deleting an existing `specs/<feature>/` directory fails `check` (`exit 2`, `invalid`) | Pure-spec PR 1 with `done == 0` passes; implementing PR 2 resolves its active feature the same way (cannot resolve to 0 open tasks on code-only diffs unless bound feature's `tasks.md` is complete, and deleting `specs/<feature>/` fails `check` with `exit 2`) |

### Trusted execution & withheld readiness

- **GitHub (`assets/github/spec-checks.yml`):**
  `spec` and `readiness-verdict` both check out `pull_request.base.sha` cleanly (`persist-credentials: false`), fetch `refs/pull/<n>/head` via transient header without checking out PR code,
  and run the base branch's script; `readiness-verdict` computes `spec-ready` vs. `spec-in-progress` outside any summary `gate` job's `needs:`.
  Stacked PRs targeting non-default branches and `--draft` PRs always report `checks / spec-in-progress` (green) so premature `checks / spec-ready` statuses cannot stick across retargeting.
  Require `checks / spec` (or its summary `gate`) **and** `checks / spec-ready` in the default branch's ruleset.
- **GitLab (`assets/gitlab/spec-ci.yml`):**
  Both `spec:check` and automatic `.post` `spec:ready` fetch `$CI_MERGE_REQUEST_TARGET_BRANCH_NAME` from the target project (`$CI_SERVER_PROTOCOL://$CI_SERVER_HOST/$CI_MERGE_REQUEST_PROJECT_PATH.git` via transient `GIT_ASKPASS` for fork MRs, or `origin` for same-project MRs, failing closed rather than falling back to a fork's `origin`) into `refs/remotes/mr-target/$CI_MERGE_REQUEST_TARGET_BRANCH_NAME` and run `SPEC_KIT_SCRIPT` extracted via `git show` (requiring `SPEC_KIT_SCRIPT` on the target branch first).
  Protect `.gitlab-ci.yml`, `.specify/`, and `SPEC_KIT_SCRIPT` via `CODEOWNERS` / maintainer review, and declare `$CI_PIPELINE_SOURCE == "merge_request_event"` inside the root `.gitlab-ci.yml` `workflow: rules:`.

## 3. Tier 2 Recorded Approval (`spec:pending` / `spec:approved`)

- **Default locked scope (`blueprint`):** SHA-256 over `spec.md`, `plan.md`, `data-model.md`, and every file under `contracts/**` inside touched present features.
  **Intentionally excludes `tasks.md` and `research.md`** so autonomous task updates and research notes never revoke approval.
  Pass `--spec-only` if your team agreed to allow implementation-time `plan.md` / `data-model.md` / `contracts/` edits without invalidating approval.
- **`--lifecycle cleanup` interaction:**
  modifying any locked file while `specs/<feature>/` sits on `HEAD` revokes `spec:approved` back to `spec:pending`.
  Once an already-approved PR (carrying a live standing approval record matching the same `merge_base`, `base_ref`, and `--spec-only` scope without human withdrawal) runs `/speckit.converge`, folds durable truth into knowledge, and deletes `specs/<feature>/` cleanly on its closing commit (leaving `"features": []` in JSON output), `spec:approved` is **preserved** (`approved blueprint cleaned up under cleanup lifecycle`) rather than revoked.
  Under `--lifecycle keep`, deleting an approved feature revokes `spec:approved` fail-closed.
- **`--shape split` interaction:**
  spec PR 1 introduces `specs/<feature>/` and must carry `spec:approved` before merging onto `{{DEFAULT_BRANCH}}`.
  Implementation PR 2 runs against that merged blueprint: if it leaves locked blueprint files
  (`spec.md`, `plan.md`, `data-model.md`, `contracts/**`, or `spec.md` under `--spec-only`) untouched—whether
  ticking `tasks.md` under `keep` or deleting `specs/<feature>/` under `cleanup`—Tier 2 leaves it unlabeled
  (or `spec:skipped` with `--include-skipped`), and code review plus `checks / spec-ready` govern merge.
  If PR 2 edits any locked blueprint file, Tier 2 re-engages (`spec:pending` -> `spec:approved`),
  preserving `spec:approved` across closing `cleanup` deletion or revoking it if the edit is later reverted without re-approval.
- **GitHub & GitLab trust model:**
  GitHub `spec-labels.yml` runs on `pull_request_target` from `default_branch` using REST API snapshots (`snapshot` -> `labels`), checking collaborator `write`+ permission and binding `pull_request.head.sha` + `merge_base` + `base_ref`.
  GitLab `spec:labels` runs exclusively on protected default-branch schedules / manual runs (`resource_group: spec-labels`) using a Developer-role `SPEC_LABELS_TOKEN`, never on MR pipelines.

## 4. `spec_kit_features.py` CLI & Placeholders

Python 3.10+ stdlib only; subcommands: `status`, `check`, `snapshot`, `labels`, `approval`.

| Placeholder | Meaning | Default / Example |
|---|---|---|
| `{{DEFAULT_BRANCH}}` | Protected integration branch | `main` |
| `{{CHECKOUT_SHA}}` | Pinned `actions/checkout` commit SHA | `<40-char-sha>` |
| `{{CI_IMAGE}}` | GitLab image with `python3`, `git`, `curl`, `jq` | `python:3.12-slim` *(or runner image with tools installed)* |
| `{{SPEC_PATH_REGEX}}` | NUL-aware path regex matching Spec Kit & harness control files | `^(specs/\|\.specify/\|scripts/spec_kit_features\.py\|\.github/workflows/spec-)` *(swap CI suffix for `.gitlab-ci\.yml\|ci/spec-ci\.yml` on GitLab)* |
| `{{SPEC_CHANGES_COMMAND}}` | Command prefix invoking `{{SPEC_KIT_SCRIPT}}` (GitHub) | `python3 scripts/spec_kit_features.py` |
| `{{SPEC_KIT_SCRIPT}}` | Checked-in path to `spec_kit_features.py` (landed on `{{DEFAULT_BRANCH}}` first) | `scripts/spec_kit_features.py` |
| `{{LIFECYCLE}}` | `cleanup` (default) or `keep` (native snapshots) | `cleanup` |
| `{{SPEC_SHAPE}}` | `combined` (default) or `split` | `combined` |
| `{{STRICT_HEADINGS_FLAG}}` | Empty or `--strict-headings` | `""` or `--strict-headings` |
| `{{SPEC_ONLY_FLAG}}` | Tier 2: empty (locks `spec`+`plan`+`data-model`+`contracts`) or `--spec-only` | `""` |
| `{{SKIPPED_LABEL_FLAG}}` | Tier 2: empty or `--include-skipped` | `""` |
