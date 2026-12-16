---
name: code-quality-rust
description: >-
  [Harness Markdown] Composable code-quality harness for Rust 2024 crates and
  workspaces. Covers rustfmt, Cargo.toml [lints] and Clippy rules, cargo check
  and RUSTDOCFLAGS doc gates, #[expect] anti-suppression, lefthook hooks, and
  CI gates, leaving tests, secrets, and releases open. Use when designing or
  auditing Rust static quality gates; not for routine Rust crate development.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Rust Code Quality

This design governs only the **Rust static code-quality layer** of a repository harness:
style and API conventions, `rustfmt` formatting, `Cargo.toml` lint tables and Clippy checks,
compiler typechecking, `rustdoc` enforcement, suppression hygiene,
EditorConfig, Git hooks, and CI quality gates.
It pairs with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
for cross-language clean-code discipline
and leaves orthogonal repository layers to the project's general harness.

- **Governed here:** Official Rust Style Guide and Rust API Guidelines alignment,
  `rustfmt.toml` (`edition = "2024"`, `style_edition = "2024"`, `max_width = 100`),
  `Cargo.toml` `[lints.rust]` and `[lints.clippy]` (`baseline` vs. `strict`),
  `cargo check --workspace --all-targets`, `cargo clippy --workspace --all-targets`,
  `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps`,
  rustdoc sections and `#[expect(..., reason = "...")]` enforcement,
  EditorConfig (`indent_style = space`, `indent_size = 4`),
  `lefthook` Git hooks, and GitHub Actions / GitLab CI Rust quality gates.
- **Deliberately omitted:** test execution (`cargo test`, doctests, or `nextest`),
  vulnerability and license audits (`cargo-audit` / `cargo-deny`),
  secret scanning, crate publishing, container sandboxing,
  branching rules, and `AGENTS.md` budgets or routing slots.

## Formatting, Cargo Lints, and Suppression Hygiene

