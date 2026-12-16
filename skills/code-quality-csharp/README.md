---
tags:
  - code-quality
  - csharp
  - dotnet
  - csharpier
  - roslyn
  - composable
based-on:
  - https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/coding-conventions
  - https://learn.microsoft.com/en-us/dotnet/core/project-sdk/msbuild-props
  - https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/code-style-rule-options
  - https://csharpier.com/
  - https://github.com/belav/csharpier
  - https://github.com/alirezanet/Husky.Net
---

# C# Code Quality

A composable code-quality design for C# and .NET repositories,
covering CSharpier 1.x formatting, Roslyn analyzers, nullable reference typechecking,
`.editorconfig` diagnostic rules, XML documentation comments, Husky.Net Git hooks,
and GitHub Actions or GitLab CI pipelines.

## Why .NET formatting and analysis collide

In .NET, `.editorconfig` carries more than editor tabs and newlines.
The C# compiler and SDK read `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity` rules directly out of `.editorconfig` during `dotnet build` when `EnforceCodeStyleInBuild` is enabled.

That dual role causes two recurring breaks when teams wire up tools quickly:

- **Running `CSharpier` alongside `dotnet format whitespace`:** `CSharpier` owns layout and whitespace completely,
  while `dotnet format whitespace` applies `.editorconfig` layout rules.
  Running both makes one tool undo the other's line wraps and indentation on every commit.
  Keep `CSharpier` and `dotnet format whitespace` mutually exclusive:
  let `CSharpier` handle layout, and let `dotnet build -warnaserror` enforce Roslyn semantic and naming analyzers.
- **Using CSharpier 0.x flags on CSharpier 1.x:** CSharpier 1.x replaced `--check` with subcommands (`dotnet csharpier check .` and `dotnet csharpier format .`).
  Pinning CSharpier 1.x in `.config/dotnet-tools.json` keeps local hooks, editor extensions, and CI runners on one CLI contract.

## Scope and boundaries

This design pairs with `code-quality-core` (or your project's general harness) and covers only C# quality enforcement:

- **Included:** Microsoft C# coding conventions (Allman braces, `PascalCase`/`camelCase`/`_camelCase`, 4 spaces) plus StyleCop and Unity alternatives,
  `CSharpier` 1.x (`printWidth: 100`) or `dotnet format` fallback,
  built-in SDK Roslyn analyzers and `<Nullable>enable</Nullable>` via `Directory.Build.props`,
  `.editorconfig` naming and diagnostic rules,
  XML documentation comments (`CS1591` in `strict` or public libraries),
  suppression discipline (`#pragma warning disable <ID> // reason`),
  `husky.net` or `lefthook` Git hooks,
  and three CI pipeline modes for GitHub Actions and GitLab CI.
- **Left open:** xUnit/NUnit/MSTest test suites, NuGet packaging and release signing,
  secret scanning, container sandboxing, branching rules, and general `AGENTS.md` line budgets.

## Decisions to settle before building

Read [SKILL.md](SKILL.md) and [Style Guides, Tiers, and Tool Details](references/styles-and-tools.md), then settle these choices with your coding agent:

1. **Formatter choice:** `CSharpier` 1.x pinned in `.config/dotnet-tools.json` (default), or `dotnet format` driven solely by `.editorconfig`?
2. **Style convention:** Microsoft C# defaults (Allman braces, `_camelCase` private fields), strict StyleCop (`StyleCop.Analyzers`), or Unity C#?
3. **Strictness tier:** `baseline` (`AnalysisMode=Recommended`, `<Nullable>enable</Nullable>`) or `strict` (`AnalysisMode=All`, `<GenerateDocumentationFile>true</GenerateDocumentationFile>` + `CS1591`, optional `Roslynator.Analyzers` / `Meziantou.Analyzer`)?
4. **Hook runner:** `husky.net` via `.config/dotnet-tools.json` (default for .NET repos) or `lefthook` (for polyglot repos)?
5. **Adoption mode for existing code:** one clean-break `dotnet csharpier format .` commit recorded in `.git-blame-ignore-revs`, or a changed-files ratchet?
6. **CI mode:** local-parity CLI commands (Mode A, default), `pre-commit`/`prek` plus a separate `dotnet build` job (Mode B), or official SDK setup plus optional code-scanning/hook actions (Mode C)?
