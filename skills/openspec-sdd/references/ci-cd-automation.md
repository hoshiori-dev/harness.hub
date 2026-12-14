# Automated CI/CD and Guardrail Architecture

Read alongside [../SKILL.md](../SKILL.md) when choosing an approval automation tier,
wiring GitHub Actions or GitLab CI workflows, or implementing the local `spec_changes`
helper script.

## Architecture and trust-zone split

Separate untrusted code evaluation from privileged platform writes:

- **Untrusted PR/MR evaluation (read-only):**
  checks out or inspects PR/MR code under `contents: read` with zero secrets
  and zero write permissions.
- **Privileged state and label automation (default-branch code only):**
  holds `pull-requests: write` (GitHub) or a protected `SPEC_LABELS_TOKEN` (GitLab)
  and **never** checks out, fetches into a working tree, installs dependencies from,
  or executes any file controlled by the PR/MR.
- **No CI archive bots and no comment commands:**
  no workflow holds `contents: write` or pushes archive commits (platform tokens cannot
  push to contributor forks, and doing so would grant a CI job repository write scope).
  Archiving runs locally on the branch via the guarded `spec_changes` script.

## Tier selection: conversational vs. recorded approval

| Dimension | Tier A: Conversational approval | Tier B: Hash-bound recorded approval |
|---|---|---|
| Best fit | Solo maintainer or small trusted team | Multi-approver teams, outside contributors, or unattended agents |
| Gate 1 mechanism | Maintainer approves in PR conversation or session; agent records it in PR body | Maintainer adds `spec:approved`; workflow hashes package and writes author-authenticated bot record comment |
| Stale-approval guard | Human judgement and review threads | Automatic: any edit to change blobs (except `tasks.md`) or target living specs reverts label to `spec:pending` |
| CI components needed | Strict validation + withheld archive check (optional 1-to-1 pairing) | Everything in Tier A + privileged label/record workflow (`spec-labels`) |

## Core CI jobs (both tiers)

### 1. Strict validation and skill-sync gate (`checks / spec`)

Run this read-only job on `pull_request` / `merge_request_event` and on pushes to the default branch:

1. **In-job path filtering (if skipping unchanged PRs):**
   never use workflow-level `on.paths:` filters, because skipping the workflow prevents
   the workflow's summary gate job (when the repository uses one) from seeing a status.
   Instead, run `git diff --name-only "$BASE" "$HEAD"` inside the job and skip only
   when no spec, schema, generated skill, or spec-script path changed—outside `if` conditions
   so a failed diff fails loudly.
   *(If 1-to-1 component pairing runs inside this job, include the shipped component directories
   in the path filter too—or run 1-to-1 pairing inside the component validation job that always runs
   when shipped components change.)*
2. **Pin CLI and disable telemetry:**
   install the exact pinned OpenSpec CLI with `OPENSPEC_NO_UPDATE_CHECK=1` and `DO_NOT_TRACK=1`.
3. **Strict tree check:**
   - On PR/MR: run `spec_changes check --base "$BASE" --head "$HEAD" --json`,
     which executes `openspec validate --all --strict --no-interactive` and checks for unarchived related changes.
     Exit `2` (validation or script failure) fails the job; exit `1` (active unarchived change remaining)
     emits a warning and succeeds so the withheld archive gate handles merge blocking.
   - On default-branch push: run `spec_changes check --all`, which validates strictly and **fails**
     (exit `1` or `2`) if *any* active directory exists under `openspec/changes/` outside `archive/`.
4. **Generated-skill sync drift:**
   when committing CLI-generated `.agents/skills/openspec-*`, re-run skill generation
   in CI and fail if `git diff` is non-empty.

### 2. Withheld required archive gate ("no standing failure")

A pull or merge request awaiting implementation review is valid and should not show a red X
for days before archiving. Instead, withhold the required merge check cleanly while staying green:

- **Tamper-resistant base evaluation:**
  on a pull request targeting the default branch, checkout the **base commit** (`pull_request.base.sha` on GitHub),
  fetch the PR head (`refs/pull/<n>/head`) as git objects without checking it out,
  and run the **base branch's** `spec_changes check --no-validate` over git objects.
  A PR therefore cannot weaken its own archive verdict by editing the script.
