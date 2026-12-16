---
name: code-quality-python
description: >-
  [Harness Markdown] Composable Python code-quality harness covering Ruff
  (v0.16+), ty static typechecking, PEP 8/120-column layout, Google docstrings,
  agent clean-code discipline, EditorConfig, pre-commit/prek hooks, and
  GitHub/GitLab CI gates, leaving tests, secrets, and general repo budgets open.
  Use when designing or auditing Python static quality gates; not for routine
  Python coding or pytest suite authoring.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Python Code Quality

This design covers only the **Python static quality layer** of an engineering harness:
formatting, linting, static type checking, docstring and comment conventions,
EditorConfig settings, local Git hooks, and CI quality pipelines.
It is a partial, composable reference meant to pair with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and a repository's general harness.

- **Governed here:** Python style guide choice, `ruff format` and `ruff check`
  (targeting Ruff v0.16+ defaults and `baseline` vs. `strict` tiers),
  `ty` static type checking and alternatives, PEP 257 docstrings,
  why-only inline comments, dead-code removal, coded suppressions,
  `.editorconfig`, `pre-commit`/`prek` hooks, legacy adoption paths,
  and GitHub Actions plus GitLab CI quality workflows.
- **Deliberately omitted:** unit and integration test suites,
  secret scanning, dependency security auditing, packaging and release publishing,
  container sandboxing, branching and pull-request governance,
  and general `AGENTS.md` line or token budgets.

## Style, Tooling, and the Ruff v0.16+ Baseline

Inconsistent formatting, bare `# type: ignore` waivers, and unpinned linter defaults
look minor in one change but compound across months into noisy diffs and eroding type coverage.
Style guide comparisons, Ruff rule tuning, type-checker trade-offs, and docstring alternatives
are documented in [references/styles-and-tools.md](references/styles-and-tools.md).

- **Formatting belongs solely in tools, never in prose.**
  `ruff format` is the single formatting authority;
  never repeat indentation, quote, or import-sorting prose inside `AGENTS.md`.
- **PEP 8 with 120-column layout by default.**
  Default to PEP 8 conventions with 4-space indentation and `line-length = 120`
  (aligned across [assets/editorconfig-python](assets/editorconfig-python)
  and [assets/pyproject-quality.toml](assets/pyproject-quality.toml)).
  Explicit type annotations, generic signatures, and descriptive names wrap awkwardly at 79–88 columns,
  splitting single arguments across three or four lines and obscuring diffs,
  while 120 columns remains readable in side-by-side reviews on modern screens.
  Projects targeting strict CPython/stdlib parity or narrow terminals can opt into
  **PEP 8 strict 79-column** or the **Google Python Style Guide** (80 columns, 4-space indent, Google docstrings).
- **Astral Rust stack default (`ruff format` + `ruff check`, pinned `ruff>=0.16`).**
  One binary and one `[tool.ruff]` section in `pyproject.toml` cover formatting,
  import sorting (`I`), bug detection (`B`), upgrades (`UP`), and simplification (`SIM`) in milliseconds
  (compared against `black`, `flake8` + `isort`, and `pylint` in [references/styles-and-tools.md](references/styles-and-tools.md)).
- **Preserve Ruff v0.16+ defaults by leaving `select` unset.**
  Ruff v0.16 expanded its unconfigured default rule set from 59 rules to 413 rules
  spanning 34 categories (`E4`/`E7`/`E9`, `F`, `B`, `UP`, `SIM`, `C4`, `DTZ`, `I`, `RUF`, and more).
  Because setting `[tool.ruff.lint] select = [...]` replaces the entire 413-rule default set
  rather than adding to it, copying pre-0.16 `select` snippets silently discards hundreds of checks.
  - **`baseline` (default):** pin `ruff>=0.16` (for example `ruff>=0.16,<0.17` in dev dependencies)
    and leave `[tool.ruff.lint] select` unset.
    Add explicit `ignore` entries only when a rule conflicts with `ruff format` or an intentional invariant,
    always with a TOML comment explaining why.
  - **`strict`:** keep `select` unset and add
    `extend-select = ["D", "S", "N", "ANN", "PT", "TCH"]` to enable
    PEP 257 docstrings (`D`), Bandit security checks (`S`), PEP 8 naming (`N`),
    type-annotation enforcement (`ANN`), pytest-style lints (`PT`),
    and `TYPE_CHECKING`-block import hygiene (`TCH`).
- **Modern runtime alignment.**
  This design assumes modern Python (`>=3.10` or `>=3.11`) where `X | Y` unions,
  structural pattern matching, and standard-library generics are valid.
  Projects supporting older Python releases must synchronize `[project] requires-python`,
  `[tool.ruff] target-version`, and `[tool.ty.environment] python-version`
  with the runtime installed locally and in CI so standard-library stubs and third-party types resolve identically.

