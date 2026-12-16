# Read-Only CI/CD Freeze Gates and Reference Tooling

Read alongside [../SKILL.md](../SKILL.md) when configuring GitHub Actions or GitLab CI,
selecting `combined` vs. `split` freeze checks,
or adapting [../assets/spec_freeze_check.py](../assets/spec_freeze_check.py).

## 1. Why Tier 2 Label Automation Is Intentionally Omitted

Full-framework SDD harnesses (such as `openspec-sdd` or Spec Kit setups) include an optional Tier 2 tier that writes `spec:*` labels back onto PRs or MRs
using `pull-requests: write` (`pull_request_target`) on GitHub or a protected project token on GitLab.
`lightweight-spec-sdd` **deliberately stops at Tier 1 (strictly read-only commit checks)**:

- **Least-privilege fit:** teams picking lightweight specs want minimum configuration and zero long-lived write tokens or webhook label bots.
- **Native fork safety:** read-only `pull_request` workflows running from the trusted base SHA handle external contributor forks safely out of the box.
- **Zero label drift:** `SPEC.md` lives and disappears in a short cycle; required status checks reflect exact commit state without extra REST API sync jobs.

If a repository later requires label dashboards or hash-locked approval comments on PRs,
graduate to `openspec-sdd` or Spec Kit rather than bolted-on write tokens here.

## 2. GitHub Enforcement Architecture ([../assets/github/spec-freeze-check.yml](../assets/github/spec-freeze-check.yml))

1. **Trusted base execution:**
   both `spec-lint` and `freeze-verdict` check out `github.event.pull_request.base.sha` with `persist-credentials: false`,
   fetch `refs/pull/<n>/head` using transient `GIT_ASKPASS` (`${{ github.token }}`) without writing credentials to `.git/config` or checking out PR files,
   and run `{{SPEC_FREEZE_SCRIPT}}` from the base commit.
   A contributor PR cannot disable its own gate by weakening the checker script in the branch.
   *(Protect `.github/workflows/` and `{{SPEC_FREEZE_SCRIPT}}` with `CODEOWNERS` or required maintainer review.)*
2. **Immediate lint feedback (`checks / spec-lint`):**
   runs `spec_freeze_check.py lint --all --json` across active changes on the PR head (and stray root `SPEC.md`/`PLAN.md`).
   Lint passes (`exit 0`) on well-formed active `SPEC.md` / `PLAN.md` files even before freeze,
   and fails red on missing required headings, missing observable scenarios, stray root files, unreplaced `{{PLACEHOLDER}}` tokens, unresolved `[NEEDS CLARIFICATION]` markers, or symlinks/gitlinks.
3. **No-standing-failure withheld readiness (`freeze-verdict` -> `checks / spec-frozen`):**
   `spec-frozen` sits **outside** any omnibus `gate` job's `needs:` and uses a dynamic job name:
   - While a PR is draft, targets a non-default branch (stacked PR), or still holds an unfrozen `{{CHANGES_DIR}}/<slug>/` (`exit 1` with `verdict` equal to `awaiting-freeze` or `draft-withheld` -> `frozen=false`),
     the job reports **`checks / awaiting-freeze` (green)**.
     Required check **`checks / spec-frozen`** stays missing, blocking merge cleanly without a persistent red X.
   - Once non-draft, targeting `{{DEFAULT_BRANCH}}`, and frozen (`exit 0` with `verdict: "pass"` -> `frozen=true`),
     the job reports **`checks / spec-frozen` (green)**, satisfying branch protection.
   - Any unexpected exit code or invalid JSON verdict fails `freeze-verdict` red.
4. **State transitions:**
   `pull_request` subscribes to `opened`, `synchronize`, `reopened`, `edited`, `ready_for_review`, and `converted_to_draft`
   so retargeting a stacked PR onto `{{DEFAULT_BRANCH}}` or toggling draft status re-evaluates readiness automatically.
