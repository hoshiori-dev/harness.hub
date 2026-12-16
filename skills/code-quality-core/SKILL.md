---
name: code-quality-core
description: >-
  [Harness Markdown] Composable static code-quality baseline for multi-language
  repositories. Covers tool-enforced formatting, linting, typechecking, public
  doc-comments and why-only inline comments, anti-suppression rules,
  EditorConfig, single-runner Git hooks, and least-privilege CI gates, leaving
  tests, secrets, deployment, and branching open. Use when designing or auditing
  a repository's static quality layer; not for routine feature coding or
  test-suite design.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Code Quality Core

## Scope, Premises, and Deliberate Omissions

This document defines the shared **static code-quality layer** of an agent harness:
deterministic formatting, linting, static typing, documentation and inline comment rules,
EditorConfig governance, single-runner Git hooks, and least-privilege CI quality gates.
Because coding agents imitate surrounding noise, narrate obvious lines in prose comments,
and optimize for making the immediate check pass,
style rules written in `AGENTS.md` drift while slow or noisy checks push agents toward bare suppressions
(`# noqa`, `@ts-ignore`, `//nolint`), commented-out code, or `git commit --no-verify`.
Separating cross-language enforcement mechanics into one partial, composable baseline
lets any repository pair this design with the language and config entries matching its stack.

- **Governed here:**
  keeping mechanical formatting and style in tool configs rather than `AGENTS.md` prose,
  idiomatic public API doc-comments and why-only inline comments,
  strict type boundaries and zero dead code,
  cross-language anti-suppression and anti-bypass rules,
  compact machine-readable CLI diagnostics,
  `baseline` vs. `strict` rule tiers,
  greenfield vs. legacy adoption (`.git-blame-ignore-revs` or changed-files ratchets),
  EditorConfig governance with `editorconfig-checker` (`ec`),
  single-runner Git hooks (`pre-commit` vs. `pre-push`),
  and least-privilege GitHub Actions and GitLab CI quality gates.
- **Deliberately left open:**
  language-specific formatters, linters, typecheckers, and compiler flags
  (supplied by companion entries such as `code-quality-python`, `code-quality-web`,
  `code-quality-go`, `code-quality-rust`, `code-quality-cpp`, `code-quality-csharp`,
  `code-quality-markdown`, `code-quality-shell`, and `code-quality-config`),
  along with unit, integration, and end-to-end tests, secret scanning, deployment and release,
  container sandboxing, branching and pull-request workflows,
  and general `AGENTS.md` line budgets.
  Leaving those orthogonal layers outside this baseline prevents conflicting constraints when composing designs.

Four conditions shape how a repository adapts this baseline:
agent failure modes around noisy or slow checks,
whether the codebase is greenfield or legacy,
whether contributors share one runtime or a polyglot stack (so a Go, Rust, Python, and shell repository avoids requiring Node.js solely for Git hooks),
and which CI host (GitHub Actions, GitLab CI, or both) enforces branch protection.

## Tool-First Discipline and Comment Rules

Mechanical formatting rules—indentation, line wrapping, quote style, trailing commas, and import order—belong exclusively in deterministic tool configurations,
never in `AGENTS.md` prose.
Agents read prose probabilistically and spend context tokens on rules that an Abstract Syntax Tree (AST) tool applies deterministically in milliseconds;
keeping `AGENTS.md` limited to task-runner command pointers eliminates drift.

- **Public doc-comments and why-only inline comments:**
  exported symbols and untrusted I/O boundaries carry idiomatic doc-comments and strict static types,
  while inline comments record non-obvious invariants rather than narrating *what* the code does.
  Dead code and commented-out blocks are deleted rather than retained,
  because Git history preserves removed code while dead blocks and untyped casts mislead agents and obscure bugs.
- **Anti-suppression and anti-bypass:**
  bare `# noqa`, `# type: ignore`, `@ts-ignore`, `//nolint`, `#[allow]`, `#pragma warning disable`,
  `# shellcheck disable`, and `--no-verify` are rejected.
  A targeted inline suppression is acceptable only when refactoring cannot cleanly satisfy the rule,
  and must name the specific rule code with a one-line reason;
  enforcement relies on linter self-checks (`nolintlint`, `@typescript-eslint/ban-ts-comment`, Rust `#[expect]`),
  grep/CI checks, and review.
- **Compact machine-readable output:**
  check commands use quiet or concise flags emitting `file:line: rule: message` diagnostics
  so agents act on root errors without losing context to verbose banners.
- **Rule tiers and legacy adoption:**
  repositories choose between `baseline` (formatting, correctness bugs, strict boundary types)
  and `strict` (stricter narrowing, complexity limits, mandatory public doc-comments).
  A greenfield repository enforces its tier across all files from commit one;
  a legacy repository with pre-existing violations avoids encouraging bypasses by choosing either
  one dedicated reformat commit recorded in `.git-blame-ignore-revs`
  or a changed-files ratchet that enforces full rules on touched files while burning down exclusions.

