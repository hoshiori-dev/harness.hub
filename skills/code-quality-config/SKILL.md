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

This file defines only the **configuration and data files quality layer** of an agent harness:
the formatting, syntax validation, schema checking, comment discipline, EditorConfig rules,
Git hooks, and CI gates for JSON/JSONC, YAML, TOML, XML/SVG, and INI-family files.
It is a partial, composable reference—paired with `code-quality-core`
(at `https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core`)
and the project's general engineering harness—and is not loaded by agents on ordinary tasks.

Because hub designs compose, this design governs only configuration and structured data files:

- **Governed here:** JSON and JSONC (`Biome` default; `Prettier`/`dprint`/`jq empty` alternatives),
  YAML (`yamlfmt` + `yamllint` aligned with zero comment-spacing conflict),
  TOML (`taplo`; `tombi`/`dprint` alternatives),
  XML/SVG/project XML (`xmllint --noout` + `dprint`/`Prettier`, noting `.csproj`/`.props` delegation to `CSharpier`),
  INI/`.editorconfig`/`.properties`/`.env.example` (`editorconfig-checker` + optional `dotenv-linter` strictly on `.env.example`),
  optional `check-jsonschema`, comment hygiene, `.editorconfig` defaults and exceptions,
  anti-suppression rules, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI gates.
- **Left to the project or companion designs:**
  general clean-code conventions and hook architecture (`code-quality-core`),
  secret scanning of `.env` or config trees, application test suites,
  container sandboxing, branching/PR workflow, and general `AGENTS.md` budgets.

These configuration quality choices stay with a human maintainer:

- choosing standalone tools (`yamlfmt` + `yamllint`, `taplo`, `Biome`) vs. consolidating onto `Prettier` or `dprint`;
- deciding whether YAML `truthy` rejects unquoted `on:` keys globally or exempts GitHub Actions `on:`;
- gating schema validation (`taplo lint`, `check-jsonschema`) in `strict` mode;
- approving suppressed rules or bulk reformatting commits (`.git-blame-ignore-revs`).

## How to use this file

Adopt only the format sections that exist in your repository;
do not install XML or TOML tools for a project with no XML or TOML files.
Template filenames under [assets/](assets/yamlfmt) omit leading dots to keep this entry portable;
state the exact target dot-names when placing them into a repository
(`.editorconfig`, `.yamlfmt`, `.yamllint.yml`, `taplo.toml`, `.pre-commit-config.yaml`,
`.github/workflows/config-quality.yml`, `.gitlab-ci.yml`).
Read **Context** first, settle **Open Questions** with the project owner,
and adapt the templates rather than copying files blindly.
Nothing in this file authorises an action;
agent permissions follow the project's own authority rules.

## Context

Every rule below rests on these conditions;
revisit the design where a condition differs in your repository:

- **Silent parser traps corrupt deployments without compile errors.**
  Duplicate keys in JSON or YAML overwrite earlier keys silently;
  YAML 1.1 turns unquoted `on`, `off`, `yes`, and `no` into booleans;
  trailing commas or comments break strict `.json` parsers.
- **Formatter-linter mismatches cause infinite loops.**
  `yamlfmt` defaults to 1 space before inline comments (`pad_line_comments: 1`)
  while `yamllint` defaults to 2 (`min-spaces-from-content: 2`);
  both must be configured from the same spacing number so neither rejects the other's output.
- **Some config formats have no single standard dialect.**
  INI, `.properties`, and `.env.example` syntax varies across parsers,
  so an opinionated reformatter risks breaking comments or quoting;
  enforce encoding, line endings, trailing whitespace, and final newlines (`editorconfig-checker`) instead.
- **Orthogonal context (external to this design):**
  preventing real `.env` secrets from entering Git belongs to secret scanning,
  while language-specific manifests (`pyproject.toml`, `Cargo.toml`, `package.json`) also obey their ecosystem harnesses.

## Invariants

1. **Mechanical formatting lives in tools, never in prose.**
   Never spend `AGENTS.md` space describing JSON comma placement, YAML indentation,
   or TOML table alignment; enforce them with `Biome`, `yamlfmt`, `taplo`, and `.editorconfig`.
