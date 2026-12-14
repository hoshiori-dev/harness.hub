---
name: code-quality-csharp
description: >-
  [HARNESS.md] A partial, composable code-quality harness design for C# and .NET
  repositories. Covers CSharpier 1.x formatting (and its mutual exclusion with
  dotnet format whitespace), built-in SDK Roslyn analyzers and Nullable
  reference typechecking via Directory.Build.props, .editorconfig naming and
  diagnostic rules, XML documentation comments, suppression discipline,
  husky.net or lefthook Git hooks, legacy adoption, and GitHub Actions plus
  GitLab CI pipelines, leaving tests, secret scanning, releases, and general
  AGENTS.md budgets to companion entries.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# C# Code Quality

This file designs only the **C# code-quality layer** of an agent harness:
formatting, Roslyn static analysis, nullable reference typechecking, XML documentation and comment rules,
suppression discipline, `.editorconfig` governance, Git hooks, and CI quality pipelines
for C# and .NET repositories.
It is a reference design handed to an agent when configuring or revising a project's quality layer,
not a file loaded on ordinary coding tasks.

Because hub designs compose,
this design encodes only the minimum viable C# quality constraints
and pairs cleanly with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and the project's general harness:

- **Governed here:** Microsoft C# coding conventions (plus StyleCop and Unity alternatives),
  `CSharpier` 1.x (`dotnet csharpier check .` / `format .`, `printWidth: 100`) and its mutual exclusion with `dotnet format whitespace`,
  built-in .NET SDK Roslyn analyzers (`AnalysisMode=Recommended` vs `All`) and `<Nullable>enable</Nullable>` via `Directory.Build.props`,
  `.editorconfig` naming, style, and diagnostic severity rules,
  XML documentation comments (`CS1591` for `strict` or public libraries),
  `#pragma warning disable <ID> // reason` suppression discipline,
  `husky.net` or `lefthook` hooks, legacy adoption,
  and GitHub Actions plus GitLab CI quality workflows.
- **Left to companion entries or the project:** unit/integration testing (xUnit, NUnit, MSTest),
  NuGet packaging and release signing, secret scanning, container sandboxing,
  branching/PR workflows, and general `AGENTS.md` line budgets.

These project-level choices stay with a human maintainer:

- choosing the formatter (`CSharpier` 1.x vs `dotnet format`), style convention (Microsoft, StyleCop, Unity), and `baseline` vs `strict` tier;
- choosing how existing legacy code is adopted (one `.git-blame-ignore-revs` reformat commit or a changed-files ratchet);
- approving any change that relaxes `Directory.Build.props`, `.editorconfig` diagnostic severities, `.csharpierrc.json`, or CI quality gates.

## How to use this file

Weigh this design against the solution's target frameworks, public API surface, and hook ecosystem rather than copying files blindly.
Read **Context** and **Open Questions** first,
settle the formatter, style preset, strictness tier, hook runner, and CI mode with the project owner,
and adapt the reference templates in `assets/` to the exact target paths in the repository.
Integrate the resulting commands into the project's task runner and `AGENTS.md` validation slots without inflating entrypoint budgets.
Nothing in this file authorises an action:
what an agent may do is settled between that agent and the person it works for.

## Context

These conditions shape every rule below;
verify each premise against the repository before generating configs:

- **`.editorconfig` is a compiler input in .NET:** unlike ecosystems where `.editorconfig` only configures editors,
  the C# compiler and SDK read `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity` rules straight from `.editorconfig` during `dotnet build` when `EnforceCodeStyleInBuild` is enabled.
- **Formatter vs. Roslyn separation prevents tool fights:** `CSharpier` 1.x enforces deterministic AST-based whitespace and wrapping,
  whereas `dotnet format whitespace` applies `.editorconfig` layout rules.
  Running both tools together creates oscillation, so layout ownership must stay with one formatter.
- **Repo-wide tool manifest (`dotnet-tools.json`) guarantees version parity:** pinning `CSharpier` 1.x and `Husky` inside `.config/dotnet-tools.json` ensures local machines, hooks, and CI runners run identical versions after `dotnet tool restore` without global SDK pollution.
- **Fast formatting vs. build-backed analysis:** `dotnet csharpier check` on staged `.cs` files completes in under a second,
  while `dotnet build -warnaserror` compiles assemblies and runs Roslyn analyzers across project graphs.
  Keeping formatting on `pre-commit` and full builds on `pre-push` and CI keeps commit friction low without weakening gates.
