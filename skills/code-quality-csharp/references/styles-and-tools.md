# Style Guides, Tiers, and Tool Details for C#

Read alongside [../SKILL.md](../SKILL.md) when selecting a C# style baseline,
configuring CSharpier 1.x alongside `.editorconfig` and Roslyn analyzers,
or migrating an existing .NET solution onto automated quality gates.

## Style guide selection

Keep formatting out of `AGENTS.md` prose and encode it in `.csharpierrc.json` plus `.editorconfig`.
When the formatter and Roslyn analyzers own layout and naming, agents stop guessing brace or `var` preferences.

| Style preset | Braces & indent | Naming | Key tooling | When to choose |
| --- | --- | --- | --- | --- |
| Microsoft C# Conventions (default) | Allman braces, 4 spaces, `printWidth: 100` | `PascalCase` types/members, `camelCase` locals/params, `_camelCase` private fields, `I` interface prefix | `CSharpier` 1.x + SDK Roslyn Analyzers | Standard .NET services, APIs, CLI tools, and libraries |
| StyleCop Strict | Allman braces, 4 spaces | Enforced `using` order, `this.` or field-prefix consistency, mandatory XML docs (`SA*`) | `CSharpier` 1.x + `StyleCop.Analyzers` | Regulated or enterprise codebases requiring strict `SA*` rule uniformity |
| Unity C# | Allman braces, 4 spaces | Adapted for `[SerializeField]` private fields and Unity lifecycle methods (`Awake`, `Update`) | `CSharpier` 1.x + Microsoft/Unity Roslyn analyzers | Unity game projects; exempt Unity-generated files (`*.asmdef` / engine scripts) cleanly |

## Formatting: `CSharpier` 1.x vs. `dotnet format`

### Default: `CSharpier` 1.x via `.config/dotnet-tools.json`

Pin `CSharpier` 1.x in the repository's local .NET tool manifest (`.config/dotnet-tools.json`, created with `dotnet new tool-manifest && dotnet tool install csharpier`)
so every developer, Git hook, and CI runner uses the exact same formatter version via `dotnet tool restore`.
Configure `printWidth: 100`, `useTabs: false`, and `indentSize: 4` in [../assets/csharpierrc.json](../assets/csharpierrc.json).

- **CSharpier 1.x CLI breaking change:** CSharpier 1.x replaced the 0.x `--check` flag with explicit subcommands.
  Always invoke `dotnet csharpier check .` (check-only) and `dotnet csharpier format .` (auto-fix),
  never the deprecated `dotnet csharpier --check .` syntax.
- **CRITICAL mutual exclusion (`CSharpier` vs. `dotnet format whitespace`):**
  never run `dotnet format whitespace` (or an unscoped `dotnet format` pass) in the same repository as `CSharpier`.
  `CSharpier` is an opinionated AST printer that owns all indentation, brace placement, and line wrapping;
  `dotnet format whitespace` applies `.editorconfig` layout rules that disagree with CSharpier's line breaks and rewrite files back and forth.
  When using `CSharpier`, run `dotnet csharpier check .` for formatting and `dotnet build -warnaserror` for Roslyn code-style and semantic analyzers.

### Alternative: `dotnet format` alone

Choose `dotnet format` (`dotnet format --verify-no-changes --verbosity quiet`) only when a project forbids third-party formatter tools in `.config/dotnet-tools.json`.
Because `dotnet format` derives formatting directly from `.editorconfig`,
teams must maintain explicit `csharp_*` spacing and wrapping rules in `.editorconfig` and accept slower execution than `CSharpier`.

## Roslyn analyzers and `.editorconfig`

In .NET, `.editorconfig` is a first-class compiler configuration file, not just an editor hint.
Setting `<EnableNETAnalyzers>true</EnableNETAnalyzers>` and `<EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>` in `Directory.Build.props` ([../assets/directory-build-props.xml](../assets/directory-build-props.xml)) makes `dotnet build` evaluate `.editorconfig` naming rules (`dotnet_naming_*`), C# style rules (`csharp_style_*`), and diagnostic severities (`dotnet_diagnostic.<ID>.severity`) during every build.

Verify compilation, nullability (`<Nullable>enable</Nullable>`), and Roslyn analyzers in one command:

```sh
dotnet build --no-restore -warnaserror -v q -nologo
```

- `-warnaserror` fails the build on any compiler, nullability (`CS8600`–`CS8625`), or Roslyn analyzer warning.
- `-v q -nologo` strips MSBuild banner noise so agents see compact `file(line,col): error <ID>: <message>` diagnostics.

## Quality tiers: `baseline` vs. `strict`

Start repositories on `baseline` so high-confidence bugs and nullability gaps fail immediately,
and adopt `strict` for public NuGet libraries or hardened services.