2. **Comment hygiene matches format capability.**
   Never write comments in strict `.json` (use `.jsonc` only where the consumer explicitly supports JSON with comments);
   in comment-capable formats (YAML, TOML, XML, INI), comment *why* a non-default threshold or override exists, never narrating *what* standard keys mean.
3. **Zero duplicate keys, UTF-8 without BOM, and LF line endings.**
   Reject duplicate mapping keys (`yamllint` `key-duplicates`, `taplo lint`, `Biome`),
   enforce UTF-8 without BOM and `end_of_line = lf`,
   and keep tool default line widths unless a team explicitly chooses otherwise.
4. **No conflicting formatter and linter settings.**
   Align `yamlfmt` (`pad_line_comments: 2`, `indent: 2`, `line_ending: lf`)
   with `yamllint` (`comments.min-spaces-from-content: 2`, `indentation.spaces: 2`)
   so formatting never introduces lint warnings.
5. **No bare suppressions, hook bypasses, or real `.env` commits.**
   Inline suppressions (such as `# yamllint disable-line rule:...` or `// biome-ignore ...`)
   must name the specific rule and state why; never bypass hooks with `--no-verify`,
   and run `dotenv-linter` strictly on `.env.example` templates—never commit real `.env` files.
6. **Local parity with CI.**
   Run identical check-only commands locally, in hooks, and in CI
   without `|| true`, `continue-on-error: true`, or `allow_failure: true`.

## Style

Pick one canonical tool per format family present in the repository;
see [references/styles-and-tools.md](references/styles-and-tools.md) for alternatives, schema options, and edge cases.

- **JSON / JSONC (`Biome` default):**
  Run `biome check .` (distinguishes strict `.json` from `.jsonc` automatically, rejects comments/trailing commas in `.json`,
  and validates syntax + formatting in one pass; auto-fix with `biome check --write .`).
  Alternatives: `Prettier`, `dprint` (`dprint-plugin-json`), or `jq empty <file>` for pure syntax checks without Node/Rust tools.
- **YAML (`yamlfmt` + `yamllint` default):**
  - Format: `yamlfmt` (single Go binary, zero Node dependency):
    check with `yamlfmt -lint .`, fix with `yamlfmt .`, config [assets/yamlfmt](assets/yamlfmt) -> target `.yamlfmt`
    (`indent: 2`, `pad_line_comments: 2`, `line_ending: lf`, `retain_line_breaks: true`).
  - Lint: `yamllint -f parsable .` (compact `file:line:col: [severity] message (rule)` output),
    config [assets/yamllint.yml](assets/yamllint.yml) -> target `.yamllint.yml`
    (`comments.min-spaces-from-content: 2`, `key-duplicates: enable`, `truthy` enabled).
  - Alternatives: `Biome v2` (YAML support), `Prettier`, or `dprint` (`g-plane/pretty_yaml`, single-maintainer community plugin) when already in repo; pair with `yamllint` for `truthy` and duplicate-key rules.
- **TOML (`taplo` default):**
  Run `taplo fmt --check` and `taplo lint` (single Rust binary with built-in SchemaStore validation from `taplo-cli` on crates.io or GitHub releases; auto-fix with `taplo fmt`, and avoid the stale `@taplo/cli` npm package).
  Config [assets/taplo.toml](assets/taplo.toml) -> target `taplo.toml` (keep default `column_width = 100`, `indent_string = "  "`).
  Alternatives: `tombi` (official on PyPI, npm, and GitHub releases — not `cargo install tombi`) or `dprint` (`dprint-plugin-toml`).
- **XML / SVG / project XML (`xmllint` + `dprint`/`Prettier`):**
  Validate well-formedness with `xmllint --noout <files>`,
  and format generic XML/SVG with `dprint` (`g-plane/markup_fmt`, single-maintainer community plugin) or `Prettier` (`@prettier/plugin-xml`).
  Note: `.csproj`, `.props`, and `.targets` files in .NET repositories may delegate XML formatting to `CSharpier` instead of running two formatters.
- **INI / `.editorconfig` / `.properties` / `.env.example`:**
  Run `editorconfig-checker` (`ec`) for consistent UTF-8, LF, trailing whitespace, and final-newline hygiene
  rather than forcing an opinionated INI reformatter across incompatible INI dialects.
  Optionally run `dotenv-linter` strictly on `.env.example` templates.