- **Orthogonal context (external to this design):** hosting platform governance, container isolation, test execution, and NuGet publishing belong to the project's general harness.

## Invariants

1. **Formatting lives in `.csharpierrc.json` (or `.editorconfig` for `dotnet format`), never in prose.**
   Remove manual brace, indentation, and line-wrap descriptions from `AGENTS.md` once the formatter enforces them mechanically.
2. **`CSharpier` and `dotnet format whitespace` are mutually exclusive and must never run together.**
   When `CSharpier` is chosen, `dotnet csharpier check .` / `format .` owns whitespace and layout exclusively,
   while `dotnet build -warnaserror` checks Roslyn analyzers and naming rules;
   never invoke `dotnet format whitespace` or an unscoped `dotnet format` pass alongside `CSharpier`.
3. **Zero dead code, unguarded nullability gaps, or undocumented warning suppressions.**
   Remove unused `using` directives, unused private members, and commented-out code blocks (`IDE0051`, `IDE0052`, `IDE0005`).
   Never use deprecated CSharpier 0.x `--check` flags on CSharpier 1.x.
   Every `#pragma warning disable <ID> // reason` (paired with `#pragma warning restore <ID>`) or `[SuppressMessage]` must state the exact diagnostic ID and why;
   bare `#pragma warning disable`, silent `<NoWarn>` additions, and `--no-verify` hook bypasses are forbidden.
4. **Local hooks, task-runner checks, and CI enforce the same rules without soft-fail escapes.**
   Never mask a failing formatter or build analyzer error with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
5. **Diagnostics use quiet/compact machine-readable flags.**
   Run `dotnet build --no-restore -warnaserror -v q -nologo` so agents receive compact `file(line,col): error <ID>: <message>` diagnostics without MSBuild banner chatter.

## Style

Delegate layout mechanically to `CSharpier` 1.x and enforce naming, nullability, and C# language idioms via `.editorconfig` plus `Directory.Build.props`;
see [references/styles-and-tools.md](references/styles-and-tools.md) for preset details and tier tables:

