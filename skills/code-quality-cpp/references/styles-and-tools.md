# Style Guides, Tiers, and Tool Details for C and C++

Read alongside [../SKILL.md](../SKILL.md) when selecting a C or C++ style baseline,
configuring mixed C/C++ repositories, generating `compile_commands.json`,
or migrating an existing codebase onto automated checks.

## Style guide selection

Choose one style baseline explicitly instead of writing formatting prose into `AGENTS.md`.
A single `.clang-format` file enforces layout mechanically so agents spend zero tokens debating whitespace.

| Style preset | Indent | Line limit | Braces | Pointer alignment | When to choose |
| --- | --- | --- | --- | --- | --- |
| Adapted Google (default) | 2 spaces | 120 cols | Attach (K&R) | `Left` (C++) / `Right` (C) | General C++ and mixed C/C++ projects; balances compact nesting with modern widescreen readability |
| LLVM | 2 spaces | 80 cols | Attach | `Right` | Projects extending LLVM/Clang libraries or matching LLVM conventions |
| C++ Core Guidelines / Microsoft | 4 spaces | 120 cols | Allman or Attach | `Left` | Enterprise C++, Windows/MSVC-first codebases, or teams preferring 4-space visual separation |
| Linux Kernel C | 8-col tabs | 80 cols | Kernel K&R | `Right` | Kernel modules, embedded C, or systems code aligned with Linux kernel rules |
| Mozilla / WebKit / GNU | 2 or 4 spaces | 80–120 cols | Ecosystem-specific | Ecosystem-specific | Codebases embedded in or contributing directly to those upstream projects |

### Adapted Google defaults explained

The default [../assets/clang-format](../assets/clang-format) configuration starts from `BasedOnStyle: Google` and makes four deliberate adjustments:

- **`IndentWidth: 2` and `ColumnLimit: 120`:** preserves Google's compact two-space nesting for templates and namespaces,
  while widening the 80-column limit to 120 columns so qualified types and descriptive identifiers do not wrap prematurely.
- **`AccessModifierOffset: -2`:** Google's built-in preset indents `public:`, `protected:`, and `private:` by 1 space inside a 2-space class body.
  Setting `-2` cancels that offset so access specifiers align flush at column 0 with the enclosing `class` or `struct`.
- **`DerivePointerAlignment: false`:** stops `clang-format` from guessing pointer style from existing files,
  which otherwise preserves inconsistent formatting in agent-generated edits.
- **`SortIncludes: CaseSensitive`:** sorts `#include` directives in deterministic ASCII order regardless of developer locale.

### The `clang-format` mixed C/C++ portability rule

Standard LLVM `clang-format` parses both C and C++ headers and sources under `Language: Cpp`;
it does not provide a separate `Language: C` grammar switch for multi-document `.clang-format` files.
Relying on separate `Language: C` and `Language: Cpp` YAML documents in one root `.clang-format` is brittle and fails silently across headers and versions.

Use directory scoping instead:

- **Pure C++ repositories:** keep `PointerAlignment: Left` (`int* p;`) in root `.clang-format` ([../assets/clang-format](../assets/clang-format)).
- **Pure C repositories:** set `PointerAlignment: Right` (`int *p;`) in root `.clang-format`.
- **Mixed C and C++ repositories:** keep the primary language's alignment at the root (default `PointerAlignment: Left` for C++)
  and place a two-line override ([../assets/clang-format-c](../assets/clang-format-c)) inside each pure-C subdirectory
  (`BasedOnStyle: InheritParentConfig` plus `PointerAlignment: Right`).
  Subdirectory files inherit every other root rule (`IndentWidth`, `ColumnLimit`, `SortIncludes`) without duplication.

## Compilation database (`compile_commands.json`)

Unlike `clang-format`, `clang-tidy` and `clangd` run real compiler frontends and require exact include directories, preprocessor definitions, and language standards.
Generate `compile_commands.json` into the build directory (never commit it to git) before running static analysis:

- **CMake:** pass `-DCMAKE_EXPORT_COMPILE_COMMANDS=ON` during configure (for example `cmake -S . -B build -G Ninja -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`).
- **Meson:** `meson setup build` writes `build/compile_commands.json` automatically.
- **GNU Make / custom build systems:** wrap a clean build with Bear (`bear -- make -j`).

To help `clangd` discover the database without polluting git history, either point `clangd` to the build folder (`--compile-args` / IDE setting) or symlink `build/compile_commands.json` at an ignored root path.

## Quality tiers: `baseline` vs. `strict`

Start every repository on `baseline` so high-signal bugs fail the build immediately without drowning developers in stylistic churn,
then promote to `strict` per module or project once clean.

