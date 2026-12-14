---
name: code-quality-core
description: >-
  [HARNESS.md] A composable, single-topic agent harness design for the static
  code-quality layer of a software repository. Covers tool-enforced formatting,
  linting, typechecking and compiler checks, public doc-comments and why-only
  inline comments, agent clean-code discipline, anti-suppression and
  anti-bypass rules, EditorConfig, single-runner Git hooks, and least-privilege
  GitHub Actions and GitLab CI quality gates. Leaves unit/integration/e2e tests,
  secret scanning, deployment, container sandboxing, branching/PR workflows,
  and general AGENTS.md line budgets to the project or companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Code Quality Core

This file designs only the **static code-quality layer** of an agent harness:
the shared rules, local Git hooks, EditorConfig baseline, and CI quality gates
that keep formatting, linting, static typing, and code comments deterministic
across languages without burning agent context or turning CI into theatre.
It is a **partial, composable** reference—read by a person or handed to an agent by URL or path
when setting up or tightening a repository's code-quality harness—and
is not loaded on ordinary coding tasks.

Static code quality is easy for coding agents to game when rules are written as prose
or enforced only in slow, noisy pipelines.
An agent given prose formatting rules drifts across files;
an agent facing verbose compiler banners or a 60-second `pre-commit` hook
misses the root error or reaches for `# noqa`, `@ts-ignore`, or `git commit --no-verify`.
Separating the cross-language enforcement mechanics here lets any project pair this design
with the language and config entries it uses.

Because hub designs compose,
this entry enforces only the **minimum viable constraints** for static code quality
and leaves orthogonal layers to the project's general harness or companion entries:

- **Governed here:** keeping mechanical formatting and style out of `AGENTS.md` prose and inside tools,
  idiomatic public API documentation comments and why-only inline comments,
  strict type boundaries and zero dead code or commented-out blocks,
  cross-language anti-suppression and anti-bypass rules,
  compact machine-readable CLI output,
  `baseline` vs. `strict` rule tiers,
  greenfield vs. legacy adoption (`.git-blame-ignore-revs` or changed-files ratchets),
  EditorConfig governance with `editorconfig-checker`,
  single-runner Git hooks (`pre-commit` vs. `pre-push`),
  and least-privilege GitHub Actions and GitLab CI quality gates.
- **Left to the project or companion entries:**
  language-specific formatters, linters, typecheckers, and compiler flags
  (supplied by companion entries such as `code-quality-python`, `code-quality-web`,
  `code-quality-go`, `code-quality-rust`, `code-quality-cpp`, `code-quality-csharp`,
  `code-quality-markdown`, `code-quality-shell`, and `code-quality-config`),
  plus unit/integration/end-to-end tests, secret scanning, deployment and release,
  container sandboxing, branching and pull-request workflows,
  and general `AGENTS.md` line budgets (left as neutral integration slots).

These code-quality decisions always stay with a human maintainer:

- choosing the repository's strictness tier (`baseline` vs. `strict`) and when to promote modules;
- approving a legacy repo-wide reformat commit (recorded in `.git-blame-ignore-revs`)
  or setting the pace of a changed-files ratchet;
- approving any exception that relaxes, disables, or suppresses a required linter, typecheck, or hook rule;
- adding, renaming, or changing required CI status checks on protected branches.

## How to use this file

Weigh this design against the repository at hand rather than copying commands or paths literally.
Read **Context** first, settle **Open Questions** with the project owner,
and pair this core with the companion language or config entries matching your stack
plus your project's general harness for testing, secret scanning, branching, and `AGENTS.md` structure.
The bundled files under `assets/` are starting templates to copy and adapt to exact repository paths
(such as `.editorconfig`, `lefthook.yml`, `.pre-commit-config.yaml`,
`.github/workflows/code-quality.yml`, and `.gitlab-ci.yml`),
replacing placeholders such as `<COMMIT_SHA>`, `<IMAGE_DIGEST>`, `<REV>`, `<REGISTRY>`, and `<IMAGE>`
with verified versions before committing.
Nothing in this file authorises an action on its own:
what an agent may run or modify is settled between that agent and the project owner.

## Context

These conditions shape every rule below;
verify each condition against the repository before adopting a template:

- **Agent failure modes around checks:**
  language models imitate surrounding noise, narrate obvious lines in comments,
  and optimize for making the immediate check pass.
  Unless deterministic tools block bare suppressions (`# noqa`, `@ts-ignore`, `//nolint`),
  commented-out code, and `--no-verify` habits,
  agents trade long-term maintainability for short-term green exits.