Full clean-code rules, suppression syntax across languages, CLI flags, and tier definitions live in
[references/agent-clean-code.md](references/agent-clean-code.md).

## EditorConfig and Local Git Hooks

Each repository maintains one source of truth per concern:
a single root `.editorconfig` aligned with language formatter configs and verified by `editorconfig-checker` (`ec`),
and a single Git hook runner managing `.git/hooks/`.
Competing formatters fight over whitespace diffs,
and two hook managers overwrite each other's hooks or duplicate work.

- **Single hook runner by ecosystem:**
  choose `lefthook` for polyglot, Web, Go, Rust, or C++ repositories;
  `pre-commit` or `prek` for Python or declarative hook configurations;
  `husky` or `simple-git-hooks` paired with `lint-staged` as Node-native alternatives;
  or `husky.net` for .NET repositories.
- **Two-speed local feedback loop:**
  1. *Staged `pre-commit` (target 5–10 seconds):*
     runs `editorconfig-checker` and staged-only formatters and linters with compact output.
     Default to check-only mode when contributors use `git add -p` partial staging;
     use auto-fix with `stage_fixed: true` only when whole-file staging is the norm or unstaged hunks are safely stashed.
  2. *Full-tree `pre-push` and task-runner loop:*
     runs full-repository formatting checks, linters, and typecheckers or compiler analysis matching CI Mode A.
     When a local check fails, the root cause is fixed (or a blocking tool/environment gap is reported) rather than masked or skipped with `--no-verify`.

EditorConfig rules, hook-runner comparisons, and partial-staging trade-offs are detailed in
[references/editorconfig-and-hooks.md](references/editorconfig-and-hooks.md).

## CI Quality Gates and Security

Local hooks can be skipped or misconfigured,
so CI is the authoritative gate protecting the default branch with 1-to-1 parity against local verification.
CI runs the same pinned tools and check-only flags as local checks,
with zero silent waivers (`|| true`, `continue-on-error: true`, or `allow_failure: true` are forbidden).

Three CI execution modes cover common repository setups:

- **Mode A (default — local-parity CLI):**
  CI runs check-only commands directly using pinned toolchains;
  best for typecheckers, compiler linters, and direct local-to-CI parity.
- **Mode B (`pre-commit` / `prek` hybrid):**
  CI runs `pre-commit run --all-files --show-diff-on-failure` (or `prek`) for lightweight hooks
  alongside a separate typecheck or compiler job.
- **Mode C (GitHub-only official config-reading actions):**
  CI uses official actions that read the repository's config files,
  pinned to immutable `<COMMIT_SHA>` digests and version-aligned with local lockfiles.

Platform-specific security and required-gate rules:

- **GitHub Actions:**
  set top-level `permissions: {}`, per-job `permissions: { contents: read }`,
  `actions/checkout` with `persist-credentials: false`,
  and immutable `<COMMIT_SHA>` pins on every action.
  Trigger on `pull_request` and default-branch `push` (never `pull_request_target`).
  Aggregate upstream jobs behind a required `quality-gate` summary job (`if: always()` with `needs: [...]`),
  and never put `paths:` or `paths-ignore:` filters on a workflow whose `quality-gate` is required by branch protection.
- **GitLab CI:**
  use `workflow: rules:` to prevent duplicate branch and merge-request pipelines,
  modular `include:` files for composition,
  runner images pinned via `@sha256:<IMAGE_DIGEST>`,
  `allow_failure: false` on every quality job,
  and a `quality-gate` summary job verifying marker artifacts from all upstream quality jobs.

Full CI mode comparisons and pipeline hardening rules live in
[references/ci-pipelines.md](references/ci-pipelines.md).

## Repository Integration, Authority, and Maintenance

- **Pinned tooling and credential-free configs:**
  record formatter, linter, and typechecker versions in the ecosystem lockfile or tool manifest
  (`pyproject.toml`/`uv.lock`, `package.json`/`pnpm-lock.yaml`, `.config/dotnet-tools.json`,
  `rust-toolchain.toml`, or container image digests) so local diagnostics match CI.
  Provide one setup step (or dev-container feature) that installs `ec` and registers the single hook runner
  (`lefthook install`, `pre-commit install` / `prek install`, `husky`, or `dotnet husky install`).
  Keep hook configs, `.editorconfig`, and CI workflows free of tokens, private registry credentials, and internal hostnames.
- **Neutral `AGENTS.md` integration slots:**
  list the fast check command (formatting + lint) and full check command (including typecheck/compiler analysis) pointing to the task runner (`justfile`, `Makefile`, or `package.json`),
  stating that style rules live in tool configs rather than prose.
  Where `.git-blame-ignore-revs` or a legacy ratchet exclusion list exists,
  record its path, how to configure `blame.ignoreRevsFile` locally, and which directories remain under ratchet cleanup.
