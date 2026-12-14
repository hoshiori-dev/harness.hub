# Go Style Guides, Linter Tiers, and v2 Migration

Use this reference when choosing a Go style guide, upgrading or configuring
`golangci-lint` v2, tuning `baseline` vs. `strict` lints, or adopting quality gates
on a legacy Go repository.

## 1. Choosing a Go style guide

| Guide | Best fit | Key rules beyond `gofmt` | Line length |
|---|---|---|---|
| **Effective Go + Code Review Comments** (default) | General Go services, CLIs, and libraries | Package/exported doc comments, receiver naming consistency, early returns, explicit error context | No hard cap (wrap only for readability) |
| **Uber Go Style Guide** | Production services needing defensive patterns | Interface compliance assertions (`var _ I = (*T)(nil)`), mutexes not embedded, copy slices/maps at boundaries, `defer` cleanup | Soft readability guidance |
| **Google Go Style Guide** | Large multi-team or monorepo Go codebases | Strict naming rules, concise variable scopes, package-name stuttering avoidance, receiver/pointer consistency | No rigid column cap |

Regardless of guide choice, keep syntax formatting in `golangci-lint fmt`
and naming/idiom checks in `revive` + `staticcheck` rather than duplicating prose rules in `AGENTS.md`.

## 2. `golangci-lint` v2 schema changes (from v1)

Agents frequently carry v1 priors that fail under `golangci-lint` v2.
The v2 schema changes five core structures:

1. **Explicit `version: "2"` header:** required at the top of `.golangci.yml`.
2. **Separated `formatters:` block:** `gofmt`, `gofumpt`, `goimports`, `gci`, and `golines`
   moved out of `linters:` into top-level `formatters:`, executed via `golangci-lint fmt`
   (`golangci-lint fmt --diff` in check-only mode).
3. **Merged `staticcheck` analyzers:** `gosimple` (`S*`) and `stylecheck` (`ST*`)
   are now part of `staticcheck` rather than standalone linter names.
   Remove `gosimple` and `stylecheck` from `linters.enable` and configure checks under
   `linters.settings.staticcheck.checks`.
4. **`linters.default:` replaces `disable-all` / `enable-all`:**
   choose `standard` (default balanced set: `errcheck`, `govet`, `ineffassign`, `staticcheck`, `unused`),
   `none` (strict opt-in), `fast`, or `all`.
5. **Restructured keys & path resolution:**
   - `linters-settings:` moved to `linters.settings:`;
   - `issues.exclude-rules:` moved to `linters.exclusions.rules:`;
   - `run.relative-path-mode: cfg` is the v2 default (paths resolve relative to `.golangci.yml` instead of the caller's working directory);
   - `output.formats:` uses a map keyed by format name (`text`, `tab`, `json`, `sarif`, etc.) with `path: stdout`.

Run `golangci-lint migrate` once when converting an existing v1 configuration,
then audit the output against the pinned `baseline` or `strict` tier.

## 3. `baseline` vs. `strict` tiers

| Dimension | `baseline` (default) | `strict` (opt-in) |
|---|---|---|
| **Default group** | `linters.default: standard` (`errcheck`, `govet`, `ineffassign`, `staticcheck`, `unused`) | Same `standard` foundation |
| **Added linters** | `revive`, `nolintlint` | Adds `gosec`, `gocritic`, `godot`, `exhaustive`, `wrapcheck` |
| **Doc comments** | Exported identifiers checked via `revive` (`exported`) | `godot` enforces trailing periods on all top-level comments |
| **Error handling** | `errcheck` catches ignored errors | Adds `wrapcheck` so external package errors are wrapped with context |
| **Switch completeness** | Standard compiler checks | `exhaustive` enforces explicit handling of enum-like constants |
| **Security & idioms** | Basic staticcheck/govet | Adds `gosec` (unsafe patterns) and `gocritic` (diagnostic/style/perf) |

### Minimal zero-config alternative

When a small library or zero-external-linter repository wants minimal setup without `golangci-lint`,
run the Go toolchain plus standalone `staticcheck`:

```sh
gofmt -l .
go vet ./...
go build ./...
go test -run=^$ ./...
staticcheck ./...
```

## 4. Formatter alternatives

- **`gofumpt` + `goimports` (default):** `gofumpt` enforces stricter whitespace/group hygiene than `gofmt`,
  while `goimports` orders standard library, third-party, and `<MODULE_PATH>` local imports.
- **`gofmt` alone:** zero-dependency standard formatting when `gofumpt` is unwanted.
- **`gci`:** deterministic import-section ordering when teams need custom comment-free section rules beyond `goimports`.
- **`golines`:** wraps long lines automatically when a team explicitly adopts a column width (pair with `lll` if enforced in lint).
  Use it inside `golangci-lint` v2 `formatters:` (backed by the maintained `golangci/golines` fork); the standalone `segmentio/golines` repository is archived.

## 5. Suppression and comment discipline (`nolintlint`)

Configure `nolintlint` under `linters.settings.nolintlint`:

- `require-specific: true` — rejects bare `//nolint`; must name the linter (`//nolint:errcheck`).
- `require-explanation: true` — rejects `//nolint:errcheck` without a trailing explanation (`//nolint:errcheck // fire-and-forget close on read-only file`).
- `allow-unused: false` — fails when a `//nolint` directive no longer suppresses any warning, preventing stale suppressions from lingering after refactors.

## 6. Legacy codebase adoption

Choose one strategy when introducing these rules to an existing Go repository:

1. **One-shot reformat + ignore blame:**
   run `golangci-lint fmt` once on the default branch in a dedicated commit,
   and record that commit hash in `.git-blame-ignore-revs`
   (configure `git config blame.ignoreRevsFile .git-blame-ignore-revs`).
2. **Changed-code ratchet (`--new-from-rev`):**
   when existing lint debt is too large to fix upfront,
   run `golangci-lint run --new-from-rev=<BASE_REF> ./...`
   (or `--new-from-merge-base=main` / `--whole-files`)
   so all new or modified lines must pass while legacy findings are burned down incrementally.
