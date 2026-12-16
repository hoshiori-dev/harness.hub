# Task runner for the harness.hub repository. Every documented command is a
# recipe here; CI jobs run the same recipes, except the pull request text
# check and the gate that reads the other jobs' results.

set shell := ["bash", "-euo", "pipefail", "-c"]
set positional-arguments

export CI := "true"
export ASTRO_TELEMETRY_DISABLED := "1"
export PAGER := "cat"
export GIT_PAGER := "cat"
export GIT_TERMINAL_PROMPT := "0"

# List recipes.
default:
    @just --list

# Generate client-specific manifests from plugin.json (`--check`: report drift only).
gen *flags:
    node scripts/gen.ts "$@"

# Format the checks and the JSON files (Biome).
fmt:
    pnpm exec biome check --write

# Formatting, lint, and type checks of the checks under scripts/ (Biome, tsc).
lint:
    pnpm exec biome check
    pnpm exec tsc --noEmit

# Unit tests of the checks (node --test); with paths, only those test files (a file, never a directory). A path must be a test under scripts/: node --test executes whatever file it is given, and no file elsewhere (an entry's script least of all) is run by a recipe.
test *paths:
    @for path in "$@"; do if [[ ! "$path" =~ ^scripts/([A-Za-z0-9_]+/)*[A-Za-z0-9_]+_test\.ts$ ]]; then echo "error: just test takes test files under scripts/ (scripts/<name>_test.ts), not: $path" >&2; exit 2; fi; done
    if [ "$#" -eq 0 ]; then node --test --test-reporter=dot 'scripts/**/*_test.ts'; else node --test --test-reporter=dot "$@"; fi

# Every entry under skills/ against the Harness Markdown format and the hub's own entry rules; no other SKILL.md may be visible to installers.
hub-check:
    node scripts/check_hub.ts

# Harness integrity: links, named paths, recipes, entrypoint budget, project skill links, README mirror.
harness-check:
    node scripts/check_harness.ts

# Fails when the repository root holds an ignore or config file that could waive secret findings. The scanner disables automatic config loading by default, and refusing these files at root prevents any waiver file from taking effect.
_no-scan-waiver:
    @for name in .gitleaksignore .betterleaksignore .gitleaks.toml .betterleaks.toml; do if [ -e "$name" ] || [ -L "$name" ]; then echo "error: a secret-scan ignore or config file waives findings and is not allowed here; remove: $name" >&2; exit 2; fi; done

# Secret scan of the working tree. An inline allow comment waives nothing. The scanner's own rules skip some file names (lockfiles, images, PDFs): a secret there is not found.
secrets: _no-scan-waiver
    env -u BETTERLEAKS_CONFIG -u BETTERLEAKS_CONFIG_TOML -u GITLEAKS_CONFIG -u GITLEAKS_CONFIG_TOML betterleaks dir . --no-banner --redact --ignore-gitleaks-allow

# Secret scan of the commits in one git range (none: every commit HEAD reaches); the secrets workflow runs it on the commits a push or pull request adds. A merge commit is read as its change against its first parent and a binary file as text, so neither hides a secret; an inline allow comment waives nothing. Commit messages are not read, and neither is text in UTF-16. It takes exactly one range, so that no further word is run as another recipe. The GIT_CONFIG_* variables let the git that betterleaks spawns trust a checkout another user owns.
secrets-commits *range: _no-scan-waiver
    @if [ "$#" -gt 1 ]; then echo "error: just secrets-commits takes one git revision range, got $# words" >&2; exit 2; fi
    @if [[ ! "${1:-}" =~ ^([A-Za-z0-9_@][A-Za-z0-9_./~^@{}-]*)?$ ]]; then echo "error: just secrets-commits takes one git revision range such as main..HEAD, not: $1" >&2; exit 2; fi
    @range="${1:-}"; if [ -n "$range" ]; then count="$(git rev-list --count "$range" --)" || { echo "error: git cannot read the range $range" >&2; exit 2; }; if [ "$count" = 0 ]; then echo "note: the range $range names no commit, so nothing is scanned (a range is written <base>..HEAD)" >&2; fi; if [[ "$range" == *...* ]]; then left="$(git rev-parse --verify "${range%%...*}")"; right="$(git rev-parse --verify "${range#*...}")"; range="$left...$right"; elif [[ "$range" == *..* ]]; then left="$(git rev-parse --verify "${range%%..*}")"; right="$(git rev-parse --verify "${range#*..}")"; range="$left..$right"; else range="$(git rev-parse --verify "$range")"; fi; fi; env -u BETTERLEAKS_CONFIG -u BETTERLEAKS_CONFIG_TOML -u GITLEAKS_CONFIG -u GITLEAKS_CONFIG_TOML GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0='*' betterleaks git . --no-banner --redact --ignore-gitleaks-allow --log-opts="--diff-merges=first-parent --text $range"

# Secret and personal-data scan of text about to leave the machine: files (an issue or pull request body, a comment) and `--commits <range>` (the commits a push adds, authors and messages included). Run before every push and every gh write.
publish-check +args:
    node scripts/check_publish.ts "$@"

# Every pre-commit hook on every file.
pre-commit:
    pre-commit run --all-files

# Compare .github/labels.json with the repository's labels (`--apply` writes).
labels *flags:
    node scripts/sync_labels.ts "$@"

# Install the workspace's Node dependencies (the checks and the website) from the lockfile.
site-install:
    pnpm install --frozen-lockfile --ignore-scripts

# Stop any website server left running in the background (dev or preview). Astro keeps a server alive after its terminal closes, and one that outlived a restructuring of site/ serves broken pages.
site-stop:
    pnpm --filter ./site exec astro dev stop
    pnpm --filter ./site exec astro preview stop

# Serve the website locally with live reload, on a fresh server (no search: the index exists only in a build).
site-dev: site-stop
    @echo "Open http://localhost:4321/harness.hub/ (Chinese: /harness.hub/zh/). The path is required; the first page takes about 30 seconds."
    pnpm --filter ./site run dev

# Build the website and serve the result as GitHub Pages will, search included.
site-preview: site-stop site-build
    @echo "Open http://localhost:4321/harness.hub/ (Chinese: /harness.hub/zh/). The path is required."
    pnpm --filter ./site run preview

# Build the website into site/dist.
site-build:
    pnpm --filter ./site run build

# Static checks of the website's source.
site-check:
    pnpm --filter ./site run check

# Remove build output.
clean:
    rm -rf site/dist

# The checks that need neither the website build nor the secret scanner; the push workflow runs them on every branch but main.
check-fast: (gen "--check") lint hub-check harness-check test

# The full local check: the fast subset, the website checks and build, and the secret scan of the working tree.
check: check-fast site-check site-build secrets
