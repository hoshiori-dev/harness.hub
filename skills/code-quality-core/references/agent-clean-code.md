# Agent Clean-Code Discipline

Coding agents optimize for finishing the current turn cleanly.
Without clear, machine-checked boundaries, agents burn context on style prose,
write narrative comments explaining obvious lines, leave unused imports behind,
or silence failing checks with suppression comments and hook bypasses.
Every rule below replaces fragile prose habits with deterministic tooling and clear judgement boundaries.

## Keep mechanical rules in tools, never in `AGENTS.md`

Never write indentation widths, brace placement, quote styles, trailing-comma rules,
or import-sorting orders in `AGENTS.md` or other agent instructions.

- **Reason and premise:** language models treat natural-language style rules as soft preferences,
  spending context tokens reading them while still producing drift across files.
  Formatters and linters apply deterministic Abstract Syntax Tree (AST) or token rules in milliseconds.
- **Boundary:** reserve `AGENTS.md` strictly for routing—naming the single command or task-runner target
  that runs checks locally and where tool configurations live—while leaving all formatting
  and mechanical lint rules inside tool config files.

## Documentation comments and why-only inline comments

Separate **public API documentation** (for callers who do not read the implementation)
from **inline comments** (for maintainers reading the implementation):

- **Public API doc-comments:** document exported modules, classes, functions, types, and public CLI flags
  using the language's idiomatic documentation syntax
  (for example Python docstrings, TSDoc/JSDoc, Go doc comments, Rustdoc `///`, Doxygen, or C# XML comments).
  State what the API expects, returns, raises or fails on, and any safety or concurrency contract.
  Avoid restating types already enforced by the compiler or typechecker
  (such as redundant `{string}` tags in TypeScript JSDoc).
- **Why-only inline comments:** never write comments that narrate *what* the next line or block does
  (for example `// increment counter` or `# loop through users`).
  Write inline comments only to explain *why*:
  a non-obvious invariant, a protocol quirk, an ordering dependency,
  a deliberate trade-off, or a workaround tied to a concrete upstream constraint.
- **Reason and premise:** coding agents trained on tutorial code often narrate every block.
  What-comments rot as code evolves and double the noise maintainers must read,
  whereas why-comments preserve design intent that code syntax cannot express.

## Strict type boundaries and zero dead code

- **Strict type boundaries:** enable the ecosystem's strict static typing mode on exported APIs
  and untrusted input boundaries (HTTP payloads, environment variables, CLI arguments, parsed config files).
  Avoid untyped escape hatches (`any`, bare `object`, unvalidated casts, raw dynamic dictionaries)
  by parsing untrusted data into typed structures at the boundary.
- **Zero dead code or commented-out blocks:** remove unused imports, unreachable branches,
  orphaned helper functions, and commented-out code blocks in every change.
  Version control preserves deleted code; commented-out blocks rot into misleading noise
  and confuse both human readers and agents searching the codebase.

## Anti-suppression and anti-bypass policy

A linter or typechecker suppression hides a failure from the machine gate;
a hook bypass hides every local gate at once.
Treat both as restricted exceptions, never as routine fixes.

- **Rule:** fix the underlying code first.
  When a suppression is genuinely unavoidable (for example a false positive in a generated binding
  or an intentional dynamic FFI boundary),
  the suppression MUST name the **specific rule code** and include a **one-line reason**
  explaining why refactoring cannot resolve it.
  Blanket file-wide or bare suppressions without a rule code and reason are rejected in review and by lint checks.

| Surface | Forbidden bare form | Required exception form (only when refactoring fails) |
| --- | --- | --- |
| Python (Ruff / Flake8) | `# noqa` | `# noqa: <CODE>  # <reason>` |
| Python types (mypy / Pyright / ty) | `# type: ignore` | `# type: ignore[<rule>]  # <reason>` or `# ty: ignore[<rule>]  # <reason>` |
| TypeScript / JavaScript | `// @ts-ignore` (banned) | `// @ts-expect-error -- <reason>` (fails if error disappears) |
| ESLint | `/* eslint-disable */` | `// eslint-disable-next-line <rule> -- <reason>` |
| Biome | `// biome-ignore` | `// biome-ignore <rule>: <reason>` |
| Go (`golangci-lint`) | `//nolint` | `//nolint:<linter> // <reason>` (enforced via `nolintlint`) |
| Rust (`rustc` / `clippy`) | `#[allow(...)]` | `#[expect(<lint>, reason = "<reason>")]` (Rust 1.81+; fails when stale) |
| C# (Roslyn) | `#pragma warning disable` | `#pragma warning disable <ID> // <reason>` paired with `#pragma warning restore <ID>` |
| C / C++ (`clang-tidy`) | `// NOLINT` | `// NOLINT(<check>) -- <reason>` |
| Shell (`shellcheck`) | `# shellcheck disable` | `# shellcheck disable=SCxxxx  # <reason>` |
| Git hooks | `--no-verify`, `LEFTHOOK=0`, `SKIP=...` | Prohibited unless a human explicitly approves an emergency bypass |

## Diff hygiene and compact CLI output

- **Diff hygiene:** change only the files required for the task.
  Never run a repo-wide reformat inside a feature or bugfix commit,
  because mixing mechanical whitespace diffs with logic changes obscures code review and `git blame`.
- **Compact, quiet CLI output:** configure every formatter, linter, and typechecker command
  used by agents and CI to emit concise machine-readable lines—ideally `file:line: rule: message`—without
  ASCII banners, progress spinners, color escape codes, or multi-line source excerpts.
  Examples across ecosystems:
  - Ruff: `ruff check --output-format concise --quiet`
  - TypeScript: `tsc --noEmit --pretty false`
  - Rust: `cargo clippy --message-format=short -q`
  - C#: `dotnet build -warnaserror -v q -nologo`
  - ShellCheck / yamllint: `shellcheck -f gcc`, `yamllint -f parsable`
- **Reason and premise:** verbose compiler banners and repeated code frames fill an agent's context window,
  causing it to miss real diagnostics or hit truncation before reading the root error.

## `baseline` vs. `strict` tiers

Every language stack splits rules into two explicit tiers so repositories do not choke on false positives on day one:

- **`baseline` tier (default):** deterministic formatting, syntax and compiler errors,
  unused symbols, high-confidence bug patterns, and strict typechecking on new or typed boundaries.
  Every violation here represents a real defect or mechanical divergence with low false-positive rates.
- **`strict` tier (opt-in):** adds opinionated complexity limits, exhaustive docstring requirements,
  stricter type narrowing (for example indexing checks or exact optional properties),
  and restriction lints (such as banning panic-prone unwrap calls).
  Projects adopt `strict` deliberately per module or repo once `baseline` is green and maintenance capacity supports it.

## Greenfield vs. legacy adoption

- **Greenfield repositories:** enable the formatter, `baseline` linter, and typechecker on commit one
  so zero legacy debt accumulates.
- **Legacy repositories:** never dump thousands of pre-existing lint errors onto every pull request,
  because agents and contributors will start bypassing checks.
  Choose one of two clean paths:
  1. **Single dedicated reformat commit + `.git-blame-ignore-revs`:**
     run the formatter once in a standalone commit with zero logic edits,
     record its full commit SHA in `.git-blame-ignore-revs`,
     and document `git config blame.ignoreRevsFile .git-blame-ignore-revs` (which GitHub and GitLab also read automatically)
     so blame history stays accurate.
  2. **Changed-files ratchet:**
     enforce full rules on new or touched files (via diff-aware CI checks or staged hooks)
     while tracking legacy exclusions per directory and burning them down module by module until the exclusion list is empty.
