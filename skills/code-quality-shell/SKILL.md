---
name: code-quality-shell
description: >-
  [Harness Markdown] Composable Shell and Bash code-quality harness covering
  Google Shell Style Guide defaults, strict POSIX sh fallback, shfmt
  formatting, shellcheck linting, bash -n syntax checks, LF line endings,
  hooks, and CI gates, leaving shell unit tests and branching open. Use when
  designing or auditing shell quality gates; not for writing routine shell
  scripts.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Shell and Bash Code Quality

This file defines only the **Shell and Bash quality layer** of an agent harness:
the formatting, static linting, syntax verification, script/function headers,
EditorConfig settings, Git hooks, and CI gates needed so shell scripts fail loudly
on real bugs instead of silently corrupting paths or CI steps.
It is a partial, composable reference—paired with `code-quality-core`
(at `https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core`)
and the project's general engineering harness—and is not loaded by agents on ordinary tasks.

Because hub designs compose, this design governs only shell script quality:

- **Governed here:** shell dialect choice (Google Shell Style Guide for Bash by default vs. strict POSIX `sh`),
  `shfmt` formatting, `shellcheck` static analysis, `bash -n` / `sh -n` syntax validation,
  explicit shebangs and script/function doc headers,
  `.editorconfig` LF line-ending protection,
  anti-suppression rules, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI gates.
- **Left to the project or companion designs:**
  general clean-code conventions and hook architecture (`code-quality-core`),
  unit/integration tests (`bats-core`), secret scanning, container sandboxing,
  branching and PR workflow, and general `AGENTS.md` line budgets.

These shell policy decisions stay with a human maintainer:

- choosing Bash (Google Shell Style Guide) vs. strict POSIX `sh`;
- choosing 2-space indentation (default) vs. 4-space or tab indentation;
- enforcing `baseline` (`-S warning`) vs. `strict` (`-S style -x` and optional `checkbashisms`);
- approving persistent global excludes in `.shellcheckrc` or relaxing CI shell gates.

## How to use this file

Weigh this design against the shells available in the target runtime
(for example Alpine `ash`, Debian `dash`, or standard GNU `bash`)
before creating configuration files.
Template filenames under [assets/](assets/shellcheckrc) omit leading dots to keep this entry portable;
state the exact target dot-names when placing them into a repository
(`.editorconfig`, `.shellcheckrc`, `.pre-commit-config.yaml`,
`.github/workflows/shell-quality.yml`, `.gitlab-ci.yml`).
Read **Context** first, settle **Open Questions** with the project owner,
and adapt the templates rather than copying files verbatim.
Nothing in this file authorises an action;
agent permissions follow the project's own authority rules.

## Context

Every rule below rests on these conditions;
revisit the design where a condition differs in your repository:

- **Shell scripts sit on critical repo boundaries.**
  Build helpers, `just` recipes, pre-commit scripts, and CI steps run with repository permissions,
  where an unquoted `$var` or missing `set -euo pipefail` turns a typo into silent data deletion.
- **Shell dialects diverge sharply.**
  Bash features (`[[ ]]`, arrays, `pipefail`) fail under POSIX `/bin/sh` (`dash`/`ash`),
  so the declared dialect in the shebang must match what `shellcheck`, `shfmt`, and `bash -n`/`sh -n` enforce.
- **Line endings break Linux execution directly.**
  A Windows `CRLF` (`\r\n`) byte after `#!/usr/bin/env bash` makes the Linux kernel search for `bash\r`,
  failing immediately with `No such file or directory`.
- **Orthogonal context (external to this design):**
  shell test suites, secret scanning, container execution sandboxing,
  and general `AGENTS.md` line budgets belong to the project's core harness.

## Invariants

1. **Mechanical formatting lives in `shfmt`, never in prose.**
   Never write indentation, `case` clause, or binary-operator wrapping rules in `AGENTS.md`;
   run `shfmt` and `.editorconfig` instead.
2. **Every script declares its interpreter and fail-fast mode.**
   Require an explicit shebang (`#!/usr/bin/env bash` or `#!/bin/sh`)
   and fail-fast options (`set -euo pipefail` for Bash; `set -eu` for POSIX `sh`) unless a sourced library explicitly inherits caller flags.
