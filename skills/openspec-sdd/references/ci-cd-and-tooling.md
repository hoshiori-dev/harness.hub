# Defensive CI/CD, Archive Gates, and Reference Tooling

Read alongside [../SKILL.md](../SKILL.md) when wiring GitHub Actions or GitLab CI gates,
configuring `combined` vs. `split` archive enforcement,
evaluating Tier 2 hash-bound recorded approval,
or adapting [../assets/spec_changes.py](../assets/spec_changes.py).

## 1. Why In-PR Archiving Is the Default Baseline

OpenSpec's team documentation mentions post-merge archiving as one option,
and warns that archiving inside a PR mixes living-spec updates with code diffs.
However, post-merge automation introduces disproportionate security and operational cost:

- An archiving bot running on `main` needs `contents: write` (and often protected-branch bypass),
  or must open follow-up PRs—creating another approval loop and widening repository write exposure.
- Platform tokens on `main` cannot push back to contributor forks, leaving fork workflows inconsistent.
- Between merge and archive completion, `main` holds unarchived active changes.

This harness therefore **explicitly departs from post-merge archiving as its default**:
changes archive on the request branch right after implementation review closes,
guarded by a **defensive withheld archive gate** so `main` stays free of unarchived work
and **no CI workflow ever holds `contents: write`**.
*(Projects without branch protection that prefer post-merge manual archiving may still adopt it
as an explicit opt-in departure.)*

## 2. Two CI/CD Governance Tiers

| Dimension | Baseline (Default) | Tier 2: Recorded Approval (Opt-in) |
|---|---|---|
| **Best fit** | Solo maintainers, private repos, interactive teams | Public repos, external forks, multi-approver async PRs, unattended agents |
| **Validation & archive gate** | Strict OpenSpec validation + withheld archive gate (`combined` or `split`) | Same strict validation + withheld archive gate |
| **Contract approval** | Conversational in PR/session; `spec` edits require agreement, `design` follows agreed rule | `spec:approved` label triggers default-branch REST snapshot, author-authenticated record comment, and package hash lock |
| **Privilege surface** | Read-only (`contents: read`) across every job | Adds `pull-requests: write` (GitHub `pull_request_target` on default branch) or protected `SPEC_LABELS_TOKEN` (GitLab default-branch schedule) |
| **Files adapted** | `spec_changes.py` + `spec-checks.yml` (or `spec:check` + `spec:archive` in `spec-ci.yml`) | Baseline files + `spec-labels.yml` (or `spec:labels`) + `labels-spec.json` |

## 3. Baseline Gates: Validation and Withheld Archive Enforcement

### Strict validation (`checks / spec` or `spec:check`)

- **In-job path filtering:** never use workflow-level `on.paths:` filters,
  because skipping the workflow prevents required summary gate jobs from receiving a status.
  Compute `git diff -z --name-only --no-renames "$BASE...$HEAD"` with a NUL-aware matcher such as GNU `grep -zE` (disabling rename collapsing
  so moving a file out of `openspec/` still triggers validation) and exit early only when
  no OpenSpec, schema, script, or synced-skill path changed (include component directories too
  if enforcing 1-to-1 component pairing).
- **Clear exit-code semantics:** `spec_changes.py check` separates *validation errors* from *awaiting archive*:
  - `exit 0` (`verdict: "pass"`): strict validation passed and merge gate criteria are met.
  - `exit 1` (`verdict: "awaiting-archive"` or `"draft-withheld"`): strict validation passed,
    but an active change awaits archive (or PR is a draft); `checks / spec` emits a warning and stays green,
    while the withheld archive gate blocks merge.
  - `exit 2` (`verdict: "invalid"` or tool/git error): strict validation or script failed—**fails CI red**.
  - On **default-branch pushes** (`check --all`), any non-zero exit (`1` or `2`) fails CI red.
- **Optional generated-skill sync check:** when the project commits CLI-generated `.agents/skills/openspec-*`,
  re-run the project's sync command in CI and fail if `git status --porcelain` shows drift.

### Withheld archive gate ("no standing failure")

A valid PR waiting for code review or archive should not display a red X for days.
Withhold the required merge check cleanly while keeping CI green:

