# Format Matrix, Tooling, and Tiers

Read alongside [../SKILL.md](../SKILL.md) when selecting tools per config format,
aligning `yamlfmt` with `yamllint`, or configuring `strict` schema checks and legacy adoption.

## Format Matrix

| Format | Default Check + Format | Alternatives | Key Rules |
|---|---|---|---|
| **JSON / JSONC** | `biome check .` | `Prettier`, `dprint`, `jq empty` | Strict `.json` forbids comments & trailing commas; `.jsonc` allows them |
| **YAML** | `yamlfmt -lint .` + `yamllint -f parsable .` | `Biome v2` / `Prettier` / `dprint` (`pretty_yaml`) + `yamllint` | Duplicate keys, YAML 1.1 `truthy` trap, aligned comment padding |
| **TOML** | `taplo fmt --check` + `taplo lint` | `tombi`, `dprint` | Valid TOML tables/arrays, SchemaStore validation |
| **XML / SVG / Project XML** | `xmllint --noout` + `dprint` (`markup_fmt`) | `Prettier` (`@prettier/plugin-xml`), `CSharpier` for `.csproj`/`.props` | Well-formed XML; 4-space exception on `.csproj`/`.props`/`pom.xml` |
| **INI / `.editorconfig` / `.properties` / `.env.example`** | `editorconfig-checker` (`ec`) | Optional `dotenv-linter` (`.env.example` only) | UTF-8 no BOM, LF, final newline; no opinionated INI reformatter |

## Resolving `yamlfmt` and `yamllint` Conflicts

By default, `yamlfmt` pads inline comments with 1 space (`pad_line_comments: 1`)
while `yamllint`'s default profile requires 2 spaces (`min-spaces-from-content: 2`).
Without explicit alignment, `yamlfmt` produces output that `yamllint` immediately rejects.

Keep both files synchronized:

- In [../assets/yamlfmt](../assets/yamlfmt) (target `.yamlfmt`):
  `indent: 2`, `pad_line_comments: 2`, `line_ending: lf`, `retain_line_breaks: true`.
- In [../assets/yamllint.yml](../assets/yamllint.yml) (target `.yamllint.yml`):
  `comments: { min-spaces-from-content: 2 }`, `indentation: { spaces: 2 }`, `new-lines: { type: unix }`.

Note one edge case: inline comments on sequence dash lines (such as `- # note`) are parsed as node head comments
and can behave differently across YAML formatters; place comments on their own line above sequence items instead.

### The YAML 1.1 `truthy` Trap

YAML 1.1 parsers interpret unquoted `on`, `off`, `yes`, `no`, `y`, `n` as booleans.
In GitHub Actions workflows, `on:` is a common key that triggers `yamllint`'s `truthy` rule unless handled deliberately:

- **Strictest option (`check-keys: true`):** quote `"on":` in GitHub workflows so every unquoted truthy word fails everywhere.
- **Pragmatic option (`check-keys: false`):** keep `truthy` active for values (`yes`/`no`/`on`/`off` values must be quoted or `true`/`false`) while allowing `on:` as a mapping key in workflow files.

## XML, Project Files, and INI Boundaries

- **XML & SVG:** run `xmllint --noout` to catch unclosed tags and encoding issues,
  and pair with `dprint` (`markup_fmt`) or `Prettier` (`@prettier/plugin-xml`) when consistent formatting is desired.
- **.NET and Maven project XML:** `.csproj`, `.props`, `.targets`, and `pom.xml` conventionally use 4-space indentation
  (configured in [../assets/editorconfig-config](../assets/editorconfig-config)).
  In .NET repositories using `CSharpier`, let `CSharpier` own `.csproj`/`.props` formatting instead of running a second XML formatter.
- **INI / `.editorconfig` / `.properties` / `.env.example`:** INI dialects disagree on inline comment prefixes (`;` vs. `#`),
  section spacing, and quoting, so avoid opinionated INI reformatters.
  Enforce UTF-8 (no BOM), LF endings, trailing-whitespace removal, and final newlines via `editorconfig-checker` (`ec`).
  Run `dotenv-linter` strictly on `.env.example` templates and never commit real `.env` files containing credentials.

## Comments, Anti-Suppression, and Tiers

- **Comments:** never place comments in strict `.json` files.
  In comment-capable formats, explain *why* a non-default override or version pin exists rather than restating keys.
- **Anti-suppression:** every `# yamllint disable-line rule:<name>` or `// biome-ignore format: <reason>`
  must identify the specific rule and state why it is needed; never place file-wide disables without maintainer review.
- **`baseline` vs. `strict` tiers:**
  - `baseline`: syntax + formatting + duplicate keys + YAML `truthy` + `.editorconfig` hygiene.
  - `strict`: adds `check-jsonschema` validation against SchemaStore or project schemas,
    `taplo lint` with external schema verification, and `dotenv-linter` on `.env.example`.
- **Legacy adoption:**
  either format existing JSON/YAML/TOML files in one dedicated commit recorded in `.git-blame-ignore-revs`,
  or gate modified files in PRs (`git diff --name-only origin/main...HEAD`) until older directories are cleaned up.

## Package Registry and Provenance Boundaries

- **`yamlfmt` (`google/yamlfmt`):** install from GitHub releases or `go install` — there is no official PyPI package.
- **`taplo` (`tamasfe/taplo`):** install from GitHub releases or `cargo install taplo-cli` — avoid the stale `@taplo/cli` npm package (`0.7.0`), and note `ComPWA/taplo-pre-commit` is a community wrapper.
- **`tombi` (`tombi-toml/tombi`):** official packages live on PyPI, npm, and GitHub releases — do not use unrelated crates under `cargo install tombi`.
- **`dotenv-linter` (`dotenv-linter/dotenv-linter`):** official packages live on crates.io and GitHub releases — avoid unofficial PyPI or npm packages.
- **`g-plane/markup_fmt` & `g-plane/pretty_yaml`:** community single-maintainer `dprint` plugins (pin plugin versions and checksums explicitly in `dprint.json`).
