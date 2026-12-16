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

This design defines only the **Shell and Bash static quality layer** of an engineering harness:
formatting, static linting, syntax verification, script and function headers,
EditorConfig settings, Git hooks, and CI gates so shell scripts fail loudly on real bugs
instead of silently corrupting paths or CI steps.
It is a partial, composable reference meant to pair with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and a repository's general harness.

- **Governed here:** shell dialect choice (Google Shell Style Guide for Bash by default vs. strict POSIX `sh`),
  `shfmt` formatting, `shellcheck` static analysis, `bash -n` / `sh -n` syntax validation,
  explicit shebangs and script/function headers, `.editorconfig` LF line-ending protection,
  suppression discipline, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI gates.
- **Deliberately omitted:** general clean-code conventions and hook architecture (`code-quality-core`),
  shell unit/integration tests (`bats-core`), secret scanning, container sandboxing,
  branching and pull-request workflow, and general `AGENTS.md` line budgets.

## Dialect, Safety Defaults, and Line-Ending Protection

Shell scripts frequently sit on privileged repository boundaries (build helpers, `just` recipes, hooks, CI steps)
where an unquoted `$var` or missing fail-fast flag turns a typo into silent data deletion.
Side-by-side dialect rules, header templates, and tool comparisons live in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **Match dialect to the target runtime.**
  Bash features (`[[ ]]`, arrays, `pipefail`) fail under POSIX `/bin/sh` (`dash`, Alpine `ash`),
  so the interpreter declared in the shebang must match what `shellcheck`, `shfmt`, and `bash -n`/`sh -n` check:
  - **Google Shell Style Guide for Bash (default):** `#!/usr/bin/env bash`, `set -euo pipefail`,
    2-space indent, `[[ ... ]]` over `[ ... ]`, `local` variables in functions,
    `lower_snake_case` for functions and locals, `UPPER_SNAKE_CASE` for constants and exported env vars,
    and `"${var}"` quoting.
  - **Strict POSIX `sh` alternative (minimal containers or external portability):**
    `#!/bin/sh`, `set -eu`, `[ ... ]`, avoiding Bash arrays, `[[ ]]`, `pipefail`,
    and non-portable `local` usage (noting `dash` vs. strict POSIX).
  - Every executable script declares an explicit shebang and fail-fast options;
    sourced libraries are the only exception when they intentionally inherit caller flags.
- **Mandatory LF line endings (`end_of_line = lf`).**
  A Windows `CRLF` (`\r\n`) byte after `#!/usr/bin/env bash` causes the Linux kernel to search for `bash\r`
  and fail immediately with `No such file or directory`, and breaks heredocs.
  Enforce LF via `.editorconfig` ([assets/editorconfig-shell](assets/editorconfig-shell):
  `indent_style = space`, `indent_size = 2`, `charset = utf-8`,
  `end_of_line = lf`, `insert_final_newline = true`, `trim_trailing_whitespace = true`).
- **Headers, comments, and dead code.**
  - Include a top-of-file header on executable scripts stating purpose, usage synopsis,
    and required or optional environment variables.
  - Use Google-style headers on non-trivial functions (`# Globals:`, `# Arguments:`, `# Outputs:`, `# Returns:`).
  - Keep inline comments strictly for *why* a non-obvious flag, subshell, or workaround exists;
    delete unused variables, unreachable branches, and commented-out command blocks.

## Formatting, Static Analysis, and Syntax Verification

Never write indentation, `case`-clause, or binary-operator wrapping rules in `AGENTS.md`;
let `shfmt` and `.editorconfig` enforce formatting deterministically,
and put only a one-line pointer to the chosen dialect, indentation, lint tier, and authoritative docs in `AGENTS.md`.

- **Formatting (`shfmt`):**
  - Default check: `shfmt -i 2 -ci -bn -d .` (auto-fix: `shfmt -i 2 -ci -bn -w .`).
    `-i 2` sets 2-space indent, `-ci` indents `case` patterns,
    and `-bn` allows binary operators (`&&`, `||`) to start wrapped lines.
    Leave line wrapping unforced by default so long commands and URLs stay readable.
  - POSIX `sh` variant: add `-ln posix` (`shfmt -ln posix -i 2 -ci -bn -d`).
  - Indentation options: swap `-i 2` for `-i 4` (4 spaces) or `-i 0` (tabs) if the repository standardizes on them,
    keeping `.editorconfig` aligned.
