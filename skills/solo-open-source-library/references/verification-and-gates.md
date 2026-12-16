# Feedback Loops and Public-API Gates

Reference details for self-answering contributor commands, CI checks across the support matrix,
public-API snapshot enforcement, fork-PR CI security, and local hooks
in the Solo Open-Source Library harness.

## Self-Answering Verification Commands

A contributor's agent has nobody to ask, so task-runner entries must answer directly:

| Entry | What it runs | Budget |
|---|---|---|
| `just setup` | installs development dependencies | one time |
| `just check-fast` | format check, lint, type check, unit tests on default runtime version | 60 seconds |
| `just test <target>` | one file, module, or test case | seconds |
| `just check` | full single-runtime CI equivalent: `check-fast`, full test suite, doc examples, docs build, API snapshot diff, changelog check, secret scan | minutes |
| `just test-matrix` | test suite across every installed runtime version in the support range | as needed |
| `just api-update` | regenerates the committed API snapshot from current code | seconds |
| `just docs` | builds documentation and executes embedded examples | under a minute |

Output and verification rules:

- Print one line per finding with file and line, and a single line on success;
  verify quiet flags with `--help` for pinned tool versions.
- Make failing checks state the exact next action.
  For example, the snapshot check prints differing symbols followed by:
  `"the public API changed; if intended, run just api-update, commit the snapshot, and link the approved proposal in the pull request (.agents/knowledge/api-stability.md)"`.
  The changelog check states which section requires an entry.
- Reproduce every bug with a failing test before fixing it, and keep the test.
- Demonstrate behavioural changes through the public API (a test or an executed doc example).
- State anything unverifiable locally (another OS or uninstalled runtime version) in the PR,
  and inspect CI results afterwards with the platform CLI.
- Quote `just check` output in the agent report and pull request.

## Gate Installation Rule

A gate counts as installed only after it has been observed rejecting a violation
of the kind it exists to stop.
A job that has never failed may be checking nothing.

## CI Pipeline and Summary Gate

For a public library, CI on the pull request is the binding gate;
nothing local can be required of outside contributors.
Use the project's existing tools or the ecosystem's most widely adopted formatter,
linter, type checker, and test runner.
Run these jobs on every pull request and on the default branch via the same task-runner entries:

| Job | Fails when |
|---|---|
| Format and lint | formatter would modify a file, or a lint error fires |
| Type check | any strict-mode error on the public package |
| Tests | any test fails on any runtime version or platform in the support range |
| Documentation | docs fail to build, or an example in docs/docstrings fails |
| API snapshot | public surface differs from the committed snapshot in `api/` |
| Changelog | package files changed without a new entry under Unreleased in `CHANGELOG.md`, unless PR has label `no-changelog` |
| Build | package fails to build or package metadata is invalid |
| Secret scan | a secret appears in commits added by the PR |
| Harness self-check | `just harness-check` reports drift |
| `gate` | any job above failed, was cancelled, or was skipped |

Make `gate` the sole required status check on the default branch:
a skipped job never counts as a pass,
and adding a check job never requires updating branch-protection settings.

## Public-API Snapshot Enforcement

Use the ecosystem's standard public-API snapshot tool where available
(for example API Extractor for TypeScript, `cargo public-api` for Rust,
`griffe` for Python, `apidiff` for Go);
otherwise write a test that dumps exported names and signatures and diffs against a committed file.
Commit the snapshot under `api/` so every public-surface change appears in the PR diff.
The check does not judge whether a change is desirable—it guarantees no accidental surface change
slips past review unnoticed.

## CI Security for Untrusted Fork Pull Requests

- Workflows triggered by fork pull requests receive a read-only token and zero secrets.
- No privileged workflow checks out or executes contributor code;
  if fork-PR metadata needs labelling, commenting, or publishing,
  use a separate privileged workflow that reads build results only.
- Pass untrusted text (titles, branch names, comments) into scripts via environment variables,
  never by string interpolation into script bodies.
- Pin third-party actions to full commit SHAs and declare least-privilege permissions per job.
- Require maintainer approval for first-time contributor workflow runs (platform setting).

## Local Hook and Deliberate Non-Gates

- **Local commit hook (`.pre-commit-config.yaml`):**
  runs formatter, staged-file lint, and secret scan within a 10-second budget.
  Optional for contributors; mandatory for the maintainer's agent, which never runs `--no-verify`.
- **Deliberately not gated:**
  - **No coverage percentage threshold:** rewards assertion-free tests;
    review verifies that changed behaviour has a test failing without the change.
  - **No commit-message check on contributors' commits:**
    PRs are squash-merged so only the PR title enters default-branch history,
    and the maintainer checks or edits the title at merge time.
  - **No CLA bot, style bot, or required AI reviewer:**
    each adds maintenance overhead for a solo maintainer without proportional safety.
