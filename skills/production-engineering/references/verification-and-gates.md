# Verification Loops and Deterministic Gates

Reference details for the two-speed feedback loop, local system observation,
tool selection, pre-commit hooks, CI gates, and error diagnostics
in the Production Engineering harness.

## Verification Commands and Budgets

Split verification by cost so agents check frequently during edits
and run the full CI-equivalent suite before claiming completion.
Names below assume `just`; preserve existing task-runner names where present.
The time budgets are part of the design.

| Entry | What it runs | Budget | When |
|---|---|---|---|
| `just check-fast` | format check, lint, type check, and unit tests affected by the change | 60 seconds | after every meaningful edit |
| `just test <path or name>` | one test file, module, or case | seconds | while iterating on one behaviour |
| `just check` | everything CI runs, in the same order | matches CI | before marking a task done and before pushing |
| `just fmt` | apply the formatter | seconds | before committing |

When affected tests cannot be selected automatically,
`check-fast` runs the full unit suite if it fits within 60 seconds,
otherwise the tests for changed modules.
A fast loop that exceeds its budget is a harness defect and should be reported.

## Quiet Output, Local Runtime, and CI Inspection

- **Readable output:** configure every verification entry in quiet mode—one line per finding
  with file and line, a short summary, no progress bars or banners,
  and a single confirmation line on success.
  Verify quiet flags against `--help` for the pinned tool version.
  If a tool has no quiet mode, narrow its scope (one file or package)
  rather than wrapping it in a filter that could mask failures.
- **Running the system locally:**
  - `just dev` starts the app and local service containers with seeded data in the background,
    writes logs under `.logs/`, and prints reachability and stop instructions.
  - `just logs [service]` prints recent log lines so agents read actual runtime behaviour.
  - `just seed` resets local test data to a known baseline.
  - For user interfaces, drive the running app via browser automation and record observations;
    for APIs, invoke the endpoint and capture the response.
  - Where metrics or traces exist, include a local collector in `just dev`
    and document how to query it in `.agents/knowledge/checks.md`;
    performance or reliability fixes measure before and after.
- **Reading CI without log bloat:**
  `just ci-status` lists checks for the current branch's pull request;
  `just ci-log <job>` prints only the trailing lines of the failing step.
- **Verification standard:**
  behaviour is verified only when a test or scenario exercising it ran and passed,
  with output quoted in the pull request.
  Reproduce bugs with a failing test before fixing them.
  Explicitly state anything that could not be verified inside the container
  (third-party integrations, production-only conditions) and why.

## Gate Installation Rule

A gate counts as installed only after it has been observed rejecting a violation
of the kind it guards, both at commit time and in CI.
A hook that never fires or a CI job that checks nothing both appear green.

## Default Verification Tools by Ecosystem

Keep tools the project already uses.
Where none exists, pick the ecosystem's most widely adopted tool
because agents know its flags and diagnostics best:

| Role | Python | TypeScript / JavaScript | Go | Rust |
|---|---|---|---|---|
| Format | ruff format | prettier or biome | gofmt | rustfmt |
| Lint | ruff check | eslint or biome | golangci-lint | clippy |
| Type check | pyright or mypy | tsc | the compiler | the compiler |
| Test | pytest | vitest or jest | go test | cargo test |

Across all ecosystems, include a secret scanner
(existing tool, or `gitleaks` / `betterleaks`)
and a dependency vulnerability audit where supported.

## Commit-Time Hook (10-Second Budget)

The pre-commit hook runs on every local commit, including checkpoints,
so keep typical commits within 10 seconds.
Slow hooks invite bypassing, and secret scanning must never be skipped.

| Check | In the pre-commit hook |
|---|---|
| Formatter | staged files |
| Secret scan | staged files, always |
| Lint | staged files, if within budget |
| Module boundary check | staged files |
| Large files, merge-conflict markers, private keys | always |
| Generated-files currency | when generator check mode fits budget |
| Type check | only when whole-project run fits budget |
| Tests | no; run via `check-fast` and CI |

Add a commit-message hook enforcing the project's commit convention.
Deny `git commit --no-verify` in client permission files.
Document any check excluded from the hook for budget reasons
in `.agents/knowledge/checks.md` alongside the task-runner entry that runs it.

## CI Pipeline and Summary Gate

Run CI on every pull request and on the default branch using the same task-runner entries:
format check, lint, type check, full test suite, module boundary check,
build, generated-files check, specification check, harness self-check,
and dependency audit.
Run a separate security workflow scanning commits added by a push or pull request for secrets.

- **Single summary gate (`gate`):**
  a final job depends on every regular check job and succeeds only if every dependency succeeded.
  Treat failed, cancelled, or skipped dependencies as failure
  (a skipped job is not a pass).
  Branch protection requires `gate` plus any standalone security workflow
  (such as the commit secret scan) under the exact names CI reports.
  Adding a regular check then requires no repository-settings change,
  and neither regular checks nor standalone security workflows can fail silently.
- **CI as control plane:**
  - Declare least-privilege token permissions per job, defaulting to read-only.
  - Pin third-party actions to full commit SHAs.
  - Give workflows triggered by fork pull requests no secrets,
    and never check out or execute contributor code in a privileged trigger.
  - Pass untrusted values (issue titles, branch names, comments)
    into scripts via environment variables, never via inline script interpolation.

## Routing Error Messages

Project-specific checks (module boundaries, custom invariants) emit four-part messages:
**where**, **what is wrong**, **which rule and file states it**, and **what to do instead**.

Example:
> `billing/api.py:14` imports `web.views`; `billing` may not depend on `web`
> (`.agents/knowledge/architecture.md`, Boundaries);
> move the shared type to `core/` or pass it as a parameter.

A rule with no stateable alternative is not ready to be a gate.
If a check cannot read its input, fail with the reason;
never treat unreadable input as passing.

## Deliberate Non-Gates

- **No coverage percentage threshold:**
  thresholds invite assertion-free tests and penalise deleting dead code.
  Verify in review that changed behaviour has a test failing without the change.
- **No AI reviewer as a required check:**
  non-deterministic verdicts cannot be reliable merge gates;
  AI reviewers may comment while humans decide.
- **No retry-until-green:**
  fix flaky tests or remove them from the gate with a tracked issue naming the reason and owner.
