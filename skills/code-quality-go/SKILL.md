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

This design governs only the **Go code-quality layer** of a repository harness:
style-guide alignment, automated formatting, `golangci-lint` v2 static analysis,
compiler and `go vet` checks, doc-comment conventions, suppression discipline,
EditorConfig, Git hooks, and CI quality gates.
It pairs with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
for cross-language clean-code hygiene
and leaves orthogonal repository layers to the project's main harness:

- **Governed here:** Effective Go / Uber / Google Go style selection,
  `golangci-lint fmt` (`gofumpt` + `goimports`) and `golangci-lint run` (`version: "2"`),
  `go vet ./...`, `go build ./...`, and `go test -run=^$ ./...` typechecking,
  Go Doc Comments, `nolintlint` suppression rules,
  EditorConfig (`indent_style = tab`), `lefthook` hooks,
  and GitHub Actions / GitLab CI Go quality gates.
- **Left to companion designs or the project:**
  test execution and coverage, secret scanning, release pipelines,
  container sandboxing, branching/commit rules,
  and `AGENTS.md` line budgets or routing slots.

Human maintainers keep ownership of choosing the style guide,
selecting `baseline` vs. `strict` tiers, setting legacy adoption boundaries,
and approving any relaxation of lint rules or CI gates.

## How to use this file

Read **Context** and settle **Open Questions** with the repository owner before depositing files.
Adapt placeholders (`<MODULE_PATH>`, `<GO_VERSION>`, `<GOLANGCI_LINT_VERSION>`,
`<COMMIT_SHA>`, `<IMAGE_DIGEST>`) to the repository's `go.mod` and toolchain,
and strip unused CI templates if the project hosts on only one forge.
Treat tool flags and config paths below as concrete defaults;
update them against your pinned toolchain versions rather than copying blindly.

## Context

These premises shape every decision in this design:

- **Tooling-first ergonomics.**
  Go ships a canonical formatter (`gofmt`) and static analyzer (`go vet`),
  and community consensus centers on `golangci-lint` v2 for unified formatting and linting.
  Keeping style rules in `.golangci.yml` and `.editorconfig` frees `AGENTS.md`
  from repeating syntax advice that machines enforce deterministically.
- **v1-to-v2 schema break.**
  Agents trained on older Go repositories frequently emit `golangci-lint` v1 configs
  (`linters-settings`, `disable-all`, `gosimple`, `stylecheck`),
  which fail validation under `golangci-lint` v2 (`version: "2"`).
  Pinning v2 schema explicitly prevents silent CI breakage and config drift.
- **Sub-second commits vs. full package graphs.**
  Formatting and EditorConfig checks finish in milliseconds on staged files,
  whereas cross-package typechecking and `golangci-lint run` load type info across modules.
  Splitting fast formatting to `pre-commit` and full analysis to `pre-push` and CI
  keeps inner-loop commits fast while blocking bad code before review.
- **No artificial line-length cap by default.**
  Effective Go and Go Code Review Comments deliberately avoid a hard column limit
  because long string literals, URLs, and error messages read worse when wrapped mechanically;
  only teams adopting explicit `golines` (`golangci/golines` inside `golangci-lint` v2) or `lll` add a column cap.

## Invariants

1. **Formatting lives 100% in tools, never in prose.**
   Never instruct agents in `AGENTS.md` to manually align tabs, imports, or struct fields;
   `golangci-lint fmt` (`gofumpt` + `goimports`) is the sole formatting authority.
2. **Compiler, `go vet`, and `golangci-lint` v2 share one configuration.**
   Local hooks, agent inner-loop runs, and CI invoke the same `.golangci.yml` (`version: "2"`)
   and pinned Go / `golangci-lint` versions so local green predicts CI green.
3. **Suppressions require a linter name and a reason.**
   Bare `//nolint` directives and unexplained `//nolint:<linter>` comments are rejected by `nolintlint`;
   unused `//nolint` directives fail (`allow-unused: false`) so stale suppressions cannot linger.
4. **Tests are typechecked without running suites in the quality gate.**
   Running `go test -run=^$ ./...` compiles `_test.go` files so broken test types
   and un-vetted test helpers fail the quality check while keeping test execution in its own layer.
5. **No gate bypasses.**
   Agents never run `git commit --no-verify`, add `|| true`,
   or set `continue-on-error: true` / `allow_failure: true` on quality jobs.

## Style

