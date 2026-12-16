---
name: code-quality-config
description: >-
  [Harness Markdown] Composable code-quality harness for configuration and data
  files (JSON/JSONC, YAML, TOML, XML/SVG, INI/properties/.env.example). Pairs
  Biome, yamlfmt/yamllint, taplo, xmllint, and editorconfig-checker with
  clean-code rules, hooks, and CI gates, leaving tests, secrets, and branching
  open. Use when designing or auditing config/data quality checks; not for
  application-code linting or routine config edits.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Config and Data Files Code Quality

## Scope, Premises, and Deliberate Omissions

This document defines the **configuration and structured data quality layer** of an agent harness:
formatting, syntax validation, optional schema checking, comment discipline, EditorConfig rules,
Git hooks, and CI gates for JSON/JSONC, YAML, TOML, XML/SVG, and INI-family files.
It composes with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and the project's general engineering harness,
and only the format families present in a repository need to be enabled.

Three failure modes drive the design:

- **Silent parser traps corrupt deployments without compile errors:**
  duplicate keys in JSON or YAML silently overwrite earlier entries;
  YAML 1.1 turns unquoted `on`, `off`, `yes`, and `no` into booleans;
  trailing commas or comments break strict `.json` parsers.
- **Unaligned formatters and linters cause infinite hook loops:**
  `yamlfmt` defaults to 1 space before inline comments (`pad_line_comments: 1`)
  whereas `yamllint` defaults to 2 (`min-spaces-from-content: 2`),
  so both must share one spacing configuration to prevent oscillation.
- **INI-family formats have no single standard dialect:**
  syntax for INI, `.properties`, and `.env.example` varies across parsers,
  so an opinionated reformatter risks breaking comments or quoting;
  encoding, line endings, trailing whitespace, and final newlines (`editorconfig-checker`) are enforced instead.

- **Governed here:**
  JSON/JSONC (`Biome` default; `Prettier`, `dprint`, `jq empty` alternatives),
  YAML (`yamlfmt` + `yamllint` aligned with zero comment-spacing conflict),
  TOML (`taplo`; `tombi`, `dprint` alternatives),
  XML/SVG/project XML (`xmllint --noout` + `dprint`/`Prettier`, noting `.csproj`/`.props` delegation to `CSharpier`),
  INI/`.editorconfig`/`.properties`/`.env.example` (`editorconfig-checker` + optional `dotenv-linter` strictly on `.env.example`),
  optional `check-jsonschema`, comment hygiene, `.editorconfig` defaults and exceptions,
  anti-suppression rules, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI gates.
- **Deliberately left open:**
  cross-language clean-code and hook architecture (`code-quality-core`),
  secret scanning of real `.env` files or config trees,
  application test suites, container sandboxing, branching/PR workflows,
  and general `AGENTS.md` line budgets.
  Language-specific manifests (`pyproject.toml`, `Cargo.toml`, `package.json`) also follow their respective ecosystem harnesses.

## Format Toolchains and Rules

Mechanical formatting for JSON, YAML, and TOML lives in tool configurations rather than `AGENTS.md` prose.
Every format enforces zero duplicate mapping keys (`yamllint` `key-duplicates`, `taplo lint`, `Biome`),
UTF-8 without BOM, LF line endings (`end_of_line = lf`),
and tool default line widths unless a team explicitly chooses otherwise.
Comment hygiene matches format capability:
strict `.json` carries no comments (`.jsonc` is used only where the consumer supports JSON with comments),
and comment-capable formats (YAML, TOML, XML, INI) explain *why* a non-default threshold or override exists rather than narrating standard keys.

Select one canonical tool per format family present in the repository;
alternatives, schema options, and edge cases are documented in
[references/styles-and-tools.md](references/styles-and-tools.md):

- **JSON / JSONC (`Biome` default):**
  `biome check .` distinguishes strict `.json` from `.jsonc` automatically,
  rejects comments and trailing commas in `.json`,
  and validates syntax and formatting in one pass (`biome check --write .` to auto-fix).
  Alternatives: `Prettier`, `dprint` (`dprint-plugin-json`), or `jq empty <file>` for pure syntax checks without Node or Rust tools.
- **YAML (`yamlfmt` + `yamllint` default):**
  - *Format:* `yamlfmt` (static Go binary from `google/yamlfmt` via GitHub releases or `go install`—not PyPI, zero Node dependency),
    checked via `yamlfmt -lint .` and fixed via `yamlfmt .`,
    configured from [assets/yamlfmt](assets/yamlfmt) (`indent: 2`, `pad_line_comments: 2`, `line_ending: lf`, `retain_line_breaks: true`).
  - *Lint:* `yamllint -f parsable .` (Python package `adrienverge/yamllint`, compact `file:line:col: [severity] message (rule)` output),
    configured from [assets/yamllint.yml](assets/yamllint.yml)
    (`comments.min-spaces-from-content: 2`, `indentation.spaces: 2`, `key-duplicates: enable`, `truthy` enabled).
    Matching `pad_line_comments: 2` with `min-spaces-from-content: 2` ensures formatting never introduces lint warnings.
  - *Alternatives:* `Biome v2` (YAML support), `Prettier`, or `dprint` (`g-plane/pretty_yaml`, single-maintainer community plugin) when already installed, paired with `yamllint` for `truthy` and duplicate-key rules.
