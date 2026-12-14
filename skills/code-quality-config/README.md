---
tags:
  - code-quality
  - config
  - json
  - yaml
  - toml
  - xml
  - composable
based-on:
  - https://github.com/biomejs/biome
  - https://github.com/google/yamlfmt
  - https://github.com/adrienverge/yamllint
  - https://github.com/tamasfe/taplo
  - https://github.com/editorconfig-checker/editorconfig-checker
---

# Config and Data Files Code Quality

A composable harness design for configuration and structured data files: JSON and JSONC, YAML, TOML, XML and SVG, and INI-style files (`.editorconfig`, `.properties`, `.env.example`).
It aligns formatting, syntax and schema checks, EditorConfig rules, Git hooks, and CI gates while leaving tests, secret scanning, deployment, and branching rules to the rest of your harness.

## Why config files silently break builds

One duplicate key in YAML, a trailing comma in strict `.json`, or an unquoted `on:` / `yes` interpreted as a boolean in YAML 1.1 can pass human skimming and break CI or production configuration at runtime.
Worse, pairing unaligned YAML tools creates endless hook loops where a formatter puts one space before `#` and a linter demands two.
This entry assigns each format one non-conflicting toolchain so agents and editors produce clean, valid config files on the first try.

## Scope and boundaries

This design governs only configuration and structured data files so it composes cleanly with `code-quality-core` and your language-specific entries:

- **Included:** JSON/JSONC (`Biome`), YAML (`yamlfmt` + `yamllint` with aligned comment padding), TOML (`taplo`), XML/SVG (`xmllint --noout` + `dprint` or Prettier, noting `.csproj`/`.props` delegation to `CSharpier`), INI/`.editorconfig`/`.properties`/`.env.example` (`editorconfig-checker` + optional `dotenv-linter` strictly on `.env.example`), optional `check-jsonschema`, `.editorconfig` rules, Git hooks, and GitHub Actions plus GitLab CI pipelines.
- **Left open:** secret scanning of real `.env` files, application test suites, container sandboxing, deployment, and general `AGENTS.md` line budgets.

## Decisions to settle first

Before scaffolding configuration from [SKILL.md](SKILL.md), settle these choices with your coding agent:

1. **Format footprint:** which config formats actually live in the repository (`JSON`/`JSONC`, `YAML`, `TOML`, `XML`/`SVG`, `INI`/`.env.example`) so you only install the matching checkers?
2. **YAML formatter vs. Node stack:** use standalone `yamlfmt` + `yamllint` (default, zero Node dependency), or consolidate JSON/YAML/XML onto `Biome` / `Prettier` / `dprint` when already present?
3. **YAML 1.1 `truthy` rule:** ban unquoted `yes`/`no`/`on`/`off` everywhere in YAML (strictest) or allow `on:` specifically as a mapping key (`check-keys: false` for GitHub Actions `on:`)?
4. **Tier and schema enforcement:** stick to `baseline` syntax + format + duplicate-key checks, or add `strict` JSON Schema validation (`taplo lint`, `check-jsonschema`)?
5. **Hooks and CI mode:** choose `pre-commit`/`prek` or `lefthook`, and run CI via direct CLI parity (Mode A, default), `pre-commit --all-files` (Mode B), or SHA-pinned official actions on GitHub (Mode C)?

## Files in this entry

- [SKILL.md](SKILL.md): the complete composable config and data file code-quality design.
- [Format Matrix, Tooling, and Tiers](references/styles-and-tools.md): per-format tool choices, `yamlfmt` + `yamllint` conflict prevention, YAML 1.1 traps, XML/INI rules, anti-suppression, and legacy adoption.
- [EditorConfig Template](assets/editorconfig-config): target `.editorconfig` sections (including the 4-space exception for `.csproj`, `.props`, and `pom.xml`).
- [yamlfmt Configuration](assets/yamlfmt): target `.yamlfmt` aligned to `yamllint`.
- [yamllint Configuration](assets/yamllint.yml): target `.yamllint.yml` aligned to `yamlfmt` comment spacing and duplicate-key checks.
- [Taplo Configuration](assets/taplo.toml): target `taplo.toml` for TOML formatting and schema linting.
- [Pre-commit Hooks](assets/pre-commit-config-files.yaml): target `.pre-commit-config.yaml` hook snippet across config formats.
- [GitHub Actions Workflow](assets/github-config-quality.yml): target `.github/workflows/config-quality.yml` demonstrating Mode A, Mode B, Mode C, and least privilege.
- [GitLab CI Pipeline](assets/gitlab-config-quality.yml): target `.gitlab-ci.yml` with digest-pinned image and quality gate.
