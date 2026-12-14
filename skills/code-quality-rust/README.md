---
tags:
  - code-quality
  - rust
  - clippy
  - rustfmt
  - formatting
  - linting
  - git-hooks
  - ci
  - composable
based-on:
  - https://doc.rust-lang.org/style-guide/
  - https://rust-lang.github.io/api-guidelines/
  - https://doc.rust-lang.org/clippy/
  - https://doc.rust-lang.org/rustfmt/
  - https://doc.rust-lang.org/rustdoc/
---

# Rust Code Quality

A composable design for formatting, Clippy linting, typechecking,
rustdoc verification, and CI quality gates in Rust 2024 crates and workspaces.

## Why Rust still needs explicit harness rules

`rustc` catches memory and type errors at compile time,
yet agents still slip on style edition drift, silent `#[allow(...)]` attributes
that outlive the code they suppressed, broken `rustdoc` links,
and slow `pre-commit` hooks that rebuild an entire workspace on every commit.
Pinning `style_edition = "2024"`, enforcing `#[expect(..., reason = "...")]` in `Cargo.toml`,
and splitting fast formatting from full Clippy checks removes those leaks early.

## Scope and boundaries

This entry covers only Rust code quality and pairs with `code-quality-core`
and your repository's general engineering harness:

- **Included:** Official Rust Style Guide and Rust API Guidelines alignment,
  `rustfmt` (`edition = "2024"`, `style_edition = "2024"`, `max_width = 100`),
  `Cargo.toml` `[lints.rust]` and `[lints.clippy]` (`baseline` vs. `strict`),
  `cargo check --workspace`, `cargo clippy --workspace`, and `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps`,
  rustdoc sections and `#[expect(..., reason = "...")]` discipline,
  EditorConfig, `lefthook` hooks, and GitHub Actions or GitLab CI gates.
- **Left open:** running `cargo test`, security advisories (`cargo-audit`/`cargo-deny`),
  secret scanning, release publishing, container sandboxing, and `AGENTS.md` budgets.

## Decisions to settle before scaffolding

Read [SKILL.md](SKILL.md) with your coding agent and settle five choices first:

1. **Workspace vs. single crate:** configure `[workspace.lints]` with `[lints] workspace = true`
   in members, or package-level `[lints]` in a single-crate `Cargo.toml`?
2. **Lint tier:** `baseline` (`all` Clippy group plus `allow_attributes` and `allow_attributes_without_reason`)
   or `strict` (adding `pedantic`, `unwrap_used`, `expect_used`, and `missing_docs`)?
3. **Feature matrix:** can `cargo clippy` run with `--all-features`,
   or do mutually exclusive Cargo features require an explicit feature matrix?
4. **Hook runner:** `lefthook` (default, sub-second `pre-commit` format check and `pre-push` Clippy),
   `pre-commit`/`prek`, or `cargo-husky`?
5. **CI mode:** local-parity commands (default), `pre-commit`/`prek` plus a Rust check job,
   or `actions-rust-lang/setup-rust-toolchain` with problem matchers on GitHub?

## Reference and template files

- [Style, Clippy Tiers, and Feature Matrix Guide](references/styles-and-tools.md):
  Rust 2024 `style_edition` behavior, `baseline` vs. `strict` `[lints]` rules,
  mutually exclusive feature matrices, rustdoc conventions, and legacy adoption.
- [EditorConfig template](assets/editorconfig-rust):
  4-space indentation (`indent_style = space`, `indent_size = 4`, `max_line_length = 100`) for `.editorconfig`.
- [rustfmt configuration](assets/rustfmt.toml):
  Rust 2024 style edition and 100-column width for `rustfmt.toml`.
- [Cargo lints snippet](assets/cargo-lints.toml):
  `[workspace.lints]` / `[lints]` baseline configuration with strict tier options for `Cargo.toml`.
- [Lefthook config](assets/lefthook-rust.yml):
  fast `pre-commit` `cargo fmt` check and `pre-push` `cargo check` / `cargo clippy` for `lefthook.yml`.
- [GitHub Actions workflow](assets/github-rust-quality.yml):
  least-privilege Rust quality workflow covering Mode A default and Mode C optional setup.
- [GitLab CI pipeline](assets/gitlab-rust-quality.yml):
  digest-pinned Rust quality jobs and required gate pattern for `.gitlab-ci.yml`.