- **Static linting (`shellcheck`) and syntax check (`bash -n` / `sh -n`):**
  Run syntax validation alongside `shfmt` and `shellcheck` so parse errors, formatting drift,
  and quoting/subshell bugs all fail loudly across both `*.sh` files and extensionless scripts carrying a shell shebang.
  Configure repo-wide defaults in `.shellcheckrc` ([assets/shellcheckrc](assets/shellcheckrc)).
  - **`baseline` (default):** `shellcheck -f gcc -S warning` plus `bash -n` (or `sh -n`).
  - **`strict`:** `shellcheck -f gcc -S style` plus `checkbashisms` for every `#!/bin/sh` script.
    Add `-x` to follow external sources only in an isolated job whose access is limited to the checkout and tools;
    `source-path=SCRIPTDIR` helps resolve relative paths but does not restrict file access.
- **Suppression discipline:**
  every `# shellcheck disable=SCxxxx` directive must name exact `SCxxxx` codes
  and explain *why* in an inline or preceding comment
  (`# shellcheck disable=SC2086 # intentional word splitting for extra flags`).
  File-wide disables without justification and `git commit --no-verify` bypasses are forbidden.
- **Tool distribution and pinning:**
  install pinned tools in the dev container and CI image, omitting `checkbashisms` unless strict POSIX `sh` is targeted:
  - `shfmt`: official distribution via Go module or `mvdan/sh` GitHub releases (not npm),
    pinned by version/SHA-256 checksum or container package.
  - `shellcheck`: official static binary from `koalaman/shellcheck` (or community PyPI wrapper `shellcheck-py`),
    pinned by version/SHA-256 checksum or container package.
  - Target shell interpreter (`bash` or POSIX `sh`/`dash`) for `-n` checks,
    plus Debian `devscripts` (`checkbashisms`) when enforcing POSIX `sh`.
- **Legacy adoption:**
  either format all tracked scripts once in a dedicated commit recorded in `.git-blame-ignore-revs`,
  or ratchet `shfmt -d` and `shellcheck` onto changed files in PRs while burning down per-directory `.shellcheckrc` exclusions.

## Feedback Loop, Hooks, and CI Gates

**Local verification order (compact diagnostics):**

1. **Auto-format:** `shfmt -i 2 -ci -bn -w .` (add `-ln posix` for POSIX-only repos).
2. **Syntax check:** `bash -n <script>` (or `sh -n <script>` for `#!/bin/sh`) on every modified script,
   including extensionless executables under `bin/` or `scripts/`.
3. **Static lint and format check:** `shfmt -i 2 -ci -bn -d .` and `shellcheck -f gcc -S warning <files>`
   (`-S style -x` in `strict`).
   `-f gcc` emits single-line `file:line:col: severity: message [SCxxxx]` diagnostics suited to agent context windows.
4. **POSIX portability check (when targeting `#!/bin/sh`):** `checkbashisms <posix-scripts>`.

**Git hooks:**
use [assets/pre-commit-shell.yaml](assets/pre-commit-shell.yaml) for `pre-commit` or `prek`
(runs `shfmt` and `shellcheck`, detecting shell scripts by both `.sh` extension and shebang).
In `lefthook`, run staged-file checks (`shfmt -i 2 -ci -bn -w {staged_files}` with `stage_fixed: true`,
`shellcheck -f gcc -S warning {staged_files}`, and `bash -n` per staged file,
noting the `git add -p` partial-staging caveat in `code-quality-core`).

**CI execution modes (select one; Mode A is the default):**

- **Mode A (default — local-parity CLI):** CI installs pinned `shfmt` and `shellcheck`,
  discovers all `*.sh`, `*.bash`, and shell-shebang files,
  and runs `bash -n`/`sh -n`, `shfmt -i 2 -ci -bn -d`, and `shellcheck -f gcc`.
- **Mode B (`pre-commit` / `prek` all-files):** CI runs `pre-commit run --all-files --show-diff-on-failure`
  (paired with a fast syntax-check step if hooks do not run `bash -n`).
- **Mode C (GitHub Actions note):** no first-party `ShellCheck` or `shfmt` GitHub Action is published upstream;
  prefer **Mode A** (downloading SHA-256 verified official `mvdan/sh` and `koalaman/shellcheck` binaries)
  or **Mode B** (`pre-commit`/`prek`).