- **Default style baseline (Microsoft C# Coding Conventions):** Allman braces (opening brace on a new line), 4-space indentation, `printWidth: 100` in `.csharpierrc.json`,
  `PascalCase` for types, methods, properties, and constants, `camelCase` for locals and parameters,
  `_camelCase` for private instance fields, and `I`-prefixed interfaces.
- **Recognized alternatives:** StyleCop strict (adding `StyleCop.Analyzers` `SA*` rules for file headers, `using` placement, and member ordering),
  Unity C# (adapting field-naming rules for `[SerializeField]` fields and excluding engine-generated files),
  or `dotnet format` alone when third-party local tools are disallowed.
- **Strict types and Roslyn analyzers:** enable `<Nullable>enable</Nullable>`, `<EnableNETAnalyzers>true</EnableNETAnalyzers>`, `<EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>`,
  and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` in root `Directory.Build.props`,
  using `<AnalysisMode>Recommended</AnalysisMode>` in `baseline` and `<AnalysisMode>All</AnalysisMode>` (plus optional `Roslynator.Analyzers` / `Meziantou.Analyzer`) in `strict`.
- **Documentation and comments:** write XML Documentation Comments (`/// <summary>`, `<param>`, `<returns>`, `<exception>`) on public APIs;
  in `strict` tier or public libraries, enable `<GenerateDocumentationFile>true</GenerateDocumentationFile>` and enforce `CS1591` (missing XML comments).
  Keep inline comments strictly to *why* (invariants, concurrency, framework quirks), never *what* the code does.

## File Structure

Adapt these reference files into the repository's target paths,
and choose GitHub Actions or GitLab CI (or both if mirrored):

| Reference asset in this entry | Target path in repository | Role |
| --- | --- | --- |
| [assets/editorconfig-csharp](assets/editorconfig-csharp) | `.editorconfig` | 4-space C# / 2-space XML & JSON indentation, UTF-8, LF, `dotnet_naming_*`, `csharp_style_*`, and `dotnet_diagnostic.<ID>.severity` rules |
| [assets/directory-build-props.xml](assets/directory-build-props.xml) | `Directory.Build.props` | Repo-wide `<Nullable>enable</Nullable>`, `EnableNETAnalyzers`, `EnforceCodeStyleInBuild`, `AnalysisMode`, `TreatWarningsAsErrors`, optional `GenerateDocumentationFile` |
| [assets/csharpierrc.json](assets/csharpierrc.json) | `.csharpierrc.json` | CSharpier 1.x configuration (`printWidth: 100`, `useTabs: false`, `indentSize: 4`) |
| [assets/husky-net-task-runner.json](assets/husky-net-task-runner.json) | `.husky/task-runner.json` | Husky.Net task config running `dotnet csharpier check ${staged}` on `pre-commit` and `dotnet build` on `pre-push` |
| [assets/github-csharp-quality.yml](assets/github-csharp-quality.yml) | `.github/workflows/csharp-quality.yml` | Least-privilege GitHub Actions workflow (`format`, `build-and-analyze`, and `quality-gate` summary job) |
| [assets/gitlab-csharp-quality.yml](assets/gitlab-csharp-quality.yml) | `.gitlab/ci/csharp-quality.yml` | Modular GitLab CI quality include (`workflow: rules:`, `<IMAGE_DIGEST>`, `format-csharp`, `build-and-analyze`, marker-artifact `quality-gate`) |

Also initialize `.config/dotnet-tools.json` (`dotnet new tool-manifest && dotnet tool install csharpier && dotnet tool install husky`) so tool versions are pinned in source control.
If adopting a clean-break reformat of legacy code, add `.git-blame-ignore-revs` at the repository root listing the reformat commit SHA.

## Environment

- **Pinned .NET SDK and local tool manifest:** pin the SDK major/minor band via `global.json` (recommended) and pin `csharpier` 1.x plus `husky` in `.config/dotnet-tools.json`;
  run `dotnet tool restore` in fresh environments and CI before invoking `dotnet csharpier` or `dotnet husky`.
  Note that `Husky.Net` (`alirezanet/Husky.Net`, NuGet package ID `Husky` with an unverified/non-reserved package prefix) is a single-maintainer community tool; prefer org-backed `lefthook` when stricter supply-chain governance is needed.
- **Polyglot hook option:** if the repository spans multiple languages and standardizes on `lefthook` or `prek`/`pre-commit`, install that runner instead of `husky.net` while still invoking `dotnet csharpier check`.
- **Locked NuGet restore (recommended for CI repeatability):** when `packages.lock.json` is maintained, pass `--locked-mode` to `dotnet restore` before `dotnet build --no-restore`.

## Knowledge

Keep general `AGENTS.md` line budgets and cross-language rules in the project's Knowledge layer,
and carry only these C#-specific references into the built harness:

- **Formatter and build commands:** document the repository's exact check and format commands (`dotnet csharpier check .`, `dotnet csharpier format .`, `dotnet build --no-restore -warnaserror -v q -nologo`) in the project's task runner and remind agents never to combine `CSharpier` with `dotnet format whitespace`.
- **Roslyn severity ownership:** record where analyzer and naming overrides live (`.editorconfig` for rule severities, `Directory.Build.props` for SDK-wide properties) so agents do not scatter `<NoWarn>` across individual `.csproj` files.
- **Reference guide:** link [references/styles-and-tools.md](references/styles-and-tools.md) for style preset choices, `CSharpier` 1.x CLI syntax, tier additions, suppression format, legacy adoption, and CI modes.

## Feedback

Order verification from sub-second formatting to full solution compilation and Roslyn analysis:

1. **Formatting check (sub-second on staged files, ~1–2s repo-wide):**
   run `dotnet csharpier check .` to verify formatting without modifying files;
   run `dotnet csharpier format .` when applying formatting fixes explicitly.
   (If the project uses `dotnet format` instead of `CSharpier`, run `dotnet format --verify-no-changes --verbosity quiet`.)
2. **Typecheck, nullability, and Roslyn analyzer check (seconds):**
   run `dotnet build --no-restore -warnaserror -v q -nologo`
   so C# type errors, `<Nullable>enable</Nullable>` diagnostics, `.editorconfig` `IDE*` style/naming rules,
   and `CA*` / `CS1591` / optional third-party analyzer findings fail in one compact pass.

## Gates

Enforce deterministic checks locally and in CI with zero bypass escapes:

- **Pre-commit (`husky.net` default, or `lefthook` alternative):**
  run `dotnet husky run --group pre-commit` executing `dotnet csharpier check ${staged}` on staged `**/*.cs` files
  so commits finish in ~1–2 seconds and never collide with partially staged `git add -p` edits.
  Run `dotnet husky run --group pre-push` (or CI) for `dotnet build --no-restore -warnaserror -v q -nologo`.
- **CI modes (pick one; see [references/styles-and-tools.md](references/styles-and-tools.md)):**
  - *Mode A (default):* local-parity CLI jobs running `dotnet tool restore && dotnet csharpier check .` and `dotnet build --no-restore -warnaserror -v q -nologo`.
  - *Mode B:* `prek run --all-files --show-diff-on-failure` (or `pre-commit`) for lightweight format/EditorConfig hooks in polyglot repos plus a separate `build-and-analyze` job running `dotnet build`.
  - *Mode C (GitHub-only optional):* SHA-pinned `actions/setup-dotnet@<COMMIT_SHA>` reading `.config/dotnet-tools.json` (`CSharpier` provides no separate official GitHub Action), optionally paired with SHA-pinned `github/codeql-action@<COMMIT_SHA>` for PR annotations.
- **Least-privilege CI & required summary gate:**
  on GitHub Actions, set top-level `permissions: {}`, `contents: read` per job, `persist-credentials: false`, trigger on `pull_request` + default-branch `push` (never `pull_request_target`), never put `paths:` on a required gate workflow, and aggregate jobs behind `quality-gate` (`if: always()`).
  On GitLab CI, use `workflow: rules:`, pin images by `<IMAGE_DIGEST>`, avoid `allow_failure: true`, and verify upstream marker artifacts in `quality-gate`.

## Authority

- **Tools own layout; maintainers own policy.** Agents run `dotnet csharpier format .` to match `.csharpierrc.json`,
  but never edit `.csharpierrc.json`, `Directory.Build.props`, `.editorconfig` severities, `<NoWarn>` lists, or CI gate workflows to silence a failing check without maintainer approval.
- **No silent suppressions or hook skips.** Agents may add `#pragma warning disable <ID> // reason` (always paired with `#pragma warning restore <ID>`) or `[SuppressMessage]` with an explicit `Justification` only when refactoring cannot resolve a real constraint;
  never pass `--no-verify`, set `TreatWarningsAsErrors=false`, or drop `-warnaserror`.

## Entropy

- **Keep-in-sync contracts:**
  - `.config/dotnet-tools.json` `csharpier` 1.x version <-> developer IDE CSharpier extension <-> CI `dotnet tool restore`;
  - `.csharpierrc.json` (`indentSize: 4`, `endOfLine`) <-> `.editorconfig` `[*.cs]` (`indent_size = 4`, `end_of_line`) and exclusion of `dotnet format whitespace`;
  - `Directory.Build.props` (`AnalysisMode`, `Nullable`, `GenerateDocumentationFile`) <-> `.editorconfig` diagnostic severities (`CS1591`, `CS86*`, `IDE*`);
  - `.github/workflows/csharp-quality.yml` / `.gitlab/ci/csharp-quality.yml` SDK version <-> `global.json` and solution `<TargetFramework>`.
- **Periodic tier review:** once `baseline` builds pass cleanly across a solution, review promoting `Directory.Build.props` to `AnalysisMode=All`, enabling `<GenerateDocumentationFile>true</GenerateDocumentationFile>` + `CS1591`, or adding `Roslynator.Analyzers` / `Meziantou.Analyzer`.

## Open Questions

Settle these choices before generating files from this entry:

1. **Formatter choice:** `CSharpier` 1.x pinned in `.config/dotnet-tools.json` (`printWidth: 100`, default) or `dotnet format` driven solely by `.editorconfig`?
2. **Style convention:** Microsoft C# defaults (Allman braces, `_camelCase` private fields), StyleCop strict (`StyleCop.Analyzers`), or Unity C#?
3. **Strictness tier:** `baseline` (`AnalysisMode=Recommended`, `<Nullable>enable</Nullable>`) or `strict` (`AnalysisMode=All`, `<GenerateDocumentationFile>true</GenerateDocumentationFile>` + `CS1591`, optional `Roslynator.Analyzers` / `Meziantou.Analyzer`)?
4. **Hook runner:** `husky.net` via `.config/dotnet-tools.json` (default) or `lefthook` / `prek` for polyglot repositories?
5. **Legacy adoption:** one clean-break `dotnet csharpier format .` commit recorded in `.git-blame-ignore-revs`, or a changed-files / per-project ratchet?
6. **CI platform and mode:** GitHub Actions, GitLab CI, or both; Mode A (local-parity CLI, default), Mode B (`pre-commit`/`prek` + `dotnet build` job), or Mode C (SHA-pinned official setup + optional CodeQL)?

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
