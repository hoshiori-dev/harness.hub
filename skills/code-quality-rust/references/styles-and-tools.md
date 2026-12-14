# Rust Style, Clippy Tiers, and Feature Matrix Guide

Use this reference when configuring `rustfmt.toml`, tuning `Cargo.toml`
`[lints.rust]` and `[lints.clippy]`, handling mutually exclusive features,
or rolling out lints on an existing Rust codebase.

## 1. Rust 2024 formatting (`rustfmt.toml`)

Rust 2024 decouples `style_edition` from the compiler `edition`:

- `edition = "2024"` tells `rustfmt` which Rust syntax to parse.
- `style_edition = "2024"` locks the Official Rust Style Guide ruleset (such as 2024 macro, trailing-comma, and closure formatting)
  even across future compiler upgrades.
- `max_width = 100` matches the Rust Style Guide's community default,
  paired with `indent_style = space` and `indent_size = 4` in `.editorconfig`.

## 2. `baseline` vs. `strict` lint tiers in `Cargo.toml`

In Cargo `[lints.clippy]`, individual lints default to `priority = 0`.
Set `priority = -1` on whole lint groups (`all`, `pedantic`) so individual overrides
take precedence cleanly without Cargo priority conflicts.

| Dimension | `baseline` (default) | `strict` (opt-in) |
|---|---|---|
| **Rust compiler lints** | `unsafe_op_in_unsafe_fn = "warn"` | Adds `missing_docs = "warn"` (public crates), `elided_lifetimes_in_paths = "warn"` |
| **Clippy groups** | `all = { level = "warn", priority = -1 }` (`correctness`, `suspicious`, `style`, `complexity`, `perf`) | Adds `pedantic = { level = "warn", priority = -1 }` (override noisy lints explicitly if needed) |
| **Panic/placeholder guards** | Compiler defaults | Adds restriction lints: `unwrap_used = "warn"`, `expect_used = "warn"`, `panic = "warn"`, `todo = "warn"` |
| **Anti-suppression** | `allow_attributes = "warn"`, `allow_attributes_without_reason = "warn"` | Same, enforced with `-D warnings` |
| **Doc verification** | `cargo check` + `cargo clippy` | Adds `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps` |

### Why `#[expect(..., reason = "...")]` beats `#[allow(...)]`

`#[allow(clippy::too_many_arguments)]` silences the warning permanently,
even years later when the function has only two arguments left.
`#[expect(clippy::cast_possible_truncation, reason = "protocol header length is bounded by u16::MAX")]`
documents the invariant and triggers `unfulfilled_lint_expectations` as soon as the cast disappears.
Pairing `clippy::allow_attributes` and `clippy::allow_attributes_without_reason` in `Cargo.toml`
turns every suppression into a self-expiring, documented contract.

## 3. Mutually exclusive Cargo features

`cargo clippy --workspace --all-targets --all-features` fails to compile when a crate exposes
mutually exclusive features (for example, `rustls-tls` vs. `native-tls`,
or `tokio-runtime` vs. `async-std-runtime`) with `compile_error!` guards.
When a crate has mutually exclusive features:

1. Never use `--all-features` in `lefthook.yml` or CI.
2. Run `--no-default-features` plus an explicit matrix of valid feature combinations:

```sh
cargo clippy --workspace --all-targets --no-default-features --features runtime-tokio -q --message-format=short -- -D warnings
cargo clippy --workspace --all-targets --no-default-features --features runtime-async-std -q --message-format=short -- -D warnings
```

3. Use `cargo hack` (`--feature-powerset` with `--mutually-exclusive-features`) only if the feature space grows too large to list manually.

## 4. Rustdoc sections for public APIs

Per the Rust API Guidelines, document public items with `///` (and crate/module roots with `//!`)
using standard headings when applicable:

- `# Errors` — every function returning `Result` explains its failure variants;
- `# Panics` — every function that can panic documents the trigger condition;
- `# Safety` — every `unsafe fn` states the caller invariants required for soundness;
- `# Examples` — short compilable usage examples for primary entrypoints.

Run `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps` to catch broken `[Type]` intra-doc links,
private-item links from public docs, and malformed HTML tags.

## 5. Hook runner alternatives

- **`lefthook` (default):** single binary with zero runtime dependencies;
  runs fast `cargo fmt --all -- --check` on `pre-commit` and `cargo check` + `cargo clippy` on `pre-push`.
- **`pre-commit` / `prek`:** declarative `.pre-commit-config.yaml` choice for polyglot repositories
  already sharing a single `pre-commit` hook runner across languages.
- **`cargo-husky` (`rhysd/cargo-husky`):** pure-Rust `[dev-dependencies]` option
  that installs Git hooks automatically on the first `cargo test` run when no external hook manager is wanted.

## 6. Legacy codebase adoption

1. **One-shot formatting:** run `cargo fmt --all` in a single dedicated commit
   and add its commit SHA to `.git-blame-ignore-revs`
   (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).
2. **Incremental workspace rollout:** add `[workspace.lints]` in the root `Cargo.toml`,
   and opt existing member crates into `[lints] workspace = true` one crate per PR
   (rather than weakening root lints or scattering `#[allow]` across the workspace).