- **Stacked-PR base-branch scoping:**
  hold only PRs targeting the default branch (`base.ref == default_branch`).
  A stacked PR targeting another feature branch may keep its change unarchived until merged toward default.
- **Draft withholding and ready-transition triggers:**
  any PR with an active unarchived change already yields `archived=false` (`checks / awaiting-archive`)
  whether draft or ready; passing `--draft` additionally keeps `checks / spec-archived` withheld
  even on spec-less draft PRs until the author marks them ready.
  When withholding drafts, `on.pull_request.types` **must** include
  `opened`, `synchronize`, `reopened`, `ready_for_review`, and `converted_to_draft`
  so marking a PR ready re-evaluates the gate and grants `checks / spec-archived` without a new push.

#### GitHub Actions mapping

Split into two jobs in the checks workflow (neither added to any summary gate job's `needs:`,
with `on.pull_request.types` covering `opened, synchronize, reopened, ready_for_review, converted_to_draft`):

1. `archive-verdict` (runs on `pull_request` and `push` to the default branch):
   - On `push` to the default branch: runs `spec_changes check --all --no-validate`,
     mapping exit `0` to `archived=true`, exit `1` to `archived=false`, and failing on exit `>= 2`,
     so default-branch pushes register `checks / spec-archived` for rulesets without falsely passing
     if an unarchived change ever lands on the default branch.
   - On `pull_request` whose base is not the default branch (stacked PR): outputs `archived=true`.
   - On `pull_request` targeting the default branch: checks out the base SHA, fetches `refs/pull/<n>/head`
     without checking it out, and runs base's `spec_changes check --base "$BASE" --head "$HEAD" --no-validate [--draft] --json`.
     Maps exit `0` to `archived=true`, exit `1` to `archived=false`, and exits non-zero on exit `>= 2` (error),
     keeping `true`/`false` literal outputs.
2. Carrier job with dynamic `name:`
   `${{ needs.archive-verdict.outputs.archived == 'true' && 'checks / spec-archived' || 'checks / awaiting-archive' }}`.
   Configure the branch ruleset to require `checks / spec-archived` (and never `checks / awaiting-archive`).
   While unarchived or draft, the run succeeds under `checks / awaiting-archive` and GitHub holds the merge
   waiting for the expected `checks / spec-archived` check.
   *(Note: retargeting a PR's base branch does not trigger `pull_request` synchronize events;
   re-run checks manually if a PR is retargeted onto the default branch.)*

#### GitLab CI mapping

GitLab lacks dynamic required check names, so map the withheld gate to **Pipelines must succeed**:

- `spec:archive` runs in `stage: .post` only on merge requests targeting the default branch
  (`$CI_PIPELINE_SOURCE == "merge_request_event" && $CI_MERGE_REQUEST_TARGET_BRANCH_NAME == $CI_DEFAULT_BRANCH`)
  when `openspec/changes/*/.openspec.yaml` exists (`rules: ... exists: ... when: manual`, `allow_failure: false`).
  Stacked MRs targeting feature branches are not blocked.
- Because `exists: ["openspec/changes/*/.openspec.yaml"]` triggers on `.openspec.yaml`,
  `spec:check` must reject any hand-created directory under `openspec/changes/` lacking `.openspec.yaml`.
- While an active change exists, the pipeline enters the **blocked** state (not red) and cannot merge.
- Running the manual job by hand executes `spec_changes check --base "$CI_MERGE_REQUEST_DIFF_BASE_SHA" --head "$CI_COMMIT_SHA" --no-validate`,
  which exits `1` while any related active change exists—so clicking the manual button cannot bypass the gate.
- Once the archive commit lands on the branch, `exists:` no longer matches, the job disappears,
  and the pipeline finishes green.
- **GitLab MR trust boundary:** because standard GitLab MR pipelines execute the source branch's
  `.gitlab-ci.yml` and scripts, achieving tamper-resistance comparable to GitHub's base-checkout
  `archive-verdict` requires `CODEOWNERS`/maintainer approval rules protecting `.gitlab-ci.yml`
  and `scripts/`, or enforcing `spec:check` and `spec:archive` via GitLab Pipeline Execution Policies.

## Hash-bound recorded approval (Tier B)

### State taxonomy and package hash

Keep mutually exclusive state labels (either `spec:skipped` / `spec:pending` / `spec:approved` / `spec:archived`
or slash-prefixed `spec/*`; GitLab Premium projects may use scoped `spec::*` labels for built-in exclusivity):

