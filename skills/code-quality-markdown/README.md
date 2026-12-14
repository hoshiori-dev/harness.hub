---
tags:
  - code-quality
  - markdown
  - documentation
  - formatting
  - linting
  - composable
based-on:
  - https://github.com/rvben/rumdl
  - https://github.com/DavidAnson/markdownlint-cli2
  - https://developers.google.com/style/
  - https://sembr.org/
---

# Markdown Code Quality

A composable harness design for repositories that treat Markdown as maintained source rather than throwaway notes.
It pins down CommonMark and GitHub Flavored Markdown formatting, structural linting, EditorConfig settings, Git hooks, and CI checks, while leaving tests, secret scanning, deployment, and branching rules to the rest of your harness.

## Why Markdown drifts without a tool

Broken headings, untagged code blocks, and trailing spaces rarely fail a build, so agents and people copy them forward until documentation rots.
Asking an agent in prose to "wrap cleanly and keep headings tidy" burns prompt space and still drifts across sessions.
A single Rust binary—`rumdl`—checks and formats the tree in milliseconds without pulling Node into a Python, Go, or Rust repository, while Semantic Line Breaks keep Git diffs readable without forcing hard 80-column reflows.

## Scope and boundaries

This design covers only the Markdown quality layer so you can pair it with `code-quality-core` and your language-specific entries:

- **Included:** CommonMark + GFM and Google Developer Documentation Style Guide alignment, `rumdl` as the default linter and formatter (with `markdownlint-cli2` + Prettier and `dprint` as documented alternatives), structural and frontmatter hygiene, `.editorconfig` trailing-whitespace alignment, local Git hooks, and GitHub Actions plus GitLab CI pipelines.
- **Left open:** prose tone and spellchecking or link checking (optional `typos`/`cspell` and `lychee` are noted, not gated by default), unit tests, secret scanning, container sandboxing, branching, and `AGENTS.md` line budgets.

## Decisions to settle first

Before generating files from [SKILL.md](SKILL.md), settle these choices with your coding agent:

1. **Line wrapping:** disable `MD013` and break lines at punctuation or semantic boundaries (`sembr`), or enforce a fixed 80-, 100-, or 120-column limit?
2. **Toolchain:** adopt `rumdl` as the standalone Rust default, or use `markdownlint-cli2` (with Prettier disabled on conflicting layout rules) if Node and Prettier already govern the repository?
3. **Hard line breaks:** forbid invisible two-space line breaks (`MD009` `br_spaces = 0` with `trim_trailing_whitespace = true`), or allow them and turn trailing-whitespace trimming off for Markdown?
4. **Tier and rollout:** start at `baseline` or `strict` (adding prose/link checks manually or in CI), and on an existing repo pick either one bulk format commit recorded in `.git-blame-ignore-revs` or a changed-files ratchet?
5. **Hooks and CI mode:** run `pre-commit`/`prek`, `lefthook`, or `husky + lint-staged`, and run CI with direct CLI parity (Mode A, default), `pre-commit --all-files` (Mode B), or a SHA-pinned official action on GitHub (Mode C)?

## Files in this entry

- [SKILL.md](SKILL.md): the complete composable Markdown quality design.
- [Style Guides, Tooling, and Tiers](references/styles-and-tools.md): CommonMark + GFM vs. Google Developer Documentation Style Guide, `rumdl` vs. `markdownlint-cli2` + Prettier vs. `dprint`, `MD009`/`MD013` interactions, anti-suppression rules, and legacy adoption.
- [EditorConfig Template](assets/editorconfig-markdown): target `.editorconfig` section for `*.md` and `*.markdown`.
- [rumdl Configuration](assets/rumdl.toml): target `rumdl.toml` for GFM with `MD013` disabled.
- [markdownlint-cli2 Configuration](assets/markdownlint-cli2.jsonc): target `.markdownlint-cli2.jsonc` alternative when Node is already present.
- [Pre-commit Hooks](assets/pre-commit-markdown.yaml): target `.pre-commit-config.yaml` hook snippet using `rumdl`.
- [GitHub Actions Workflow](assets/github-markdown-quality.yml): target `.github/workflows/markdown-quality.yml` template showing least privilege and the three CI modes.
- [GitLab CI Pipeline](assets/gitlab-markdown-quality.yml): target `.gitlab-ci.yml` template with digest-pinned image and summary gate.
