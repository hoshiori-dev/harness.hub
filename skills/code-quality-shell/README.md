---
tags:
  - code-quality
  - shell
  - bash
  - formatting
  - linting
  - composable
based-on:
  - https://google.github.io/styleguide/shellguide.html
  - https://github.com/mvdan/sh
  - https://github.com/koalaman/shellcheck
---

# Shell and Bash Code Quality

A composable harness design for shell scripts (`bash` and POSIX `sh`) covering formatting, static analysis, syntax checks, script and function headers, EditorConfig line endings, Git hooks, and CI pipelines.
It leaves unit testing (`bats`), secret scanning, container sandboxing, and branching rules to the rest of your harness.

## Why shell scripts fail quietly

Unquoted variables, ignored subshell errors, and Windows CRLF line endings break production hooks and CI runners far from the machine where an agent wrote the script.
Manual review misses subtle word-splitting bugs or bashisms in `/bin/sh` scripts, and ad-hoc formatting makes shell diffs harder to read than application code.
Pairing `shfmt`, `shellcheck`, `bash -n` (or `sh -n`), and strict LF EditorConfig rules turns shell maintenance into a deterministic check before any script runs.

## Scope and boundaries

This design covers only shell script formatting, static linting, syntax verification, and documentation headers so it composes cleanly with `code-quality-core` and your language harnesses:

- **Included:** Google Shell Style Guide defaults (Bash, 2-space indent, `[[ ]]`, `local`, `lower_snake_case`, `set -euo pipefail`) and strict POSIX `sh` alternatives (`#!/bin/sh`, `set -eu`, `checkbashisms`), `shfmt`, `shellcheck`, syntax checks, script/function doc headers, `.editorconfig` LF enforcement, Git hooks, and GitHub Actions plus GitLab CI gates.
- **Left open:** shell test frameworks (`bats-core`, `shunit2`), secret scanning, container privilege boundaries, release packaging, and general `AGENTS.md` budgets.

## Decisions to settle first

Before scaffolding configuration from [SKILL.md](SKILL.md), settle these choices with your coding agent:

1. **Shell dialect:** target Bash with Google Shell Style Guide (`#!/usr/bin/env bash`, `set -euo pipefail`, recommended for internal tooling), or strict POSIX `sh` (`#!/bin/sh`, `set -eu`, plus `checkbashisms` for container/embedded portability)?
2. **Indentation:** keep the Google 2-space default (`shfmt -i 2 -ci -bn`), or adopt 4-space (`-i 4`) or tabs (`-i 0`)?
3. **Lint tier:** start at `baseline` (`shellcheck -f gcc -S warning`) or `strict` (`-S style -x`, plus `checkbashisms` for POSIX `sh`)?
4. **Legacy rollout:** reformat existing scripts once and add that commit to `.git-blame-ignore-revs`, or ratchet checks onto changed scripts first while leaving old scripts tracked in `.shellcheckrc`?
5. **Hooks and CI mode:** run `pre-commit`/`prek` or `lefthook`, and run CI via direct CLI parity (Mode A, default), `pre-commit --all-files` (Mode B), or SHA-pinned official actions on GitHub (Mode C)?

## Files in this entry

- [SKILL.md](SKILL.md): the complete composable shell code-quality design.
- [Style Guides, Tooling, and Tiers](references/styles-and-tools.md): Google Shell Style Guide vs. strict POSIX `sh`, `shfmt` and `shellcheck` options, doc-header templates, anti-suppression rules, and legacy adoption.
- [EditorConfig Template](assets/editorconfig-shell): target `.editorconfig` snippet enforcing LF line endings so CRLF never breaks Linux shebangs.
- [ShellCheck Configuration](assets/shellcheckrc): target `.shellcheckrc` baseline configuration.
- [Pre-commit Hooks](assets/pre-commit-shell.yaml): target `.pre-commit-config.yaml` hook snippet for `shfmt` and `shellcheck`.
- [GitHub Actions Workflow](assets/github-shell-quality.yml): target `.github/workflows/shell-quality.yml` demonstrating Mode A, Mode B, Mode C, and least privilege.
- [GitLab CI Pipeline](assets/gitlab-shell-quality.yml): target `.gitlab-ci.yml` with digest-pinned image and quality gate.