| Layer | `baseline` tier | `strict` tier additions |
| --- | --- | --- |
| Formatting | `clang-format --dry-run --Werror` | Same formatter gate; zero exceptions outside commented `// clang-format off` blocks |
| Compiler warnings (GCC / Clang) | `-Wall -Wextra -Wpedantic -Werror` | Add `-Wconversion -Wshadow` (and optionally `-Wformat=2 -Wundef`) |
| Compiler warnings (MSVC) | `/W4 /WX /permissive-` | Add `/w14242` / `/w14265` or `/analyze` |
| `clang-tidy` checks | `bugprone-*`, `clang-analyzer-*`, `performance-*`, `modernize-*` (omit `modernize-*` for pure C) | Add `cppcoreguidelines-*`, `readability-*` |
| Documentation | Doxygen comments on public headers/APIs; `#pragma once` (or `#ifndef`) guards | Enforce `-Wdocumentation` (Clang) or Doxygen `WARN_AS_ERROR = YES` |
| Dead code & type safety | `-Werror=unused-function`, `-Werror=unused-variable`, `[[nodiscard]]` on fallible/factory APIs | `cppcoreguidelines-pro-type-cstyle-cast` banning C-style casts in C++ |

### Complementary analyzers (`cppcheck` and `cpplint`)

- **`cppcheck`:** runs without `compile_commands.json`, making it useful for header-only libraries or cross-platform checks before every target configuration is built (`cppcheck --enable=warning,style,performance,portability --error-exitcode=1 --inline-suppr --template=gcc src/`).
- **`cpplint`:** text-based Google C++ style linter. Include it only when a project explicitly mandates Google's non-AST rules (such as Google-style `PROJECT_PATH_FILE_H_` guard naming or copyright headers); otherwise `clang-format` + `clang-tidy` replace it with fewer false positives.

## Documentation, comments, and suppressions

- **Doxygen on public APIs:** use `///` (or `/** ... */`) with `@param`, `@return`, `@pre`, and `@post` on public functions, classes, and non-trivial structs in headers.
- **Why-only inline comments:** document invariants, thread-safety assumptions, ownership transfers, and ABI or hardware constraints inside implementation files; never restate what the next line of C/C++ does.
- **Header guards:** default to `#pragma once` because it cannot drift or collide when an agent renames or copies a header file. Use `#ifndef PROJECT_PATH_FILE_H_` guards only when targeting strict ISO compilers or symlinked include trees that reject `#pragma once`.
- **Suppression discipline:** never leave bare `// NOLINT`, bare `// NOLINTNEXTLINE`, or unscoped `#pragma` warning disables. Every suppression must name the specific check or warning flag and state a one-line reason:

```cpp
// NOLINTNEXTLINE(cppcoreguidelines-pro-type-reinterpret-cast) -- hardware MMIO register map
auto* reg = reinterpret_cast<volatile uint32_t*>(kRegisterAddr);
```

```cpp
// clang-format off -- preserve 4x4 transformation matrix layout
constexpr float kIdentity[4][4] = {
    {1, 0, 0, 0},
    {0, 1, 0, 0},
    {0, 0, 1, 0},
    {0, 0, 0, 1},
};
// clang-format on
```

## Legacy codebase adoption

Do not rewrite an entire legacy repository mixed together with feature work. Pick one adoption path:

1. **Single clean-break reformat commit (recommended):** run `clang-format -i` across the codebase in one dedicated formatting-only commit,
   record its full commit hash in `.git-blame-ignore-revs`, and configure `git config blame.ignoreRevsFile .git-blame-ignore-revs` (GitHub and GitLab honor `.git-blame-ignore-revs` automatically).
   Once landed, enforce full-tree `clang-format --dry-run --Werror` on every pull request.
2. **Changed-files ratchet:** when a full reformat cannot land immediately, enforce formatting and `clang-tidy` on modified lines/files using `git-clang-format --diff` against the base branch and `clang-tidy-diff.py`, while tightening module by module until full-tree enforcement turns on.

## Three CI execution modes

Choose one CI mode per repository while keeping every job free of `|| true`, `continue-on-error: true`, `allow_failure: true`, and `pull_request_target`:

- **Mode A — Local-parity CLI checks (default):** CI runs the exact commands developers run locally (`clang-format --dry-run --Werror`, compiler build with `-Werror`, and `run-clang-tidy -p build -quiet`).
  Works identically across GitHub Actions ([../assets/github-cpp-quality.yml](../assets/github-cpp-quality.yml)) and GitLab CI ([../assets/gitlab-cpp-quality.yml](../assets/gitlab-cpp-quality.yml)).
- **Mode B — `pre-commit` / `prek` lightweight hooks + separate analysis job:** CI runs `prek run --all-files --show-diff-on-failure` (or `pre-commit run --all-files --show-diff-on-failure`) for fast formatting and EditorConfig checks, paired with a separate `compile-and-tidy` job that configures `compile_commands.json` and runs compiler warnings plus `clang-tidy`.
- **Mode C — Optional SHA-pinned community third-party config-reading GitHub Action:** on GitHub-only projects that want inline pull-request annotations and diff-scoped comments, pin `cpp-linter/cpp-linter-action@<COMMIT_SHA>` (not an official LLVM project; set `style: file` and `tidy-checks: ''` so `.clang-format` and `.clang-tidy` remain the single source of truth) and pin the LLVM major version to match local toolchains.