**CI security and gate invariants:**
local, hook, and CI checks run identical flags without `|| true`, `continue-on-error: true`, or `allow_failure: true`.
The GitHub Actions template ([assets/github-shell-quality.yml](assets/github-shell-quality.yml))
sets top-level `permissions: {}`, job-level `contents: read`, `persist-credentials: false`,
triggers on `pull_request` and default-branch `push` (never `pull_request_target`),
pins actions by `<COMMIT_SHA>`,
and exposes a `quality-gate` summary job (`if: always()`) on a workflow without `paths:` filters when required by branch protection.
The GitLab CI template ([assets/gitlab-shell-quality.yml](assets/gitlab-shell-quality.yml))
uses `workflow: rules:`, digest-pinned images (`<IMAGE_DIGEST>`), no `allow_failure: true`, and a summary gate job.

## Governance, Maintenance, and Reference Assets

**Decision ownership:**
human maintainers decide the shell dialect (Bash vs. strict POSIX `sh`),
indentation (`-i 2` default vs. `-i 4` or `-i 0`),
lint tier (`baseline` `-S warning` vs. `strict` `-S style -x` + `checkbashisms`),
legacy rollout (`.git-blame-ignore-revs` vs. changed-files ratchet),
hook runner and CI mode, global `.shellcheckrc` exclusions, CI gate edits, and `--no-verify` exceptions.
Agents run `shfmt -w`, fix `shellcheck` warnings and syntax errors,
add Google-style script/function headers,
and add inline `# shellcheck disable=SCxxxx # reason` directives only with specific codes and rationale.

**Keep in sync and prune drift:**

- `shfmt -i <n>` flags in hooks and CI <-> `indent_size` / `indent_style` in `.editorconfig`.
- `.shellcheckrc` (`shell=`, `external-sources=`, `severity=`) <-> CI `shellcheck` flags.
- Script shebangs (`#!/usr/bin/env bash` vs. `#!/bin/sh`) <-> syntax checks (`bash -n` vs. `sh -n` + `checkbashisms`).
- Bulk reformat commits <-> `.git-blame-ignore-revs`.
- Audit inline `# shellcheck disable=` directives and `.shellcheckrc` `exclude=` entries during maintenance cycles
  to remove obsolete waivers.

**Reference-copy asset mapping:**
templates under `assets/` omit leading dots for portability;
adapt placeholders (`<COMMIT_SHA>`, `<IMAGE_DIGEST>`) and map only the files matching the repository's forge and hook runner:

| Reference asset | Target repository path |
| --- | --- |
| [assets/editorconfig-shell](assets/editorconfig-shell) | `.editorconfig` (`*.sh`, `*.bash`, shell scripts) |
| [assets/shellcheckrc](assets/shellcheckrc) | `.shellcheckrc` (repo-wide ShellCheck defaults) |
| [assets/pre-commit-shell.yaml](assets/pre-commit-shell.yaml) | `.pre-commit-config.yaml` (or adapt for `lefthook.yml`) |
| [assets/github-shell-quality.yml](assets/github-shell-quality.yml) | `.github/workflows/shell-quality.yml` |
| [assets/gitlab-shell-quality.yml](assets/gitlab-shell-quality.yml) | `.gitlab-ci.yml` (or modular include) |

## References

- Google Shell Style Guide (<https://google.github.io/styleguide/shellguide.html>):
  Bash defaults, naming, quoting, `[[ ]]`, and function headers.
- `mvdan/sh` (`shfmt`) (<https://github.com/mvdan/sh>):
  shell parser, formatter, and POSIX/Bash dialect flags.
- `koalaman/shellcheck` (<https://github.com/koalaman/shellcheck>):
  static analysis tool for shell scripts and `.shellcheckrc` options.
- `shellcheck-py` (<https://github.com/shellcheck-py/shellcheck-py>):
  community third-party PyPI pre-commit wrapper providing ShellCheck binaries
  (first-party Docker hook alternative: <https://github.com/koalaman/shellcheck-precommit>).
- `pre-commit-shfmt` (<https://github.com/scop/pre-commit-shfmt>):
  community third-party pre-commit wrapper for `mvdan/sh` `shfmt`.
- Debian `checkbashisms` (<https://manpages.debian.org/unstable/devscripts/checkbashisms.1.en.html>):
  POSIX `sh` portability checker (`devscripts`).
- `code-quality-core` (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  shared clean-code, EditorConfig, Git hook, and CI pipeline patterns.
