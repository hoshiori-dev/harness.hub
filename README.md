# harness.hub

[中文](README.zh.md) ·
[Website](https://hoshiori-dev.github.io/harness.hub/) ·
[Format Specification](https://hoshiori-dev.github.io/harness.md/spec/)

`harness.hub` is the skill repository of ready-to-use Harness Markdown designs.
Each entry is a directory `skills/<name>/` whose main file is `SKILL.md`:
an agent harness design, or one stated part of a harness,
for one kind of project.

Every entry follows the
[Harness Markdown specification](https://hoshiori-dev.github.io/harness.md/spec/)
and can be browsed or searched on the
[hub website](https://hoshiori-dev.github.io/harness.hub/).

## Entries

| Entry | For |
| --- | --- |
| [agent-plugin](skills/agent-plugin/SKILL.md) | A partial, composable design for a repository shipping Agent Plugins (skills, MCP servers, and client components). Covers plugin isolation, client adapters, skill testing, optional specs, and review, leaving general repo layers open. |
| [code-quality-config](skills/code-quality-config/SKILL.md) | A partial, composable code-quality design for configuration and data files (JSON/JSONC, YAML, TOML, XML/SVG, and INI/properties/.env.example). Pairs Biome, yamlfmt + yamllint, taplo, xmllint, and editorconfig-checker with clean-code rules, hooks, and CI gates. |
| [code-quality-core](skills/code-quality-core/SKILL.md) | A partial, composable code-quality baseline covering tool-enforced formatting, linting, typechecking, doc and why-only comment discipline, anti-suppression rules, EditorConfig, single-runner Git hooks, and GitHub Actions or GitLab CI quality gates. |
| [code-quality-cpp](skills/code-quality-cpp/SKILL.md) | A partial, composable code-quality design for C and C++ repositories. Covers clang-format (Google-based 2-space/120-column defaults and C/C++ pointer alignment), clang-tidy, compiler warning gates, Doxygen comments, pre-commit or lefthook, and CI. |
| [code-quality-csharp](skills/code-quality-csharp/SKILL.md) | A partial, composable code-quality design for C# and .NET repositories. Covers CSharpier formatting, built-in Roslyn analyzers via Directory.Build.props and .editorconfig, XML doc comments, husky.net hooks, and CI quality gates. |
| [code-quality-go](skills/code-quality-go/SKILL.md) | A partial, composable code-quality design for Go repositories. Covers golangci-lint v2 formatting (gofumpt, goimports) and linting, go vet and go build typechecking, Go doc comments, nolintlint rules, lefthook hooks, and CI. |
| [code-quality-markdown](skills/code-quality-markdown/SKILL.md) | A partial, composable code-quality design for Markdown documentation repositories and docs trees. Covers rumdl linting and formatting, semantic line breaks without rigid column wrapping, markdownlint-cli2 + Prettier alternatives, EditorConfig, hooks, and CI. |
| [code-quality-python](skills/code-quality-python/SKILL.md) | A partial, composable code-quality design for Python repositories. Covers Ruff (v0.16+ defaults) formatting and linting, ty typechecking, Google-style docstrings, pre-commit or prek hooks, EditorConfig, and CI quality gates. |
| [code-quality-rust](skills/code-quality-rust/SKILL.md) | A partial, composable code-quality design for Rust crates and workspaces. Covers Rust 2024 rustfmt formatting, clippy and Cargo workspace lints, cargo check and rustdoc gates, #[expect] suppression discipline, lefthook hooks, and CI. |
| [code-quality-shell](skills/code-quality-shell/SKILL.md) | A partial, composable code-quality design for Bash and POSIX shell scripts. Covers Google Shell Style Guide conventions, shfmt formatting, shellcheck linting, bash -n syntax checks, LF line endings, hooks, and CI gates. |
| [code-quality-web](skills/code-quality-web/SKILL.md) | A partial, composable code-quality design for Node.js, TypeScript, JavaScript, HTML, and CSS/SCSS. Covers Biome v2 defaults, strict tsc typechecking, Oxlint or ESLint v10 Flat Config + Prettier alternatives, TSDoc/JSDoc, lefthook hooks, and CI. |
| [exploratory-prototype](skills/exploratory-prototype/SKILL.md) | A prototype, demo, or experiment: one person, an agent watched turn by turn, code that will be thrown away within a quarter. Thin on purpose. |
| [openspec-sdd](skills/openspec-sdd/SKILL.md) | A partial, composable design for OpenSpec spec-driven development and CI/CD archive gates. Covers OpenSpec's fluid delta model, differentiated edit rules across `spec`/`design`/`tasks`, architecture-aligned spec layouts, in-PR archive gates that block merge without builds sitting red, fork-safe label automation, and ready-to-adapt assets, leaving general layers to the project. |
| [production-engineering](skills/production-engineering/SKILL.md) | A production codebase a team maintains for years, where a wrong change reaches users, data, or money. Every layer of the harness is filled in and enforced by machine. |
| [solo-open-source-library](skills/solo-open-source-library/SKILL.md) | A public library with one maintainer and outside contributors. Guards the public API and the release, and asks for little process elsewhere. |
| [spec-kit-sdd](skills/spec-kit-sdd/SKILL.md) | A partial, composable design for GitHub Spec Kit spec-driven development and CI/CD readiness gates. Covers thin situational `constitution.md` routing (or native full constitutions), human-confirmed `plan`/`data-model`/`contracts` blueprints vs. autonomous `tasks.md`, default post-`converge` knowledge folding and PR cleanup (or retained snapshots), read-only GitHub readiness gates that hold merge without failing CI alongside GitLab `.post` checks, optional Tier 2 blueprint approval locks, and starter assets, leaving general layers open. |

## Using an entry

1. Pick the entry whose `description` and stated scope and premises are closest to your project.
   Read its scope and premises first:
   they state what the design takes for granted,
   and a design built on the wrong assumptions will be too heavy or too light.
2. Open your coding agent in your repository,
   give it the address of the entry's `SKILL.md`,
   and tell it what your project is for. For example:
   "This is a payments API in Go, deployed weekly.
   Read
   https://raw.githubusercontent.com/hoshiori-dev/harness.hub/main/skills/production-engineering/SKILL.md
   as a reference and design an agent harness for this project with me.
   Tell me where its stated scope and premises do not fit before you propose anything,
   and show me a plan before you write a file."
3. Review the plan with your agent.
   Keep the decisions whose reasons hold for your project,
   change the ones whose premises do not match,
   and approve the plan before anything is built.
4. Combine entries when a project's concerns span multiple topics:
   each entry covers its own topic with the minimum viable constraints,
   leaving orthogonal choices to the project or to another entry.

Skill installers also find `skills/<name>/`,
because `skills/` holds only entries and every project skill outside it
carries `metadata.internal: "true"`.
Even so, an entry is a reference to weigh with an agent,
not a set of commands to run in place.
You do not need to keep it in your repository after building your harness,
and any script or template beside `SKILL.md` is a reference copy
that your agent adapts into your project under your approved plan.
No plugin is needed: an agent that has never seen this format
can read an entry from its address alone.

## Entry rules

An entry is a directory `skills/<name>/` in Harness Markdown:
its main file is `SKILL.md`, it carries a human-readable `README.md`,
and other files may sit beside them.
`skills/` holds entry directories and nothing else.
Beyond the format specification, the hub enforces these rules:

- **Layout and reserved files:**
  every entry includes `README.md` beside `SKILL.md`
  (exempt from the format's reachability rule, so `SKILL.md` does not have to link it).
  No `index.html` directly inside `skills/<name>/`
  (the website serves the entry page at that address),
  no symbolic links,
  no file or directory whose name starts with a dot,
  and no second `SKILL.md` anywhere inside the entry in any letter case.
- **Title and headings:**
  `README.md` has a single non-empty first-level heading (`# Title`),
  while `# Title` in `SKILL.md` is optional and body headings are free-form.
  First-level headings in `README.md` (and in `SKILL.md` when used) omit the word `Harness`
  (every entry in the hub is already Harness Markdown, checked during review).
- **Frontmatter and metadata:**
  in `SKILL.md`, `description` starts with `[Harness Markdown] `,
  states the entry's scope and premises, and says when to use it and when not to
  (`[Harness Markdown] <scope and premises>. Use when <trigger>; not for <exclusions>.`,
  at most 1024 characters);
  `license` is present and non-empty (for example `license: Apache-2.0`),
  `metadata.type` is `harness-markdown`,
  and only `type` and `version` are allowed under `metadata`.
  In `README.md`, YAML frontmatter carries `tags` (required) and `based-on` (optional)
  and no other top-level keys:
  `tags` is a YAML list of one or more distinct, lowercase, hyphenated tags
  (for example `tags: [open-source, library]`),
  and `based-on` is a YAML list of distinct `http://` or `https://` URLs with a host
  and without credentials.
  No unknown top-level key and no `allowed-tools` key may appear in `SKILL.md`;
  the hub check treats all four format warnings
  (`key-unknown`, `key-allowed-tools`, `link-missing`, and `file-unreachable` except `README.md`)
  as failures.
- **Links and bundled files:**
  every relative link in `SKILL.md`, `README.md`, and reached Markdown files
  resolves inside `skills/<name>/`,
  a link from `SKILL.md` reaches every other file in the entry besides `README.md`,
  and no relative link leaves the entry directory.
  External references, including files elsewhere in this repository,
  use a full URL or plain text.
  Any file beside `SKILL.md` stays on topic,
  independent of any one project,
  and clear about what to replace where project values are unavoidable.
  The website combines `README.md`, the file tree, and `SKILL.md` on `/skills/<name>/`,
  and serves only Markdown (`.md`) files directly under `/skills/<name>/`;
  any other bundled file opens on GitHub in a new tab.
- **Minimal scope, composability, language, and privacy:**
  every file is in English and generic,
  with no private project names, hostnames, paths, or credentials.
  An entry enforces the minimum viable constraints for its topic
  and avoids over-constraining orthogonal concerns
  (such as a specific hosting platform or unrelated project-management mechanics),
  so entries can be composed together.
  The entry covers a complete harness or a stated part of one,
  and states which in both `description` and the introduction of `SKILL.md`
  (a partial entry says what it leaves to the reader).
  It is sufficient within that scope:
  an agent with no plugin can design and build what it covers
  from the entry's files alone,
  with decisions, reasons, and premises stated,
  and paths, commands, tools, or thresholds given as examples rather than substitutes.
  It works from the address of `SKILL.md` without telling the reader
  where to save it or when to delete it.

## Contributing an entry

New entries and edits to existing ones go straight to a pull request;
no issue is needed beforehand for an entry.
Two things must hold before merge:
the checks pass, and the maintainer has reviewed the substance.

Substance review looks at whether the entry serves a kind of project
the existing entries handle poorly,
with different decisions rather than the same design reworded.
Describing in the pull request what kind of project you tested the design on
and what you adjusted afterward helps review;
name the project only when it is already public.

Run the entry check locally from the repository root:

```sh
just hub-check
```