Follow the [Official Rust Style Guide](https://doc.rust-lang.org/style-guide/)
and the [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
for naming (`PascalCase` types, `snake_case` functions and modules, `SCREAMING_SNAKE_CASE` constants),
trait implementations (`Debug`, `Clone`, `Default`, `From`), and structured error types.
Lint group tuning and Cargo feature-matrix guidance are detailed in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **Formatting lives entirely in `rustfmt`, never in prose.**
  Because Rust 2024 separates language edition from formatting rules,
  setting `edition = "2024"`, `style_edition = "2024"`, and community default `max_width = 100`
  in `rustfmt.toml` ([assets/rustfmt.toml](assets/rustfmt.toml))
  locks formatting independently of compiler parsing changes across toolchain bumps.
  Pair it with `.editorconfig` ([assets/editorconfig-rust](assets/editorconfig-rust):
  `indent_style = space`, `indent_size = 4`, `max_line_length = 100`, LF).
  Verify with `cargo fmt --all -- --check` and apply locally with `cargo fmt --all`;
  never write brace, wrapping, or import-sorting prose in `AGENTS.md`.
- **Declare compiler and Clippy lints centrally in `Cargo.toml`.**
  Putting `[workspace.lints.rust]` and `[workspace.lints.clippy]` in the workspace `Cargo.toml`
  (inherited by every member via `[lints] workspace = true`, or `[lints]` in a single-crate repo)
  enforces uniform rules across all targets without scattering `#![warn(...)]` attributes across `lib.rs` and `main.rs`.
  Set `priority = -1` on lint groups (`all`, `pedantic`) so individual overrides at default `priority = 0`
  take precedence without Cargo priority conflicts ([assets/cargo-lints.toml](assets/cargo-lints.toml)).
  - **`baseline` (default):** `all = { level = "warn", priority = -1 }`,
    `allow_attributes = "warn"`, `allow_attributes_without_reason = "warn"`,
    and `[lints.rust]` `unsafe_op_in_unsafe_fn = "warn"`.
  - **`strict`:** adds `pedantic = { level = "warn", priority = -1 }`,
    curated restriction lints (`unwrap_used`, `expect_used`, `panic`, `todo`),
    and `[lints.rust]` `missing_docs = "warn"` for public crates.
- **Require `#[expect(..., reason = "...")]` instead of bare `#[allow(...)]`.**
  Bare `#[allow(...)]` attributes rot silently after refactors.
  Enabling `clippy::allow_attributes` and `clippy::allow_attributes_without_reason`
  forces every suppression to use Rust 1.81+ `#[expect(lint, reason = "...")]`,
  which automatically fails via `unfulfilled_lint_expectations` once the guarded condition disappears.
- **Types, dead code, and documentation hygiene.**
  Prefer explicit domain newtypes and typed `Result` errors over stringly-typed errors or `.unwrap()`,
  and treat `dead_code` / `unused` warnings as errors (`-D warnings`).
  Write `///` doc comments on items and `//!` at crate/module roots following Rustdoc conventions
  with `# Errors`, `# Panics`, `# Safety`, and `# Examples` sections where applicable.
  Restrict inline `//` comments to *why* an invariant, `unsafe` precondition, or design trade-off holds.

## Toolchain Pinning, Verification Loop, and Gates

- **Toolchain and build caching.**
  Pin the Rust toolchain channel and required components (`components = ["rustfmt", "clippy"]`)
  in `rust-toolchain.toml` so local shells, hooks, and CI runners run identical compiler and Clippy versions.
  Install `lefthook` (fast single binary; `pre-commit` / `prek` is an alternative for polyglot repos)
  and `editorconfig-checker` (`ec`).
  Cache Cargo registry, git dependencies, and `target/` incremental artifacts in CI
  (`Swatinem/rust-cache` on GitHub Actions or `$CARGO_HOME` + `target/` on GitLab CI)
  without sharing mutable caches across untrusted forks.
- **Compact diagnostics and full-target coverage.**
  Pass `-q --message-format=short` to `cargo check` and `cargo clippy`
  so agents receive dense `file:line:col: level: message` lines instead of multi-line ASCII frames.
  Always pass `--workspace` from the workspace root (to include crates outside Cargo's default members)
  and `--all-targets` (libraries, binaries, examples, benches, and test targets)
  so un-linted test or example modules cannot break builds later.
  Keep `AGENTS.md` free of style prose; route agents only to `Cargo.toml`, `rustfmt.toml`, `.editorconfig`,
  and the authoritative Rust documentation.

**Local verification order (fastest to heaviest):**

1. **Format and EditorConfig (sub-second):**
   `cargo fmt --all -- --check` (or `cargo fmt --all` to fix) and `editorconfig-checker` on modified files.
2. **Compiler typecheck across all targets:**
   `cargo check --workspace --all-targets -q --message-format=short`.
3. **Clippy static analysis across targets and features:**
   `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`
   (if the crate defines mutually exclusive Cargo features, replace `--all-features`
   with the explicit valid feature matrix described in [references/styles-and-tools.md](references/styles-and-tools.md)).
4. **Rustdoc verification (library and public crates):**
   `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps --all-features`
   (or compatible feature sets) to catch broken intra-doc links and invalid doc syntax.

**Git hooks (`lefthook.yml`):**
because `cargo clippy` compiles metadata across targets and takes seconds to minutes,
[assets/lefthook-rust.yml](assets/lefthook-rust.yml) splits hooks by latency:
`pre-commit` runs `cargo fmt --all -- --check` and `editorconfig-checker` on `{staged_files}` in under a second,
while `pre-push` runs `cargo check --workspace --all-targets -q --message-format=short`
and `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`.

**CI execution modes:**

- **Mode A (default — local-parity CLI):** CI runs `cargo fmt --all -- --check`,
  `cargo check --workspace --all-targets -q --message-format=short`,
  `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`,
  and `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps`.
- **Mode B (`pre-commit` / `prek` hybrid):** runs lightweight `pre-commit run --all-files --show-diff-on-failure`
  for formatting and EditorConfig alongside a dedicated Rust `typecheck-clippy-and-doc` job.
- **Mode C (GitHub Actions toolchain + matcher integration):**
  legacy `actions-rs/clippy-check` and `actions-rs/toolchain` are unmaintained and deprecated;
  pin `actions-rust-lang/setup-rust-toolchain@<COMMIT_SHA>`,
  which reads `rust-toolchain.toml`, installs `rustfmt`/`clippy`, manages cache,
  and registers Cargo/Clippy problem matchers for PR annotations while reading `Cargo.toml` and `rustfmt.toml`.

**CI security and gate invariants:**
never bypass hooks with `git commit --no-verify` or weaken jobs with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
The GitHub Actions template ([assets/github-rust-quality.yml](assets/github-rust-quality.yml))
sets top-level `permissions: {}`, job-level `contents: read`, `persist-credentials: false`,
triggers on `pull_request` and default-branch `push` (never `pull_request_target`),
and aggregates into a `quality-gate` job (`if: always()`) with no `paths:` filter on a required gate workflow.
The GitLab CI template ([assets/gitlab-rust-quality.yml](assets/gitlab-rust-quality.yml))
uses `workflow: rules:`, digest-pinned images (`<IMAGE_DIGEST>`),
no `allow_failure: true`, and a downstream marker-artifact summary gate.

## Governance, Maintenance, and Reference Assets

**Decision ownership:**
human maintainers decide single-crate (`[lints]`) vs. workspace (`[workspace.lints]`) layout,
`baseline` vs. `strict` lints (including `unwrap_used` and `missing_docs`),
mutually exclusive feature matrices, public-crate rustdoc strictness,
hook runner (`lefthook` vs. `pre-commit`/`prek`) and CI mode (A, B, or C),
`.git-blame-ignore-revs` one-shot reformats, and any lint relaxation or suppression exception.
Agents fix formatting, compiler warnings, Clippy diagnostics, and doc warnings
without introducing bare `#[allow(...)]` attributes or bypassing hooks.

**Keep in sync and prune drift:**

- **Toolchain upgrades:** bumping Rust in `rust-toolchain.toml` introduces new Clippy lints;
  run full `cargo clippy --workspace --all-targets ... -- -D warnings` in the upgrade PR
  and fix or explicitly `#[expect]` new findings.
- **Self-pruning suppressions:** `unfulfilled_lint_expectations` fails automatically
  whenever a refactor eliminates the condition an `#[expect(..., reason = "...")]` guarded.
- **Workspace member parity:** verify that every newly added workspace member declares `[lints] workspace = true`
  so it cannot silently opt out of `[workspace.lints]`.

**Reference-copy asset mapping:**
adapt placeholders (`<RUST_TOOLCHAIN>`, `<COMMIT_SHA>`, `<IMAGE_DIGEST>`, `<ALPINE_VERSION>`)
to your `rust-toolchain.toml` and CI platform,
and keep only the CI template for the repository's forge:

| Reference asset | Target repository path |
| --- | --- |
| [assets/editorconfig-rust](assets/editorconfig-rust) | `.editorconfig` (4 spaces, max 100, LF) |
| [assets/rustfmt.toml](assets/rustfmt.toml) | `rustfmt.toml` (`edition`/`style_edition` 2024, width 100) |
| [assets/cargo-lints.toml](assets/cargo-lints.toml) | `Cargo.toml` (merge under `[workspace.lints]` or `[lints]`) |
| [assets/lefthook-rust.yml](assets/lefthook-rust.yml) | `lefthook.yml` (staged fmt + pre-push check/clippy) |
| [assets/github-rust-quality.yml](assets/github-rust-quality.yml) | `.github/workflows/code-quality.yml` |
| [assets/gitlab-rust-quality.yml](assets/gitlab-rust-quality.yml) | `.gitlab-ci.yml` (or modular include) |

## References

- The Rust Style Guide (<https://doc.rust-lang.org/style-guide/>):
  official formatting specification used by `rustfmt`.
- Rust API Guidelines (<https://rust-lang.github.io/api-guidelines/>):
  naming, traits, errors, and documentation standards.
- Clippy Documentation (<https://doc.rust-lang.org/clippy/>):
  lint groups (`correctness`, `suspicious`, `style`, `complexity`, `perf`, `pedantic`, `restriction`).
- `rustfmt` Documentation (<https://rust-lang.github.io/rustfmt/>):
  `edition`, `style_edition`, and `max_width` configuration.
- Cargo Reference (`[lints]` section) (<https://doc.rust-lang.org/cargo/reference/manifest.html#the-lints-section>):
  workspace and package lint configuration and `priority`.
- The Rustdoc Book (<https://doc.rust-lang.org/rustdoc/>):
  `///`, `//!`, intra-doc links, and lint flags.
- `actions-rust-lang/setup-rust-toolchain` (<https://github.com/actions-rust-lang/setup-rust-toolchain>):
  maintained GitHub Action for Rust toolchains and problem matchers.
- Lefthook (<https://github.com/evilmartians/lefthook>):
  fast single-binary Git hooks manager.
- `code-quality-core` (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  shared clean-code, EditorConfig, hook, and CI architecture.
