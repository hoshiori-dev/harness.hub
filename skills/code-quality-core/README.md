---
tags:
  - code-quality
  - formatting
  - linting
  - typecheck
  - git-hooks
  - ci
  - composable
based-on:
  - https://editorconfig.org/
  - https://github.com/editorconfig-checker/editorconfig-checker
  - https://github.com/evilmartians/lefthook
  - https://pre-commit.com/
  - https://github.com/j178/prek
  - https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions
  - https://docs.gitlab.com/ci/yaml/workflow/
---

# Code Quality Core

A composable harness design for the static code-quality layer of a software repository:
formatting, linting, typechecking and compiler checks, documentation and inline comment style,
EditorConfig, Git hook enforcement, and GitHub Actions or GitLab CI quality gates.

## Why a separate core layer

Coding agents fail at code quality in predictable ways.
If you put formatting rules in `AGENTS.md` prose, agents spend context reading them and still drift.
If a linter or typechecker is slow or noisy, agents waste turns parsing banners or reach for `# noqa`,
`@ts-ignore`, or `git commit --no-verify` to make a check appear green.

Keeping cross-language enforcement rules in one composable entry lets any project pair this baseline
with the language and config entries it actually uses,
without repeating hook setup, suppression policies, or CI gate architecture in every stack.

## Scope and boundaries

This entry governs only the shared static code-quality layer:

- **Included:** keeping mechanical style in deterministic tools,
  public API doc-comments and why-only inline comments,
  strict type boundaries and zero dead code,
  cross-language anti-suppression and anti-bypass rules,
  compact CLI output, `baseline` vs. `strict` tiers,
  greenfield vs. legacy adoption (`.git-blame-ignore-revs` or changed-files ratchets),
  EditorConfig governance, single-runner Git hooks,
  and least-privilege GitHub Actions and GitLab CI quality gates.
- **Left open:** language-specific formatters, linters, and compiler flags
  (handled by companion entries),
  plus unit, integration, and end-to-end testing, secret scanning, deployment and release,
  container sandboxing, branching and pull-request workflows,
  and general `AGENTS.md` line budgets.

Pair this core with whichever companion entries match your repository:
[code-quality-python](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-python),
[code-quality-web](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-web),
[code-quality-go](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-go),
[code-quality-rust](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-rust),
[code-quality-cpp](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-cpp),
[code-quality-csharp](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-csharp),
[code-quality-markdown](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-markdown),
[code-quality-shell](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-shell),
and [code-quality-config](https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-config).

## Questions to settle before building

Before adapting [SKILL.md](SKILL.md) and its templates into your repository,
decide five things with your coding agent:

1. **Strictness tier:** start at `baseline` (high-signal correctness, formatting, and bug-finding rules)
   or `strict` (stricter type narrowing, complexity limits, and mandatory public doc-comments)?
2. **Adoption path:** greenfield enforcement from commit one,
   a single legacy reformat commit listed in `.git-blame-ignore-revs`,
   or a changed-files ratchet?
3. **Single Git hook runner:** `lefthook`, `pre-commit` / `prek`, `husky` + `lint-staged`, or `husky.net`?
4. **CI host and execution mode:** GitHub Actions, GitLab CI, or both,
   and Mode A (local-parity commands), Mode B (`pre-commit` / `prek` plus separate typecheck),
   or Mode C (SHA-pinned official config-reading GitHub Actions)?
5. **Partial staging vs. auto-fix:** check-only `pre-commit` hooks (safe with `git add -p`)
   or auto-fixing hooks with `stage_fixed: true`?

## Reference files and templates

- [Agent Clean-Code Discipline](references/agent-clean-code.md):
  tool-first style enforcement, doc-comments vs. why-only inline comments,
  strict type boundaries, dead-code removal, cross-language suppression rules,
  compact CLI output, `baseline` vs. `strict` tiers, and legacy adoption.
- [EditorConfig and Git Hooks](references/editorconfig-and-hooks.md):
  EditorConfig governance and `editorconfig-checker`,
  single-hook-runner selection by ecosystem,
  staged `pre-commit` speed budgets vs. `pre-push` full-tree checks,
  and check-only vs. `stage_fixed: true` trade-offs.
- [CI Quality Pipelines](references/ci-pipelines.md):
  the three CI execution modes, least-privilege GitHub Actions (`permissions: {}`,
  `persist-credentials: false`, no `pull_request_target`, `quality-gate` without `paths:` filters),
  and GitLab CI (`workflow: rules:`, modular `include:`, `<IMAGE_DIGEST>`,
  marker-artifact summary gates).
- Reference templates under `assets/`:
  [editorconfig](assets/editorconfig),
  [lefthook.yml](assets/lefthook.yml),
  [pre-commit-config.yaml](assets/pre-commit-config.yaml),
  [github-quality.yml](assets/github-quality.yml),
  and [gitlab-quality.yml](assets/gitlab-quality.yml).