- **Authority boundaries:**
  agents may run formatters, linters, and typecheckers locally,
  fix mechanical violations within task scope,
  and propose targeted inline suppressions carrying a specific rule code and one-line reason when refactoring cannot cleanly satisfy the rule (flagged in handoff).
  Human maintainers decide strictness tier (`baseline` vs. `strict`) and module promotions,
  repo-wide legacy reformat commits (`.git-blame-ignore-revs`) or ratchet pace,
  any exception that relaxes, disables, or suppresses a required check or approves an emergency `--no-verify`,
  and any change to CI permissions, triggers, or required `quality-gate` branch protection checks.
- **Keep-in-sync contracts and periodic hygiene:**
  keep `.editorconfig` aligned with language formatter configs,
  local lockfiles aligned with CI tool versions and `<COMMIT_SHA>` / `<IMAGE_DIGEST>` pins,
  `.git-blame-ignore-revs` aligned with legacy reformat SHAs,
  `AGENTS.md` quality slots aligned with task-runner and CI Mode A commands,
  and companion language entries aligned with the chosen `baseline` / `strict` tier.
  Periodically audit inline suppressions (`# noqa`, `@ts-expect-error`, `//nolint`, `#[expect]`/`#[allow]`, `#pragma warning disable`, `// NOLINT`, `# shellcheck disable`) to delete stale waivers,
  burn down legacy ratchet exclusions,
  and test tool upgrades in a dedicated change so new lint rules do not break unrelated pull requests.
- **Decisions to settle before scaffolding:**
  strictness tier (`baseline` vs. `strict`),
  adoption path (greenfield, `.git-blame-ignore-revs` bulk reformat, or changed-files ratchet),
  single Git hook runner (`lefthook`, `pre-commit`/`prek`, `husky` + `lint-staged`, or `husky.net`),
  staged hook mode (check-only for `git add -p` vs. auto-fix with `stage_fixed: true`),
  CI host and execution mode (GitHub Actions, GitLab CI, or both; Mode A, B, or C),
  and which companion language/config entries compose with this core.

## Reference Templates

Copy and adapt only the templates matching the repository's chosen hook runner and CI host,
replacing placeholders (`<COMMIT_SHA>`, `<IMAGE_DIGEST>`, `<REV>`, `<REGISTRY>`, `<IMAGE>`) with verified values before committing:

| Reference asset | Target path in repository | Role |
| --- | --- | --- |
| [assets/editorconfig](assets/editorconfig) | `.editorconfig` | Root EditorConfig baseline for editors and `editorconfig-checker` |
| [assets/lefthook.yml](assets/lefthook.yml) | `lefthook.yml` | Single-runner hook config when using `lefthook` |
| [assets/pre-commit-config.yaml](assets/pre-commit-config.yaml) | `.pre-commit-config.yaml` | Single-runner hook config when using `pre-commit` or `prek` |
| [assets/github-quality.yml](assets/github-quality.yml) | `.github/workflows/code-quality.yml` | Least-privilege GitHub Actions workflow with `quality-gate` |
| [assets/gitlab-quality.yml](assets/gitlab-quality.yml) | `.gitlab-ci.yml` or `.gitlab/ci/code-quality.yml` | Modular GitLab CI pipeline with digest pins and `quality-gate` |

When adopting a single legacy reformat commit,
also add `.git-blame-ignore-revs` at the repository root listing the reformat commit SHA.

## References

- EditorConfig specification and properties: <https://editorconfig.org/>
- `editorconfig-checker` (`ec`) cross-file `.editorconfig` validator: <https://github.com/editorconfig-checker/editorconfig-checker>
- `lefthook` fast polyglot Git hooks manager: <https://github.com/evilmartians/lefthook>
- `pre-commit` framework and standard hooks: <https://pre-commit.com/>
- `prek` Rust drop-in runner for `.pre-commit-config.yaml`: <https://github.com/j178/prek>
- GitHub Actions security hardening (`GITHUB_TOKEN` least privilege, pinning, fork safety): <https://docs.github.com/en/actions/reference/security/secure-use>
- GitLab CI `workflow: rules:` and modular `include:` documentation: <https://docs.gitlab.com/ci/yaml/workflow/>
- Companion `harness.hub` entries (combine as needed by stack):
  - `code-quality-python`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-python>
  - `code-quality-web`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-web>
  - `code-quality-go`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-go>
  - `code-quality-rust`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-rust>
  - `code-quality-cpp`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-cpp>
  - `code-quality-csharp`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-csharp>
  - `code-quality-markdown`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-markdown>
  - `code-quality-shell`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-shell>
  - `code-quality-config`: <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-config>