- **TOML (`taplo` default):**
  `taplo fmt --check` and `taplo lint` (`taplo fmt` to auto-fix) run from a single Rust binary (`tamasfe/taplo` via crates.io `taplo-cli` or GitHub releases; avoid the stale `@taplo/cli` npm package) with built-in SchemaStore validation.
  Configured from [assets/taplo.toml](assets/taplo.toml) (default `column_width = 100`, `indent_string = "  "`).
  Alternatives: `tombi` (official on PyPI, npm, and GitHub releases—not `cargo install tombi`) or `dprint` (`dprint-plugin-toml`).
- **XML / SVG / project XML (`xmllint` + `dprint`/`Prettier`):**
  `xmllint --noout <files>` (`libxml2-utils` or OS equivalent) validates well-formedness,
  paired with `dprint` (`g-plane/markup_fmt`, single-maintainer community plugin) or `Prettier` (`@prettier/plugin-xml`) for formatting.
  In .NET repositories, `.csproj`, `.props`, and `.targets` may delegate XML formatting to `CSharpier` rather than running two formatters.
- **INI / `.editorconfig` / `.properties` / `.env.example`:**
  `editorconfig-checker` (`ec`, Go binary) enforces UTF-8, LF, trailing whitespace, and final newlines across incompatible INI dialects.
  Optionally run `dotenv-linter` (official on crates.io and GitHub releases—not PyPI or npm) strictly on `.env.example` templates;
  real `.env` files are never committed.
- **Optional schema validation (`strict` tier):**
  add `check-jsonschema` against built-in, local, or SchemaStore schemas for CI workflows, OpenAPI specs, or custom application configs.
- **EditorConfig alignment:**
  [assets/editorconfig-config](assets/editorconfig-config) sets
  `indent_style = space`, `indent_size = 2`, `charset = utf-8`, `end_of_line = lf`,
  `insert_final_newline = true`, and `trim_trailing_whitespace = true`,
  with explicit 4-space exceptions for `.csproj`, `.props`, and `pom.xml`.
- **Legacy adoption:**
  normalize existing files in one clean formatting commit recorded in `.git-blame-ignore-revs`,
  or gate changed config files first (`git diff --name-only origin/main...HEAD`) until legacy files are cleaned up.

## Local Verification, Hooks, and CI Gates

Install only the tools matching config formats present in the repository,
pinned via lockfile, tool manifest, or digest-pinned container layer.
Run checks from fastest to slowest with compact diagnostic flags so agent context stays uncluttered:

1. **Auto-format locally:**
   `biome check --write .` (JSON/JSONC), `yamlfmt .` (YAML), `taplo fmt` (TOML).
2. **Verify check-only parity:**
   - `biome check --reporter=summary .` (or `biome check .`)
   - `yamlfmt -lint .` and `yamllint -f parsable .`
   - `taplo fmt --check` and `taplo lint`
   - `xmllint --noout <xml-svg-files>`
   - `editorconfig-checker` (plus `dotenv-linter .env.example` when enabled)
3. **Optional `strict` schema validation:**
   `check-jsonschema --builtin-schema vendor.github-workflows .github/workflows/*.yml` (or project schemas).

Anti-suppression and gate parity apply across local runs, hooks, and CI:
inline suppressions (`# yamllint disable-line rule:...`, `// biome-ignore ...`) must name the specific rule and state why;
`--no-verify` hook bypasses and exit-code masking (`|| true`, `continue-on-error: true`, `allow_failure: true`) are forbidden.

- **Git hooks (`pre-commit` / `prek` or `lefthook`):**
  [assets/pre-commit-config-files.yaml](assets/pre-commit-config-files.yaml) wires `pre-commit` / `prek`
  (or use `lefthook` staged-file commands for active formats, observing the `git add -p` partial-staging trade-off from `code-quality-core`).
- **CI execution modes (select one; Mode A default):**
  - *Mode A (default — local-parity CLI):* CI runs check-only commands directly (`biome check`, `yamlfmt -lint`, `yamllint -f parsable`, `taplo fmt --check` + `taplo lint`, `xmllint --noout`, `ec`) for active formats.
  - *Mode B (`pre-commit` / `prek` all-files):* CI runs `pre-commit run --all-files --show-diff-on-failure` so hook config is the single gate definition.
  - *Mode C (GitHub-only SHA-pinned official actions):* e.g., `biomejs/setup-biome@<COMMIT_SHA>` paired with CLI `yamllint` reading `.yamllint.yml`.
