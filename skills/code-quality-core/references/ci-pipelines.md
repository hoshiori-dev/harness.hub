# CI Quality Pipelines (GitHub Actions and GitLab CI)

Local Git hooks can always be skipped by a misconfigured environment or `--no-verify`.
CI is the authoritative quality gate that protects the default branch before merge.
This reference defines the three CI execution modes and the security and reliability rules
for GitHub Actions and GitLab CI quality pipelines.

## Three CI execution modes

Choose one execution mode per job based on tool complexity and repository stack:

1. **Mode A — Local-parity check-only commands (default):**
   CI installs the project's pinned toolchain (from lockfiles or tool manifests)
   and runs the exact check-only commands contributors and agents run locally
   (for example `<fmt> --check`, `<lint>`, `<typecheck>`).
   - **When to use:** always for typecheckers and compiler-backed linters
     (`tsc --noEmit`, `ty check`, `golangci-lint run`, `cargo clippy`, `clang-tidy`, `dotnet build`),
     and whenever the project already keeps tool versions pinned in a lockfile or dev container.
   - **Reason:** guarantees 1-to-1 parity between what an agent verifies locally and what CI rejects.
2. **Mode B — `pre-commit` / `prek run --all-files --show-diff-on-failure` + separate typecheck job:**
   CI runs `prek run --all-files --show-diff-on-failure` (or `pre-commit run --all-files --show-diff-on-failure`)
   for lightweight formatting, syntax, whitespace, and EditorConfig hooks,
   alongside a dedicated Mode A job for full-tree typechecking and compiler analysis.
   - **When to use:** polyglot or Python-centric repositories that manage lightweight hooks in `.pre-commit-config.yaml`
     and want one shared hook definition across local commits and CI without duplicating file globs.
   - **Reason:** `--show-diff-on-failure` prints the exact formatting diff in CI logs
     so an agent can diagnose failures without guessing, while keeping slow compiler toolchains out of hook sandboxes.
3. **Mode C — Official config-reading GitHub Actions (optional, GitHub-only):**
   CI uses an upstream vendor action that reads the repository's own tool config file
   (for example `golangci/golangci-lint-action` reading `.golangci.yml`).
   - **Constraints:** pin every third-party action to a full immutable `<COMMIT_SHA>` (never a floating `@v4` tag),
     align the action's tool version strictly with the local lockfile or manifest,
     and keep the tool config in the repository file (never inline rules inside workflow YAML).
   - **Reason:** avoids drift between CI and local checks while inheriting upstream caching and problem matchers.

## GitHub Actions quality architecture

Use [assets/github-quality.yml](../assets/github-quality.yml) as the template for `.github/workflows/code-quality.yml`.

### Least-privilege and fork safety

- **Top-level zero permissions:** set `permissions: {}` at workflow top level,
  and grant only `permissions: { contents: read }` per job.
  Quality gates only read source and emit exit codes or annotations; they never write repository contents or releases.
- **No persisted checkout credentials:** pass `persist-credentials: false` to `actions/checkout`
  so the `GITHUB_TOKEN` is never written into `.git/config` where third-party tools or untrusted build scripts could read it.
- **Safe triggers only:** trigger on `pull_request` (for branches and forks) and `push` on the default branch.
  **Never** use `pull_request_target` for code quality checks:
  `pull_request_target` runs in the base repository context with elevated permissions and secrets
  and checking out untrusted fork code there creates a remote code execution vulnerability.
- **Immutable action pins:** pin every `uses:` action to `<OWNER>/<ACTION>@<COMMIT_SHA> # vX.Y.Z`
  so upstream tag re-pointing cannot inject unreviewed CI code.
- **No silent failure masking:** never append `|| true` to a check command
  and never set `continue-on-error: true` on a quality job.

### Required `quality-gate` aggregator and `paths:` trap

- **Single required status check:** configure branch protection to require one stable aggregator job (`quality-gate`)
  rather than updating rulesets every time a language job is added or renamed.
  Run `quality-gate` with `if: always()` and `needs: [...]` over all quality jobs,
  verifying with `jq` that `needs` is non-empty and every job has `result == "success"`
  (failing on `failure`, `cancelled`, or unexpected `skipped`).
- **Never put `paths:` or `paths-ignore:` on a required workflow:**
  if a pull request modifies only files outside a workflow's `paths:` filter,
  GitHub does not run the workflow and leaves its required `quality-gate` check **pending forever**, blocking merge.
  If a monorepo needs conditional skipping for expensive checks,
  run the workflow unconditionally, detect changed paths inside a fast setup job,
  and treat intentionally skipped downstream jobs explicitly—or keep fast quality gates running unconditionally.

## GitLab CI quality architecture

Use [assets/gitlab-quality.yml](../assets/gitlab-quality.yml) as the template for `.gitlab-ci.yml`
or modular `.gitlab/ci/code-quality.yml`.

- **Prevent duplicate pipelines with `workflow: rules:`:**
  without `workflow: rules:`, pushing to a branch with an open merge request triggers both a branch pipeline and a merge-request pipeline.
  Run pipelines on `merge_request_event` and on default-branch commits (`$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH`),
  suppressing redundant branch pipelines when an MR is open (`$CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS` -> `when: never`).
- **Modular `include:` layout without top-level collisions:**
  keep `workflow:`, `stages: [quality, gate]`, and the single `quality-gate` aggregator in root `.gitlab-ci.yml`,
  and keep each language module in `.gitlab/ci/<lang>-quality.yml` defining only `stage: quality` jobs (omitting `workflow:`, `stages:`, and `quality-gate:`).
  Because GitLab merges top-level keys across `include:` entries using last-include-wins semantics,
  omitting them from language modules prevents multi-language compositions from clobbering `stages:` or earlier `quality-gate` dependencies.
- **Digest-pinned images and strict failures:**
  pin runner images by immutable digest (`image: <REGISTRY>/<IMAGE>@sha256:<IMAGE_DIGEST>`)
  and leave `allow_failure: false` (never `allow_failure: true` on quality gates).
- **Marker-artifact summary gate:**
  have each quality job emit a small marker file (`artifacts: when: on_success`, `paths: [ci-markers/<job>.ok]`, short `expire_in`) upon exit 0,
  and terminate the root pipeline with a `quality-gate` job (`when: always`, `needs:` across all quality jobs with `artifacts: true`)
  that verifies every expected marker file is present before passing.
  Set `GIT_STRATEGY: empty` and `cache: []` on the gate so checkout and cache files cannot supply markers.
  Download only the declared jobs’ marker artifacts and keep each producer’s path unique.
  Keep the producers mandatory since marker files alone cannot prove job success.