- **GitHub base checkout:** on PRs targeting the default branch,
  check out `pull_request.base.sha`, fetch `refs/pull/<n>/head` as git objects **without checking it out**,
  and execute the **base branch's** `spec_changes.py check --no-validate`.
  A contributor PR cannot weaken its own archive gate by editing `scripts/spec_changes.py`.
  *(Also protect `.github/workflows/`, `scripts/`, and `CODEOWNERS` itself via `CODEOWNERS` / required maintainer review,
  since GitHub Actions evaluates `on: pull_request` workflow YAML from the PR merge commit.)*
- **Stacked-PR scoping:** require `checks / spec-archived` only in the default branch's ruleset,
  and withhold `checks / spec-archived` on stacked PRs targeting non-default branches as well;
  that way stacked PRs merge freely into feature branches without minting a premature
  `checks / spec-archived` status on `head.sha` that could carry over if retargeted onto the default branch.
- **Draft withholding:** always pass `--draft` when the PR is a draft so a green check recorded on a draft's head
  cannot carry over when marked ready without a new push.
- **`combined` vs. `split` shape enforcement (`--shape`):**
  - `combined` *(default)*: holds if any own active change remains under `openspec/changes/`.
  - `split`: allows pure-spec PRs confined to `openspec/changes/` where every active own change has **zero ticked tasks** (`tasks.done == 0`);
    hold mixed requests until archive. Review code-only follow-ups against their parent change manually.
- Reject archived changes with open tasks, removal of active changes without an archive,
  and living spec edits without a matching archived capability delta.
  Reviewers check the actual fold, including missing updates and capability retirement.

#### GitHub mapping (`assets/github/spec-checks.yml`)

- Uses two separate jobs (`archive-verdict` + `spec-archived`) left **out** of any summary `gate` job's `needs:`.
- `spec-archived` sets a dynamic `name:`:
  `${{ needs.archive-verdict.outputs.archived == 'true' && 'checks / spec-archived' || 'checks / awaiting-archive' }}`.
- Require both `checks / spec-archived` and `checks / spec` in the default branch's ruleset.
  A required summary that fails when strict validation fails can stand in for `checks / spec`.
- *Handled base retargeting:* `spec-checks.yml` and `spec-labels.yml` include `edited` in `pull_request` /
  `pull_request_target` triggers so retargeting a PR from a feature branch onto `{{DEFAULT_BRANCH}}`
  re-evaluates `archive-verdict` and `spec:labels`.

#### GitLab mapping (`assets/gitlab/spec-ci.yml`)

- Declare a matching rule directly in the root `.gitlab-ci.yml`.
  Including the fragment alone cannot enable merge request pipelines.
  Merge this example into existing workflow rules, preserving other project triggers:

  ```yaml
  workflow:
    rules:
      - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
      - if: '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'
  ```

- GitLab has no dynamic required check names; enable **Pipelines must succeed** instead.
- Standard GitLab `merge_request_event` pipelines do not automatically re-run when an MR's target branch changes,
  and **Pipelines must succeed** is project-wide; therefore rule 1 of `spec:archive` (and `spec:check`) rejects
  MRs targeting any branch other than the configured upstream default branch so a stacked MR cannot later be retargeted
  onto `$CI_DEFAULT_BRANCH` with an unguarded green pipeline.
  Projects that merge stacked MRs into non-default branches must enable **Merged Results Pipelines**
  (or re-run pipelines on target change) before relaxing that guard.
- In `combined` mode on the upstream default branch, `spec:archive` blocks active changes via `when: manual`,
  `allow_failure: false` when both the MR diff and the source tree match the active paths.
  The patterns cover depth-4 metadata and nested `specs/` deltas (`openspec/changes/*/*`,
  `openspec/changes/*/specs/**/*`, excluding `archive/`).
  Unrelated MRs run the automatic fallback, so inherited changes alone need no manual action.
  GitLab evaluates the two pattern lists independently. If different paths match them,
  run the manual job to check the exact diff.
- In `split` mode, remove the entire second (manual) rule so `spec:archive` runs automatically
  on every MR targeting the upstream default branch (`spec_changes.py check ... --shape split` passes `0` on pure-spec, unrelated,
  and archived MRs, and returns `1` for active implementation work).
  This opt-in GitLab variant reports a failed pipeline while waiting for archive.
- *Tamper-resistance note:* standard GitLab MR pipelines execute the MR branch's `.gitlab-ci.yml`;
  protect CI files, `scripts/`, and `CODEOWNERS` itself via `CODEOWNERS` or GitLab Pipeline Execution Policies.

