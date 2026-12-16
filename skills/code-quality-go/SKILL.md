---
name: code-quality-go
description: >-
  [Harness Markdown] Composable code-quality harness for Go repositories.
  Covers Go style guides, golangci-lint v2 formatting (gofumpt, goimports) and
  linting, go vet/build checks, Go doc comments, nolintlint anti-suppression,
  lefthook hooks, and CI quality gates, leaving tests, secrets, and releases
  open. Use when designing or auditing Go static quality gates; not for routine
  Go feature coding or unit testing.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Go Code Quality

## Scope, Premises, and Deliberate Omissions

This document defines the **Go code-quality layer** of an agent harness:
style-guide alignment, automated formatting, `golangci-lint` v2 static analysis,
compiler and `go vet` typechecks, Go doc-comment conventions, suppression discipline,
EditorConfig, Git hooks, and CI quality gates.
It pairs with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
for cross-language clean-code hygiene and leaves orthogonal layers to the project's general harness.

Four premises shape every decision below:

- **Tooling-first ergonomics:**
  Go ships a canonical formatter (`gofmt`) and static analyzer (`go vet`),
  and community consensus centers on `golangci-lint` v2 for unified formatting and linting;
  keeping mechanical rules in `.golangci.yml` and `.editorconfig` frees `AGENTS.md` from repeating syntax advice that machines enforce deterministically.
- **`golangci-lint` v1-to-v2 schema break:**
  agents trained on older Go repositories often emit v1 keys (`linters-settings`, `disable-all`, `gosimple`, `stylecheck`) that fail validation under v2 (`version: "2"`);
  pinning the v2 schema explicitly prevents silent CI breakage and config drift.
- **Sub-second commits vs. full package graphs:**
  formatting and EditorConfig checks finish in milliseconds on staged files,
  whereas cross-package typechecking and `golangci-lint run` load type information across modules;
  splitting fast formatting to `pre-commit` and full analysis to `pre-push` and CI keeps inner-loop commits fast without weakening review gates.
- **No artificial line-length cap by default:**
  Effective Go and Go Code Review Comments omit a hard column limit because long string literals, URLs, and error messages read worse when wrapped mechanically;
  only teams opting into `golines` (`golangci/golines` embedded in `golangci-lint` v2) or `lll` add a column cap.

- **Governed here:**
  Effective Go, Uber, or Google Go style selection,
  `golangci-lint fmt` (`gofumpt` + `goimports`) and `golangci-lint run` (`version: "2"`),
  `go vet ./...`, `go build ./...`, and `go test -run=^$ ./...` typechecking,
  Go Doc Comments, `nolintlint` suppression rules,
  EditorConfig (`indent_style = tab`), `lefthook` hooks,
  and GitHub Actions / GitLab CI Go quality gates.
- **Deliberately left open:**
  test execution and coverage, secret scanning, release pipelines,
  container sandboxing, branching/commit rules,
  and general `AGENTS.md` line budgets or routing slots.

## Style Guide, Formatting, and Static Analysis

