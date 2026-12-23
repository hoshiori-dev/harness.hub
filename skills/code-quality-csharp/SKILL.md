---
name: code-quality-csharp
description: >-
  [Harness Markdown] Composable code-quality harness for C# and .NET
  repositories. Covers CSharpier 1.x formatting, SDK Roslyn analyzers and
  Nullable checks via Directory.Build.props, .editorconfig rules, XML doc
  comments, husky.net/lefthook hooks, legacy adoption, and CI gates, leaving
  tests and releases open. Use when designing or auditing .NET code-quality
  gates; not for routine C# application coding.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# C# Code Quality

## Scope, Premises, and Deliberate Omissions

This document defines the **C# and .NET code-quality layer** of an agent harness:
formatting, Roslyn static analysis, nullable reference typechecking, XML documentation and comment rules,
suppression discipline, `.editorconfig` governance, Git hooks, and CI quality pipelines.
It pairs with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and the project's general harness.

Four premises shape every decision below:

- **`.editorconfig` is a compiler input in .NET:**
  the C# compiler and SDK read `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity` rules directly from `.editorconfig` during `dotnet build` when `EnforceCodeStyleInBuild` is enabled.
- **Formatter vs. Roslyn separation prevents tool oscillation:**
  `CSharpier` 1.x owns AST-based whitespace and wrapping completely,
  whereas `dotnet format whitespace` applies `.editorconfig` layout rules;
  running both tools together makes them undo each other's diffs, so layout ownership must stay with one formatter.
- **Local tool manifests guarantee version parity:**
  pinning `CSharpier` 1.x and `Husky` in `.config/dotnet-tools.json` ensures local machines, hooks, and CI runners run identical versions after `dotnet tool restore` without global SDK pollution.
- **Fast formatting vs. build-backed analysis:**
  `dotnet csharpier check` on staged `.cs` files finishes in under a second,
  while `dotnet build -warnaserror` compiles assemblies and runs Roslyn analyzers across project graphs;
  keeping formatting on `pre-commit` and full builds on `pre-push` and CI keeps commit friction low without weakening gates.

- **Governed here:**
  Microsoft C# coding conventions (plus StyleCop and Unity alternatives),
  `CSharpier` 1.x (`dotnet csharpier check .` / `format .`, `printWidth: 100`) and its mutual exclusion with `dotnet format whitespace`,
  built-in .NET SDK Roslyn analyzers (`AnalysisMode=Recommended` vs. `All`) and `<Nullable>enable</Nullable>` via `Directory.Build.props`,
  `.editorconfig` naming, style, and diagnostic severity rules,
  XML documentation comments (`CS1591` in `strict` or public libraries),
  `#pragma warning disable <ID> // reason` suppression discipline,
  `husky.net` or `lefthook` hooks, legacy adoption,
  and GitHub Actions plus GitLab CI quality workflows.
- **Deliberately left open:**
  unit and integration testing (xUnit, NUnit, MSTest),
  NuGet packaging and release signing, secret scanning, container sandboxing,
  branching/PR workflows, and general `AGENTS.md` line budgets.

## Formatting and Style Conventions

Mechanical formatting lives in `.csharpierrc.json` (or `.editorconfig` when using `dotnet format` alone),
never in `AGENTS.md` prose.
Preset details, CLI syntax, and tier tables are documented in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **CSharpier 1.x and mutual exclusion with `dotnet format whitespace`:**
  [assets/csharpierrc.json](assets/csharpierrc.json) configures `CSharpier` 1.x (`printWidth: 100`, `useTabs: false`, `indentSize: 4`).
  When `CSharpier` is selected, `dotnet csharpier check .` and `dotnet csharpier format .` own whitespace and layout exclusively
  (never use deprecated CSharpier 0.x `--check` flags on 1.x),
  while `dotnet build -warnaserror` enforces Roslyn semantic and naming analyzers;
  never run `dotnet format whitespace` or an unscoped `dotnet format` pass alongside `CSharpier`.
