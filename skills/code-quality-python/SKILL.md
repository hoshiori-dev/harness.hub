---
name: code-quality-python
description: >-
  [HARNESS.md] A composable Python code quality harness design covering
  formatting, linting, static type checking, docstring and inline comment
  conventions, agent clean-code discipline, EditorConfig, Git hooks, and
  GitHub Actions or GitLab CI quality gates. Defaults to the Astral Rust
  toolchain (Ruff v0.16+ and ty), PEP 8 plus modern 120-column layout,
  Google-style docstrings, and pre-commit or prek hooks, leaving tests,
  secret scanning, deployment, sandboxing, and general repository budgets
  to companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Python Code Quality

This file designs only the **Python code quality layer** of an agent harness:
the formatting, linting, static type checking, docstring and comment conventions,
EditorConfig rules, Git hook enforcement, and CI quality pipelines needed
to keep Python code clean without bloating agent context.
It is written as a composable reference—handed to an agent by URL or path,
or read by a person—when setting up or revising Python quality gates,
and is not loaded by agents on ordinary coding tasks.

Because hub designs compose,
this design covers only Python static quality and pairs cleanly
with cross-language quality conventions (`code-quality-core`,
<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and the project's own general harness:

- **Governed here:** Python style guide choice, `ruff format` and `ruff check`
  (explicitly targeting Ruff v0.16+ defaults and `baseline` vs. `strict` tiers),
  `ty` static type checking (and alternatives), PEP 257 docstrings,
  why-only inline comments, dead-code elimination, rule-coded suppressions,
  `.editorconfig`, `pre-commit`/`prek` hooks, legacy adoption paths,
  and GitHub Actions plus GitLab CI quality workflows.
- **Left to the project or companion harness:** unit/integration test suites,
  secret scanning, dependency security auditing, packaging and release publishing,
  container sandboxing, branching/pull-request governance,
  and general `AGENTS.md` line or token budgets.

These quality decisions always stay with a human maintainer:

- choosing the style guide, line width, `baseline` vs. `strict` rule tier,
  docstring convention, and type checker;
- accepting a bulk legacy reformat commit into `.git-blame-ignore-revs`
  or enabling a changed-files ratchet;
- approving new rule exemptions in `pyproject.toml` or relaxing any CI gate.

## How to use this file

Weigh the premises in **Context** against the Python project at hand
before copying commands or template snippets.
Settle the questions in **Open Questions** with the project owner first
(line length, `baseline` vs. `strict` tier, type checker, hook runner, and CI mode).
Template files under `assets/` omit leading dots so they travel cleanly
inside this design directory;
map each template to its exact target path listed under **File Structure**.
Nothing in this file authorises an action:
what an agent may edit or run in a repository is settled with the maintainer.

## Context

These premises shape every choice below;
re-evaluate a rule whenever one of these conditions does not hold:

- **Cost of a wrong change: low per line, compounding over months.**
  A missed lint or missing annotation in one pull request looks minor,
  but inconsistent formatting, bare `# type: ignore` waivers, and silent rule drift
  erode type coverage and pollute diffs across every future task.
- **Tooling baseline: Ruff v0.16+ changed the unconfigured default.**
  Ruff v0.16 expanded its built-in default rule set from 59 rules to 413 rules
  spanning 34 categories (`B`, `UP`, `SIM`, `C4`, `DTZ`, `I`, `RUF`, and more).
  Running unpinned Ruff versions or copying pre-0.16 `select = [...]` snippets
  either surprises teams with unexpected rule changes or silently discards
  hundreds of valuable bug and modernization checks.
- **Runtime target:** modern Python (`>=3.10` or `>=3.11`) where union syntax
  (`X | Y`), structural pattern matching, and modern standard-library generics
  are valid. Projects supporting older Python releases must set
  `target-version` in `pyproject.toml` and `python-version` in `[tool.ty.environment]`.
- **Agent context economy:** coding agents pay context tokens for every verbose banner,
  ASCII code frame, and multi-line table a checker emits.
  Quality commands default to quiet and single-line diagnostic flags
  (`--quiet`, `--output-format concise`).
- **Orthogonal layers (external to this design):** test execution,
  secret scanning, container isolation, branching policies, and general
  `AGENTS.md` structure belong to companion repository harness layers.

## Invariants

1. **Formatting is enforced solely by tools, never by agent prose.**
   Agents never format Python files by hand and never restate indentation,
   quote, or import-sorting prose inside `AGENTS.md`.
   `ruff format` is the single formatting authority.
2. **In `baseline`, leave `[tool.ruff.lint] select` unset to preserve Ruff v0.16+ defaults.**
   In Ruff, setting `select = [...]` replaces the entire 413-rule default set
   rather than adding to it.
   Pin `ruff>=0.16` everywhere, keep `select` unset in `baseline`,
   and add stricter categories only through `extend-select` in `strict`.
3. **Boundaries carry strict types and Google docstrings; inline comments explain *why*.**
   Public modules, classes, functions, and untyped external boundaries
   carry explicit type annotations verified by `ty` and PEP 257 docstrings.
   Dead code, unreachable branches, and commented-out code blocks are deleted,
   and inline comments explain why a non-obvious constraint exists rather than what code does.
4. **No bare suppressions and no hook bypasses.**
   Inline waivers require both a specific rule code and an inline reason:
   `# noqa: <CODE>  # <reason>` for Ruff and `# ty: ignore[<rule>]  # <reason>` for `ty`.
   Bare `# noqa`, uncoded `# type: ignore`, and `git commit --no-verify` are forbidden.
5. **Local hooks and CI enforce the same standard without silent waivers.**
   `pre-commit` (or `prek`) handles fast staged checks locally while CI runs
   check-only parity commands with zero `|| true` or `continue-on-error: true` escapes.

## Style

- **Style guide and line length (PEP 8 + modern Black/Ruff `120` default).**
  Default to PEP 8 conventions paired with `ruff format` and `line-length = 120`
  (with 4-space indentation).
  Why 120 instead of 79 or 88: explicit type annotations, generic signatures,
  and descriptive symbol names wrap awkwardly at 79–88 columns,
  splitting single arguments across three or four lines and obscuring diffs,
  while 120 columns remains comfortable in side-by-side reviews on modern screens.
  Projects targeting strict CPython/stdlib parity or narrow terminals can choose
  **PEP 8 strict 79-column** or the **Google Python Style Guide** (80 columns,
  4-space indent, Google docstrings); see [references/styles-and-tools.md](references/styles-and-tools.md).
- **Formatter and linter (Astral Rust stack default).**
  Use `ruff format` for formatting and `ruff check` for linting (pinned `ruff>=0.16`)
  so one binary and one `[tool.ruff]` section in `pyproject.toml` handle
  formatting, import sorting (`I`), bug detection (`B`), upgrades (`UP`),
  and simplification (`SIM`) in milliseconds.
  Alternatives (`black`, `flake8` + `isort`, `pylint`) are compared
  in [references/styles-and-tools.md](references/styles-and-tools.md).
- **Rule tiers (`baseline` vs. `strict`).**
  - **`baseline`:** pin `ruff>=0.16` and leave `[tool.ruff.lint] select` **unset**
    so Ruff runs all 413 v0.16+ default rules across 34 categories
    (`E4`/`E7`/`E9`, `F`, `B`, `UP`, `SIM`, `C4`, `DTZ`, `I`, `RUF`, and more).
    Only add explicit `ignore` entries when a rule conflicts with `ruff format`
    or an intentional project invariant, always with a TOML comment explaining why.
  - **`strict`:** keep `select` unset and add
    `extend-select = ["D", "S", "N", "ANN", "PT", "TCH"]`, enabling
    PEP 257 docstrings (`D`), Bandit security checks (`S`), PEP 8 naming (`N`),
    type-annotation enforcement (`ANN`), pytest-style lints (`PT`),
    and `TYPE_CHECKING`-block import hygiene (`TCH`).
- **Static type checker (`ty` default).**
  Default to Astral's Rust type checker `ty` (`ty check`, configured under `[tool.ty]`),
  because it reads `pyproject.toml` directly, infers target Python version
  from `project.requires-python`, and supports gradual adoption via `baseline`.
  Use `basedpyright`, `pyright`, `mypy`, or `pyrefly` when an existing codebase
  depends on their plugin ecosystem or strict-mode rules
  ([references/styles-and-tools.md](references/styles-and-tools.md)).
- **Docstrings, comments, and clean-code hygiene.**
  - Write PEP 257 docstrings on public modules, classes, functions, and methods
    using Google format (`[tool.ruff.lint.pydocstyle] convention = "google"`),
    documenting behavior, arguments, return values, and raised exceptions.
    NumPy and reST/Sphinx remain supported alternatives for scientific or Sphinx-built docs.
  - Keep inline comments strictly for *why* (invariants, workarounds, ordering constraints);
    delete comments that merely paraphrase syntax.
  - Remove unused imports, dead variables, unreachable branches, and commented-out code;
    rely on version control instead of commented history.
  - Permit inline suppressions only with both code and reason:
    `# noqa: S603  # fixed trusted binary path` or
    `# ty: ignore[invalid-assignment]  # dynamic plugin registry`.
- **Quiet, concise CLI output.**
  Invoke `ruff format --check --quiet .`, `ruff check --output-format concise --quiet .`,
  and `ty check --output-format concise` so failures emit compact
  `path:line:col: CODE message` lines rather than multi-line code frames.
- **Legacy adoption.**
  Never silence linters across an entire legacy repo to "go green":
  - For formatting: run one dedicated reformat commit (`ruff format .`)
    and record its commit hash in `.git-blame-ignore-revs` so `git blame` skips it.
  - For lints and types: either generate a `[tool.ty] baseline` snapshot
    (tracking only new type errors) and ratchet Ruff rules directory-by-directory,
    or gate CI on changed files (`git diff`) while burning down existing debt.

## File Structure

Every asset in this entry avoids leading dots so it packages cleanly;
place each file at the exact repository target path shown below.
Combine `.editorconfig` and `pyproject.toml` sections with the project's
root configuration when integrating alongside other languages.

```text
.editorconfig                        <- from assets/editorconfig-python (4-space indent, 120 cols for *.py/*.pyi)
pyproject.toml                       <- from assets/pyproject-quality.toml ([tool.ruff], [tool.ty])
.pre-commit-config.yaml              <- from assets/pre-commit-python.yaml (ruff-pre-commit + local ty check)
.github/workflows/python-quality.yml <- from assets/github-python-quality.yml (GitHub Actions Modes A/B/C + gate)
.gitlab/ci/python-quality.yml        <- from assets/gitlab-python-quality.yml (included from root .gitlab-ci.yml)
.git-blame-ignore-revs               <- optional: commit hash of initial bulk reformat on legacy repositories
```

Link templates directly:
- [assets/editorconfig-python](assets/editorconfig-python)
- [assets/pyproject-quality.toml](assets/pyproject-quality.toml)
- [assets/pre-commit-python.yaml](assets/pre-commit-python.yaml)
- [assets/github-python-quality.yml](assets/github-python-quality.yml)
- [assets/gitlab-python-quality.yml](assets/gitlab-python-quality.yml)

## Environment

- **Version pinning:** pin `ruff>=0.16` (for example `ruff>=0.16,<0.17` in dev dependencies
  and matching tag in `.pre-commit-config.yaml`) and pin `ty` in the project lockfile
  (`uv.lock`, `poetry.lock`, or `requirements-dev.txt`) so local shells, hooks,
  and CI execute the exact same rule definitions.
- **Hook runner:** use `pre-commit` or `prek` (a fast Rust runner compatible with
  `.pre-commit-config.yaml`) as the single hook manager for Python repositories.
  If a polyglot repository already standardizes on `lefthook`, invoke `ruff`
  and `ty` through `lefthook` instead of adding a second hook runner.
- **Type-checker environment alignment:** keep `[project] requires-python`
  and `[tool.ty.environment] python-version` synchronized with the runtime installed
  in local virtual environments and CI so standard-library stubs and third-party
  types resolve consistently.

## Knowledge

Keep `AGENTS.md` free of formatting rules and linter rule catalogs;
insert only a neutral integration slot pointing agents to `pyproject.toml`
and the exact check commands (`ruff format --check --quiet .`,
`ruff check --output-format concise --quiet .`, `ty check --output-format concise`).
Read [references/styles-and-tools.md](references/styles-and-tools.md)
when selecting a style guide, tuning Ruff v0.16+ rules, comparing Python type checkers,
choosing docstring conventions, or picking a legacy adoption strategy.

## Feedback

Run checks in increasing cost during development, keeping output compact:

1. **Format check (milliseconds):** `ruff format --check --quiet .`
   (or `ruff format .` to auto-format while editing).
2. **Lint check (milliseconds):** `ruff check --output-format concise --quiet .`
   (use `ruff check --fix --quiet .` only for safe fixes; inspect `--unsafe-fixes` explicitly).
3. **Static type check (seconds):** `ty check --output-format concise`
   within the project's active virtual environment so installed packages resolve.

**Hook split:** run `ruff-check` (with optional `--fix`) and `ruff-format`
on staged files at `pre-commit` to stay comfortably within a 5–10 second commit budget.
Run `ty check` on `pre-push` (or full-tree CI) when codebases grow large enough
that whole-program type checking exceeds a few seconds on commit.

## Gates

Enforce quality deterministically across all three CI execution modes
(templates provided in [assets/github-python-quality.yml](assets/github-python-quality.yml)
and [assets/gitlab-python-quality.yml](assets/gitlab-python-quality.yml)):

- **Mode A — Local-parity default:** CI installs locked project dependencies
  and runs `ruff format --check --quiet .`,
  `ruff check --output-format concise --quiet .`, and `ty check --output-format concise`.
  Prefer this mode as the universal baseline across GitHub Actions and GitLab CI
  because type checks require resolved dependencies and exact tool parity.
- **Mode B — `pre-commit` / `prek` lightweight + separate typecheck job:**
  CI runs `pre-commit run --all-files --show-diff-on-failure` (or `prek run --all-files`)
  for formatting and syntax hooks without duplicating config,
  paired with a dedicated dependency-installed `ty check --output-format concise` job.
- **Mode C — Official SHA-pinned GitHub Action:** on GitHub Actions, optionally run
  `astral-sh/ruff-action@<COMMIT_SHA>` (which reads `[tool.ruff]` from `pyproject.toml`)
  alongside a `ty check` job via `uv`, keeping action versions aligned with `ruff>=0.16`.

CI workflow invariants:
- Use least privilege: top-level `permissions: {}`, job-level `permissions: contents: read`,
  and `persist-credentials: false` on `actions/checkout`.
- Trigger on `pull_request` and default-branch `push` (GitLab `workflow: rules:`
  with modular `include:`), never `pull_request_target` on untrusted code.
- Pin external GitHub Actions by immutable `<COMMIT_SHA>` and GitLab container images
  by `<IMAGE_DIGEST>`.
- Never mask failures with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
- Expose a single required `quality-gate` summary job (`if: always()` on GitHub Actions)
  and never attach `paths:` filters to a required quality workflow.

## Authority

- **Agents may:** run `ruff format`, `ruff check --fix` (safe fixes),
  refactor code to satisfy `ty`, delete dead code, and add inline
  `# noqa: <CODE>  # <reason>` or `# ty: ignore[<rule>]  # <reason>` annotations
  for genuine false positives or untyped third-party boundaries.
- **Human maintainers decide:** style guide and column width, `baseline` vs. `strict` tier,
  tool selections, new `[tool.ruff.lint] ignore` or `[tool.ty.rules]` overrides,
  security (`S`) rule waivers, `.git-blame-ignore-revs` bulk reformat commits,
  and CI workflow or branch-protection changes.
- **Forbidden for everyone:** bare `# noqa` or `# type: ignore` waivers without rule codes
  and reasons, `--no-verify` hook bypasses, and weakening CI gates to pass a failing branch.

## Entropy

- **Pin-alignment contract:** keep the Ruff major/minor range (`>=0.16`) and `ty` version
  aligned across `pyproject.toml`, the project lockfile, `.pre-commit-config.yaml`
  (`ruff-pre-commit` rev), and CI workflows/actions.
- **Suppression and ratchet drain:** audit `# noqa` and `# ty: ignore` comments periodically
  to remove waivers resolved by upstream type-stub or Ruff updates;
  when using `[tool.ty] baseline` or a directory ratchet, schedule periodic burn-down passes
  so legacy exemptions shrink rather than fossilize.

## Open Questions

Settle these project choices before copying configuration templates:

- **Style guide and column width:** PEP 8 + modern Black/Ruff `120` (default),
  Google Python Style (`80`), or strict PEP 8 (`79`)?
- **Rule tier:** `baseline` (Ruff v0.16+ 413 defaults, `select` unset)
  or `strict` (`extend-select = ["D", "S", "N", "ANN", "PT", "TCH"]`)?
- **Docstring style:** Google (default), NumPy, or reST/Sphinx?
- **Type checker:** `ty` (default), `basedpyright`, `pyright`, `mypy`, or `pyrefly`?
- **Hook runner:** `pre-commit` / `prek` (default) or `lefthook` (for polyglot repos)?
- **CI execution mode:** Mode A (local parity, default),
  Mode B (`pre-commit`/`prek` + separate `ty` job),
  or Mode C (SHA-pinned `ruff-action` + `ty`)?
- **Legacy migration:** dedicated bulk reformat commit in `.git-blame-ignore-revs`
  plus `ty` baseline, or incremental changed-files ratchet?

## References

- Ruff documentation (<https://docs.astral.sh/ruff/>): `ruff format`, `ruff check`,
  `pyproject.toml` schema, `--output-format concise`, and docstring conventions.
- Ruff releases (<https://github.com/astral-sh/ruff/releases>): v0.16.0 breaking expansion
  of default lint rules from 59 to 413 across 34 categories (`B`, `UP`, `SIM`, `C4`, `DTZ`, `I`, `RUF`).
- `ty` documentation (<https://docs.astral.sh/ty/>): `[tool.ty]` configuration,
  `ty check`, diagnostic `baseline`, and `# ty: ignore[...]` inline syntax.
- PEP 8 (<https://peps.python.org/pep-0008/>) and PEP 257 (<https://peps.python.org/pep-0257/>):
  core Python style and docstring conventions.
- Google Python Style Guide (<https://google.github.io/styleguide/pyguide.html>):
  80-column option and Google docstring layout.
- `pre-commit` (<https://pre-commit.com/>) and `prek` (<https://github.com/j178/prek>):
  declarative `.pre-commit-config.yaml` hook orchestration.
- Companion `code-quality-core` entry (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  cross-language clean-code, EditorConfig, hook, and CI conventions.