## 4. Tier 2: Fork-Safe Hash-Bound Recorded Approval

Enable [../assets/github/spec-labels.yml](../assets/github/spec-labels.yml) (or `spec:labels` in
[../assets/gitlab/spec-ci.yml](../assets/gitlab/spec-ci.yml)) and the corresponding `labels-spec.json`
([GitHub](../assets/github/labels-spec.json), [GitLab](../assets/gitlab/labels-spec.json))
to record contract approval across forks or asynchronous reviews.

The merge checks enforce validation and archive state. Tier 2 tracks the approved delta.
Require a maintainer to compare the final living specs with that delta before merging,
including on forks. Require fresh review after any new push.
A pending record or a failed sync calls for reconciliation before sign-off.
The label alone cannot authorize a merge.

### Three-tier-aware package hash

- **Default (`lock_design=False`):** for each **own** unarchived change (changed relative to `base`),
  hashes every blob under `openspec/changes/<slug>/` **excluding `tasks.md` AND excluding `design.md`**,
  plus each delta's target living spec `openspec/specs/<capability>/spec.md` blob SHA (or `"ABSENT"`) at `head`.
  Editing `tasks.md` or optimizing `design.md` leaves `spec:approved` intact; editing `proposal.md`,
  `.openspec.yaml`, delta `specs/`, or an affected living spec immediately reverts to `spec:pending`.
- **Strict design lock (`--lock-design`):** when the project opted into pre-approved `design.md`,
  pass `--lock-design` so `design.md` hashes into the package as well (only `tasks.md` stays excluded).
  The boolean `lock_design` is stored inside the approval record so policy mismatches fail closed.
- **Clean transition to `spec:archived`:** the approval record stores both `hash` (change blobs + target living specs)
  and `change_hash` (change blobs alone). When a PR archives its change under `openspec/changes/archive/YYYY-MM-DD-<slug>/`,
  the archived copy is hashed against `change_hash` (excluding living `openspec/specs/` that archiving updates)
  so archiving transitions cleanly from `spec:approved` to `spec:archived` without falsely dropping approval.

### Security invariants (fail closed)

1. **Zero PR code execution:** `pull_request_target` checks out `default_branch` only (`persist-credentials: false`),
   reads PR metadata/trees/events via REST (`spec_changes.py snapshot`, including `base.ref` and `merge_base`),
   and passes event variables solely via `env:`.
   On GitLab, `spec:labels` runs only on default-branch `schedule`/`web` pipelines serialized by `resource_group: spec-labels`
   with a masked, **protected** `SPEC_LABELS_TOKEN` (dedicated Developer token + `api` scope, never running fork pipelines in the parent project),
   fetches `refs/merge-requests/<iid>/head` solely for git-plumbing inspection, requires Maintainer/Owner
   (`access_level >= 40`) to approve `spec:approved`, passes `--base-ref` (`target_branch`),
   and binds each approval event to the MR diff version created at or before the label event timestamp
   (`base_commit_sha == diff_refs.base_sha`).
   Standing approval records also record `merge_base` and `base_ref`, so retargeting a PR/MR onto another target branch
   invalidates existing `spec:approved` records even when OpenSpec blobs match, while unrelated pushes to the default branch do not churn standing approvals.