Formatting lives 100% in tools, never in `AGENTS.md` prose:
`golangci-lint fmt` (`gofumpt` + `goimports`) is the sole formatting authority,
and local hooks, inner-loop checks, and CI all share one `.golangci.yml` (`version: "2"`).
Rule mappings per style guide, v1-to-v2 migration details, and tier tables live in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **Style guide selection (choose one explicitly):**
  - *Default:* [Effective Go](https://go.dev/doc/effective_go) plus [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments)
    (idiomatic naming, short receivers, early returns, explicit error checks, no hard line limit).
  - *Alternative 1:* [Uber Go Style Guide](https://github.com/uber-go/guide/blob/master/style.md)
    (opinionated production safeguards: interface compliance checks, zero-value mutexes, slice capacity hints).
  - *Alternative 2:* [Google Go Style Guide](https://google.github.io/styleguide/go/)
    (strict readability, naming, and doc-comment structure for large multi-team codebases).
- **Formatting (`golangci-lint fmt`):**
  [assets/golangci.yml](assets/golangci.yml) enables `gofumpt` (strict superset of `gofmt` eliminating redundant blank lines and grouping declarations)
  and `goimports` (deterministic stdlib, third-party, and local `<MODULE_PATH>` import grouping) under top-level `formatters:`.
  Alternatives: plain `gofmt` (stdlib only), `gci` (strict custom import sections),
  or `golines` via `golangci-lint` v2 (embedding the maintained `golangci/golines` fork; standalone `segmentio/golines` is archived).
- **Linting (`golangci-lint run`, v2 schema):**
  use `version: "2"`, `run.relative-path-mode: cfg` (resolving paths relative to `.golangci.yml` rather than working directory),
  and `linters.default: standard` (`errcheck`, `govet`, `ineffassign`, `staticcheck`, `unused`),
  adding `revive` and `nolintlint` in `baseline`.
  Under v2, `gosimple` and `stylecheck` are merged into `staticcheck`,
  `disable-all`/`enable-all` are replaced by `linters.default`,
  and `linters-settings` moved to `linters.settings`.
  In `strict` tier, add `gosec`, `gocritic`, `godot`, `exhaustive`, and `wrapcheck`.
  For minimal zero-dependency setups, substitute `go vet ./...` plus `staticcheck ./...`.
- **Doc comments, types, dead code, and suppressions:**
  follow [Go Doc Comments](https://go.dev/doc/comment):
  every exported identifier and package (`// Package <name> ...`) carries a doc comment
  written as a complete sentence starting with the identifier's name and ending with a period,
  placed immediately above the declaration with no blank line;
  inline comments explain *why* an invariant or trade-off exists, never *what* the syntax does.
  Keep exported signatures concrete (avoid untyped `any` / `interface{}` unless generic constraints fail),
  handle or explicitly discard errors per `errcheck`,
  and delete unused code or commented-out blocks (`unused` and `ineffassign`).
  `nolintlint` rejects bare `//nolint` directives and unexplained `//nolint:<linter>` comments,
  and sets `allow-unused: false` so stale suppressions fail automatically once fixed.
- **EditorConfig and compact agent output:**
  [assets/editorconfig-go](assets/editorconfig-go) mandates `indent_style = tab` and `indent_size = 4` for `*.go` because Go syntax mandates tabs.
  Configure `output.formats.text` with `print-issued-lines: false` and `print-linter-name: true`
  (or pass `--output.text.print-issued-lines=false`) so agents receive compact `file:line:col: message (linter)` lines instead of multi-line source blocks.

## Toolchain Pinning, Verification Loop, Hooks, and CI Gates

Pin the Go version in `go.mod` (`go <MAJOR.MINOR>`) and match the `golangci-lint` v2 minor version (`<GOLANGCI_LINT_VERSION>`) across local installs, CI runners, and `.golangci.yml`.
Install `lefthook` (single Go binary fitting `go tool` or package managers) and `editorconfig-checker` (`ec`) in the developer toolchain or dev container
(polyglot repositories using `pre-commit` / `prek` may substitute `.pre-commit-config.yaml` via `code-quality-core`).
Cache `GOMODCACHE`, `GOCACHE`, and the `golangci-lint` cache in CI to keep PR checks fast without altering check semantics.

Order inner-loop checks from fastest to heaviest:

1. **Format check (sub-second on changed files):**
   `golangci-lint fmt --diff` (`golangci-lint fmt` to apply fixes locally).
2. **EditorConfig check (sub-second):**
   `editorconfig-checker` on modified files.
3. **Compiler and vet typecheck (seconds):**
   `go vet ./...`, `go build ./...`, and `go test -run=^$ ./...`
   (compiles `_test.go` files so broken test types and helpers fail quality checks without running test suites;
   note that `-run=^$` still invokes `TestMain` if a package defines one).
4. **Full static analysis (compact output):**
   `golangci-lint run ./...` (or `golangci-lint run --new-from-rev=<BASE_REF> ./...` locally and in PR CI on legacy repositories ratcheting existing findings).

Never bypass gates with `git commit --no-verify`, `|| true`, `continue-on-error: true`, or `allow_failure: true`:

- **Git hooks (`lefthook.yml`):**
  [assets/lefthook-go.yml](assets/lefthook-go.yml) runs `golangci-lint fmt --diff`
  (auto-format and re-stage only when whole-file staging is safe—avoid `stage_fixed: true` when `git add -p` is used)
  plus `editorconfig-checker` on `{staged_files}` in under 5–10 seconds on `pre-commit`,
  and `go vet ./...`, `go test -run=^$ ./...`, and `golangci-lint run ./...` on `pre-push`.
- **Three CI execution modes:**
  - *Mode A (default — local-parity):* CI runs `golangci-lint fmt --diff`, `go vet ./...`, `go build ./...`, `go test -run=^$ ./...`, and `golangci-lint run ./...` directly inside the pinned Go runner.
  - *Mode B (`pre-commit` / `prek` hybrid):* lightweight `pre-commit run --all-files --show-diff-on-failure` (formatting and EditorConfig) paired with a dedicated Go `typecheck-and-lint` job running `go vet`, `go test -run=^$`, and `golangci-lint run`.
  - *Mode C (GitHub Actions config-reading option):* replace the raw `golangci-lint` step with `golangci/golangci-lint-action@<COMMIT_SHA>` (v7+ for `golangci-lint` v2; v9+ for Node 24 runners), with `version` pinned to match local `.golangci.yml` and `args: --output.text.print-issued-lines=false`.
- **CI security and summary gates:**
  [assets/github-go-quality.yml](assets/github-go-quality.yml) sets top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`,
  triggers on `pull_request` and default-branch `push` (never `pull_request_target`),
  omits `paths:` on the required gate workflow, and rolls jobs into `quality-gate` (`if: always()`).
  [assets/gitlab-go-quality.yml](assets/gitlab-go-quality.yml) uses `workflow: rules:`, `<IMAGE_DIGEST>` pins, `allow_failure: false`, and a downstream marker-artifact summary gate.

## Governance, Drift Prevention, and Adoption Choices

- **Repository `AGENTS.md` pointers:**
  route agents to `.golangci.yml`, `.editorconfig`, Effective Go, Go Code Review Comments, Go Doc Comments,
  and the `golangci-lint` v2 configuration and migration guides without pasting style rules inline.
- **Authority boundaries:**
  agents fix formatting, doc comments, vet findings, and linter errors within task scope without disabling linters globally or adding unexplained `//nolint` tags.
  Human maintainers own choosing the Go style guide, toggling `baseline` vs. `strict` linters,
  setting legacy adoption boundaries, accepting `.git-blame-ignore-revs` bulk reformats,
  and relaxing any rule in `.golangci.yml` or CI gates.
- **Drift prevention and hygiene:**
  when bumping Go in `go.mod` or upgrading `golangci-lint` v2, check whether new `staticcheck` checks or deprecated linter settings require `.golangci.yml` updates;
  when using `--new-from-rev` or `issues.new-from-rev`, track a milestone to eliminate legacy findings and switch to full-repo enforcement;
  because `nolintlint` sets `allow-unused: false`, fixing an underlying warning automatically flags its obsolete `//nolint` for deletion.
- **Decisions to settle before scaffolding:**
  Go style guide (Effective Go + Code Review Comments, Uber, or Google),
  lint tier (`baseline` vs. `strict`),
  formatter stack (`gofumpt` + `goimports` via `golangci-lint fmt`, plain `gofmt`, `gci`, or `golangci-lint` v2 `golines`),
  adoption path (greenfield, one-shot `.git-blame-ignore-revs` reformat, or `--new-from-rev` ratchet),
  and CI mode (Mode A local-parity, Mode B `pre-commit`/`prek` + Go check job, or Mode C `golangci/golangci-lint-action`).

## Reference Templates

Adapt only the files needed for the chosen forge and toolchain,
replacing placeholders (`<MODULE_PATH>`, `<GO_VERSION>`, `<GOLANGCI_LINT_VERSION>`, `<COMMIT_SHA>`, `<IMAGE_DIGEST>`) against the repository's `go.mod` and pinned tools:

| Reference asset | Target path in repository | Role |
| --- | --- | --- |
| [assets/editorconfig-go](assets/editorconfig-go) | `.editorconfig` | Tab indentation (`indent_style = tab`, `indent_size = 4`), LF, final newline |
| [assets/golangci.yml](assets/golangci.yml) | `.golangci.yml` | `golangci-lint` v2 config (`gofumpt`, `goimports`, `standard`, `revive`, `nolintlint`, compact text output) |
| [assets/lefthook-go.yml](assets/lefthook-go.yml) | `lefthook.yml` | Fast staged `pre-commit` formatting and full `pre-push` vet/typecheck/lint |
| [assets/github-go-quality.yml](assets/github-go-quality.yml) | `.github/workflows/code-quality.yml` | Least-privilege GitHub Actions workflow (Mode A default, Mode C optional) |
| [assets/gitlab-go-quality.yml](assets/gitlab-go-quality.yml) | `.gitlab-ci.yml` | Digest-pinned GitLab CI pipeline (or modular include) with `quality-gate` |

When adopting a one-shot `gofumpt` reformat commit on a legacy repository,
also add `.git-blame-ignore-revs` at the repository root listing the reformat commit SHA.

## References

- Effective Go — official Go style and commentary principles:
  <https://go.dev/doc/effective_go>
- Go Code Review Comments — idiomatic review checklist:
  <https://go.dev/wiki/CodeReviewComments>
- Go Doc Comments — Go 1.19+ doc comment syntax specification:
  <https://go.dev/doc/comment>
- Google Go Style Guide — canonical guide and style decisions:
  <https://google.github.io/styleguide/go/>
- Uber Go Style Guide — practical production conventions:
  <https://github.com/uber-go/guide/blob/master/style.md>
- `golangci-lint` v2 Configuration Reference — `version: "2"`, `formatters`, `linters.settings`, and `output.formats`:
  <https://golangci-lint.run/docs/configuration/file/>
- `golangci-lint` v2 Migration Guide — `gosimple`/`stylecheck` merge into `staticcheck`, `linters.default`, and `relative-path-mode: cfg`:
  <https://golangci-lint.run/docs/product/migration-guide/>
- `golangci/golangci-lint-action` — official GitHub Action for `golangci-lint` v2 (v7+):
  <https://github.com/golangci/golangci-lint-action>
- Lefthook — Go-based Git hooks manager:
  <https://github.com/evilmartians/lefthook>
- `editorconfig-checker` — tool-agnostic `.editorconfig` validator:
  <https://github.com/editorconfig-checker/editorconfig-checker>
- Companion `code-quality-core` design — shared clean-code, EditorConfig, hook, and CI architecture:
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
