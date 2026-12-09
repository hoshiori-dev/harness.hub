# Automated CI/CD and Guardrail Architecture

Read alongside [../SKILL.md](../SKILL.md) when choosing an approval automation tier,
wiring GitHub Actions or GitLab CI jobs, or implementing the local `spec_changes`
and `spec_approval` helper scripts.

## Architecture and trust-zone split

Separate untrusted code evaluation from privileged platform writes:

- **Untrusted PR/MR evaluation (read-only):**
  checks out or inspects PR/MR code under `contents: read` with zero secrets
  and zero write permissions.
- **Privileged state & label automation (default-branch code only):**
  holds `pull-requests: write` (GitHub) or a protected `SPEC_LABELS_TOKEN` (GitLab)
  and **never** checks out, fetches into a working tree, installs dependencies from,
  or executes any file controlled by the PR/MR.
- **No CI archive bots and no comment commands:**
  no workflow holds `contents: write` or pushes archive commits (platform tokens cannot
  push to contributor forks, and doing so would grant a CI job repository write scope).
  Archiving runs locally on the branch via a guardrailed script.

## Tier selection: conversational vs. recorded approval

| Dimension | Tier A: Conversational approval | Tier B: Hash-bound recorded approval |
|---|---|---|
| Best fit | Solo maintainer or small trusted team | Multi-approver teams, outside contributors, or unattended agents |
| Gate 1 mechanism | Maintainer approves in PR conversation or session; agent records it in PR body | Maintainer adds `spec:approved`; workflow hashes package and writes bot record comment |
| Stale-approval guard | Human judgement + review threads | Automatic: any edit to change blobs (except `tasks.md`) or target living specs reverts label to `spec:pending` |
| CI components needed | Strict validation + withheld archive check (optional 1-to-1 pairing) | Everything in Tier A + privileged label/record workflow (`spec-labels`) |

## Core CI jobs (both tiers)

### 1. Strict validation and skill-sync gate (`checks / spec`)

Run this read-only job on `pull_request` / `merge_request_event` and on pushes to the default branch:

1. **Inside-job path filtering (if skipping unchanged PRs):**
   never use workflow-level `on.paths:` filters, because skipping the workflow prevents
   aggregator gates (`checks / gate`) from seeing a status.
   Instead, run `git diff --name-only "$BASE" "$HEAD"` inside the job and skip only
   when no spec, schema, generated skill, or spec-script path changed—outside `if` conditions
   so a failed diff fails loudly.
2. **Pin CLI and disable telemetry:**
   install the exact pinned OpenSpec CLI with `OPENSPEC_NO_UPDATE_CHECK=1` and `DO_NOT_TRACK=1`.
3. **Strict tree check:**
   - On PR/MR: run `openspec validate --all --strict --no-interactive`, plus active-change detection
     that emits warnings (never failures) for unarchived related changes.
   - On default-branch push: run `openspec validate --all --strict --no-interactive` and **fail**
     if *any* active directory exists under `openspec/changes/` outside `archive/`.
4. **Generated-skill sync & internal-marker drift:**
   when committing CLI-generated `.agents/skills/openspec-*`, re-run skill generation
   (plus `mark-internal-skills`) in CI and fail if `git diff` is non-empty
   or any non-shipped `SKILL.md` lacks `metadata.internal: "true"`.
5. **Optional 1-to-1 component pairing:**
   when enforcing 1-to-1 specs per shipped component, verify every shipped directory
   has a matching `openspec/specs/<catalog>/<name>/spec.md` and no orphaned spec remains.

### 2. Withheld required archive gate ("no standing failure")

A pull or merge request awaiting implementation review is valid and should not show a red X
for days before archiving. Instead, withhold the required merge check cleanly while staying green:

- **Tamper-resistant base evaluation:**
  checkout the **base commit** (`pull_request.base.sha` on GitHub),
  fetch the PR head (`refs/pull/<n>/head`) as git objects without checking it out,
  and run the **base branch's** `spec_changes` script over git objects.
  A PR therefore cannot weaken its own archive verdict by editing the script.
- **Stacked-PR base-branch scoping:**
  hold only PRs targeting the default branch (`base.ref == default_branch`).
  A stacked PR targeting another feature branch may keep its change unarchived until merged toward default.
- **Draft withholding:**
  pass `--draft` on draft PRs so a draft keeps the required check withheld;
  otherwise a green check recorded on a draft's head could carry over when marked ready without a new commit.

#### GitHub Actions mapping