- **Default style baseline (Microsoft C# Coding Conventions):**
  Allman braces (opening brace on a new line), 4-space indentation, `printWidth: 100`,
  `PascalCase` for types, methods, properties, and constants, `camelCase` for locals and parameters,
  `_camelCase` for private instance fields, and `I`-prefixed interfaces,
  enforced via [assets/editorconfig-csharp](assets/editorconfig-csharp)
  (4-space C# / 2-space XML & JSON indentation, UTF-8, LF, `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity`).
- **Recognized alternatives:**
  StyleCop strict (adding `StyleCop.Analyzers` `SA*` rules for file headers, `using` placement, and member ordering),
  Unity C# (adapting field-naming rules for `[SerializeField]` fields and excluding engine-generated files),
  or `dotnet format` alone (`dotnet format --verify-no-changes --verbosity quiet`) when third-party local tools are disallowed.

## Roslyn Analyzers, Nullability, and Comment Discipline

- **Repo-wide SDK properties (`Directory.Build.props`):**
  [assets/directory-build-props.xml](assets/directory-build-props.xml) enables
  `<Nullable>enable</Nullable>`, `<EnableNETAnalyzers>true</EnableNETAnalyzers>`,
  `<EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>`,
  and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` across the solution.
  `baseline` sets `<AnalysisMode>Recommended</AnalysisMode>`;
  `strict` promotes to `<AnalysisMode>All</AnalysisMode>` and optionally adds `Roslynator.Analyzers` or `Meziantou.Analyzer`.
- **XML documentation and why-only inline comments:**
  write XML documentation comments (`/// <summary>`, `<param>`, `<returns>`, `<exception>`) on public APIs;
  in `strict` tier or public libraries, enable `<GenerateDocumentationFile>true</GenerateDocumentationFile>` and enforce `CS1591` (missing XML comments).
  Keep inline comments strictly to *why* (invariants, concurrency, framework quirks), never *what* the code does.
- **Zero dead code and suppression discipline:**
  delete unused `using` directives, unused private members, and commented-out blocks (`IDE0051`, `IDE0052`, `IDE0005`).
  Every `#pragma warning disable <ID> // reason` (always paired with `#pragma warning restore <ID>`)
  or `[SuppressMessage]` with an explicit `Justification` must name the exact diagnostic ID and why;
  bare `#pragma warning disable`, silent `<NoWarn>` additions, `TreatWarningsAsErrors=false`, and `--no-verify` hook bypasses are forbidden.

## Toolchain Pinning, Verification Loop, Hooks, and CI Gates

- **Toolchain and manifest pinning:**
  pin the .NET SDK major/minor band via `global.json` (recommended) and pin `csharpier` 1.x plus `husky` in `.config/dotnet-tools.json`
  (`dotnet new tool-manifest && dotnet tool install csharpier && dotnet tool install husky`),
  running `dotnet tool restore` in fresh environments and CI before invoking `dotnet csharpier` or `dotnet husky`.
  Note that `Husky.Net` (`alirezanet/Husky.Net`, NuGet package ID `Husky` with an unverified/non-reserved package prefix) is a single-maintainer community tool;
  prefer org-backed `lefthook` (or `prek`/`pre-commit` in polyglot repos) when stricter supply-chain governance is required.
  Where `packages.lock.json` is maintained, pass `--locked-mode` to `dotnet restore` before `dotnet build --no-restore`.
- **Two-stage verification loop (compact output):**
  1. *Formatting check (sub-second staged, ~1–2s repo-wide):*
     `dotnet csharpier check .` to verify (`dotnet csharpier format .` to fix; or `dotnet format --verify-no-changes --verbosity quiet` when not using CSharpier).
  2. *Typecheck, nullability, and Roslyn analysis (seconds):*
     `dotnet build --no-restore -warnaserror -v q -nologo` so C# type errors, `<Nullable>enable</Nullable>` diagnostics,
     `.editorconfig` `IDE*` rules, and `CA*` / `CS1591` / optional analyzer findings report in compact `file(line,col): error <ID>: <message>` lines without MSBuild banner noise.
- **Git hooks (`husky.net` default, or `lefthook` alternative):**
  [assets/husky-net-task-runner.json](assets/husky-net-task-runner.json) runs `dotnet husky run --group pre-commit`
  executing `dotnet csharpier check ${staged}` on staged `**/*.cs` files (~1–2 seconds, safe for `git add -p`),
  and `dotnet husky run --group pre-push` (or CI) for `dotnet build --no-restore -warnaserror -v q -nologo`.
- **CI execution modes and security (zero soft-fail escapes):**
  never mask failures with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
  - *Mode A (default):* local-parity CLI jobs running `dotnet tool restore && dotnet csharpier check .` and `dotnet build --no-restore -warnaserror -v q -nologo`.
  - *Mode B:* `prek run --all-files --show-diff-on-failure` (or `pre-commit`) for lightweight format/EditorConfig hooks in polyglot repos plus a separate `build-and-analyze` job running `dotnet build`.
  - *Mode C (GitHub-only optional):* SHA-pinned `actions/setup-dotnet@<COMMIT_SHA>` reading `.config/dotnet-tools.json` (`CSharpier` has no separate official GitHub Action), optionally paired with SHA-pinned `github/codeql-action@<COMMIT_SHA>` for PR annotations.
  [assets/github-csharp-quality.yml](assets/github-csharp-quality.yml) enforces GitHub Actions least privilege
  (top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`, `pull_request` + default-branch `push`,
  never `pull_request_target`, no `paths:` on a required gate workflow, and `quality-gate` with `if: always()`).
  [assets/gitlab-csharp-quality.yml](assets/gitlab-csharp-quality.yml) enforces GitLab CI `workflow: rules:`, `<IMAGE_DIGEST>` pins, `allow_failure: false`, and marker-artifact `quality-gate`.

## Governance, Drift Prevention, and Adoption Choices

- **Repository `AGENTS.md` pointers:**
  document the exact commands (`dotnet csharpier check .`, `dotnet csharpier format .`, `dotnet build --no-restore -warnaserror -v q -nologo`) in the task runner,
  note the mutual exclusion between `CSharpier` and `dotnet format whitespace`,
  and state that analyzer severities live in `.editorconfig` and SDK properties in `Directory.Build.props` so `<NoWarn>` is not scattered across `.csproj` files.
- **Authority boundaries:**
  agents run `dotnet csharpier format .` to match `.csharpierrc.json`,
  and may add paired `#pragma warning disable <ID> // reason` / `restore` or justified `[SuppressMessage]` only when refactoring cannot resolve a real constraint.
  Human maintainers own formatter choice, style convention, `baseline` vs. `strict` tier, legacy adoption path,
  and any change relaxing `Directory.Build.props`, `.editorconfig` severities, `.csharpierrc.json`, `<NoWarn>` lists, or CI gates.
- **Keep-in-sync contracts and tier promotion:**
  keep `.config/dotnet-tools.json` `csharpier` 1.x version aligned with IDE extensions and CI `dotnet tool restore`;
  keep `.csharpierrc.json` (`indentSize: 4`, `endOfLine`) aligned with `.editorconfig` `[*.cs]` (`indent_size = 4`, `end_of_line`) and free of `dotnet format whitespace`;
  keep `Directory.Build.props` (`AnalysisMode`, `Nullable`, `GenerateDocumentationFile`) aligned with `.editorconfig` severities (`CS1591`, `CS86*`, `IDE*`);
  and keep CI workflow SDK versions aligned with `global.json` and solution `<TargetFramework>`.
  Once `baseline` builds pass cleanly, review promoting to `AnalysisMode=All`, `<GenerateDocumentationFile>true</GenerateDocumentationFile>` + `CS1591`, or `Roslynator.Analyzers` / `Meziantou.Analyzer`.
- **Decisions to settle before scaffolding:**
  formatter (`CSharpier` 1.x vs. `dotnet format`),
  style convention (Microsoft defaults, StyleCop strict, or Unity C#),
  strictness tier (`baseline` vs. `strict`),
  hook runner (`husky.net` vs. `lefthook`/`prek`),
  legacy adoption (one `.git-blame-ignore-revs` `dotnet csharpier format .` commit vs. changed-files / per-project ratchet),
  and CI platform/mode (GitHub Actions, GitLab CI, or both; Mode A, B, or C).

## Reference Templates

Adapt these reference assets into target repository paths,
keeping only the active CI platform and initializing `.config/dotnet-tools.json`:

| Reference asset | Target path in repository | Role |
| --- | --- | --- |
| [assets/editorconfig-csharp](assets/editorconfig-csharp) | `.editorconfig` | 4-space C# / 2-space XML & JSON indentation, UTF-8, LF, `dotnet_naming_*`, `csharp_style_*`, diagnostic severities |
| [assets/directory-build-props.xml](assets/directory-build-props.xml) | `Directory.Build.props` | Repo-wide `Nullable`, `EnableNETAnalyzers`, `EnforceCodeStyleInBuild`, `AnalysisMode`, `TreatWarningsAsErrors`, optional `GenerateDocumentationFile` |
| [assets/csharpierrc.json](assets/csharpierrc.json) | `.csharpierrc.json` | CSharpier 1.x config (`printWidth: 100`, `useTabs: false`, `indentSize: 4`) |
| [assets/husky-net-task-runner.json](assets/husky-net-task-runner.json) | `.husky/task-runner.json` | Husky.Net tasks running `dotnet csharpier check ${staged}` on `pre-commit` and `dotnet build` on `pre-push` |
| [assets/github-csharp-quality.yml](assets/github-csharp-quality.yml) | `.github/workflows/csharp-quality.yml` | Least-privilege GitHub Actions workflow (`format`, `build-and-analyze`, `quality-gate`) |
| [assets/gitlab-csharp-quality.yml](assets/gitlab-csharp-quality.yml) | `.gitlab/ci/csharp-quality.yml` | Modular GitLab CI include (`workflow: rules:`, `<IMAGE_DIGEST>`, `format-csharp`, `build-and-analyze`, `quality-gate`) |

When adopting a clean-break reformat of legacy code,
also add `.git-blame-ignore-revs` at the repository root listing the reformat commit SHA.

## References

- `code-quality-core` (companion shared entry for cross-language clean-code, EditorConfig, hooks, and CI patterns):
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
- Microsoft C# Coding Conventions (naming, layout, and commenting conventions):
  <https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/coding-conventions>
- .NET SDK MSBuild Code Analysis Properties (`EnableNETAnalyzers`, `EnforceCodeStyleInBuild`, `AnalysisMode`, `GenerateDocumentationFile`):
  <https://learn.microsoft.com/en-us/dotnet/core/project-sdk/msbuild-props>
- .NET Code-Style Rule Options (`.editorconfig` `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity` syntax):
  <https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/code-style-rule-options>
- CSharpier documentation & repository (1.x `check`/`format` CLI, `.csharpierrc.json` schema, and CI guidance):
  <https://csharpier.com/>
  <https://github.com/belav/csharpier>
- Husky.Net repository (single-maintainer community `.NET` hook runner, NuGet ID `Husky`; `.husky/task-runner.json` schema and `.config/dotnet-tools.json` integration):
  <https://github.com/alirezanet/Husky.Net>
