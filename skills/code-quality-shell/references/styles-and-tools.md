# Style Guides, Tooling, and Tiers

Read alongside [../SKILL.md](../SKILL.md) when choosing between Google Bash style and strict POSIX `sh`,
setting up function headers, or configuring `shfmt`, `shellcheck`, and legacy adoption.

## Style Guides: Google Shell Style Guide vs. Strict POSIX `sh`

| Concern | Google Shell Style Guide (default) | Strict POSIX `sh` |
|---|---|---|
| Shebang | `#!/usr/bin/env bash` | `#!/bin/sh` |
| Fail-fast header | `set -euo pipefail` | `set -eu` (`pipefail` is non-POSIX in older `sh`) |
| Conditionals | `[[ ... ]]` and `(( ... ))` | `[ ... ]` (quote all expansions) |
| Variables | `local`, arrays, `lower_snake_case`, `"${var}"` | No arrays; scalar strings; avoid non-POSIX `local` if targeting strict POSIX |
| Indentation | 2 spaces (`shfmt -i 2 -ci -bn`) | 2 spaces (`shfmt -ln posix -i 2 -ci -bn`) |
| Portability check | `bash -n` + `shellcheck` | `sh -n` + `shellcheck` + `checkbashisms` |

Teams already using 4-space or tab indentation in shell scripts keep `shfmt -i 4 -ci -bn`
(with `indent_size = 4` in `.editorconfig`) or `shfmt -i 0 -ci -bn` (`indent_style = tab`).
Keep `-ci` (indent `case` branches) and `-bn` (binary ops like `&&` / `|` may start a line) consistent across hooks and CI,
and leave line wrapping unforced so long pipelines and URLs are not artificially broken.

## Script and Function Documentation Headers

Executable scripts start with an explicit header summarizing purpose, usage, and environment inputs:

```sh
#!/usr/bin/env bash
# Check formatting and lint across all tracked shell scripts.
#
# Usage:
#   scripts/check-shell.sh [--fix]
#
# Environment:
#   SHELLCHECK_SEVERITY  Minimum ShellCheck severity (default: warning).

set -euo pipefail
```

Non-trivial functions follow Google Shell Style Guide headers:

```sh
# Run shellcheck with repository severity defaults.
# Globals:
#   SHELLCHECK_SEVERITY
# Arguments:
#   $@ - file paths to lint
# Outputs:
#   Writes gcc-formatted diagnostics to stderr on failure.
# Returns:
#   0 if clean, non-zero otherwise.
run_shellcheck() {
  local severity="${SHELLCHECK_SEVERITY:-warning}"
  shellcheck -f gcc -S "${severity}" "$@"
}
```

## Anti-Suppression and Clean-Code Rules

- **Specific code + reason required:**
  Write `# shellcheck disable=SC2086 # WORD_SPLIT intentional: EXTRA_ARGS holds space-separated flags`
  immediately above the affected line (or on the function for a scoped exception).
  Never place `# shellcheck disable=SCxxxx` at file top without a documented reason,
  and never stack blanket disables like `# shellcheck disable=SC2086,SC2046` without explaining each code.
- **Zero dead leftovers:**
  Delete unused variables (`SC2034`), unused helper functions, and commented-out commands instead of leaving them behind.
- **Line endings (`CRLF` warning):**
  A `CRLF` line ending on a shell script causes Linux/macOS shebang parsing to fail with
  `env: 'bash\r': No such file or directory`.
  Enforce `end_of_line = lf` in [../assets/editorconfig-shell](../assets/editorconfig-shell)
  and reject CRLF in CI if contributors edit from Windows.

## Tiers (`baseline` vs. `strict`) and Legacy Adoption

- **`baseline` tier (recommended default):**
  1. `bash -n` (or `sh -n` for `#!/bin/sh`) for syntax validity;
  2. `shfmt -i 2 -ci -bn -d .` for formatting parity;
  3. `shellcheck -f gcc -S warning` for bug-prevention lints.
- **`strict` tier:**
  1. upgrades `shellcheck` to `-f gcc -S style -x` (also enabled via `.shellcheckrc`);
  2. enables extra optional checks in `.shellcheckrc` (`enable=check-unassigned-uppercase,deprecate-which,quote-safe-variables`);
  3. runs `checkbashisms` on every `#!/bin/sh` script.
- **Legacy adoption:**
  - *Option 1 (clean break):* format the tree once with `shfmt -i 2 -ci -bn -w .`,
    record the commit SHA in `.git-blame-ignore-revs`, and turn on `shfmt -d` in CI.
  - *Option 2 (ratchet):* enforce `shfmt -d` and `shellcheck` on changed files (`git diff --name-only origin/main...HEAD`)
    while gradually removing legacy `exclude=` codes from `.shellcheckrc`.

## Tool Provenance and Packaging Boundaries

- **`shfmt` (`mvdan/sh`):** official distributions are the Go module (`mvdan.cc/sh/v3/cmd/shfmt`) and GitHub release binaries — do not install `shfmt` from npm.
- **`shellcheck` (`koalaman/shellcheck`):** official distributions are GitHub release tarballs, distro packages, and the first-party Docker hook (`koalaman/shellcheck-precommit`);
  `shellcheck-py/shellcheck-py` and `scop/pre-commit-shfmt` are community third-party wrappers for `.pre-commit-config.yaml`.