- **Greenfield vs. legacy codebase:**
  a greenfield repository can enforce `baseline` (or `strict`) across every file from commit one.
  A legacy repository with thousands of pre-existing violations cannot adopt strict checks overnight
  without encouraging widespread bypasses;
  it chooses either one dedicated reformat commit registered in `.git-blame-ignore-revs`
  or a changed-files ratchet that enforces full rules on touched files while burning down exclusions.
- **Single-language vs. polyglot repository:**
  tool and hook runner choices depend on which runtimes contributors already have.
  A pure Node.js repository already has `pnpm` or `npm`;
  a polyglot Go, Rust, Python, and shell repository avoids forcing every contributor to install Node.js
  just to run Git hooks.
- **Hosting and CI platform:**
  GitHub Actions and GitLab CI enforce different security primitives, trigger models,
  and required-gate mechanics.
  Only scaffold the templates matching the platform(s) the repository actually uses.
- **Orthogonal context (external to this design):**
  test frameworks, secret scanners, deployment targets, container sandboxing,
  branch protection policies, and overall `AGENTS.md` line budgets belong to the project's general harness.

## Invariants

1. **Mechanical rules live in tool configs, never in `AGENTS.md` prose.**
   Indentation, line wrapping, quote style, trailing commas, and import order are enforced by deterministic formatters and linters.
   **Reason and premise:** agents read prose probabilistically and burn context tokens on rules that an Abstract Syntax Tree (AST) tool applies deterministically in milliseconds.
   Enforced by keeping `AGENTS.md` limited to task-runner command pointers and leaving formatting to tool checks.
2. **One source of truth per concern and one Git hook runner per repository.**
   `.editorconfig` aligns with formatter configs, and `.git/hooks/` is managed by a single hook tool.
   **Reason and premise:** competing formatters fight over whitespace diffs, and two hook managers overwrite each other's Git hooks or run duplicate work.
   Enforced by review, `editorconfig-checker`, and single-runner config checks.
3. **Public boundaries carry idiomatic doc-comments and strict types; inline comments explain *why* only; dead code is deleted.**
   Exported symbols and untrusted input boundaries use strict static types and native doc-comments,
   while inline comments record non-obvious invariants rather than narrating *what* code does.
   **Reason and premise:** Git history keeps deleted code, whereas dead blocks, untyped casts, and what-comments obscure bugs and mislead agents.
   Enforced by typecheckers, unused-symbol lints, and code review.
4. **Suppressions and hook bypasses are forbidden unless scoped to a specific rule code with a one-line reason.**
   Bare `# noqa`, `# type: ignore`, `@ts-ignore`, `//nolint`, `#[allow]`, `#pragma warning disable`, `# shellcheck disable`, and `--no-verify` are rejected.
   **Reason and premise:** silent suppressions convert compiler and linter guarantees into hidden technical debt.
   Enforced by linter self-checks (such as `nolintlint`, `@typescript-eslint/ban-ts-comment`, Rust `#[expect]`, and grep/CI checks) and review.
5. **Local checks and CI run with 1-to-1 parity and cannot be silently masked.**
   CI runs the same pinned tools and check-only flags as local verification,
   under least-privilege permissions and with no `|| true`, `continue-on-error: true`, or `allow_failure: true`.
   **Reason and premise:** local hooks can be skipped or misconfigured, so CI is the authoritative gate protecting the default branch.
   Enforced by workflow configuration review and required summary gate jobs (`quality-gate`).

## Style

Apply these cross-language conventions alongside the active companion language entries:

- **Clean-code and comment discipline:**
  keep mechanical rules in tool configs, document public APIs idiomatically,
  restrict inline comments to *why*, enforce strict types at module and I/O boundaries,
  eliminate dead code, use compact `file:line: rule: message` CLI flags,
  and separate `baseline` from `strict` tiers
  ([references/agent-clean-code.md](references/agent-clean-code.md)).
- **EditorConfig and single hook runner:**
  maintain a single root `.editorconfig` verified by `editorconfig-checker` (`ec`),
  pick one hook runner matched to the ecosystem (`lefthook` for polyglot/Web/Go/Rust/C++,
  `pre-commit` or `prek` for Python/declarative configs, `husky` / `simple-git-hooks` + `lint-staged`
  as Node-native alternatives, or `husky.net` for .NET),
  keep `pre-commit` within a 5–10 second staged-only budget,
  and weigh check-only vs. `stage_fixed: true` against the `git add -p` partial-staging pitfall
  ([references/editorconfig-and-hooks.md](references/editorconfig-and-hooks.md)).