- **Optional schema validation (`strict` tier):**
  add `check-jsonschema` (against local or SchemaStore schemas) for CI workflows, OpenAPI specs, or custom app configs.
- **EditorConfig alignment:**
  [assets/editorconfig-config](assets/editorconfig-config) -> target `.editorconfig` sets
  `indent_style = space`, `indent_size = 2`, `charset = utf-8`, `end_of_line = lf`, `insert_final_newline = true`, `trim_trailing_whitespace = true`,
  with explicit 4-space exceptions for `.csproj`, `.props`, and `pom.xml`.
- **Legacy adoption:**
  Run one clean formatting commit recorded in `.git-blame-ignore-revs`
  or gate changed config files first (`git diff --name-only origin/main...HEAD`) until legacy files are normalized.

## File Structure

Paths below show where each template from `assets/` lands inside a target repository;
omit config files for formats the repository does not contain:

```text
.editorconfig                       from assets/editorconfig-config (data/config file sections)
.yamlfmt                            from assets/yamlfmt (yamlfmt formatter configuration)
.yamllint.yml                       from assets/yamllint.yml (yamllint linter configuration)
taplo.toml                          from assets/taplo.toml (taplo TOML format + lint config)
.pre-commit-config.yaml             hook integration from assets/pre-commit-config-files.yaml (or lefthook.yml)
.github/workflows/config-quality.yml  GitHub Actions workflow from assets/github-config-quality.yml
.gitlab-ci.yml                      GitLab CI pipeline from assets/gitlab-config-quality.yml
```

## Environment

Install only the tools matching config formats present in the repository, pinned by lockfile, tool manifest, or digest-pinned container layer:

- **`biome`:** standalone binary or pinned `package.json` dependency for JSON/JSONC.
- **`yamlfmt` + `yamllint`:** static Go binary (`google/yamlfmt` via GitHub releases or `go install` — not PyPI) + Python package (`adrienverge/yamllint`) for YAML.
- **`taplo`:** static Rust binary (`tamasfe/taplo`, published on GitHub releases and crates.io as `taplo-cli`; avoid stale npm `@taplo/cli`) for TOML.
- **`xmllint` + `editorconfig-checker` (`ec`):** `libxml2-utils` (or OS equivalent) and Go binary (`editorconfig-checker`) for XML and `.editorconfig` hygiene; add `dotenv-linter` (official on crates.io and GitHub releases — not PyPI or npm) or `check-jsonschema` only when opted into.

## Knowledge

Include a short neutral pointer in the project's `AGENTS.md` (keeping general line budgets in the core harness):