| Layer | `baseline` tier | `strict` tier additions |
| --- | --- | --- |
| Formatting | `dotnet csharpier check .` (`printWidth: 100`) | Same formatter gate; zero manual style exceptions |
| Nullability & types | `<Nullable>enable</Nullable>` with `CS8600`/`CS8602`/`CS8603`/`CS8604` as errors | Promote all `CS86*` warnings and `<WarningsAsErrors>` without exclusions |
| Built-in SDK analyzers | `AnalysisMode=Recommended`, `EnforceCodeStyleInBuild=true`, `TreatWarningsAsErrors=true` | `AnalysisMode=All` |
| Optional analyzer packages | None required | Add `Roslynator.Analyzers`, `Meziantou.Analyzer`, or `StyleCop.Analyzers` (`PrivateAssets="all"`) |
| Documentation | XML comments on public APIs | `<GenerateDocumentationFile>true</GenerateDocumentationFile>` + `CS1591` promoted to warning/error |
| Dead code | `IDE0051` (unused private member), `IDE0052` (unread private member), `IDE0005` (unused `using`) | Escalate `IDE0051`, `IDE0052`, `IDE0005` severities from `warning` to `error` in `.editorconfig` |

## Documentation, comments, and suppressions

- **XML Documentation Comments:** write `/// <summary>`, `<param name="...">`, `<returns>`, and `<exception cref="...">` on public classes, interfaces, methods, and properties.
  Keep summaries as complete sentences ending with a period.
  In `strict` mode or public libraries, set `<GenerateDocumentationFile>true</GenerateDocumentationFile>` so missing public docs trigger `CS1591`.
- **Why-only inline comments:** explain domain invariants, concurrency assumptions, or non-obvious framework constraints inside method bodies; never narrate what LINQ queries or loops do.
- **Suppression discipline:** forbid bare `#pragma warning disable` without a diagnostic code and reason, and forbid adding global `<NoWarn>` codes in `.csproj` or `Directory.Build.props` to hide new findings.
  Every local suppression must name the exact ID and state why in one line (or use `[SuppressMessage]` with a non-empty `Justification`):

```csharp
#pragma warning disable CA1822 // Interface contract requires an instance method across implementations
public string FormatKey(string raw) => raw.Trim().ToLowerInvariant();
#pragma warning restore CA1822
```

## Legacy codebase adoption

Do not mix mass reformatting or analyzer cleanup into feature pull requests. Pick one adoption path:

1. **Single clean-break reformat commit (recommended for formatting):** run `dotnet csharpier format .` in one dedicated formatting commit,
   record its full commit SHA in `.git-blame-ignore-revs`, and configure `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
   For pre-existing analyzer debt, temporarily scope legacy directories or specific `CA*` rules in a solution-folder `.editorconfig` with a retirement issue rather than weakening `Directory.Build.props` globally.
2. **Changed-files ratchet:** enforce `dotnet csharpier check` on modified `.cs` files via `git diff --name-only` while turning on `TreatWarningsAsErrors` project by project (`<TreatWarningsAsErrors>` inside individual `.csproj` files until ready to lift into root `Directory.Build.props`).

## Three CI execution modes

Choose one CI mode while avoiding `|| true`, `continue-on-error: true`, `allow_failure: true`, and `pull_request_target`:

- **Mode A — Local-parity CLI checks (default):** CI runs `dotnet tool restore && dotnet csharpier check .` alongside `dotnet build --no-restore -warnaserror -v q -nologo`.
  Works identically across GitHub Actions ([../assets/github-csharp-quality.yml](../assets/github-csharp-quality.yml)) and GitLab CI ([../assets/gitlab-csharp-quality.yml](../assets/gitlab-csharp-quality.yml)).
- **Mode B — `pre-commit` / `prek` lightweight hooks + separate build job:** in polyglot repositories that standardize on `pre-commit` or `prek` for formatting and EditorConfig checks,
  run `prek run --all-files --show-diff-on-failure` (or `pre-commit`) in the lightweight format job and keep `dotnet build --no-restore -warnaserror -v q -nologo` in a separate `build-and-analyze` job.
- **Mode C — Official config-reading GitHub Actions:** `CSharpier` does not publish a separate official GitHub Action;
  its official CI integration uses SHA-pinned `actions/setup-dotnet@<COMMIT_SHA>` plus `.config/dotnet-tools.json` (`dotnet tool restore && dotnet csharpier check .`).
  Teams wanting GitHub PR security and code-quality annotations can pair that with SHA-pinned `github/codeql-action@<COMMIT_SHA>`.

## Hook runner governance

- **`Husky.Net` (`alirezanet/Husky.Net`):** publishes under the NuGet package ID `Husky` (an unverified/non-reserved package prefix) and is maintained by a single author.
  Pin exact versions in `.config/dotnet-tools.json`, or use org-backed `lefthook` when stricter supply-chain governance or polyglot hooks are required.
