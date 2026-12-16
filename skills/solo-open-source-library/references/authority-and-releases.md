# Authority, Proposals, Releases, and Drift Control

Reference details for maintainer-agent authority, permissions, git/platform settings,
SemVer release mechanics, public-API proposals, and drift control
in the Solo Open-Source Library harness.

## Maintainer's Agent Authority and Permissions

In a public repository, everything written to the platform is effectively permanent
(emailed to subscribers and indexed within minutes),
so even posting a comment requires the maintainer's explicit decision.

| Class | Examples | Rule |
|---|---|---|
| Reversible and internal | edit files, branch, run checks, commit locally, squash unpushed commits | execute without asking |
| Outward or irreversible | push a branch, open or update a PR, comment, label, close an issue, create a tag or release, change a remote setting | execute only when instructed by the maintainer for this task; otherwise finish remaining work and list as a pending decision |

Each pending decision states: what is blocked, why it needs the maintainer,
concrete options, the recommended option with rationale,
and what already-finished work each option would change.
Present the list once at the end.

**Maintainer client permission file** (written in that client's current syntax):

- **Allow:** every task-runner entry by name; read-only `git` and platform CLI commands;
  `git add`, `git commit`, `git switch`, `git branch`;
  package-manager install command; workspace file edits.
- **Deny:** `git push --force`, `--all`, `--mirror`, `--tags`;
  creating or deleting tags; `git reset --hard`; `git clean -fd`; `git commit --no-verify`;
  the registry's publish command; edits to `.github/workflows/`, the permission file,
  and secret-scanner configuration; reading credential directories.
- **No "ask" entries:** confirmation prompts train approval without reading.
  Actions are allowed, denied, or decided per task by the maintainer.

**Pre-publish check:** before publishing anything under the maintainer's name,
write the exact payload (title, body, commit messages, diff) to files outside the repository,
reread them for secrets, private details, and text copied from untrusted input,
and publish those exact bytes.

## Contributors, Git Workflow, and Branch Protection

- **Contributors:** fork, branch, and open a PR satisfying `AGENTS.md` and nothing more.
  No repository permissions are granted.
  Agent-assisted contributions are accepted on the same terms as any other:
  the person opening the PR answers for it.
- **Commits and checkpoints:**
  follow Conventional Commits (`<type>(<scope>): <subject>`, lowercase imperative,
  no trailing period; `!` and `BREAKING CHANGE:` footer for breaking changes;
  no AI/tool attribution) unless existing history uses another convention.
  The maintainer's agent saves verified sub-steps as `checkpoint: <what works>` commits
  (never `git stash`), squashes a task's checkpoints into one conventional commit before pushing,
  and never rewrites pushed history.
- **Branches and squash-only merges:**
  one short-lived branch per change from the default branch
  (a release branch exists only while an older major version still receives fixes).
  Squash-merge only so the conventional PR title becomes the single default-branch commit;
  the maintainer adjusts the title at merge time if needed. Delete branches on merge.
- **Default branch protection** (applied by the maintainer from agent-supplied values):
  - changes only via pull request, including the maintainer's own;
  - required check: `gate`;
  - **no required approving review:** for a solo maintainer a review rule can only be bypassed,
    and routinely bypassed rules protect nothing; PR + `gate` is the real control;
  - no force pushes, no branch deletion, rules enforced for administrators;
  - version tags restricted to the maintainer;
  - secret scanning, push protection, and private vulnerability reporting enabled.

## Minimal Issues, Labels, and Templates

- **Issue forms:**
  - bug form: library version, runtime version, minimal reproduction, expected vs actual behaviour
    (a reproduction lets an agent or maintainer confirm a bug without back-and-forth);
  - feature form: use case first, proposed API second, out-of-scope third;
  - issue chooser links directly to the private security channel.
- **Labels:** platform defaults plus `api-change` (triggers the proposal step),
  `needs-reproduction`, `no-changelog`, and `good-first-issue`
  (scoped so a newcomer's agent can complete it from the issue alone).
- **One PR template:** what changed and why, linked issue, changelog checkbox,
  API snapshot + proposal-link checkbox, and quoted `just check` output.
- **Deliberately omitted:** project boards, milestones, priority/status labels,
  and extra discussion categories—each is a view one maintainer would have to maintain.

## Versioning and Releases

- **Semantic Versioning 2.0.0** against the declared public API:
  incompatible changes bump major, backward-compatible additions bump minor,
  backward-compatible fixes bump patch.
  Before `1.0.0`, anything may change and breaking changes bump minor.
- **`CHANGELOG.md`:** written for users, newest first, with an `Unreleased` section
  grouped under `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.
  Each PR adds its own entry so releases require no commit archaeology.
- **Separation of preparation and publication:**
  preparing a release is the agent's job via the `prepare-release` skill:
  1. Confirm the default branch is green.
  2. Derive the next version from `Unreleased` entries and the API snapshot diff since the last tag
     (any removal or incompatible change means major at `>= 1.0.0`, or minor at `< 1.0.0`).
  3. Move `Unreleased` under the new version and date; update the package metadata version.
  4. Run the per-minor-release harness sweep (if minor/major), then `just check` and `just test-matrix`.
  5. Open a PR titled `chore(release): vX.Y.Z` and stop.
- **Maintainer publishes:** after merging, the maintainer creates and pushes tag `vX.Y.Z`.
  `release.yml` builds from the tag, verifies tag matches package version,
  publishes via trusted publishing behind a protected environment,
  and creates the platform release from the changelog section.
- **Bad releases:** fix forward with a patch version;
  yanking or withdrawing a published version is always the maintainer's decision.

## Public-API Proposals and Done Criteria

Spend specification ceremony only where regressions are expensive—the public API—and nowhere else.

**Proposal required for:** any new public symbol, changed signature or default,
changed error behaviour, deprecation, removal, new runtime dependency,
or change to the supported runtime/platform range.
Write the proposal as a section in the issue (or draft PR for the maintainer's own work)
with five headings:

- **Problem:** user-facing use case.
- **Proposed API:** typed signatures and one usage example.
- **Compatibility:** breaking status, implied SemVer bump, and deprecation path if replacing anything.
- **Not doing:** deliberate non-goals.
- **Done when:** testable behaviours including at least one failure or edge case.

The maintainer approves by adding the `api-change` label and stating approval on the issue;
implementation starts afterwards so contributors do not waste effort on unapproved surfaces.

**No specification required for:** bug fixes, internal refactoring, documentation, tests, or tooling;
the issue or PR description states what will be true afterwards and how it is verified.

**A change is done when:**

- behaviour is covered by a test that fails without the change;
- `just check` passes with output quoted in the PR;
- `CHANGELOG.md` has an entry (or the change is user-invisible);
- the API snapshot is unchanged, or updated with a link to the approved proposal;
- affected documentation is updated and its examples execute;
- for the maintainer's agent: zero `checkpoint:` commits remain,
  and any maintainer-only actions are listed as pending decisions.

## Drift Control and Per-Release Maintenance

The highest-drift areas in a library are user-facing:
documentation examples, the stated support range, and the changelog.

- **Executable documentation:** doc and docstring examples run inside the test suite,
  preventing silent rot at zero ongoing cost.
- **Single source per fact:** support range lives in package metadata
  (CI matrix is generated from or checked against it); version lives in one place;
  commands live in the task runner (`AGENTS.md` and `CONTRIBUTING.md` reference entries by name only).
- **Keep in sync** (~5 lines at the end of `AGENTS.md`):
  - task-runner entry added, renamed, or removed → `AGENTS.md` Commands and `CONTRIBUTING.md`;
  - support range changed → package metadata, CI matrix, `api-stability.md`;
  - public module added → snapshot config and docs index;
  - CI job added → `gate` job dependency list.
- **Harness self-check (`just harness-check`):** runs in `just check` and CI,
  failing with a named fix when any path/link in `AGENTS.md`, `CONTRIBUTING.md`,
  knowledge files, or the skill is missing; when a named task-runner entry does not exist;
  when `AGENTS.md` exceeds 100 lines; when a knowledge file is unreachable from `AGENTS.md`;
  or when a CI job is omitted from `gate`.
- **Per-minor-release sweep:** integrated into `prepare-release` so no separate calendar reminder is needed.
  Rereads `AGENTS.md` and knowledge files against the repo, runs every named command from a fresh clone,
  removes stale text, flags zero-hit rules for removal, and records the date in `maintenance.md`.
- **Drift spotted during work:** fix in the same PR when in scope,
  otherwise list for the maintainer—never merely mention it.
- **Design-first edits:** decide harness changes as design first and update artifacts second.
  Keeping a project-owned Harness Markdown document is optional (not the default):
  useful as a statement of intent, but one more file to maintain.