3. **LF line endings are mandatory (`end_of_line = lf`).**
   Never allow CRLF on shell files because CRLF corrupts Linux shebangs and heredocs.
4. **Syntax and static analysis run together.**
   Run `bash -n` (or `sh -n` for POSIX scripts), `shfmt -d`, and `shellcheck`
   so syntax errors, formatting drift, and quoting/subshell bugs all fail loudly.
5. **No bare suppressions or hook bypasses.**
   Every `# shellcheck disable=SCxxxx` directive must name exact `SCxxxx` codes
   and explain *why* in an inline or preceding comment (`# shellcheck disable=SC2086 # intentional word splitting for extra flags`);
   never add file-wide disables without justification or bypass hooks with `--no-verify`.
6. **Zero dead leftovers and local-to-CI parity.**
   Remove unused variables, unreachable branches, and commented-out command blocks;
   run the exact same check flags locally, in hooks, and in CI without `|| true`, `continue-on-error: true`, or `allow_failure: true`.

## Style

Default to the **Google Shell Style Guide** for Bash scripts;
switch to **strict POSIX `sh`** when targeting minimal containers (`alpine` `ash`, `debian` `dash`) or external portability.
See [references/styles-and-tools.md](references/styles-and-tools.md) for side-by-side rules, headers, and alternatives.

- **Dialect defaults:**
  - **Google Shell Style Guide (default):** `#!/usr/bin/env bash`, `set -euo pipefail`,
    2-space indent, `[[ ... ]]` over `[ ... ]`, `local` variables in functions,
    `lower_snake_case` for functions and locals, `UPPER_SNAKE_CASE` for constants/exported env vars,
    and `"${var}"` quoting.
  - **Strict POSIX `sh` alternative:** `#!/bin/sh`, `set -eu`, `[ ... ]`,
    no Bash arrays, `[[ ]]`, `local` (where non-portable—or note `dash` vs. strict POSIX), or `pipefail`.
- **Formatting (`shfmt`):**
  - Default check: `shfmt -i 2 -ci -bn -d .` (auto-fix: `shfmt -i 2 -ci -bn -w .`).
    `-i 2` enforces 2-space indent, `-ci` indents `case` patterns, `-bn` allows binary operators (`&&`, `||`) to start wrapped lines.
    Leave line wrapping unforced by default so long commands and URLs stay readable.
  - POSIX `sh` variant: add `-ln posix` (`shfmt -ln posix -i 2 -ci -bn -d`).
  - Team indentation options: swap `-i 2` for `-i 4` (4 spaces) or `-i 0` (tabs) if the repository standardizes on them, matching `.editorconfig`.
- **Linting (`shellcheck`) and syntax check (`bash -n` / `sh -n`):**
  - `baseline` tier: `shellcheck -f gcc -S warning` (compact `file:line:col: severity: message` format) plus `bash -n` (or `sh -n`).
  - `strict` tier: use `shellcheck -f gcc -S style` plus `checkbashisms` for every `#!/bin/sh` script.
    Only add `-x` to follow external sources in an isolated job with access limited to the checkout and tools.
    `source-path=SCRIPTDIR` helps resolve relative paths but does not restrict access.
  - Config template: [assets/shellcheckrc](assets/shellcheckrc) -> target `.shellcheckrc`.
- **Doc and comment style:**
  - Script header at top of executable scripts: purpose, usage synopsis, and required/optional environment variables.
  - Google-style function headers on non-trivial functions: `# Globals:`, `# Arguments:`, `# Outputs:`, `# Returns:`.
  - Inline comments explain *why* a non-obvious flag, subshell, or workaround is needed, never narrating *what* standard shell builtins do.
- **EditorConfig alignment:**
  [assets/editorconfig-shell](assets/editorconfig-shell) -> target `.editorconfig` sets
  `indent_style = space`, `indent_size = 2`, `charset = utf-8`, `end_of_line = lf`, `insert_final_newline = true`, `trim_trailing_whitespace = true`.
- **Legacy adoption:**
  Either format all tracked scripts once in a dedicated commit listed in `.git-blame-ignore-revs`,
  or ratchet `shfmt -d` and `shellcheck` onto changed files in PRs while burning down legacy `.shellcheckrc` exclusions per directory.

## File Structure

Paths below show where each template from `assets/` lands inside a target repository;
keep application files and general repository scaffolding under the project's harness:

