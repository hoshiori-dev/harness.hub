---
name: code-quality-rust
description: >-
  [HARNESS.md] A composable code-quality harness design for Rust 2024
  repositories. Governs the Official Rust Style Guide and API Guidelines,
  rustfmt formatting, Cargo.toml [lints] and Clippy rules, cargo check and
  RUSTDOCFLAGS doc verification, #[expect] anti-suppression, EditorConfig,
  lefthook Git hooks, and GitHub Actions or GitLab CI quality gates, leaving
  testing, secrets, releases, sandboxing, and general AGENTS.md budgets to
  companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Rust Code Quality

This design governs only the **Rust code-quality layer** of a repository harness:
style and API conventions, `rustfmt` formatting, `Cargo.toml` lint tables and Clippy checks,
compiler typechecking, `rustdoc` enforcement, suppression hygiene,
EditorConfig, Git hooks, and CI quality gates.
It pairs with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
for cross-language clean-code discipline
and leaves orthogonal repository layers to the project's main harness:

- **Governed here:** Official Rust Style Guide and Rust API Guidelines alignment,
  `rustfmt.toml` (`edition = "2024"`, `style_edition = "2024"`, `max_width = 100`),
  `Cargo.toml` `[lints.rust]` and `[lints.clippy]` (`baseline` vs. `strict`),
  `cargo check --workspace --all-targets`, `cargo clippy --workspace --all-targets`, and `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps`,
  rustdoc sections and `#[expect(..., reason = "...")]` enforcement,
  EditorConfig (`indent_style = space`, `indent_size = 4`),
  `lefthook` Git hooks, and GitHub Actions / GitLab CI Rust quality gates.
- **Left to companion designs or the project:**
  test execution (`cargo test`, doctests, or `nextest`), vulnerability/license audits (`cargo-audit`/`cargo-deny`),
  secret scanning, crate publishing, container sandboxing,
  branching rules, and `AGENTS.md` budgets or routing slots.

Human maintainers keep ownership of choosing `baseline` vs. `strict` lints,
defining mutually exclusive feature combinations, opting public crates into `missing_docs`,
and approving any lint relaxation or suppression policy exception.

## How to use this file

Read **Context** and settle **Open Questions** with the repository owner before depositing files.
Adapt placeholders (`<RUST_TOOLCHAIN>`, `<COMMIT_SHA>`, `<IMAGE_DIGEST>`, `<ALPINE_VERSION>`)
to your `rust-toolchain.toml` and CI platform,
and merge [assets/cargo-lints.toml](assets/cargo-lints.toml) into `Cargo.toml`
under `[workspace.lints]` (for workspaces) or `[lints]` (for single crates).
Strip unused CI templates when hosting on only one forge.

## Context

These premises shape every decision in this design:

- **Rust 2024 separates language edition from formatting rules.**
  Setting `style_edition = "2024"` in `rustfmt.toml` locks formatting behavior independently
  of compiler parsing changes, keeping local and CI formatting identical across toolchain bumps.
- **Compiler lint config belongs in `Cargo.toml`, not scattered crate headers.**
  Declaring `[workspace.lints.rust]` and `[workspace.lints.clippy]` in `Cargo.toml`
  (inherited via `[lints] workspace = true`) enforces uniform rules across every crate and target
  without repeating `#![warn(...)]` attributes across `lib.rs` and `main.rs` files.
- **Stale suppressions rot silently unless the compiler tracks them.**
  Rust 1.81+ `#[expect(lint, reason = "...")]` triggers `unfulfilled_lint_expectations`
  once refactored code stops violating the suppressed lint,
  whereas bare `#[allow(...)]` stays dead weight forever.
- **`cargo clippy` compiles metadata across targets and takes seconds to minutes.**
  Putting `cargo fmt --all -- --check` on `pre-commit` keeps commits sub-second,
  while `cargo check` and `cargo clippy` run on `pre-push` and CI where full builds belong.

## Invariants

1. **Formatting lives 100% in `rustfmt`, never in prose.**
   Never write brace, wrapping, or import-sorting instructions in `AGENTS.md`;
   `cargo fmt --all` with `rustfmt.toml` is the sole formatting authority.
