# Platform Settings Register

Read when about to read back or change a remote setting
of `hoshiori-dev/harness.hub`,
and when a required status is "not running" rather than failing.

These are account-side settings that no checkout can recreate.
Every one is applied by the maintainer.
An agent reads them back, and never changes one
(`.agents/knowledge/agent-authority.md`).

**State as of 2026-12-03: merge methods, automatic head branch deletion, the ruleset on `main`, secret scanning and push protection, and Pages are all applied and read back.**

## Register

| Setting | Intended value | Read back with | Applied |
|---|---|---|---|
| Merge methods | squash only: squash allowed, merge commit and rebase not allowed | `gh repo view --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed` → `true`, `false`, `false` | applied by the maintainer; read back as squash-only (`true`, `false`, `false`) on 2026-12-02 |
| Delete head branches on merge | enabled: automatically delete pull request head branches after merge | `gh repo view --json deleteBranchOnMerge` → `true` | applied by the maintainer; read back as `true` on 2026-12-03 |
| Ruleset on `main` | required statuses `checks / gate`, `secrets / scan`, `checks / pr`, each bound to GitHub Actions as its source so that nothing else can report them; the branch must be up to date with `main`; no direct push (changes arrive by pull request) | `gh api repos/{owner}/{repo}/rulesets` lists a ruleset for `main` with enforcement `active`; `gh api repos/{owner}/{repo}/rulesets/<id>` shows its rules | applied by the maintainer; read back on 2026-12-02 as ruleset ID `28538762` (`enforcement: "active"`, deletion/non-fast-forward blocked, squash-only PRs with `required_review_thread_resolution: true`, `strict_required_status_checks_policy: true`, and `checks / gate`, `secrets / scan`, `checks / pr` bound to GitHub Actions `integration_id: 15368`) |
| Secret scanning and push protection | both enabled | `gh api repos/{owner}/{repo} --jq .security_and_analysis` → `secret_scanning` and `secret_scanning_push_protection` both `enabled` | applied by the maintainer; read back as enabled on 2026-12-01 |
| Pages | source "GitHub Actions"; `.github/workflows/site.yml` exists (deploys `refs/heads/main` only) | `gh api repos/{owner}/{repo}/pages --jq .build_type` → `workflow` | applied by the maintainer; read back on 2026-12-02 as `build_type: "workflow"` (`https_enforced: true`, `https://hoshiori-dev.github.io/harness.hub/`), deployed via `site.yml` and verified returning HTTP 200 |

All five readback commands have been run against this repository.
When one returns something else, report the output; do not guess the state.

## Order of application

The three required statuses exist only after the workflows are on `main`.
So the first pull request is merged before the ruleset takes effect,
or the maintainer merges it with administrator rights.
A required status that never reports blocks every merge:
when a pull request shows a status as "expected" forever,
check that its workflow is on `main` and that the name matches exactly.

## Labels

`.github/labels.json` is the declaration.
`just labels` compares it with the repository and writes nothing.
`just labels --apply` writes: that is a remote setting change,
so an agent shows the comparison and queues it as a pending decision.

## Secrets and variables

None required. No workflow holds a deploy credential.

## Keeping this file true

- When the maintainer applies a setting,
  the next pull request records the date and the readback result
  in that row's last column, and updates the state line above.
- When an intended value changes, its row changes in the same pull request.
- A setting found different from its row is a mismatch:
  report it to the maintainer in the session; do not correct the remote.
