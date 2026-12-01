# Task runner for the harness.hub repository. Every documented command is a
# recipe here; CI jobs run the same recipes, except the pull request text
# check and the gate that reads the other jobs' results.

set shell := ["bash", "-euo", "pipefail", "-c"]
set positional-arguments

export CI := "true"
export PAGER := "cat"
export GIT_PAGER := "cat"
export GIT_TERMINAL_PROMPT := "0"

# List recipes.
default:
    @just --list

# Format the checks and the JSON files (Biome).
fmt:
    pnpm exec biome check --write

# Formatting, lint, and type checks of the checks under scripts/ (Biome, tsc).
lint:
    pnpm exec biome check
    pnpm exec tsc --noEmit

# Unit tests of the checks (node --test); with a path, only that test file or directory.
test *paths:
    if [ "$#" -eq 0 ]; then node --test --test-reporter=dot 'scripts/**/*_test.ts'; else node --test --test-reporter=dot "$@"; fi

# Every entry under skills/ against the HARNESS.md format and the hub's own entry rules; no other SKILL.md may be visible to installers.
hub-check:
    node scripts/check_hub.ts

# Harness integrity: links, named paths, recipes, entrypoint budget, project skill links, README mirror.
harness-check:
    node scripts/check_harness.ts

# Secret scan of the working tree.
secrets:
    betterleaks dir . --no-banner --redact

# Secret scan of the commits in a git range (empty: the whole history); the secrets workflow runs it on the commits a push or pull request adds. The GIT_CONFIG_* variables let the git that betterleaks spawns trust a checkout another user owns.
secrets-commits range="":
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0='*' betterleaks git . --no-banner --redact {{ if range == "" { "" } else { quote("--log-opts=" + range) } }}

# Secret and personal-data scan of text about to leave the machine: files (an issue or pull request body, a comment) and `--commits <range>` (the commits a push adds, authors and messages included). Run before every push and every gh write.
publish-check +args:
    node scripts/check_publish.ts "$@"

# Every pre-commit hook on every file.
pre-commit:
    pre-commit run --all-files

# Compare .github/labels.json with the repository's labels (`--apply` writes).
labels *flags:
    node scripts/sync_labels.ts "$@"

# The checks that need no secret scanner; the push workflow runs them on every branch but main.
check-fast: lint hub-check harness-check test

# The full local check: the fast subset and the secret scan of the working tree.
check: check-fast secrets