Split into two jobs in the checks workflow (neither added to `checks / gate`'s `needs:`):

1. `archive-verdict`: outputs `archived` (`true` or `false`) using base-checkout object inspection.
   Exits non-zero only on script/git errors, keeping `true`/`false` literal outputs.
2. Carrier job with dynamic `name:`
   `${{ needs.archive-verdict.outputs.archived == 'true' && 'checks / spec-archived' || 'checks / awaiting-archive' }}`.
   Configure the branch ruleset to require `checks / spec-archived` (and never `checks / awaiting-archive`).
   While unarchived or draft, the run is green under `checks / awaiting-archive` and GitHub holds the merge
   waiting for the expected `checks / spec-archived` check.
   *(Note: retargeting a PR's base branch does not trigger `pull_request` synchronize events;
   re-run checks manually if a PR is retargeted onto the default branch.)*

#### GitLab CI mapping

GitLab lacks dynamic required check names, so map the withheld gate to **Pipelines must succeed**:

- `spec:archive` runs in `stage: .post` only on `merge_request_event` when `openspec/changes/*/.openspec.yaml`
  exists (`rules: ... exists: ... when: manual`, `allow_failure: false`).
- While an active change exists, the pipeline enters the **blocked** state (not red) and cannot merge.
- Running the manual job by hand runs `spec_changes check --no-validate` which exits 1,
  so clicking the manual button cannot bypass the gate.
- Once the archive commit lands on the branch, `exists:` no longer matches, the job disappears,
  and the pipeline finishes green.

## Hash-bound recorded approval (Tier B)

### State taxonomy and package hash

Keep mutually exclusive state labels (either `spec:skipped` / `spec:pending` / `spec:approved` / `spec:archived`
or slash-prefixed `spec/*`):

- **`spec:pending`:** PR holds at least one own unarchived change without a standing valid approval.
- **`spec:approved`:** a write-permission user added `spec:approved`, a single authoritative bot comment
  (`<!-- spec-approval-record -->`) records the approver, commit SHA, label event ID, and package hash,
  no human subsequently withdrew approval (by removing `spec:approved` or adding `spec:pending`),
  and the current package hash matches the recorded one.
- **`spec:archived`:** PR holds zero unarchived changes of its own and archives at least one change.
- **`spec:skipped` (optional):** PR touches no OpenSpec change paths (or `none` when omitting a skipped label).

Compute the package hash deterministically over:

1. Every blob under each **own** unarchived change directory (changes not identically present at base,
   so stacked PRs answer only for what they add), **excluding each change's `tasks.md`**.
2. Every referenced living spec file (`openspec/specs/<domain>/spec.md` or its absence)
   for each delta spec in those changes, so upstream living-spec edits invalidate stale approvals.
3. Reject any symbolic link or submodule inside the package (fail closed).
4. Once archived (`openspec/changes/archive/<date>-<slug>/`), compare against the archive copy
   so archiving does not falsely invalidate Gate 2 approval while leaving explicit human withdrawal active.

### Fork-safe privileged execution

#### GitHub (`pull_request_target`)

- **Trigger & concurrency:**
  `on: pull_request_target: types: [opened, reopened, synchronize, ready_for_review, labeled, unlabeled]`
  with `concurrency: { group: spec-labels-${{ github.event.pull_request.number }}, cancel-in-progress: false }`
  (plus `queue: max` where supported) so a `labeled` approval event is never dropped by a concurrent push.
- **Checkout & permissions:**
  top-level `permissions: {}`; job holds only `contents: read` and `pull-requests: write`;
  checkout explicitly targets `github.event.repository.default_branch` (`persist-credentials: false`).
  Never run `git fetch` or `git checkout` on PR refs in this job.
- **Data-only REST snapshot & pure planner:**
  read PR metadata, tree blobs, label events, comments, and approver permissions through `gh api`
  into a JSON snapshot, then compute the label/comment plan without network access or untrusted code.
  Pass all PR event variables strictly via `env:`—never interpolated inline inside `run:`.
- **Fail-closed ordering and timeouts:**
  allowlist label names before applying; write or patch the bot approval record comment **before** adding `spec:approved`;
  set the deciding step's `timeout-minutes` strictly shorter than the job's `timeout-minutes`
  so an `if: failure()` cleanup step reliably strips `spec:approved` on timeout or crash.
- **Minimal dependencies & tests:**
  pin all GitHub Actions to 40-character commit SHAs, run the label script with zero remote third-party packages
  (or frozen `--ignore-scripts` lockfile installs), and add unit tests asserting these workflow bounds.

#### GitLab (default-branch schedule + `SPEC_LABELS_TOKEN`)

Because GitLab merge request pipelines run the MR's own configuration and cannot safely hold writable tokens:

- Run `spec:labels` **only** on default-branch `schedule` or `web` pipelines (`$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH`),
  never inside `merge_request_event` pipelines and **never** enabling "run fork pipelines in parent project".
- Use a masked, **protected** `SPEC_LABELS_TOKEN` (Reporter role, `api` scope) so only protected default-branch
  pipelines access it.
- Fetch each open MR's head as git objects (`refs/merge-requests/<iid>/head`), read blobs solely via git plumbing
  without checking out or running anything, check approver access level (`>= 40` Maintainer/Owner) via API,
  write the record note before updating labels, and document the schedule cadence (for example 15 minutes)
  as the expected label-update delay.

## Guardrailed local `spec_changes` script contract

Implement (or port to the project's management language) a standalone script exposing four subcommands:

- `status --base <ref> --head <ref> [--json]`: lists related changes (`active` vs `archived`) and unticked tasks.
- `check [--all | --base <ref> --head <ref>] [--draft] [--no-validate] [--full]`:
  runs `openspec validate --all --strict --no-interactive`, warns or fails per mode,
  and outputs a machine-readable verdict (`archived` vs `awaiting-archive`).
- `archive --base <ref> --head <ref> --message <msg>`:
  refuses to run if any related change has unticked tasks in `tasks.md` or uncommitted paths under `openspec/`;
  runs `openspec archive <name> --yes` (adding `--skip-specs` when `.openspec.yaml` has `skip_specs: true`);
  runs strict validation; restores `openspec/` to `HEAD` on partial failure so the tree never sits half-archived;
  creates the archive commit; and exits 0 idempotently on a second run.
- `snapshot` / `labels` (Tier B recorded mode only): inspects PR/MR state via REST or git plumbing
  and emits the deterministic label and approval-record plan.

## Rollout order

1. Merge the read-only `checks / spec` and withheld archive check onto the default branch and confirm one green push run
   (GitHub rulesets block all PRs if a required check name has never reported on the default branch).
2. Enable the required check (`checks / spec-archived` on GitHub; **Pipelines must succeed** on GitLab)
   and verify on a test PR/MR that unarchived changes hold the merge cleanly without turning red.
3. For Tier B recorded mode, sync label definitions (`spec:*`) first, create protected tokens/schedules if on GitLab,
   and then enable the privileged label workflow.