## Static Typing, Docstrings, and Suppression Discipline

- **Default static type checker: `ty`.**
  Use Astral's Rust type checker `ty` (`ty check`, configured under `[tool.ty]` in
  [assets/pyproject-quality.toml](assets/pyproject-quality.toml)),
  which reads `pyproject.toml` directly, infers target Python version from `project.requires-python`,
  and supports gradual adoption via `[tool.ty] baseline`.
  Select `basedpyright`, `pyright`, `mypy`, or `pyrefly` when an existing codebase depends on
  their plugin ecosystem or strict-mode rules ([references/styles-and-tools.md](references/styles-and-tools.md)).
- **Types, docstrings, comments, and dead code.**
  - Annotate public modules, classes, functions, and untyped external boundaries.
  - Write PEP 257 docstrings on public modules, classes, functions, and methods
    using Google format (`[tool.ruff.lint.pydocstyle] convention = "google"`),
    covering behavior, arguments, return values, and raised exceptions
    (NumPy and reST/Sphinx remain supported alternatives for scientific or Sphinx-built docs).
  - Restrict inline comments to *why* (invariants, workarounds, ordering constraints);
    delete comments that paraphrase syntax.
  - Delete unused imports, dead variables, unreachable branches, and commented-out code blocks
    rather than leaving history in comments.
- **Coded, reasoned suppressions only.**
  Inline waivers must name both a specific rule code and an inline reason:
  `# noqa: S603  # fixed trusted binary path` for Ruff and
  `# ty: ignore[invalid-assignment]  # dynamic plugin registry` for `ty`.
  Bare `# noqa`, uncoded `# type: ignore`, and `git commit --no-verify` bypasses are forbidden.
- **Legacy adoption without silencing checks.**
  - For formatting: run one dedicated reformat commit (`ruff format .`)
    and record its SHA in `.git-blame-ignore-revs` so `git blame` skips it.
  - For lints and types: generate a `[tool.ty] baseline` snapshot (tracking only new type errors)
    and ratchet Ruff rules directory-by-directory, or gate CI on changed files (`git diff`)
    while burning down existing debt.

## Local Feedback, Git Hooks, and CI Gates

Coding agents pay context tokens for every verbose banner, ASCII code frame, and multi-line table.
Quality commands therefore default to quiet, single-line diagnostic output (`--quiet`, `--output-format concise`).
Keep `AGENTS.md` free of style prose; include only a neutral pointer to `pyproject.toml` and the check commands below.

**Local verification order (fastest to heaviest):**

1. **Format check (milliseconds):** `ruff format --check --quiet .`
   (or `ruff format .` to auto-format while editing).
2. **Lint check (milliseconds):** `ruff check --output-format concise --quiet .`
   (use `ruff check --fix --quiet .` only for safe fixes; inspect `--unsafe-fixes` explicitly).
3. **Static type check (seconds):** `ty check --output-format concise`
   inside the active virtual environment so installed packages resolve.

**Git hooks:**
use `pre-commit` or `prek` (a fast Rust runner compatible with `.pre-commit-config.yaml`)
via [assets/pre-commit-python.yaml](assets/pre-commit-python.yaml)
as the single hook manager for Python repositories;
if a polyglot repository already standardizes on `lefthook`, invoke `ruff` and `ty` through `lefthook`
instead of adding a second runner.
Split hooks by latency: run `ruff-check` (with optional `--fix`) and `ruff-format` on staged files at `pre-commit`
to stay within a 5–10 second commit budget,
and move `ty check` to `pre-push` or CI once whole-program type checking exceeds a few seconds.

**CI execution modes (templates in [assets/github-python-quality.yml](assets/github-python-quality.yml)
and [assets/gitlab-python-quality.yml](assets/gitlab-python-quality.yml)):**

- **Mode A (default — local-parity CLI):** CI installs locked dependencies and runs
  `ruff format --check --quiet .`, `ruff check --output-format concise --quiet .`,
  and `ty check --output-format concise`.
  Prefer this mode across GitHub Actions and GitLab CI because type checks require resolved dependencies
  and exact tool parity.
- **Mode B (`pre-commit` / `prek` + separate typecheck job):** CI runs
  `pre-commit run --all-files --show-diff-on-failure` (or `prek run --all-files`)
  for formatting and syntax hooks without duplicating config,
  paired with a dedicated dependency-installed `ty check --output-format concise` job.
- **Mode C (official SHA-pinned GitHub Action):** on GitHub Actions, optionally run
  `astral-sh/ruff-action@<COMMIT_SHA>` (reading `[tool.ruff]` from `pyproject.toml`)
  alongside a `ty check` job via `uv`, keeping versions aligned with `ruff>=0.16`.