2. **Author-authenticated records and withdrawal:** `snapshot` and label planners accept
   `<!-- spec-approval-record -->` comments **only** from the authenticated automation account
   (`github-actions[bot]` on GitHub or the token's own username on GitLab), ignoring comments from anyone else.
   Each record preserves `consumed_events` across in-place comment updates so earlier consumed event IDs can never be replayed.
   Multiple live unwithdrawn records, or requests that remove their OpenSpec changes, withdraw live records and fail closed.
   Any human `unlabeled spec:approved` or `labeled spec:pending` event after the latest approval withdraws approval even after archiving.
3. **Symlinks, gitlinks, and timeouts:** any symlink (`120000`) or submodule (`160000`) inside a related change
   or referenced living spec fails the check.
   Before validation or local archiving, the helper checks the Git index for submodules
   and the filesystem for symlinks under the configured OpenSpec roots.
   Cleanup is best effort when the host API fails or a job is cancelled. GitHub strips `spec:approved` first
   on `if: failure()` and withdraws any newly written record comment, GitLab withdraws newly written `"approved"` notes if `PUT` labels fails,
   both allowlist label names, GitHub keeps step `timeout-minutes` strictly shorter than the job's, and concurrency is serialized per PR/MR.

## 5. Adapting the Bundled Assets

### `assets/spec_changes.py` CLI contract

Copy [../assets/spec_changes.py](../assets/spec_changes.py) to `scripts/spec_changes.py`
(or port its behaviour to the project's script language):

- `status (--base <ref> --head <ref> | --snapshot FILE) [--full]`: inspects related changes,
  capability targets, and ordered and unordered checkbox counts in `tasks.md` (ignoring fenced code blocks).
  Adapt the task reader before using a schema that tracks another file.
- `check (--all | --base <ref> --head <ref>) [--shape combined|split] [--draft] [--no-validate]`:
  always checks the requested Git head for symlinks and submodules under the OpenSpec roots,
  or checks indexed submodules and working-tree symlinks with `--all`.
  It runs strict validation unless `--no-validate`, applies `--shape` and `--draft`, and exits `0` (`pass`),
  `1` (`awaiting-archive` / `draft-withheld`), or `2` (`invalid` / error).
- `archive (--base <ref> [--head HEAD] | --change <name>...) [--message <msg>] [--no-commit]`:
  requires a clean `openspec/` tree free of indexed submodules and filesystem symlinks,
  refuses any open task (`- [ ]`, `- []`, `- [~]`, `- [-]`),
  backs up `openspec/` before calling `openspec archive <name> --yes` (adding `--skip-specs` when supported
  and declared), validates strictly, atomically restores `openspec/` on failure, commits only the OpenSpec paths when `--message` is given,
  and exits `0` idempotently when already archived. An explicit `--head` must resolve to the checked-out commit.
- `snapshot`, `labels`, and read-only `approval` *(Tier 2)*: collect REST state (including `base.ref` and `merge_base`),
  compute label/comment plans with `--base-ref`, `--lock-design`, and optional `--include-skipped`, or inspect approval state locally without mutating remote state.
  `approval` returns success only for active approval. An archived delta still needs final review.

### Template placeholder reference

Replace every `{{PLACEHOLDER}}` across the workflow assets before committing (`grep -rn '{{[A-Z]' .github .gitlab-ci.yml`):

| Placeholder | Replace with |
|---|---|
| `{{DEFAULT_BRANCH}}` | Repository default branch name (e.g. `main`) |
| `{{CHECKOUT_SHA}}` | 40-char commit SHA of `actions/checkout` (pinned with tag comment) |
| `{{SPEC_PATH_REGEX}}` | Regex of paths triggering `checks / spec` (e.g. `^(openspec/|scripts/spec_changes\.py$)` plus component dirs if 1-to-1 pairing is enabled) |
| `{{INSTALL_OPENSPEC_COMMAND}}` | Project command installing its pinned OpenSpec CLI version |
| `{{SPEC_CHANGES_COMMAND}}` | Command invoking the script (e.g. `python3 scripts/spec_changes.py`) |
| `{{SPEC_SHAPE}}` | `combined` (default) or `split` |
| `{{SPEC_SYNC_COMMAND}}` / `{{GENERATED_SKILLS_PATH}}` | Optional CLI skill-sync command + path, or remove that step when not committing generated skills |
| `{{LOCK_DESIGN_FLAG}}` | `--lock-design` if strict `design.md` pre-approval is enabled, otherwise empty string |
| `{{SKIPPED_LABEL_FLAG}}` | `--include-skipped` to apply `spec:skipped` on non-spec PRs, otherwise empty string |
| `{{CI_IMAGE}}` | GitLab container image with bash, GNU grep, git, python3 >= 3.10, node, curl, jq |

## 6. Rollout Order

1. Adapt `scripts/spec_changes.py` and verify `python3 scripts/spec_changes.py --help` plus unit checks in the project.
2. Merge the Baseline workflow (`spec-checks.yml` or `spec-ci.yml`) onto the default branch
   and confirm one green default-branch push reports `checks / spec-archived`
   (required checks never observed on GitHub block all PRs).
3. Enable the branch protection / ruleset requirement (`checks / spec` and `checks / spec-archived` on GitHub; **Pipelines must succeed** on GitLab)
   and verify that invalid specs block merge and a valid combined request waits for archive without turning red.
4. *(Tier 2 only)* Sync `labels-spec.json` to the host, create protected `SPEC_LABELS_TOKEN` and schedule if on GitLab,
   and enable `spec-labels`.