- **Platform security and summary gates:**
  [assets/github-config-quality.yml](assets/github-config-quality.yml) enforces GitHub Actions least privilege
  (top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`, `pull_request` + default-branch `push`,
  never `pull_request_target`, `<COMMIT_SHA>` pinning, and a `quality-gate` job with `if: always()` without `paths:` filters when required by branch protection).
  [assets/gitlab-config-quality.yml](assets/gitlab-config-quality.yml) enforces GitLab CI `workflow: rules:`, `<IMAGE_DIGEST>` pinning, `allow_failure: false`, and a summary gate job.

## Governance, Drift Prevention, and Adoption Choices

- **Repository `AGENTS.md` pointer:**
  record which config formats exist in the repository,
  whether YAML `truthy` exempts `on:` keys,
  whether `.csproj`/`.props` delegate to `CSharpier`,
  and the task-runner commands—without duplicating format rules in prose.
- **Authority boundaries:**
  agents may run formatters (`yamlfmt .`, `taplo fmt`, `biome check --write`),
  fix syntax and lint violations,
  and add rule-specific inline suppressions with an explicit *why* comment.
  Human maintainers approve `.yamlfmt`/`.yamllint.yml`/`taplo.toml` rule relaxations,
  `truthy` key exceptions, schema exclusions, CI gate changes, `--no-verify` exceptions,
  and `.git-blame-ignore-revs` bulk reformat commits.
- **Keep-in-sync contracts and periodic hygiene:**
  keep `.yamlfmt` (`indent`, `pad_line_comments`, `line_ending`) aligned with `.yamllint.yml` (`indentation`, `comments.min-spaces-from-content`, `new-lines`),
  `.editorconfig` `indent_size` aligned with formatter configs (including 4-space `.csproj`/`.props`/`pom.xml` exceptions),
  local tool versions aligned with `.pre-commit-config.yaml` and CI pinned binaries,
  and bulk reformat SHAs recorded in `.git-blame-ignore-revs`.
  Review `# yamllint disable` and `// biome-ignore` waivers quarterly and delete stale schema exclusions.
- **Decisions to settle before scaffolding:**
  which formats live in the repository (JSON/JSONC, YAML, TOML, XML/SVG, INI/`.env.example`),
  standalone `yamlfmt` + `yamllint` + `taplo` + `Biome` vs. consolidating onto existing `Prettier` / `dprint`,
  whether YAML `truthy` keeps `check-keys: true` (requiring quoted `"on":`) or sets `check-keys: false` for GitHub Actions workflows,
  `baseline` vs. `strict` (`check-jsonschema`, `dotenv-linter` on `.env.example`) and legacy bulk reformat vs. changed-files ratchet,
  and hook runner (`pre-commit`/`prek` vs. `lefthook`) plus CI Mode A, B, or C.

## Reference Templates

Template filenames under `assets/` omit leading dots for portability;
restore the exact target dot-names when adapting them into a repository,
omitting files for unused formats or CI platforms:

| Reference asset | Target path in repository | Role |
| --- | --- | --- |
| [assets/editorconfig-config](assets/editorconfig-config) | `.editorconfig` | Data/config indentation (`2` spaces default; `4` spaces for `.csproj`, `.props`, `pom.xml`), UTF-8, LF |
| [assets/yamlfmt](assets/yamlfmt) | `.yamlfmt` | `yamlfmt` formatter config aligned to `yamllint` |
| [assets/yamllint.yml](assets/yamllint.yml) | `.yamllint.yml` | `yamllint` linter config (`pad_line_comments: 2`, `key-duplicates`, `truthy`) |
| [assets/taplo.toml](assets/taplo.toml) | `taplo.toml` | `taplo` TOML formatter and SchemaStore lint config |
| [assets/pre-commit-config-files.yaml](assets/pre-commit-config-files.yaml) | `.pre-commit-config.yaml` | `pre-commit` / `prek` hooks across active config formats |
| [assets/github-config-quality.yml](assets/github-config-quality.yml) | `.github/workflows/config-quality.yml` | Least-privilege GitHub Actions workflow (Modes A/B/C and `quality-gate`) |
| [assets/gitlab-config-quality.yml](assets/gitlab-config-quality.yml) | `.gitlab-ci.yml` | Digest-pinned GitLab CI pipeline with `workflow: rules:` and `quality-gate` |

## References

- `Biome`: JSON and JSONC formatter and linter:
  <https://biomejs.dev/>
- `google/yamlfmt`: Go YAML formatter (`basic` formatter, `indent`, `pad_line_comments`, `line_ending`):
  <https://github.com/google/yamlfmt>
- `adrienverge/yamllint`: YAML linter (`key-duplicates`, `truthy`, `comments`, `parsable` output):
  <https://github.com/adrienverge/yamllint>
- `tamasfe/taplo`: TOML formatter, linter, and SchemaStore validator:
  <https://taplo.tamasfe.dev/>
- `editorconfig-checker`: cross-format `.editorconfig` conformance checker:
  <https://github.com/editorconfig-checker/editorconfig-checker>
- `dotenv-linter`: linter for `.env.example` template files:
  <https://github.com/dotenv-linter/dotenv-linter>
- `check-jsonschema`: CLI JSON Schema validator for YAML/JSON/TOML configs:
  <https://github.com/python-jsonschema/check-jsonschema>
- `code-quality-core`: shared clean-code, EditorConfig, Git hook, and CI pipeline patterns:
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