- **`spec:pending`:** PR holds at least one own unarchived spec-bearing change without a standing valid approval,
  or a human explicitly withdrew approval (`unlabeled spec:approved` or `labeled spec:pending`) after the latest approval.
- **`spec:approved`:** PR holds at least one own unarchived spec-bearing change, a write-permission user added `spec:approved`,
  exactly one live **author-authenticated** bot record comment (`<!-- spec-approval-record -->` authored by
  `github-actions[bot]` on GitHub or the token's own user on GitLab) records the approver, commit SHA,
  label event ID, and package hash, no human withdrew approval afterward,
  and the current package hash matches the recorded one.
- **`spec:archived`:** PR holds zero own unarchived changes and archives at least one change.
  If a live approval record exists (or a human previously added `spec:approved`), verify that no human withdrew
  approval afterward and that the archived change copy matches the approved package (excluding `tasks.md` and
  living `openspec/specs/` files rewritten by archiving); otherwise revert to `spec:pending` and mark the record withdrawn.
  Changes whose `.openspec.yaml` set `skip_specs: true` transition cleanly to `spec:archived` without needing
  a Gate 1 approval record (unless a human explicitly withdrew an earlier approval).
- **`spec:skipped` (optional):** PR touches no OpenSpec change paths, or every own unarchived change
  sets `skip_specs: true` in `.openspec.yaml` (or omit a state label when not using `spec:skipped`).

Compute and compare the approval package deterministically:

1. **Unarchived package (Gate 1):**
   for each **own** unarchived change (changes not identically present at the base commit,
   so stacked PRs answer only for what they add), hash every blob under `openspec/changes/<slug>/`
   **excluding `tasks.md`**, plus each referenced living spec under `openspec/specs/<domain>/spec.md`
   (or its explicit absence) at that commit's tree so upstream living-spec edits invalidate stale approvals.
2. **Archived change verification:**
   once a change moves to `openspec/changes/archive/<date>-<slug>/` in the same PR,
   compare the archived change blobs (excluding `tasks.md`, and excluding living `openspec/specs/` files
   that archiving itself updates) against the approved commit's unarchived change blobs so archiving transitions
   cleanly from `spec:approved` to `spec:archived` rather than reverting to `spec:pending`.
3. **Fail-closed guards and API boundary limits:**
   - Reject any symbolic link or submodule inside the package.
   - Ignore any `<!-- spec-approval-record -->` comment not posted by the authenticated automation account
     (preventing outside contributors from forging an approval record),
     and withdraw `spec:approved` if more than one unwithdrawn record exists.
   - Fail closed (`spec:pending`, stripping `spec:approved`) if the git tree response is truncated (`truncated: true`).
   - When the PR file list is truncated by the host pagination limit (e.g., 3,000 files on GitHub)
     and no own unarchived change remains, leave `spec:archived` undecided rather than stripping it.
   - Re-read PR state (`head.sha`) and label history immediately before writing the bot record and adding
     `spec:approved` (TOCTOU guard) so a concurrent push or withdrawal never binds approval to the wrong commit.

### Fork-safe privileged execution

#### GitHub (`pull_request_target`)

- **Trigger and concurrency:**
  `on: pull_request_target: types: [opened, reopened, synchronize, ready_for_review, labeled, unlabeled]`
  with `concurrency: { group: spec-labels-${{ github.event.pull_request.number }}, cancel-in-progress: false }`
  (plus `queue: max` where supported) so a `labeled` approval event is never dropped by a concurrent push.
  *(An optional `workflow_dispatch` input `number` restricted to the default-branch ref can reconcile
  labels after missed webhooks, and must never record a new approval.)*
- **Checkout and permissions:**
  top-level `permissions: {}`; job holds only `contents: read` and `pull-requests: write`;
  checkout explicitly targets `github.event.repository.default_branch` (`persist-credentials: false`).
  Never run `git fetch` or `git checkout` on PR refs in this job.
- **Data-only REST snapshot and pure planner:**
  read PR metadata, tree blobs, label events, author-attributed comments, and approver permissions through `gh api`
  into a JSON snapshot, then compute the label/comment plan without network access or untrusted code.
  Pass all PR event variables strictly via `env:`—never interpolated inline inside `run:`.
- **Fail-closed ordering and timeouts:**
  allowlist label names before applying; write or patch the bot approval record comment **before** adding `spec:approved`;
  set the deciding step's `timeout-minutes` strictly shorter than the job's `timeout-minutes`
  so an `if: failure()` cleanup step reliably strips `spec:approved` on timeout or crash.
- **Minimal dependencies and tests:**
  pin all GitHub Actions to 40-character commit SHAs, run the label script with zero remote third-party packages
  (or frozen `--ignore-scripts` lockfile installs), and add unit tests asserting these workflow security bounds.

#### GitLab (default-branch schedule + `SPEC_LABELS_TOKEN`)

Because GitLab merge request pipelines run the MR's own configuration and cannot safely hold writable tokens:

- Run `spec:labels` **only** on default-branch `schedule` or `web` pipelines (`$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH`),
  never inside `merge_request_event` pipelines and **never** enabling "run fork pipelines in parent project".
- Use a masked, **protected** `SPEC_LABELS_TOKEN` (Reporter role, `api` scope, no `write_repository`)
  so only protected default-branch pipelines access it.
- Read open MRs via REST API or fetch MR heads solely as git objects (`refs/merge-requests/<iid>/head`)
  without checking out or running anything, filter record notes strictly by the token user's own username,
  verify approver access level via `resource_label_events` and project membership (`>= 40` Maintainer/Owner),
  write the record note before updating labels, and document the schedule cadence (for example 15 minutes)
  as the expected label-update delay.

## Guarded local `spec_changes` script contract

Implement (or port to the project's management language) a single standalone script exposing these subcommands:

- `status --base <ref> --head <ref> [--json]`:
  lists related changes (`active` vs `archived`), unticked tasks, and completed task counts.
- `check [--all | --base <ref> --head <ref>] [--draft] [--no-validate] [--json]`:
  runs `openspec validate --all --strict --no-interactive` (unless `--no-validate`)
  and verifies every directory under `openspec/changes/` outside `archive/` holds `.openspec.yaml`.
  Exit codes stay unambiguous across all callers:
  - `0`: validation passes and zero blocking unarchived changes (and `--draft` absent).
  - `1`: OpenSpec tree is valid, but an active unarchived change remains (or `--draft` is set)—
    `checks / spec` on a PR/MR treats `1` as a warning so the pipeline stays green,
    `checks / spec` on default-branch `push` (`--all`) fails,
    `archive-verdict` maps `1` → `archived=false`, and GitLab `spec:archive` stays failed if triggered manually.
  - `2`: usage error, validation failure, missing CLI, or git error—fails every job loudly.
- `archive --base <ref> --head <ref> [--dry-run] [--json]`:
  requires `--head` to match checked-out `HEAD` and refuses to run if `openspec/` has any uncommitted or untracked paths,
  or if any related active change has unticked tasks (`open > 0`) **or zero ticked tasks** (`done == 0`, closing the empty-`tasks.md` bypass);
  runs `openspec archive <name> --yes` (adding `--skip-specs` when `.openspec.yaml` has `skip_specs: true`);
  runs strict validation; on partial failure restores tracked files under `openspec/` to `HEAD` **and**
  deletes newly created untracked paths under `openspec/` (never touching paths outside `openspec/`);
  leaves git commit creation to the project's normal commit workflow; and exits `0` idempotently when nothing remains active.
- `snapshot` / `labels` / `approval <pr>` (Tier B recorded mode only):
  `snapshot` collects PR/MR data via REST API; `labels` emits the deterministic label and approval-record plan;
  and `approval <pr>` prints the current read-only approval state locally without mutating remote state.

## Starter CI/CD templates

All files under `assets/` are **reference copies** to adapt into your repository:
never execute them in place from the entry directory, and replace every `{{PLACEHOLDER}}`
before committing.

| File | Target path | Tier | Purpose |
|---|---|---|---|
| [GitHub checks workflow](../assets/github/spec-checks.yml) | `.github/workflows/openspec-checks.yml` (or paste into existing `checks.yml`) | Tier A & B | Read-only `checks / spec`, base-checkout `archive-verdict`, and dynamic `checks / spec-archived` / `checks / awaiting-archive` carrier |
| [GitHub labels workflow](../assets/github/spec-labels.yml) | `.github/workflows/spec-labels.yml` | Tier B only | Fork-safe `pull_request_target` + default-branch `workflow_dispatch` reconciliation with fail-closed `spec:approved` removal |
| [GitHub label definitions](../assets/github/labels-spec.json) | `.github/labels-spec.json` (or merge into `.github/labels.json`) | Tier B only | `spec:pending`, `spec:approved`, `spec:archived`, and `spec:skipped` declarations (`6`-char hex colors) |
| [GitLab CI fragment](../assets/gitlab/spec-ci.yml) | `ci/spec-ci.yml` (included from `.gitlab-ci.yml`) | Tier A & B | `spec:check`, blocked manual `.post` `spec:archive` gate, and optional default-branch `spec:labels` job |
| [GitLab label definitions](../assets/gitlab/labels-spec.json) | project label manifest (e.g., `ci/labels-spec.json`) | Tier B only | `spec:pending`, `spec:approved`, `spec:archived`, and `spec:skipped` declarations (`#`-prefixed hex colors) |

Replace these placeholders when adapting a template:

| Placeholder | Template(s) | Replace with |
|---|---|---|
| `{{DEFAULT_BRANCH}}` | `spec-checks.yml` | Default branch name (e.g., `main`) |
| `{{CHECKOUT_SHA}}` | `spec-checks.yml`, `spec-labels.yml` | Pinned 40-character commit SHA of `actions/checkout` (add `# vX.Y.Z` comment) |
| `{{CI_IMAGE}}` | `spec-ci.yml` | Base container image carrying `git`, `bash`, `grep`, and your `spec_changes` runtime (e.g., `node:22-bookworm`) |
| `{{INSTALL_OPENSPEC_COMMAND}}` | `spec-checks.yml`, `spec-ci.yml` | Command installing the pinned OpenSpec CLI (e.g., `npm install -g @fission-ai/openspec@<version>` or project task recipe) |
| `{{SPEC_PATH_REGEX}}` | `spec-checks.yml`, `spec-ci.yml` | Extended regex (`grep -Eq`) matching paths that require `checks / spec` (e.g., `^(openspec/|\.agents/skills/openspec-|scripts/spec_changes\..*|justfile$)`; add shipped component directories if 1-to-1 pairing runs here) |
| `{{SPEC_CHANGES_COMMAND}}` | `spec-checks.yml`, `spec-ci.yml` | Invocation of the local `spec_changes` helper (e.g., `node scripts/spec_changes.ts` or `python3 scripts/spec_changes.py`) |
| `{{SPEC_SYNC_COMMAND}}` | `spec-checks.yml`, `spec-ci.yml` | Command regenerating `.agents/skills/openspec-*` from the pinned CLI (e.g., `openspec init --tools agents --force`, plus any internal-skill marker step) |
| `{{GENERATED_SKILLS_PATH}}` | `spec-checks.yml`, `spec-ci.yml` | Committed directory holding CLI-generated skills (e.g., `.agents/skills`) |
| `{{SPEC_APPROVAL_APPLY_COMMAND}}` | `spec-labels.yml` | Command running the GitHub approval planner/writer in apply mode (e.g., `node scripts/sync_pr_labels.ts --apply`) |
| `{{APPROVED_LABEL_NAME}}` | `spec-labels.yml` | Exact approval label name for fail-closed cleanup (e.g., `spec:approved` or `spec/approved`) |
| `{{SPEC_APPROVAL_GITLAB_COMMAND}}` | `spec-ci.yml` | Command reconciling open GitLab MR labels and approval notes using `SPEC_LABELS_TOKEN` |

After copying and adapting the chosen files into your repository,
verify that every template parses cleanly as YAML or JSON and that `grep -rn '{{[A-Z]'`
over your workflow and CI directories returns no leftover placeholders.

## Rollout order

1. Merge the read-only `checks / spec`, `archive-verdict`, and carrier job onto the default branch
   and confirm one green push run reports `checks / spec-archived`
   (GitHub rulesets block all PRs if a required check name has never reported on the default branch).
2. Enable the required check (`checks / spec-archived` on GitHub; **Pipelines must succeed** on GitLab)
   and verify on a test PR/MR that unarchived changes hold the merge cleanly without turning red.
3. For Tier B recorded mode, sync label definitions (`spec:*`) first, create protected tokens/schedules if on GitLab,
   and then enable the privileged label workflow.
