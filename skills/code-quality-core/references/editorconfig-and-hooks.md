# EditorConfig and Git Hook Enforcement

Formatting and whitespace checks work best when editors, local Git hooks, and CI agree on one source of truth.
This reference covers `.editorconfig` governance, `editorconfig-checker`,
choosing a single Git hook manager per ecosystem,
keeping `pre-commit` fast, and handling auto-fix vs. partial staging safely.

## EditorConfig governance and `editorconfig-checker`

- **Single baseline at repository root:** place `.editorconfig` at the root with `root = true`
  so editors never inherit stray parent-directory settings outside the repository.
  Define repository-wide defaults (`charset = utf-8`, `end_of_line = lf`, `insert_final_newline = true`,
  `trim_trailing_whitespace = true`) and stack-specific overrides (`indent_style`, `indent_size`,
  tab settings for Go or Makefiles, CRLF only for Windows batch files).
- **Reason and premise:** `.editorconfig` stops editors and coding agents from introducing mixed line endings,
  UTF-8 Byte Order Marks (BOM), or wrong indentation before a formatter even runs,
  covering config, data, and shell files that lack an opinionated AST formatter.
- **Markdown trailing-whitespace caveat:** Markdown uses two trailing spaces to force a hard line break (`<br>`).
  If the project allows two-space hard line breaks in Markdown, set `trim_trailing_whitespace = false`
  for `[*.{md,mdx,markdown}]`;
  if your Markdown linter forbids trailing spaces (`MD009`), keep `trim_trailing_whitespace = true` everywhere
  and use explicit `<br>` or blank-line paragraphs instead.
- **Verify with `editorconfig-checker` (`ec`):** `.editorconfig` on its own is only advisory to editors.
  Run `editorconfig-checker` (a fast single static binary, CLI alias `ec`) in hooks and CI
  so indentation, line endings, final newlines, and trailing whitespace are enforced across every text file.
  Align `.editorconfig` indent widths with your formatter configs so `ec` and AST formatters never disagree.

## Single-hook-runner rule by ecosystem

Install **exactly one** Git hook manager per repository.
Running two managers (for example `husky` alongside `pre-commit` or `lefthook`)
causes one to overwrite `.git/hooks/` or run duplicate checks on every commit.

| Ecosystem / Repo Shape | Recommended Runner | Reason and Premise |
| --- | --- | --- |
| Polyglot, Node.js / Web, Go, Rust, C/C++ | `lefthook` | Org-backed static Go binary (also installable via npm/pnpm devDependency for Web), native parallel execution, clean `staged_files` globbing without needing `lint-staged`, and `pre-push` split |
| Python-centric or declarative hooks | `pre-commit` or `prek` | Rich upstream hook ecosystem; `prek` is a drop-in Rust runner for `.pre-commit-config.yaml` with no Python runtime dependency |
| Node.js / Web (JS-native alternative) | `husky` or `simple-git-hooks` + `lint-staged` | Native to `package.json`; `lint-staged` auto-stashes partial `git add -p` hunks |
| .NET / C# | `husky.net` | Managed in `.config/dotnet-tools.json` via `dotnet tool restore` with no Node or Python dependency |

Use [assets/lefthook.yml](../assets/lefthook.yml) (copied to `lefthook.yml`)
or [assets/pre-commit-config.yaml](../assets/pre-commit-config.yaml) (copied to `.pre-commit-config.yaml`)
as starting templates.

## Hook timing budget: `pre-commit` vs. `pre-push`

Split local hooks by execution cost and dependency scope:

- **`pre-commit` (budget: <= 5–10 seconds, staged files only):**
  run whitespace/EOF/conflict/syntax hygiene, `editorconfig-checker`,
  and fast AST formatters or single-file linters scoped strictly to staged files.
  Keep `pre-commit` fast so neither humans nor agents are tempted to pass `--no-verify`.
- **`pre-push` and CI (full-tree checks):**
  run whole-project typecheckers, compiler-backed static analyzers, and cross-file linters
  (`tsc --noEmit`, `ty check`, `golangci-lint run`, `cargo clippy`, `clang-tidy`, `dotnet build -warnaserror`).
  Cross-file type graphs cannot run reliably on isolated staged files and often exceed a 10-second commit budget.

## Check-only vs. auto-fix vs. `stage_fixed: true`

Hooks can either **reject** unformatted staged files (`check-only`)
or **rewrite and re-stage** them (`auto-fix` / `stage_fixed: true`).
Choose deliberately based on how contributors stage work:

- **Check-only (default when partial staging is common):**
  `pre-commit` runs `--check` / `--dry-run` on staged files and exits non-zero if anything needs formatting.
  The author or agent runs the formatter and explicitly stages the result.
  This never modifies unstaged working-tree edits or pulls unrelated hunks into the index.
- **Auto-fix + `stage_fixed: true` (convenient when staging whole files):**
  tools like `lefthook` (`stage_fixed: true`) or auto-fixing `pre-commit` hooks rewrite files in place and run `git add` on them.
  - **The `git add -p` partial-staging pitfall:**
    if a developer staged only half a file with `git add -p`,
    an auto-fixer modifies the working-tree file on disk and `stage_fixed: true` (or `git add` inside `lint-staged`)
    can sweep **unstaged hunks** into the commit—or fail when working-tree changes differ from the staged index.
  - **Mitigation:** if using auto-fix hooks, require whole-file staging for formatted files,
    or use a runner that stashes unstaged changes (such as `lint-staged` default stash behavior or `lefthook` check-only mode)
    rather than blindly running `git add` over partially staged files.
