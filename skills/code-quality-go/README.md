---
tags:
  - code-quality
  - go
  - golangci-lint
  - formatting
  - linting
  - git-hooks
  - ci
  - composable
based-on:
  - https://go.dev/doc/effective_go
  - https://go.dev/doc/comment
  - https://go.dev/wiki/CodeReviewComments
  - https://google.github.io/styleguide/go/
  - https://github.com/uber-go/guide
  - https://golangci-lint.run/docs/configuration/file/
---

# Go Code Quality

A composable design for formatting, linting, typechecking, doc comments,
and CI quality gates in Go repositories.

## Why Go needs explicit guardrails

`gofmt` settled Go's whitespace arguments years ago,
yet coding agents still create review friction in the same places:
inconsistent import grouping, ignored errors, bare `//nolint` comments with no reason,
and old `.golangci.yml` v1 keys that fail under `golangci-lint` v2.
Putting formatting in `golangci-lint fmt`, lints in a v2 config,
and compiler checks in hooks and CI removes those arguments from code review.

## Scope and boundaries

This entry covers only Go code quality and pairs with `code-quality-core`
and your repository's general engineering harness:

- **Included:** style-guide selection (Effective Go, Uber, or Google),
  `golangci-lint` v2 formatting and linting (`baseline` vs. `strict`),
  `go vet`, `go build`, and `go test -run=^$` typechecking,
  Go doc comments and `nolintlint`-enforced `//nolint` reasons,
  EditorConfig, `lefthook` hooks, and GitHub Actions or GitLab CI gates.
- **Left open:** running unit or integration tests, secret scanning,
  release builds, container sandboxing, branching rules, and `AGENTS.md` budgets.

## Decisions to settle before scaffolding

Read [SKILL.md](SKILL.md) with your coding agent and settle five choices first:

1. **Style baseline:** Effective Go plus Go Code Review Comments (default),
   Uber Go Style Guide, or Google Go Style Guide?
2. **Lint tier:** `baseline` (`standard` defaults plus `revive` and `nolintlint`)
   or `strict` (adding `gosec`, `gocritic`, `godot`, `exhaustive`, and `wrapcheck`)?
3. **Formatter stack:** `golangci-lint fmt` with `gofumpt` + `goimports` (default),
   or minimal `gofmt`, `gci`, or `golines` (embedded `golangci/golines` fork in `golangci-lint` v2)?
4. **Adoption path:** greenfield full-repo enforcement, a single reformat commit
   in `.git-blame-ignore-revs`, or a `--new-from-rev` ratchet on legacy code?
5. **CI mode:** local-parity commands (default), `pre-commit`/`prek` plus a Go check job,
   or the SHA-pinned `golangci/golangci-lint-action` on GitHub?

## Reference and template files

- [Style Guides, Linter Tiers, and v2 Migration](references/styles-and-tools.md):
  Effective Go vs. Uber vs. Google trade-offs, `golangci-lint` v1-to-v2 schema changes,
  `baseline` vs. `strict` rules, minimal `go vet` + `staticcheck` fallback,
  and legacy ratchet options.
- [EditorConfig template](assets/editorconfig-go):
  tab indentation (`indent_style = tab`, `indent_size = 4`) for `.editorconfig`.
- [golangci-lint v2 config](assets/golangci.yml):
  `version: "2"` baseline configuration with `gofumpt`, `goimports`,
  `standard` linters, `revive`, and `nolintlint` for `.golangci.yml`.
- [Lefthook config](assets/lefthook-go.yml):
  fast `pre-commit` formatting and full `pre-push` linting/typechecking for `lefthook.yml`.
- [GitHub Actions workflow](assets/github-go-quality.yml):
  least-privilege workflow covering Mode A default and Mode C optional action.
- [GitLab CI pipeline](assets/gitlab-go-quality.yml):
  digest-pinned Go quality jobs and required gate pattern for `.gitlab-ci.yml`.
