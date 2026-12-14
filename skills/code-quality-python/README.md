---
tags:
  - python
  - code-quality
  - ruff
  - ty
  - formatting
  - linting
  - typecheck
  - composable
based-on:
  - https://docs.astral.sh/ruff/
  - https://docs.astral.sh/ty/
  - https://peps.python.org/pep-0008/
  - https://peps.python.org/pep-0257/
  - https://google.github.io/styleguide/pyguide.html
---

# Python Code Quality

A composable code quality design for Python repositories covering formatting,
linting, static type checking, docstrings, inline comments, EditorConfig,
Git hooks, and CI quality gates.

## Why this layer exists

Python teams used to wire together four or five separate tools (`black`,
`isort`, `flake8`, `mypy`, `pydocstyle`), each with its own configuration file
and flag syntax.
On top of that drift, Ruff v0.16 expanded its default lint set from 59 rules
to 413 across 34 categories, so unpinned configs or accidental `select`
overrides now behave very differently across machines.
This entry settles one fast, Rust-first baseline—Ruff v0.16+ and `ty`—while
recording the exact knobs for strict teams and legacy migrations.

## Scope and boundaries

- **Included:** style guide selection (`PEP 8 + modern 120-column`, Google,
  or strict 79-column), `ruff format` and `ruff check` configuration,
  `ty` type checking, Google-style docstrings, why-only inline comments,
  rule-coded suppressions, `.editorconfig`, `pre-commit`/`prek` hooks,
  and three CI execution modes for GitHub Actions and GitLab CI.
- **Left open:** unit and integration test runners, secret scanning,
  packaging and release pipelines, container sandboxing, branching rules,
  and general `AGENTS.md` line budgets.

## Defaults at a glance

- **Format and lint:** `ruff>=0.16` with `line-length = 120` and `lint.select`
  left unset in `baseline` so all 413 v0.16+ default rules stay active;
  `strict` tier adds `D`, `S`, `N`, `ANN`, `PT`, and `TCH` via `extend-select`.
- **Type check:** `ty check` configured under `[tool.ty]` in `pyproject.toml`,
  with `basedpyright`, `pyright`, `mypy`, and `pyrefly` documented as alternatives.
- **Docs and suppressions:** PEP 257 with Google-style docstrings;
  inline ignores require a specific rule code and reason (`# noqa: <CODE>  # reason`,
  `# ty: ignore[<rule>]  # reason`).
- **Hooks and CI:** `pre-commit` or `prek` locally; check-only parity jobs
  in CI using quiet, concise flags (`--quiet`, `--output-format concise`).

## Files in this entry

- [SKILL.md](SKILL.md): complete composable design and decision rationale.
- [Style Guides, Tools, and Tier Reference](references/styles-and-tools.md):
  style guide trade-offs, Ruff v0.16+ rule guide, type checker comparisons,
  and legacy adoption paths.
- Templates ready to adapt: [editorconfig-python](assets/editorconfig-python),
  [pyproject-quality.toml](assets/pyproject-quality.toml),
  [pre-commit-python.yaml](assets/pre-commit-python.yaml),
  [github-python-quality.yml](assets/github-python-quality.yml),
  and [gitlab-python-quality.yml](assets/gitlab-python-quality.yml).
