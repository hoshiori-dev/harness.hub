# Python Style Guides, Tools, and Tier Reference

This reference supplements [SKILL.md](../SKILL.md) with concrete comparisons
for Python style guides, formatters, Ruff v0.16+ rule behavior,
type checkers, docstring conventions, and CI modes.

## Style guides

| Option | Line length | Indentation | Docstrings | Best fit |
|---|---|---|---|---|
| **PEP 8 + Black/Ruff modern (default)** | `120` | 4 spaces | Google | Typed services, libraries, modern displays, clean diffs with type hints |
| **Google Python Style Guide** | `80` | 4 spaces | Google | Monorepos following Google conventions or strict narrow-column teams |
| **PEP 8 strict** | `79` | 4 spaces | PEP 257 / reST | Stdlib-adjacent packages or side-by-side 80-column terminal workflows |

Why `line-length = 120` is the default: modern Python functions combine descriptive names
with inline type annotations (`def fetch_user(user_id: UserId, *, timeout: float = 5.0) -> UserRecord | None:`).
At 79 or 88 characters, signatures wrap across many short lines,
increasing vertical diff churn without helping readability on modern editors.

## Formatters and linters

| Role | Default | Alternatives | When to choose an alternative |
|---|---|---|---|
| **Formatter** | `ruff format` | `black` | Existing teams locked to `black` formatting stability guarantees |
| **Linter** | `ruff check` (`>=0.16`) | `flake8` + `isort`, `pylint` | Legacy projects requiring custom `flake8`/`pylint` plugins unavailable in Ruff |

### Ruff v0.16+ rule selection warning

Ruff v0.16 expanded its out-of-the-box default selection from 59 rules
(`E4`, `E7`, `E9`, `F`) to **413 rules across 34 categories**,
including `B` (flake8-bugbear), `UP` (pyupgrade), `SIM` (flake8-simplify),
`C4` (flake8-comprehensions), `DTZ` (flake8-datetimez), `I` (isort),
`RUF` (Ruff-specific), and subsets of Pylint (`PL`).

- **In `baseline`:** leave `[tool.ruff.lint] select` **unset**.
  Writing `select = ["E", "F", "I"]` overwrites the 413-rule default set
  and silently disables bugbear, modernization, and datetime checks.
- **In `strict`:** keep `select` unset and add categories via `extend-select`:
  - `D` (`pydocstyle`): PEP 257 / Google docstrings on public modules, classes, and functions.
  - `S` (`flake8-bandit`): static security anti-patterns (shell injection, weak hashes, hardcoded temp paths).
  - `N` (`pep8-naming`): class, function, constant, and module naming conventions.
  - `ANN` (`flake8-annotations`): requires parameter and return type annotations.
  - `PT` (`flake8-pytest-style`): consistent pytest fixture, parametrize, and `raises` hygiene.
  - `TCH` (`flake8-type-checking`): moves type-only imports behind `if TYPE_CHECKING:` guards.

Note: if upgrading an older codebase onto `ruff>=0.16` where the old 59-rule behavior
is temporarily required during migration, pin `select = ["E4", "E7", "E9", "F"]`
with a dated removal plan rather than leaving Ruff unpinned.

## Static type checkers

| Tool | Config location | Strengths | When to pick |
|---|---|---|---|
| **`ty` (default)** | `[tool.ty]` in `pyproject.toml` or `ty.toml` | Rust speed, native `uv`/Ruff parity, built-in `baseline` file for legacy adoption | Default for greenfield and modern Astral-stack repositories |
| **`basedpyright`** | `[tool.basedpyright]` | Very strict type inference and rich diagnostic modes (`recommended`/`all`) | Libraries wanting maximal strictness beyond standard Pyright |
| **`pyright`** | `[tool.pyright]` / `pyrightconfig.json` | Mature editor parity (Pylance) and fast Node/CLI checking (install via official npm `pyright`; PyPI `pyright` is an unofficial wrapper) | Teams standardized on VS Code Pylance semantics |
| **`mypy`** | `[tool.mypy]` | Mature plugin ecosystem (`pydantic`, `django-stubs`, `sqlalchemy`) | Codebases relying on third-party `mypy` compiler plugins |
| **`pyrefly`** | `[tool.pyrefly]` | Fast Rust type checker from Meta | Large codebases evaluating Meta's Rust checker |

## Docstring and suppression conventions

- **Docstrings:** default to Google style (`[tool.ruff.lint.pydocstyle] convention = "google"`),
  with `Args:`, `Returns:`, and `Raises:` sections when non-obvious.
  Scientific packages using Sphinx/autodoc arrays often choose `convention = "numpy"`
  or `convention = "pep257"` / reST.
- **Suppressions:** every inline ignore requires a specific code and reason:
  - Ruff: `# noqa: DTZ005  # legacy naive timestamp required by upstream parser`
  - `ty`: `# ty: ignore[invalid-argument-type]  # untyped third-party callback`
  - Uncoded `# noqa` or `# type: ignore` waivers are rejected in code review.

## Hook runner comparison

| Runner | Best fit | Notes |
|---|---|---|
| **`pre-commit` / `prek` (default)** | Python and declarative hook repos | Uses `.pre-commit-config.yaml`; `prek` runs hooks in Rust with no Python runtime overhead |
| **`lefthook`** | Polyglot or compiled-stack repos | Use when another language layer already owns `lefthook.yml`; never run two hook managers together |

## Legacy adoption strategies

1. **Single reformat commit + blame ignore:**
   Run `ruff format .` once on a clean branch, commit it alone,
   and place its commit hash in `.git-blame-ignore-revs`
   (developers configure `git config blame.ignoreRevsFile .git-blame-ignore-revs`,
   and GitHub/GitLab respect the file automatically).
2. **Type-error baseline + directory ratchet:**
   Run `ty check --update-baseline --baseline ty-baseline.json` to snapshot existing errors
   so CI blocks every *new* type regression immediately,
   and enable Ruff `strict` rules directory-by-directory via `[tool.ruff.lint.per-file-ignores]`
   or CI `git diff` changed-file filtering until legacy modules are clean.

## CI mode summary

- **Mode A (local-parity default):** CI runs `ruff format --check --quiet .`,
  `ruff check --output-format concise --quiet .`, and `ty check --output-format concise`
  in locked environments. Lowest drift between developer machines and CI.
- **Mode B (`pre-commit` / `prek` + `ty`):** CI runs `pre-commit run --all-files --show-diff-on-failure`
  (or `prek run --all-files`) for formatting/lint hooks, plus a separate dependency-installed `ty check` job.
- **Mode C (SHA-pinned official GitHub Action):** GitHub Actions runs `astral-sh/ruff-action@<COMMIT_SHA>`
  reading `pyproject.toml`, paired with a `ty check` job. Keep action version aligned with `ruff>=0.16`.