2. **Suppressions use `#[expect(..., reason = "...")]`, never bare `#[allow(...)]`.**
   Enabling `clippy::allow_attributes` and `clippy::allow_attributes_without_reason`
   forces every exception to name a lint, state a reason,
   and fail automatically via `unfulfilled_lint_expectations` when no longer needed.
3. **All targets compile cleanly with `-D warnings` in CI and `pre-push`.**
   Use `--workspace` from the workspace root to include crates outside Cargo’s default members.
   Check `--all-targets` (libraries, binaries, examples, benches, and test targets)
   so dead or un-linted test/example modules cannot break builds later.
4. **Compact diagnostics preserve agent context.**
   Use `-q --message-format=short` for `cargo check` and `cargo clippy`
   so agents receive dense `file:line:col: level: message` lines instead of multi-line ASCII art.
5. **No gate bypasses.**
   Agents never run `git commit --no-verify`, add `|| true`,
   or set `continue-on-error: true` / `allow_failure: true` on quality jobs.

## Style

- **Style guide & API conventions:**
  Follow the [Official Rust Style Guide](https://doc.rust-lang.org/style-guide/)
  and the [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
  for naming (`PascalCase` types, `snake_case` functions/modules, `SCREAMING_SNAKE_CASE` constants),
  trait implementations (`Debug`, `Clone`, `Default`, `From`), and structured error types.
- **Formatting (`rustfmt`):**
  Configure `rustfmt.toml` with `edition = "2024"`, `style_edition = "2024"`,
  and community default `max_width = 100`.
  Verify compliance with `cargo fmt --all -- --check` (apply locally with `cargo fmt --all`).
- **Linting (`Cargo.toml` + `clippy`):**
  Set `[lints.clippy]` in `Cargo.toml` (`[workspace.lints.clippy]` in workspaces)
  using `priority = -1` on lint groups (`all`, `pedantic`) so individual overrides at default `priority = 0`
  take precedence without Cargo priority conflicts.
  In `baseline`, enable `all = { level = "warn", priority = -1 }`,
  `allow_attributes = "warn"`, `allow_attributes_without_reason = "warn"`,
  and `[lints.rust]` `unsafe_op_in_unsafe_fn = "warn"`.
  In `strict`, add `pedantic = { level = "warn", priority = -1 }`,
  curated restriction lints (`unwrap_used`, `expect_used`, `panic`, `todo`),
  and `missing_docs = "warn"` under `[lints.rust]` for public crates.
  See [references/styles-and-tools.md](references/styles-and-tools.md) for group tuning and feature matrices.
- **Doc comments and inline comments:**
  Use `///` on items and `//!` at crate/module roots following Rustdoc conventions
  with `# Errors`, `# Panics`, `# Safety`, and `# Examples` sections where applicable.
  Inline `//` comments state *why* an invariant, `unsafe` precondition, or design trade-off holds—never *what* the code does.
- **Strict types, dead code, and EditorConfig:**
  Prefer explicit domain newtypes and typed `Result` errors over stringly-typed errors or `.unwrap()`,
  keep `dead_code` / `unused` compiler warnings treated as errors (`-D warnings`),
  and configure `.editorconfig` with `indent_style = space`, `indent_size = 4`, and `max_line_length = 100`.

## File Structure

Deposit only the files the chosen forge and crate layout require;
target paths sit at the repository root (or `.github/workflows/`):

```text
.editorconfig                      <- from assets/editorconfig-rust (4 spaces, max 100, LF)
rustfmt.toml                       <- from assets/rustfmt.toml (edition/style_edition 2024, width 100)
Cargo.toml                         <- merge [workspace.lints] or [lints] from assets/cargo-lints.toml
lefthook.yml                       <- from assets/lefthook-rust.yml (staged fmt + pre-push check/clippy)
.git-blame-ignore-revs             <- optional: records one-shot cargo fmt commit SHA
.github/workflows/code-quality.yml <- from assets/github-rust-quality.yml (if GitHub Actions)
.gitlab-ci.yml                     <- from assets/gitlab-rust-quality.yml (if GitLab CI, or modular include)
```

Template and reference files carried in this entry:
- [assets/editorconfig-rust](assets/editorconfig-rust)
- [assets/rustfmt.toml](assets/rustfmt.toml)
- [assets/cargo-lints.toml](assets/cargo-lints.toml)
- [assets/lefthook-rust.yml](assets/lefthook-rust.yml)
- [assets/github-rust-quality.yml](assets/github-rust-quality.yml)
- [assets/gitlab-rust-quality.yml](assets/gitlab-rust-quality.yml)
- [references/styles-and-tools.md](references/styles-and-tools.md)

## Environment

- **Toolchain pinning:** pin the Rust toolchain channel and required components
  (`components = ["rustfmt", "clippy"]`) in `rust-toolchain.toml`
  so local shells, hooks, and CI runners run identical compiler and Clippy versions.
- **Hook runner:** install `lefthook` (fast single binary) and `editorconfig-checker` (`ec`);
  alternatives include `pre-commit` / `prek` (when paired with polyglot repos)
  or `cargo-husky` (`rhysd/cargo-husky`) for pure-Cargo automatic hook setup.
- **Build cache:** cache Cargo registry, git dependencies, and `target/` incremental artifacts
  in CI (for example `Swatinem/rust-cache` on GitHub Actions or `$CARGO_HOME` + `target/` on GitLab CI)
  without sharing mutable caches across untrusted forks.

## Knowledge

Route agents to these local files and authoritative references in `AGENTS.md`
without duplicating style prose:

- Repository `Cargo.toml` (`[lints]` / `[workspace.lints]`), `rustfmt.toml`, and `.editorconfig`;
- [The Rust Style Guide](https://doc.rust-lang.org/style-guide/)
  and [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/);
- [Clippy Lints Reference](https://doc.rust-lang.org/clippy/)
  and [Cargo Lints Table Reference](https://doc.rust-lang.org/cargo/reference/manifest.html#the-lints-section);
- [The Rustdoc Book](https://doc.rust-lang.org/rustdoc/) (intra-doc links and documentation lints).

## Feedback

Run checks from fastest to heaviest during inner-loop work:

1. **Format & EditorConfig check (sub-second):**
   `cargo fmt --all -- --check` (or `cargo fmt --all` to fix) and `editorconfig-checker` on modified files.
2. **Compiler typecheck across all targets (fast compact output):**
   `cargo check --workspace --all-targets -q --message-format=short`
3. **Clippy static analysis across targets & features:**
   `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`
   (if the crate defines mutually exclusive Cargo features, replace `--all-features`
   with the explicit valid feature matrix documented in [references/styles-and-tools.md](references/styles-and-tools.md)).
4. **Rustdoc verification (for library/public crates):**
   `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps --all-features`
   (or select compatible features explicitly) to catch broken intra-doc links and invalid doc syntax.

## Gates

Enforce deterministic checks across hooks and CI:

- **Git hooks (`lefthook.yml`):**
  `pre-commit` runs `cargo fmt --all -- --check` and `editorconfig-checker` on `{staged_files}`
  so commits stay under seconds.
  `pre-push` runs `cargo check --workspace --all-targets -q --message-format=short`
  and `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`.
- **Three CI execution modes:**
  - *Mode A (default, local-parity):* CI runs `cargo fmt --all -- --check`,
    `cargo check --workspace --all-targets -q --message-format=short`,
    `cargo clippy --workspace --all-targets --all-features -q --message-format=short -- -D warnings`,
    and `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps`.
  - *Mode B (`pre-commit` / `prek` hybrid):* lightweight `pre-commit run --all-files --show-diff-on-failure`
    (formatting and EditorConfig) plus a dedicated Rust `typecheck-clippy-and-doc` job.
  - *Mode C (GitHub Actions toolchain + matcher integration):* legacy `actions-rs/clippy-check` and
    `actions-rs/toolchain` are unmaintained and deprecated;
    instead pin `actions-rust-lang/setup-rust-toolchain@<COMMIT_SHA>` (which reads `rust-toolchain.toml`,
    installs `rustfmt`/`clippy`, manages cache, and registers Cargo/Clippy problem matchers
    for PR annotations while reading `Cargo.toml` and `rustfmt.toml`).
- **CI security & summary rules:**
  On GitHub Actions, set top-level `permissions: {}`, job-level `contents: read`,
  `persist-credentials: false` on checkout, trigger on `pull_request` and default-branch `push`
  (never `pull_request_target`), and aggregate into a `quality-gate` job (`if: always()`)
  with no `paths:` filter on a required gate workflow.
  On GitLab CI, use `workflow: rules:`, digest-pinned images (`<IMAGE_DIGEST>`),
  no `allow_failure: true`, and a downstream marker-artifact summary gate.

## Authority

- **Maintainers own policy:** selecting `baseline` vs. `strict` lints,
  choosing `unwrap_used`/`missing_docs` enforcement, defining feature matrices,
  recording `.git-blame-ignore-revs` reformats, and relaxing any rule in `Cargo.toml`.
- **Agents own compliance:** fixing formatting, compiler warnings, Clippy diagnostics,
  and doc warnings without adding bare `#[allow(...)]` attributes or bypassing hooks.

## Entropy

- **Toolchain edition & Clippy drift:** upgrading Rust in `rust-toolchain.toml` introduces new Clippy lints;
  run full `cargo clippy --workspace --all-targets ... -- -D warnings` in the upgrade PR and fix or explicitly `#[expect]` new findings.
- **Unfulfilled expectation pruning:** `unfulfilled_lint_expectations` fails automatically
  whenever a refactor removes the condition an `#[expect(..., reason = "...")]` guarded, keeping suppressions clean.
- **Workspace member parity:** check that every new crate added to a workspace declares `[lints] workspace = true`
  so it cannot silently opt out of `[workspace.lints]`.

## Open Questions

Settle these with the maintainer before depositing templates:

1. Is the repository a single crate (`[lints]`) or a Cargo workspace (`[workspace.lints]` + member `[lints] workspace = true`)?
2. Which lint tier applies now: `baseline` (`all` + `allow_attributes` + `allow_attributes_without_reason`)
   or `strict` (adding `pedantic`, `unwrap_used`, `expect_used`, `panic`, `missing_docs`)?
3. Does the crate expose mutually exclusive Cargo features that forbid `--all-features` and need a feature matrix?
4. Is the crate a public library requiring `RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps` and `missing_docs`,
   or an internal binary where public doc enforcement is lighter?
5. Which hook runner (`lefthook`, `pre-commit`/`prek`, or `cargo-husky`) and CI mode (Mode A, Mode B, or Mode C) fits the repository?

## References

- The Rust Style Guide — official formatting specification used by `rustfmt`:
  <https://doc.rust-lang.org/style-guide/>
- Rust API Guidelines — naming, traits, errors, and documentation standards:
  <https://rust-lang.github.io/api-guidelines/>
- Clippy Documentation — lint groups (`correctness`, `suspicious`, `style`, `complexity`, `perf`, `pedantic`, `restriction`):
  <https://doc.rust-lang.org/clippy/>
- `rustfmt` Documentation — `edition`, `style_edition`, and `max_width` configuration:
  <https://doc.rust-lang.org/rustfmt/>
- Cargo Reference (`[lints]` section) — workspace and package lint configuration and `priority`:
  <https://doc.rust-lang.org/cargo/reference/manifest.html#the-lints-section>
- The Rustdoc Book — `///`, `//!`, intra-doc links, and lint flags:
  <https://doc.rust-lang.org/rustdoc/>
- `actions-rust-lang/setup-rust-toolchain` — maintained GitHub Action for Rust toolchains and problem matchers:
  <https://github.com/actions-rust-lang/setup-rust-toolchain>
- Lefthook — fast single-binary Git hooks manager:
  <https://github.com/evilmartians/lefthook>
- `cargo-husky` — Cargo-native Git hook integration alternative:
  <https://github.com/rhysd/cargo-husky>
- Companion `code-quality-core` design — shared clean-code, EditorConfig, hook, and CI architecture:
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