**CI security and gate invariants:**
set top-level `permissions: {}`, job-level `permissions: contents: read`,
and `persist-credentials: false` on `actions/checkout`.
Trigger on `pull_request` and default-branch `push`
(GitLab `workflow: rules:` with modular `include:`), never `pull_request_target` on untrusted code.
Pin external GitHub Actions by `<COMMIT_SHA>` and GitLab container images by `<IMAGE_DIGEST>`.
Never mask failures with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
Expose a single required `quality-gate` summary job (`if: always()` on GitHub Actions)
and never attach `paths:` filters to a required quality workflow.

## Governance, Maintenance, and Reference Assets

**Decision ownership:**
human maintainers decide the style guide and column width (`120` default vs. `80` / `79`),
`baseline` vs. `strict` tier, docstring convention (Google, NumPy, or reST/Sphinx),
type checker (`ty`, `basedpyright`, `pyright`, `mypy`, or `pyrefly`),
hook runner (`pre-commit`/`prek` vs. `lefthook`), CI mode (A, B, or C),
legacy migration strategy, security (`S`) waivers, new `[tool.ruff.lint] ignore` or `[tool.ty.rules]` overrides,
`.git-blame-ignore-revs` bulk reformat commits, and CI or branch-protection changes.
Agents run `ruff format`, `ruff check --fix` (safe fixes), refactor code to satisfy `ty`,
delete dead code, and add coded, justified `# noqa` or `# ty: ignore` waivers
for genuine false positives or untyped third-party boundaries.
Bare `# noqa` / `# type: ignore`, `--no-verify`, and weakening CI gates are forbidden for everyone.

**Keep in sync and drain debt:**

- Keep the Ruff major/minor range (`>=0.16`) and `ty` version pinned identically across `pyproject.toml`,
  the lockfile (`uv.lock`, `poetry.lock`, or `requirements-dev.txt`),
  `.pre-commit-config.yaml` (`ruff-pre-commit` rev), and CI workflows/actions.
- Periodically audit `# noqa` and `# ty: ignore` waivers to remove entries resolved by upstream stubs or Ruff updates,
  and schedule burn-down passes for `[tool.ty] baseline` or directory ratchets so exemptions shrink rather than fossilize.

**Reference-copy asset mapping:**
templates under `assets/` omit leading dots for portability;
adapt placeholders (`<COMMIT_SHA>`, `<IMAGE_DIGEST>`) and merge `.editorconfig` and `pyproject.toml`
with existing root configuration where needed:

| Reference asset | Target repository path |
| --- | --- |
| [assets/editorconfig-python](assets/editorconfig-python) | `.editorconfig` (`*.py`/`*.pyi`: 4-space indent, 120 cols) |
| [assets/pyproject-quality.toml](assets/pyproject-quality.toml) | `pyproject.toml` (`[tool.ruff]`, `[tool.ty]`) |
| [assets/pre-commit-python.yaml](assets/pre-commit-python.yaml) | `.pre-commit-config.yaml` (`ruff-pre-commit` + local `ty check`) |
| [assets/github-python-quality.yml](assets/github-python-quality.yml) | `.github/workflows/python-quality.yml` |
| [assets/gitlab-python-quality.yml](assets/gitlab-python-quality.yml) | `.gitlab/ci/python-quality.yml` (included from root `.gitlab-ci.yml`) |

## References

- Ruff documentation (<https://docs.astral.sh/ruff/>):
  `ruff format`, `ruff check`, `pyproject.toml` schema, `--output-format concise`, and docstring conventions.
- Ruff releases (<https://github.com/astral-sh/ruff/releases>):
  v0.16.0 breaking expansion of default lint rules from 59 to 413 across 34 categories (`B`, `UP`, `SIM`, `C4`, `DTZ`, `I`, `RUF`).
- `ty` documentation (<https://docs.astral.sh/ty/>):
  `[tool.ty]` configuration, `ty check`, diagnostic `baseline`, and `# ty: ignore[...]` inline syntax.
- PEP 8 (<https://peps.python.org/pep-0008/>) and PEP 257 (<https://peps.python.org/pep-0257/>):
  core Python style and docstring conventions.
- Google Python Style Guide (<https://google.github.io/styleguide/pyguide.html>):
  80-column option and Google docstring layout.
- `pre-commit` (<https://pre-commit.com/>) and `prek` (<https://github.com/j178/prek>):
  declarative `.pre-commit-config.yaml` hook orchestration.
- `code-quality-core` (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  cross-language clean-code, EditorConfig, hook, and CI conventions.