- **Three CI execution modes:**
  default to **Mode A** (local-parity check-only commands using pinned toolchains) for typecheckers and compiler linters;
  optionally combine with **Mode B** (`pre-commit` or `prek run --all-files --show-diff-on-failure`) for lightweight hooks alongside a separate typecheck job;
  or use **Mode C** (GitHub-only official config-reading actions pinned to immutable `<COMMIT_SHA>` and version-aligned with local lockfiles)
  ([references/ci-pipelines.md](references/ci-pipelines.md)).

## File Structure

Paths below show where the templates under `assets/` belong inside a target repository.
Keep neutral slots for the project's general `AGENTS.md`, test suite, secret scanner, and deployment workflows,
and omit templates for CI platforms or hook runners you do not use:

```text
.editorconfig                        <- from assets/editorconfig (root baseline for editors and ec)
lefthook.yml                         <- from assets/lefthook.yml (when using lefthook)
.pre-commit-config.yaml              <- from assets/pre-commit-config.yaml (when using pre-commit or prek)
.git-blame-ignore-revs               <- optional SHA list for legacy single-commit reformat
.github/workflows/code-quality.yml   <- from assets/github-quality.yml (when hosting on GitHub)
.gitlab-ci.yml                       <- or .gitlab/ci/code-quality.yml via include:, from assets/gitlab-quality.yml
```

Reference templates in this entry:

- [assets/editorconfig](assets/editorconfig) -> target `.editorconfig`
- [assets/lefthook.yml](assets/lefthook.yml) -> target `lefthook.yml`
- [assets/pre-commit-config.yaml](assets/pre-commit-config.yaml) -> target `.pre-commit-config.yaml`
- [assets/github-quality.yml](assets/github-quality.yml) -> target `.github/workflows/code-quality.yml`
- [assets/gitlab-quality.yml](assets/gitlab-quality.yml) -> target `.gitlab-ci.yml` or `.gitlab/ci/code-quality.yml`

## Environment

Keep base containers, OS packages, and secret scanning in the project's general **Environment** layer.
Add these deterministic tooling constraints:

- **Pin tool versions across local and CI environments:**
  record formatter, linter, and typechecker versions in the ecosystem lockfile or tool manifest
  (such as `pyproject.toml`/`uv.lock`, `package.json`/`pnpm-lock.yaml`, `.config/dotnet-tools.json`,
  `rust-toolchain.toml`, or container image digests)
  so an agent running checks locally sees the exact same diagnostics as CI.
- **Install the chosen hook runner and `editorconfig-checker` during dev setup:**
  provide one setup command (or dev-container feature) that installs `ec` and registers the single hook runner
  (`lefthook install`, `pre-commit install` / `prek install`, `husky`, or `dotnet husky install`),
  so contributors and agents run identical pre-commit and pre-push checks without extra manual steps.
- **Keep quality configs credential-free:**
  never embed tokens, private registry credentials, or internal hostnames inside hook configs,
  `.editorconfig`, or CI workflow definitions.

## Knowledge

Leave general `AGENTS.md` line budgets and repository knowledge routing to the project's harness.
Provide these **neutral integration slots** for static code quality:

- **Quality command slot in `AGENTS.md`:**
  list the repository's fast check command (formatting + lint) and full check command (including typecheck/compiler analysis),
  pointing to the task runner (for example `justfile`, `Makefile`, or `package.json` scripts)
  and stating that style rules live in tool configs rather than prose.
- **Suppression and legacy-adoption pointer:**
  if the repository keeps `.git-blame-ignore-revs` or a legacy ratchet exclusion list,
  document the file path and tell agents how to configure `blame.ignoreRevsFile` locally
  and which directories remain under ratchet cleanup.
- **On-demand design references (when revising the quality harness itself):**
  - [references/agent-clean-code.md](references/agent-clean-code.md): when defining doc/inline comment policy, suppression exceptions, CLI output flags, strictness tiers, or legacy adoption;
  - [references/editorconfig-and-hooks.md](references/editorconfig-and-hooks.md): when updating `.editorconfig`, choosing a hook runner, or adjusting `pre-commit` vs. `pre-push` hook budgets;
  - [references/ci-pipelines.md](references/ci-pipelines.md): when designing or modifying GitHub Actions or GitLab CI quality gates.

## Feedback

Structure local verification in two speeds so fast feedback never encourages bypasses:

1. **Staged `pre-commit` loop (target <= 5–10 seconds):**
   run `editorconfig-checker` and staged-only formatters/linters with compact output flags.
   Default to check-only mode when contributors use `git add -p` partial staging;
   use auto-fix + `stage_fixed: true` only when whole-file staging is the norm or unstaged hunks are safely stashed.