- **Style guide selection (choose one explicitly):**
  - *Default:* [Effective Go](https://go.dev/doc/effective_go)
    plus [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments)
    (idiomatic naming, short receivers, early returns, explicit error checks, no hard line limit).
  - *Alternative 1:* [Uber Go Style Guide](https://github.com/uber-go/guide/blob/master/style.md)
    (opinionated production safeguards: interface compliance checks, zero-value mutexes, slice capacity hints).
  - *Alternative 2:* [Google Go Style Guide](https://google.github.io/styleguide/go/)
    (strict readability, naming, and doc-comment structure for large multi-team codebases).
  See [references/styles-and-tools.md](references/styles-and-tools.md) for rule mappings per guide.
- **Formatting (`golangci-lint fmt`):**
  Enable `gofumpt` (strict superset of `gofmt` eliminating redundant blank lines and grouping declarations)
  and `goimports` (deterministic stdlib, third-party, and local `<MODULE_PATH>` import grouping)
  under top-level `formatters:` in `.golangci.yml`.
  Alternatives: plain `gofmt` (stdlib only), `gci` (strict custom import sections),
  or `golines` via `golangci-lint` v2 (which embeds the maintained `golangci/golines` fork; standalone `segmentio/golines` is archived).
- **Linting (`golangci-lint run`, v2 schema):**
  Use `version: "2"`, `run.relative-path-mode: cfg`
  (resolving paths relative to `.golangci.yml` rather than working directory),
  and `linters.default: standard` (`errcheck`, `govet`, `ineffassign`, `staticcheck`, `unused`),
  adding `revive` and `nolintlint` in `baseline`.
  Remember v2 breaking changes: `gosimple` and `stylecheck` are merged into `staticcheck`,
  `disable-all`/`enable-all` are replaced by `linters.default`,
  and `linters-settings` moved to `linters.settings`.
  In `strict` tier, add `gosec`, `gocritic`, `godot`, `exhaustive`, and `wrapcheck`.
  For minimal zero-dependency setups, substitute `go vet ./...` plus `staticcheck ./...`.
- **Doc comments and inline comments:**
  Follow [Go Doc Comments](https://go.dev/doc/comment):
  every exported identifier and package (`// Package <name> ...`) carries a doc comment
  written as a complete sentence starting with the identifier's name and ending with a period,
  placed immediately above the declaration with no blank line.
  Inline comments explain *why* an invariant or non-obvious trade-off exists—never *what* the syntax does.
- **Type discipline and zero dead code:**
  Keep exported signatures concrete and explicit (avoid untyped `any` / `interface{}` unless generic constraints fail),
  handle or explicitly discard errors per `errcheck`,
  and delete unused code or commented-out blocks (`unused` and `ineffassign` enforce this).
- **EditorConfig and quiet agent output:**
  Mandate `indent_style = tab` and `indent_size = 4` for `*.go` in `.editorconfig`
  because Go syntax mandates tabs.
  Configure `output.formats.text` with `print-issued-lines: false` and `print-linter-name: true`
  (or pass `--output.text.print-issued-lines=false`) so agents receive compact
  `file:line:col: message (linter)` diagnostics instead of multi-line source blocks.

## File Structure

Deposit only the files the chosen forge and toolchain require;
target paths below sit at the repository root (or `.github/workflows/`):

```text
.editorconfig                      <- from assets/editorconfig-go (tabs, LF, final newline)
.golangci.yml                      <- from assets/golangci.yml (v2 formatters + linters)
lefthook.yml                       <- from assets/lefthook-go.yml (staged fmt + pre-push lint/vet)
.git-blame-ignore-revs             <- optional: records one-shot gofumpt reformat commit SHA
.github/workflows/code-quality.yml <- from assets/github-go-quality.yml (if GitHub Actions)
.gitlab-ci.yml                     <- from assets/gitlab-go-quality.yml (if GitLab CI, or modular include)
```

Template files carried in this entry:
- [assets/editorconfig-go](assets/editorconfig-go)
- [assets/golangci.yml](assets/golangci.yml)
- [assets/lefthook-go.yml](assets/lefthook-go.yml)
- [assets/github-go-quality.yml](assets/github-go-quality.yml)
- [assets/gitlab-go-quality.yml](assets/gitlab-go-quality.yml)
- [references/styles-and-tools.md](references/styles-and-tools.md)

## Environment

- **Toolchain alignment:** pin the Go version in `go.mod` (`go <MAJOR.MINOR>`)
  and match the `golangci-lint` v2 minor version across local developer installs,
  CI runners, and `.golangci.yml` (`<GOLANGCI_LINT_VERSION>`).
- **Hook runner:** install `lefthook` (Go single binary, natural fit with `go tool` or package managers)
  and `editorconfig-checker` (`ec`) in the dev container or developer toolchain;
  teams using polyglot `pre-commit` / `prek` may substitute `.pre-commit-config.yaml` via `code-quality-core`.
- **Caching:** cache Go build and module caches (`GOMODCACHE`, `GOCACHE`)
  and `golangci-lint` cache in CI to keep PR checks fast without altering check semantics.

## Knowledge

Route agents to these local files and authoritative references in `AGENTS.md`
without pasting style rules inline:

- Repository `.golangci.yml` and `.editorconfig` (local source of truth for active rules);
- [Effective Go](https://go.dev/doc/effective_go) and [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments);
- [Go Doc Comments](https://go.dev/doc/comment) (doc comment syntax and link/list conventions);
- [golangci-lint v2 Configuration](https://golangci-lint.run/docs/configuration/file/)
  and [golangci-lint v2 Migration Guide](https://golangci-lint.run/docs/product/migration-guide/)
  (authoritative v2 schema).

## Feedback

Run checks from fastest to heaviest during inner-loop work:

1. **Format check (sub-second on changed files):**
   `golangci-lint fmt --diff` (or `golangci-lint fmt` to apply fixes locally).
2. **EditorConfig check (sub-second):**
   `editorconfig-checker` on modified files.
3. **Compiler & vet typecheck (seconds):**
   `go vet ./...` followed by `go build ./...` and `go test -run=^$ ./...`
   (note: `-run=^$` still invokes `TestMain` if a package defines one).
4. **Full static analysis (compact output):**
   `golangci-lint run ./...` (already configured for compact `text` output in `.golangci.yml`).

On legacy repositories adopting a `--new-from-rev` ratchet,
run `golangci-lint run --new-from-rev=<BASE_REF> ./...` locally and in PR CI
until existing findings are burned down.

## Gates

Enforce deterministic checks across hooks and CI:

- **Git hooks (`lefthook.yml`):**
  `pre-commit` runs `golangci-lint fmt --diff` (or auto-formats and re-stages only when whole-file staging is safe—avoid `stage_fixed: true` if developers routinely use `git add -p`)
  plus `editorconfig-checker` on `{staged_files}` in under 5–10 seconds.
  `pre-push` runs `go vet ./...`, `go test -run=^$ ./...`, and `golangci-lint run ./...`.
- **Three CI execution modes:**
  - *Mode A (default, local-parity):* CI runs `golangci-lint fmt --diff`,
    `go vet ./...`, `go build ./...`, `go test -run=^$ ./...`,
    and `golangci-lint run ./...` directly inside the pinned Go container/runner.
  - *Mode B (`pre-commit` / `prek` hybrid):* lightweight `pre-commit run --all-files --show-diff-on-failure`
    (for formatting and EditorConfig) paired with a dedicated Go `typecheck-and-lint` job
    running `go vet`, `go test -run=^$`, and `golangci-lint run`.
  - *Mode C (GitHub Actions config-reading option):* replace the raw `golangci-lint` step
    with `golangci/golangci-lint-action@<COMMIT_SHA>` (v7+ for `golangci-lint` v2; v9+ for Node 24 runners),
    with `version` pinned to match local `.golangci.yml` and `args: --output.text.print-issued-lines=false`.
- **CI security & summary rules:**
  On GitHub Actions, set top-level `permissions: {}`, job-level `contents: read`,
  `persist-credentials: false` on checkout, trigger on `pull_request` and default-branch `push`
  (never `pull_request_target`), and roll jobs into a `quality-gate` job (`if: always()`)
  with no `paths:` filter on the required gate workflow.
  On GitLab CI, use `workflow: rules:`, digest-pinned images (`<IMAGE_DIGEST>`),
  no `allow_failure: true`, and a downstream marker-artifact summary gate.

## Authority

- **Maintainers own policy:** choosing the Go style guide, toggling `baseline` vs. `strict` linters,
  accepting `.git-blame-ignore-revs` bulk reformats, and relaxing any rule in `.golangci.yml`.
- **Agents own compliance:** fixing formatting, doc comments, vet findings,
  and linter errors within task scope without disabling linters globally or adding unexplained `//nolint` tags.

## Entropy

- **Config-to-toolchain drift:** when bumping Go in `go.mod` or upgrading `golangci-lint` v2,
  check whether new `staticcheck` checks or deprecated linter settings require `.golangci.yml` updates.
- **Ratchet burn-down:** if using `--new-from-rev` or `issues.new-from-rev`,
  track a milestone to eliminate legacy findings and switch to full-repo enforcement.
- **Suppression audit:** because `nolintlint` sets `allow-unused: false`,
  any refactor that fixes an underlying warning automatically flags its obsolete `//nolint` for deletion.

## Open Questions

Settle these with the maintainer before depositing templates:

1. Which Go style guide governs idiomatic choices: Effective Go + Code Review Comments (default), Uber, or Google?
2. Which lint tier applies now: `baseline` (`standard` + `revive` + `nolintlint`) or `strict` (adding `gosec`, `gocritic`, `godot`, `exhaustive`, `wrapcheck`)?
3. Should `gofumpt` + `goimports` run on `golangci-lint fmt`, or does the project prefer `gofmt` alone, `gci`, or `golangci-lint` v2 `golines`?
4. Is the repository greenfield, doing a one-shot `.git-blame-ignore-revs` reformat, or ratcheting legacy files with `--new-from-rev`?
5. Which CI mode fits the team: Mode A (local-parity commands), Mode B (`pre-commit`/`prek` + Go check job), or Mode C (`golangci/golangci-lint-action`)?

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