5. **Default-branch guard (`push` on `{{DEFAULT_BRANCH}}`):**
   runs `spec_freeze_check.py check --all --json --pr-mode {{PR_MODE}}`
   so broken specs fail red in either mode, active `{{CHANGES_DIR}}/` folders fail red under `combined` mode,
   and valid PR 1 split specs pass under `split` mode.

## 3. GitLab Enforcement Architecture ([../assets/gitlab/spec-freeze-ci.yml](../assets/gitlab/spec-freeze-ci.yml))

GitLab CI cannot dynamically rename a job to withhold a required check name,
and merge-request workflows enforce **Pipelines must succeed** across all non-manual jobs.

- **Trusted script extraction on MRs:**
  both `spec:lint` and `spec:freeze` fetch `$CI_MERGE_REQUEST_TARGET_BRANCH_NAME` from the target project (`$CI_SERVER_PROTOCOL://$CI_SERVER_HOST/$CI_MERGE_REQUEST_PROJECT_PATH.git` via transient `GIT_ASKPASS` for fork MRs, or `origin` for same-project MRs, failing closed rather than falling back to a fork's `origin`) into `refs/remotes/mr-target/$CI_MERGE_REQUEST_TARGET_BRANCH_NAME`,
  extract `{{SPEC_FREEZE_SCRIPT}}` from that target ref into a temporary file,
  and run that trusted copy against `$CI_COMMIT_SHA` (`GIT_DEPTH: "0"`).
  An MR branch cannot weaken the checker by editing `{{SPEC_FREEZE_SCRIPT}}` in the MR commit.
  Protect `.gitlab-ci.yml` and `{{SPEC_FREEZE_SCRIPT}}` with `CODEOWNERS` / maintainer review.
- **`spec:lint` (`{{LINT_STAGE}}` stage):**
  validates specs on merge requests (`exit 0` on valid in-progress specs; red on broken headings, markers, or root `SPEC.md`/`PLAN.md`)
  and runs `check --all` on default-branch pushes.
- **`spec:freeze` (automatic `.post` stage):**
  runs **automatically** (never `when: manual`) on merge requests targeting `$CI_DEFAULT_BRANCH`,
  enforcing `spec_freeze_check.py check` right before merge.
  Note that an active unfrozen change causes `spec:freeze` to exit `1` on GitLab MRs until `git rm -rf {{CHANGES_DIR}}/<slug>/` is pushed;
  that deliberate fail-closed trade-off prevents GitLab's **Pipelines must succeed** from letting `Draft:` MRs slip past freeze without a fresh pipeline run.
- **Root `.gitlab-ci.yml` requirement:**
  declare a `workflow: rules:` block enabling `$CI_PIPELINE_SOURCE == "merge_request_event"` in the repository's root `.gitlab-ci.yml`,
  because included fragments do not enable MR pipelines on their own.

## 4. `spec_freeze_check.py` CLI Contract

Python 3.10+ standard library only (`--json` supported on every subcommand):

| Subcommand | Purpose | Exit codes |
|---|---|---|
| `status` | Lists active changes under `{{CHANGES_DIR}}/` in the working tree with `PLAN.md` task counts and lint issues | `0` clean, `1` lint or root-doc errors, `2` usage/git/symlink error |
| `lint` | Validates `SPEC.md`, optional `PLAN.md`, stray root `SPEC.md`/`PLAN.md`, and directory hygiene (local working tree or `--base --head`) | `0` valid, `1` lint error, `2` usage/git/symlink error |
| `check` | Evaluates freeze readiness on `--base <sha> --head <sha>` (or `--all` on `HEAD`); accepts `--pr-mode combined\|split`, `--slug`, `--head-ref`, `--pr-body-env` (reading `Spec-Slug: <slug>` or `Spec-Slug: none` so `split` gates implementing PRs while unblocking unrelated Plan Mode / code-only fixes), `--draft`, `--allow-in-progress` | `0` `pass`, `1` `awaiting-freeze` / `draft-withheld` (unless `--allow-in-progress`), `2` `invalid` lint/marker/security/git error |

Structural and security behaviors built into `spec_freeze_check.py`:

- Strips fenced code blocks (`` ``` `` / `~~~`, honoring CommonMark backtick info-string rules) and multi-line HTML comments while preserving 1-based line numbers before checking headings, duplicate H2 sections, placeholders, `[NEEDS CLARIFICATION]`, section non-emptiness, and `PLAN.md` task checkboxes.
  *(Inline backtick spans outside fenced blocks are intentionally still scanned for `{{...}}` so forgotten template tokens are never masked.)*
- Diffs against `git merge-base <base> <head>` so target-branch updates on `{{DEFAULT_BRANCH}}` never pollute `split` pure-spec PR classification.
- Rejects `## Approach` inside `SPEC.md` when a companion `PLAN.md` exists in the same change folder, flags orphan `PLAN.md` without `SPEC.md`, and flags leftover non-spec files in empty `{{CHANGES_DIR}}/<slug>/` directories.
- Accepts both `## Pre-authorised irreversible actions` and `## Pre-authorized irreversible actions`.
- Uses link-safe task checkbox regexes so `- [Architecture](./plan.md)` or `- [x](https://example.com)` never misparses as a task item.
- Uses `git -c core.quotepath=false` with `-z` NUL-delimited parsing and fails closed (`exit 2`) on symlinks or `120000`/`160000` gitlink entries across `{{CHANGES_DIR}}/`, its parent prefixes, root `SPEC.md`/`PLAN.md`, working tree, and inspected git trees.

## 5. Adapting Placeholders & Rollout Sequence

| Placeholder | Meaning | Default / Example |
|---|---|---|
| `{{DEFAULT_BRANCH}}` | Protected integration branch | `main` |
| `{{CHANGES_DIR}}` | Directory isolating active per-change folders | `changes` |
| `{{PR_MODE}}` | Freeze enforcement mode in CI (`combined` or `split`) | `combined` |
| `{{SPEC_FREEZE_SCRIPT}}` | Checked-in repository path to `spec_freeze_check.py` | `scripts/spec_freeze_check.py` |
| `{{PYTHON_IMAGE}}` | GitLab CI container image carrying Python 3.10+ and `git` | `python:3.12-slim` *(ensure `git` is installed or use project runner image)* |
| `{{LINT_STAGE}}` | GitLab CI stage for `spec:lint` | `test` |
| `{{DURABLE_DOCS_DIR}}` | Target folder when team picks `spec-anchored` disposition | `docs/specs` |

Recommended rollout order:

1. Copy [../assets/spec_freeze_check.py](../assets/spec_freeze_check.py) to `{{SPEC_FREEZE_SCRIPT}}` (`chmod +x`),
   plus [../assets/SPEC.md](../assets/SPEC.md) and [../assets/PLAN.md](../assets/PLAN.md) into the project's template location (or `.github/` / `.agents/`).
   Land `{{SPEC_FREEZE_SCRIPT}}` on `{{DEFAULT_BRANCH}}` first so PR/MR runs can extract or execute the trusted base copy cleanly.
2. Add the workflow ([../assets/github/spec-freeze-check.yml](../assets/github/spec-freeze-check.yml) or [../assets/gitlab/spec-freeze-ci.yml](../assets/gitlab/spec-freeze-ci.yml))
   with every `{{PLACEHOLDER}}` replaced.
3. Verify `spec_freeze_check.py lint --json` passes on a clean repo,
   and protect `.github/workflows/` (or `.gitlab-ci.yml`) and `{{SPEC_FREEZE_SCRIPT}}` via `CODEOWNERS` / maintainer review.
4. Configure branch rules: require `checks / spec-lint` and `checks / spec-frozen` on GitHub,
   or **Pipelines must succeed** on GitLab.