```text
.editorconfig                      from assets/editorconfig-shell (*.sh, *.bash, shell scripts)
.shellcheckrc                      from assets/shellcheckrc (repo-wide ShellCheck defaults)
.pre-commit-config.yaml            hook integration from assets/pre-commit-shell.yaml (or lefthook.yml)
.github/workflows/shell-quality.yml  GitHub Actions workflow from assets/github-shell-quality.yml
.gitlab-ci.yml                     GitLab CI pipeline from assets/gitlab-shell-quality.yml
```

## Environment

Install the pinned shell quality tools in the development container and CI image;
omit `checkbashisms` unless strict POSIX `sh` portability is targeted:

- **`shfmt`** (official distribution via Go module or `mvdan/sh` GitHub releases — not npm), pinned by version/SHA-256 checksum or container package.
- **`shellcheck`** (official static binary from `koalaman/shellcheck`, or community PyPI wrapper `shellcheck-py`), pinned by version/SHA-256 checksum or container package.
- **Target shell interpreter (`bash` or POSIX `sh` / `dash`):** needed for `bash -n` / `sh -n` syntax checks;
  add Debian `devscripts` (`checkbashisms`) when enforcing POSIX `sh`.

## Knowledge

Include a short neutral pointer in the project's `AGENTS.md` (keeping general line budgets in the core harness):