2. **Full-tree `pre-push` / local task-runner loop (matches CI Mode A):**
   run full-repository formatting check, linter, and typechecker/compiler checks
   using quiet/concise flags (`file:line: rule: message`) so agents can act on every diagnostic without truncation.

If a check fails locally, fix the root cause (or report a blocking tool/environment gap);
never pass `--no-verify` or mask exit codes to force a commit or push.

## Gates

Enforce deterministic quality gates locally and in CI with zero silent waivers:

- **Git hook gate:**
  one runner enforces `.editorconfig`, whitespace/line-ending hygiene, and fast staged checks on commit,
  and full-tree typechecking/linting on push.
- **GitHub Actions gate (`quality-gate`):**
  uses top-level `permissions: {}`, per-job `permissions: { contents: read }`, `actions/checkout` with `persist-credentials: false`,
  immutable `<COMMIT_SHA>` pins on every action, and triggers on `pull_request` plus default-branch `push` (never `pull_request_target`).
  A required `quality-gate` job runs with `if: always()` and `needs: [...]` to verify all upstream jobs succeeded,
  and the workflow **never** uses `paths:` or `paths-ignore:` filters when `quality-gate` is required by branch protection.
- **GitLab CI gate (`quality-gate`):**
  uses `workflow: rules:` to prevent duplicate branch and merge-request pipelines,
  modular `include:` files for composition,
  runner images pinned via `@sha256:<IMAGE_DIGEST>`,
  `allow_failure: false` on every quality job,
  and a `quality-gate` summary job verifying marker artifacts from all upstream quality jobs.
- **Anti-suppression and anti-masking gate:**
  reject bare suppressions without rule codes and reasons,
  and forbid `|| true`, `continue-on-error: true`, or `allow_failure: true` on any quality command or job.

## Authority

General branching, commit conventions, and pull-request workflows belong to the project's general **Authority** layer.
Within the static code-quality layer:

- **Agents may:**
  run formatters, linters, and typecheckers locally;
  fix mechanical violations within task scope;
  propose a targeted inline suppression carrying a specific rule code and one-line reason
  when refactoring cannot cleanly satisfy the rule (highlighting it in the handoff).
- **Human maintainers decide:**
  promoting rules from `baseline` to `strict`;
  authorizing a repo-wide legacy reformat commit and updating `.git-blame-ignore-revs`;
  disabling a check, adding a file-level exclusion, or approving an emergency `--no-verify` bypass;
  modifying CI permissions, trigger rules, or required `quality-gate` branch protection checks.

## Entropy

- **Keep-in-sync contracts:**
  - `.editorconfig` indent/line-ending settings <-> language formatter configurations;
  - local lockfile / tool manifest versions <-> CI workflow tool versions and `<COMMIT_SHA>` / `<IMAGE_DIGEST>` pins;
  - `.git-blame-ignore-revs` <-> dedicated legacy reformat commit SHAs;
  - `AGENTS.md` quality command slot <-> task runner (`justfile` / `Makefile` / `package.json`) and CI Mode A commands;
  - companion language entry rules <-> shared `baseline` / `strict` expectations.
- **Periodic hygiene:**
  audit inline suppressions (`# noqa`, `@ts-expect-error`, `//nolint`, `#[expect]`/`#[allow]`, `#pragma warning disable`, `// NOLINT`, `# shellcheck disable`)
  to remove stale waivers when upstream tools or surrounding code change;
  review legacy ratchet exclusion lists to burn down remaining directories;
  and test tool upgrades in a dedicated change so new lint rules do not break unrelated pull requests.

## Open Questions

Settle these choices with the project owner before scaffolding files:

- **Strictness tier:** start at `baseline` (formatting, bugs, strict boundary types) or `strict` (stricter narrowing, complexity, mandatory public doc-comments)?
- **Adoption path:** greenfield enforcement from commit one, a single bulk reformat commit in `.git-blame-ignore-revs`, or a changed-files ratchet?
- **Single Git hook runner:** `lefthook`, `pre-commit` / `prek`, `husky` + `lint-staged`, or `husky.net`?
- **Staged hook behaviour:** check-only (safe for `git add -p`) or auto-fix with `stage_fixed: true` (for whole-file staging)?
- **CI platform and execution mode:** GitHub Actions, GitLab CI, or both—using Mode A everywhere, Mode B (`pre-commit` / `prek` + separate typecheck), or Mode C (SHA-pinned official config-reading GitHub Actions)?
- **Companion language and config entries:** which language/config entries (`code-quality-python`, `code-quality-web`, `code-quality-go`, `code-quality-rust`, `code-quality-cpp`, `code-quality-csharp`, `code-quality-markdown`, `code-quality-shell`, `code-quality-config`) compose with this core?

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
