---
tags:
  - code-quality
  - cpp
  - c
  - clang-format
  - clang-tidy
  - composable
based-on:
  - https://google.github.io/styleguide/cppguide.html
  - https://clang.llvm.org/docs/ClangFormatStyleOptions.html
  - https://clang.llvm.org/extra/clang-tidy/
  - https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines
  - https://www.kernel.org/doc/html/latest/process/coding-style.html
---

# C and C++ Code Quality

A composable code-quality design for C, C++, and mixed C/C++ repositories,
covering formatting, static analysis, compiler warnings, documentation style,
EditorConfig, Git hooks, and GitHub Actions or GitLab CI pipelines.

## Why C and C++ formatting breaks in practice

Two sharp edges trip up teams that turn on `clang-format` and `clang-tidy` quickly.

First, standard LLVM `clang-format` treats both `.c` and `.cpp` files as `Language: Cpp`.
Teams often try multi-document `Language: C` vs `Language: Cpp` blocks inside one root `.clang-format`,
only to find their pointer alignment rules ignored or misapplied.
The portable fix is directory scoping:
put `PointerAlignment: Left` (`int* p;`) at the root for C++,
`PointerAlignment: Right` (`int *p;`) at the root for pure C,
or keep C++ at the root and place a two-line `BasedOnStyle: InheritParentConfig` override inside pure-C subdirectories.

Second, `clang-tidy` is not a syntax linter you can run cold on loose files.
It needs an accurate `compile_commands.json` compilation database from CMake, Meson, or Bear
so it sees the same include paths, macros, and language standard flags as your compiler.
Running `clang-format` on staged files at commit time while deferring compilation-backed `clang-tidy` checks to `pre-push` and CI keeps commits fast without losing deep static analysis.

## Scope and boundaries

This design pairs with `code-quality-core` (or your project's general harness) and covers only C and C++ quality enforcement:

- **Included:** `clang-format` with adapted Google defaults (`IndentWidth: 2`, `ColumnLimit: 120`, `AccessModifierOffset: -2`),
  `clang-tidy` (`baseline` and `strict` check tiers) plus optional `cppcheck` and `cpplint`,
  strict compiler flags (`-Wall -Wextra -Wpedantic -Werror` or `/W4 /WX`) paired with `clangd`,
  Doxygen comments and `#pragma once` vs include guards,
  suppression discipline (`// NOLINT(<check>) -- reason`),
  EditorConfig presets, `pre-commit`/`prek` or `lefthook` hooks,
  and three CI pipeline modes for GitHub Actions and GitLab CI.
- **Left open:** unit and integration test suites (CTest, GoogleTest, Catch2),
  sanitizers and fuzzing, packaging and releases, secret scanning, container sandboxing,
  branching rules, and general `AGENTS.md` line budgets.

## Decisions to settle before building

Read [SKILL.md](SKILL.md) and [Style Guides, Tiers, and Tool Details](references/styles-and-tools.md), then settle these choices with your coding agent:

1. **Language mix and pointer alignment:** pure C++ (`PointerAlignment: Left`), pure C (`PointerAlignment: Right`), or mixed C/C++ with subdirectory overrides?
2. **Style base:** adapted Google 2-space (default), LLVM, C++ Core Guidelines / Microsoft 4-space, or Linux Kernel C 8-column tabs?
3. **Strictness tier:** `baseline` (`bugprone-*`, `clang-analyzer-*`, `performance-*`, `modernize-*`, `-Wall -Wextra -Wpedantic -Werror`) or `strict` (adds `cppcoreguidelines-*`, `readability-*`, `-Wconversion -Wshadow`)?
4. **Compilation database generator:** CMake (`CMAKE_EXPORT_COMPILE_COMMANDS=ON`), Meson, or Bear wrapping Make/custom builds?
5. **Adoption mode for existing code:** one clean-break reformat commit recorded in `.git-blame-ignore-revs`, or a changed-files ratchet?
6. **CI mode:** local-parity CLI commands (Mode A, default), `pre-commit`/`prek` plus a separate analysis job (Mode B), or a SHA-pinned config-reading GitHub Action (Mode C)?