- **Authoritative style and tool rules:**
  - Google Shell Style Guide (<https://google.github.io/styleguide/shellguide.html>) for Bash structure, naming, quoting, and function headers;
  - `shfmt` (`mvdan/sh`) (<https://github.com/mvdan/sh>) for parser and formatting flags;
  - `ShellCheck` (<https://github.com/koalaman/shellcheck>) for warning codes (`SCxxxx`) and `.shellcheckrc` directives;
  - Debian `checkbashisms` (<https://manpages.debian.org/unstable/devscripts/checkbashisms.1.en.html>) when enforcing strict POSIX `sh`.
- **Project-local rule:** state the chosen dialect (`bash` vs. POSIX `sh`), indentation (`-i 2` vs. `-i 4`/`-i 0`),
  and lint tier (`baseline` `-S warning` vs. `strict` `-S style -x`) in one line.

## Feedback

Run shell checks locally before committing so failures show compact `file:line` output:

1. **Auto-format:** `shfmt -i 2 -ci -bn -w .` (add `-ln posix` for POSIX-only repositories).
2. **Syntax check:** run `bash -n <script>` (or `sh -n <script>` for `#!/bin/sh` scripts) on every modified script, including extensionless executables under `bin/` or `scripts/`.
3. **Static lint and format check (compact output):**
   `shfmt -i 2 -ci -bn -d .` and `shellcheck -f gcc -S warning <files>` (`-S style -x` in `strict`).
   `-f gcc` emits single-line `file:line:col: severity: message [SCxxxx]` diagnostics suited to agent context windows.
4. **POSIX portability check (when targeting `#!/bin/sh`):**
   `checkbashisms <posix-scripts>`.

## Gates

Enforce shell checks at commit time and in CI, discovering both `*.sh` files and extensionless scripts carrying a shell shebang:

- **Git hooks (`pre-commit` / `prek` or `lefthook`):**
  Use [assets/pre-commit-shell.yaml](assets/pre-commit-shell.yaml) for `pre-commit` / `prek`
  (runs `shfmt` and `shellcheck`, detecting shell scripts by both `.sh` extension and shebang).
  In `lefthook`, run staged-file checks (`shfmt -i 2 -ci -bn -w {staged_files}` with `stage_fixed: true`,
  `shellcheck -f gcc -S warning {staged_files}`, and `bash -n` per staged file; note the `git add -p` partial-staging caveat in `code-quality-core`).
  Never bypass hooks with `--no-verify`.
- **Three CI execution modes (select one, Mode A default):**
  - **Mode A (default — local-parity CLI):** CI installs pinned `shfmt` and `shellcheck`, discovers all `*.sh`, `*.bash`, and shell-shebang files, and runs `bash -n`/`sh -n`, `shfmt -i 2 -ci -bn -d`, and `shellcheck -f gcc`.
  - **Mode B (`pre-commit` / `prek` all-files):** CI runs `pre-commit run --all-files --show-diff-on-failure` (paired with a fast syntax-check step if hooks do not run `bash -n`).
  - **Mode C (GitHub Actions note):** no first-party `ShellCheck` or `shfmt` GitHub Action is published upstream;
    prefer **Mode A** (downloading SHA-256 verified official `mvdan/sh` and `koalaman/shellcheck` binaries) or **Mode B** (`pre-commit`/`prek`).
- **GitHub Actions and GitLab CI hygiene:**
  Use [assets/github-shell-quality.yml](assets/github-shell-quality.yml) for GitHub Actions
  (`permissions: {}` at top level, job `contents: read`, `persist-credentials: false`, `pull_request` + default-branch `push`,
  never `pull_request_target`, no `|| true` or `continue-on-error: true`, `<COMMIT_SHA>` pinning,
  and a `quality-gate` summary job with `if: always()` on a workflow without `paths:` filters when branch protection requires it).
  Use [assets/gitlab-shell-quality.yml](assets/gitlab-shell-quality.yml) for GitLab CI
  (`workflow: rules:`, `<IMAGE_DIGEST>`, no `allow_failure: true`, and summary gate job).

## Authority

- **Agents** may run `shfmt -w`, fix `shellcheck` warnings and syntax errors,
  add Google-style script/function headers,
  and insert inline `# shellcheck disable=SCxxxx # reason` directives only when the code and rationale are specific.
- **Human maintainers** approve dialect changes (`bash` <-> POSIX `sh`), global `.shellcheckrc` exclusions,
  CI gate changes, `--no-verify` exceptions, and bulk reformatting commits (`.git-blame-ignore-revs`).

## Entropy

- **Keep in sync:**
  - `shfmt -i <n>` flags in hooks and CI <-> `indent_size` / `indent_style` in `.editorconfig`;
  - `.shellcheckrc` (`shell=`, `external-sources=`, `severity=`) <-> CI `shellcheck` flags;
  - script shebangs (`#!/usr/bin/env bash` vs. `#!/bin/sh`) <-> syntax check (`bash -n` vs. `sh -n` + `checkbashisms`);
  - bulk reformat commits <-> `.git-blame-ignore-revs`.
- **Periodic hygiene:**
  audit inline `# shellcheck disable=` directives and `.shellcheckrc` `exclude=` entries during maintenance cycles
  to remove obsolete waivers.

## Open Questions

Settle these before writing files into a repository:

- **Dialect:** standardize on Bash (Google Shell Style Guide, recommended for repo tooling) or strict POSIX `sh` (`#!/bin/sh` + `checkbashisms`)?
- **Indentation:** keep 2 spaces (`-i 2`, Google default), or choose 4 spaces (`-i 4`) or tabs (`-i 0`)?
- **Tier & legacy rollout:** start at `baseline` (`-S warning`) or `strict` (`-S style -x`), and choose bulk reformat + `.git-blame-ignore-revs` vs. changed-files ratchet?
- **Hook runner & CI mode:** choose `pre-commit`/`prek` vs. `lefthook`, and CI Mode A (local-parity CLI), Mode B (`pre-commit --all-files`), or Mode C (SHA-pinned GitHub Actions)?

## References

- Google Shell Style Guide: Bash defaults, naming, quoting, `[[ ]]`, and function headers:
  <https://google.github.io/styleguide/shellguide.html>
- `mvdan/sh` (`shfmt`): shell parser, formatter, and POSIX/Bash dialect flags:
  <https://github.com/mvdan/sh>
- `koalaman/shellcheck`: static analysis tool for shell scripts and `.shellcheckrc` options:
  <https://github.com/koalaman/shellcheck>
- `shellcheck-py`: community third-party PyPI pre-commit wrapper providing ShellCheck binaries
  (first-party Docker hook alternative: <https://github.com/koalaman/shellcheck-precommit>):
  <https://github.com/shellcheck-py/shellcheck-py>
- `pre-commit-shfmt`: community third-party pre-commit wrapper for `mvdan/sh` `shfmt`:
  <https://github.com/scop/pre-commit-shfmt>
- Debian `checkbashisms`: POSIX `sh` portability checker (`devscripts`):
  <https://manpages.debian.org/unstable/devscripts/checkbashisms.1.en.html>
- `code-quality-core`: shared clean-code, EditorConfig, Git hook, and CI pipeline patterns:
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