- **Authoritative tool documentation:**
  - `Biome` (<https://biomejs.dev/>) for JSON vs. JSONC handling;
  - `yamlfmt` (<https://github.com/google/yamlfmt>) and `yamllint` (<https://github.com/adrienverge/yamllint>) for YAML formatting and `truthy`/`key-duplicates` rules;
  - `taplo` (<https://taplo.tamasfe.dev/>) for TOML formatting and SchemaStore linting;
  - `editorconfig-checker` (<https://github.com/editorconfig-checker/editorconfig-checker>), `dotenv-linter` (<https://github.com/dotenv-linter/dotenv-linter>), and `check-jsonschema` (<https://github.com/python-jsonschema/check-jsonschema>).
- **Project-local rule:** list which formats live in the repository, whether YAML `truthy` exempts `on:` keys,
  and whether `.csproj`/`.props` delegate to `CSharpier`.

## Feedback

Run checks in fast-to-slow order using compact diagnostic flags so agent context stays clean:

1. **Auto-format locally:**
   `biome check --write .` (JSON/JSONC), `yamlfmt .` (YAML), `taplo fmt` (TOML).
2. **Verify check-only parity (compact output):**
   - `biome check --reporter=summary .` (or `biome check .`)
   - `yamlfmt -lint .` and `yamllint -f parsable .`
   - `taplo fmt --check` and `taplo lint`
   - `xmllint --noout <xml-svg-files>`
   - `editorconfig-checker` (plus `dotenv-linter .env.example` if present)
3. **Optional `strict` schema check:**
   `check-jsonschema --builtin-schema vendor.github-workflows .github/workflows/*.yml` (or project schemas).

## Gates

Enforce config quality on commit and in CI so malformed or conflicting config edits never merge:

- **Git hooks (`pre-commit` / `prek` or `lefthook`):**
  Use [assets/pre-commit-config-files.yaml](assets/pre-commit-config-files.yaml) for `pre-commit` / `prek`
  (or `lefthook` staged-file commands for the repo's active formats; note the `git add -p` partial-staging caveat in `code-quality-core`).
  Never bypass hooks with `--no-verify`.
- **Three CI execution modes (select one, Mode A default):**
  - **Mode A (default — local-parity CLI):** CI runs check-only commands directly (`biome check`, `yamlfmt -lint`, `yamllint -f parsable`, `taplo fmt --check` + `taplo lint`, `xmllint --noout`, `ec`) for the formats present.
  - **Mode B (`pre-commit` / `prek` all-files):** CI runs `pre-commit run --all-files --show-diff-on-failure` so hook config is the single gate definition.
  - **Mode C (optional GitHub-only SHA-pinned official actions):** e.g., `biomejs/setup-biome@<COMMIT_SHA>` paired with CLI `yamllint` reading `.yamllint.yml`.
- **GitHub Actions and GitLab CI hygiene:**
  Use [assets/github-config-quality.yml](assets/github-config-quality.yml) for GitHub Actions
  (`permissions: {}` at top level, job `contents: read`, `persist-credentials: false`, `pull_request` + default-branch `push`,
  never `pull_request_target`, no `|| true` or `continue-on-error: true`, `<COMMIT_SHA>` pinning,
  and a `quality-gate` summary job with `if: always()` without `paths:` filters when required by branch protection).
  Use [assets/gitlab-config-quality.yml](assets/gitlab-config-quality.yml) for GitLab CI
  (`workflow: rules:`, `<IMAGE_DIGEST>`, no `allow_failure: true`, and summary gate job).

## Authority

- **Agents** may run formatters (`yamlfmt .`, `taplo fmt`, `biome check --write`), fix syntax/lint violations,
  and add rule-specific inline suppressions carrying an explicit *why* comment.
- **Human maintainers** approve `.yamlfmt`/`.yamllint.yml`/`taplo.toml` rule relaxations,
  `truthy` key exceptions, schema exclusions, CI gate changes, `--no-verify` exceptions, and `.git-blame-ignore-revs` bulk formatting commits.

## Entropy

- **Keep in sync:**
  - `.yamlfmt` (`indent`, `pad_line_comments`, `line_ending`) <-> `.yamllint.yml` (`indentation`, `comments.min-spaces-from-content`, `new-lines`);
  - `.editorconfig` `indent_size` <-> formatter configs (including 4-space `.csproj`/`.props`/`pom.xml` exceptions);
  - local tool versions <-> `.pre-commit-config.yaml` and CI pinned binaries;
  - bulk reformat commits <-> `.git-blame-ignore-revs`.
- **Periodic hygiene:**
  review `# yamllint disable` and `// biome-ignore` waivers quarterly and delete stale schema exclusions.

## Open Questions

Settle these before writing files into a repository:

- **Active formats:** which of JSON/JSONC, YAML, TOML, XML/SVG, and INI/`.env.example` exist in the repo?
- **Toolchain consolidation:** use standalone `yamlfmt` + `yamllint` + `taplo` + `Biome` (recommended), or reuse `Prettier` / `dprint` across formats if already installed?
- **YAML `truthy` strictness:** keep `check-keys: true` (requiring quotes on `"on":`) or set `check-keys: false` for GitHub Actions workflows?
- **Tier & legacy strategy:** stay on `baseline` or enforce `strict` (`check-jsonschema`, `dotenv-linter` on `.env.example`), and choose bulk reformat + `.git-blame-ignore-revs` vs. changed-files ratchet?
- **Hook runner & CI mode:** choose `pre-commit`/`prek` vs. `lefthook`, and CI Mode A (local-parity CLI), Mode B (`pre-commit --all-files`), or Mode C (SHA-pinned GitHub Actions)?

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
