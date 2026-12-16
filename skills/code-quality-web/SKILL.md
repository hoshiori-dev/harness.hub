---
name: code-quality-web
description: >-
  [Harness Markdown] Composable Web and Node.js code-quality harness across
  TS, JS, JSX/TSX, HTML, and CSS/SCSS. Covers Biome v2 defaults, strict tsc,
  Oxlint or ESLint v10 Flat Config decision tree, TSDoc/JSDoc, lefthook
  hooks, and CI gates, leaving tests, secrets, and general budgets open. Use
  when designing or auditing web/Node static quality gates; not for routine
  frontend or API feature coding.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Web and Node.js Code Quality

This design covers only the **Web and Node.js static quality layer** of an engineering harness:
formatting, linting, static type checking, TSDoc/JSDoc and comment conventions,
EditorConfig settings, Git hooks, and CI quality pipelines for Node.js,
TypeScript, JavaScript, JSX/TSX, HTML, and CSS/SCSS codebases.
It is a partial, composable reference meant to pair with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and a repository's general harness.

- **Governed here:** style guide choice, Biome v2 (`biome check`, `biome format`, `biome lint` using the v2 schema),
  `tsc` type checking (`baseline` vs. `strict`, pure JS `checkJs` mode, and TypeScript 7 native `tsc`),
  framework decision tree (`Oxlint` + `Oxfmt`/`Prettier`, or ESLint v10 Flat Config + Prettier + Stylelint
  + Markuplint/`@html-eslint/eslint-plugin`), TSDoc/JSDoc without redundant TS types,
  `@ts-expect-error` and `biome-ignore` discipline, `.editorconfig`,
  `lefthook` (or `husky` / `simple-git-hooks` + `lint-staged`), legacy adoption,
  and GitHub Actions plus GitLab CI pipelines.
- **Deliberately omitted:** unit/integration/end-to-end test runners,
  secret scanning, bundle and runtime performance budgets, release publishing,
  container sandboxing, branching and pull-request policies,
  and general `AGENTS.md` line or token budgets.

## Default Stack and Framework Decision Tree

Unchecked `any` types, bare `@ts-ignore` comments, and drifted formatter settings spread rapidly
across shared components and monorepo packages, turning minor edits into noisy diffs and runtime type mismatches.
Style guide comparisons (**Google TypeScript Style Guide**, legacy **Airbnb** ESLint, **StandardJS**),
migration notes, and TypeScript 7 details live in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **Formatting lives solely in tools, never in prose.**
  `biome format` (or `oxfmt`/`prettier` when selected) is authoritative;
  never repeat spacing, semicolon, or quote rules inside `AGENTS.md`.
  Default to the Biome/Prettier opinionated baseline: 2-space indentation, LF line endings
  ([assets/editorconfig-web](assets/editorconfig-web)),
  and **line width 80** (keeping JSX attributes, chained calls, and side-by-side diffs readable;
  teams with deeply nested TypeScript types or wide JSX props may choose `lineWidth: 100` or `120`).
- **Default toolchain for TS/JS/JSX/CSS/JSON: Biome v2 + `tsc`.**
  **Biome v2** (`biome check --reporter=concise`) combines formatting,
  import organization, and linting (including v2's type-aware rules via its project scanner)
  in one dependency-light binary, paired with **`tsc --noEmit --pretty false`** as the authoritative compiler type check
  (upgrading to **TypeScript 7 (`typescript` 7.x)** for native-speed checking when available).
- **Use Biome v2 schema keys exclusively.**
  Biome v2 changed its configuration schema and removed v1 keys, so copy-pasting older snippets breaks immediately.
  Configure import sorting under `assist.actions.source.organizeImports: "on"`
  and exclusions under `files.includes` with `!` prefixes ([assets/biome.json](assets/biome.json));
  never write top-level `organizeImports`, `files.ignore`, or `linter.all`.
- **Framework and file-type decision tree.**
  Biome v2 covers standard TS, JS, JSX/TSX, CSS/CSS Modules/Tailwind directives, and JSON,
  but Vue, Svelte, Astro, SCSS, and rich HTML accessibility linting require specialized parsers.
  Switch deliberately rather than stacking conflicting formatters:
  - **Large TS/JS monorepos needing ESLint plugin parity at Rust speed:**
    use **`oxlint --type-aware`** (backed by `oxlint-tsgolint`) paired with **`oxfmt`** (or **`prettier`**) plus `tsc`.
  - **Vue, Svelte, Astro, or custom ESLint plugin ecosystems:**
    use **ESLint v10** with **Flat Config (`eslint.config.*`) ONLY**
    (ESLint v10 removed legacy `.eslintrc.*` support and requires Node.js `>=20.19`, `>=22.13`, or `>=24` LTS)
    paired with **Prettier** for formatting.
  - **SCSS or advanced CSS architectures:** add **Stylelint** (Biome does not parse SCSS).
  - **Standalone HTML templates and accessibility (`a11y`) checks:**
    add **Markuplint** or **`@html-eslint/eslint-plugin`** for semantic HTML and WCAG attribute linting.

## Type Strictness, Documentation, and Suppression Discipline

- **Rule and compiler tiers (`baseline` vs. `strict`):**
  - **`baseline` (default):** Biome `recommended` preset (`rules.preset: "recommended"`),
    `files.includes` exclusions, `organizeImports: "on"`, and `tsconfig.json` with `"strict": true`.
  - **`strict`:** enables Biome's stricter `correctness`/`suspicious`/`style` rules
    (`noUnusedImports`, `noUnusedVariables`, `noExplicitAny`)
    plus TypeScript `"noUncheckedIndexedAccess": true` and `"exactOptionalPropertyTypes": true`
    ([assets/tsconfig-strict.json](assets/tsconfig-strict.json)).
  - **Pure JavaScript projects:** enable `allowJs` and `checkJs` in `tsconfig.json`
    with JSDoc `{Type}` annotations.
- **TSDoc/JSDoc, comments, and dead code:**
  - Document exported functions, classes, types, and components with TSDoc/JSDoc.
    In `.ts`/`.tsx` files, omit `{Type}` inside `@param` and `@returns`
    because TypeScript signatures already express types
    (write `@param timeout - Request budget in milliseconds`, not `@param {number} timeout`);
    include `{Type}` only in pure `.js` files checked via `allowJs` + `checkJs`.
  - Keep inline comments strictly for *why* (DOM quirks, invariants, ordering);
    delete unused exports, unreachable branches, and commented-out code blocks.
- **No `@ts-ignore` and no bare suppressions:**
  `@ts-ignore` is banned because it hides future type regressions once fixed;
  use `@ts-expect-error -- <reason>` so `tsc` automatically flags stale suppressions.
  Lint waivers require both a rule code and a concrete reason:
  `// biome-ignore <rule>: <reason>` (or `// eslint-disable-next-line <rule> -- <reason>`).
  `git commit --no-verify` bypasses are forbidden.
- **Legacy adoption:**
  - For formatting: run one dedicated format commit (`biome format --write .`)
    and record its SHA in `.git-blame-ignore-revs`.
  - For linting and types: enable `strict` flags per package in a monorepo,
    or apply a changed-files ratchet in CI while upgrading pure JS modules via
    `// @ts-check` file-by-file before enabling repo-wide `checkJs`.

## Environment, Verification Loop, and CI Gates

- **Runtime and lockfile pinning:**
  pin Node.js to an active LTS (`>=20.19`, `>=22.13`, or `>=24`, matching ESLint v10 requirements)
  via `.nvmrc` / `package.json#engines`,
  and lock `@biomejs/biome`, `typescript`, and optional plugins in `pnpm-lock.yaml` or `package-lock.json`
  so local hooks and CI execute identical binaries (`--frozen-lockfile` / `npm ci`).
- **Compact diagnostics for agent context economy:**
  full colorized code frames from Biome or `tsc` consume thousands of tokens on multi-file errors.
  Always pass `--reporter=concise` to `biome check` / `biome ci` and `--pretty false` to `tsc --noEmit`.
  Keep `AGENTS.md` free of style prose; provide only a neutral slot pointing to `biome.json`, `tsconfig.json`,
  and the check commands below.

**Local verification order (fastest to heaviest):**

1. **Format, import sort, and lint (milliseconds):**
   `pnpm exec biome check --reporter=concise .`
   (or `pnpm exec biome check --write .` while editing; add `--unsafe` only after inspecting each change).
2. **Compiler type check (seconds):**
   `pnpm exec tsc --noEmit --pretty false`.
3. **Optional framework/CSS/HTML linters (when selected by the decision tree):**
   `oxlint --type-aware`, `eslint --format compact .`, `stylelint`, or `markuplint`.

**Git hooks:**
default to **`lefthook`** (single Go binary maintained by Evil Martians,
installable via `pnpm`/`npm` devDependency or system package):
one `lefthook.yml` ([assets/lefthook-web.yml](assets/lefthook-web.yml)) replaces both `husky` and `lint-staged`
with parallel execution, native `{staged_files}` globbing, and polyglot parity.
`pre-commit` runs check-only `biome check --reporter=concise` and `editorconfig-checker` in parallel
on staged files in under 5 seconds (use `--write` + `stage_fixed: true` only with whole-file staging, not `git add -p`),
while whole-project `tsc --noEmit --pretty false` runs on `pre-push` or CI so workspace type checking never stalls commits.
Alternatives for JS-only repos are **`husky` + `lint-staged`**
(auto-stashes `git add -p` partial staging; note `husky` is single-maintainer with infrequent releases)
or **`simple-git-hooks` + `lint-staged`** (minimalist `package.json` config).
Never install more than one hook runner in the same repository.

**CI execution modes (templates in [assets/github-web-quality.yml](assets/github-web-quality.yml)
and [assets/gitlab-web-quality.yml](assets/gitlab-web-quality.yml)):**

- **Mode A (default — local-parity CLI):** CI installs locked dependencies
  (`pnpm install --frozen-lockfile --ignore-scripts` or `npm ci`)
  and runs `pnpm exec biome ci --reporter=concise .` (or `biome check --reporter=concise .`)
  plus `pnpm exec tsc --noEmit --pretty false` (and any Stylelint/Markuplint/ESLint jobs).
  Prefer this mode across GitHub Actions and GitLab CI because `tsc` and plugin-based linters require resolved `node_modules`.
- **Mode B (`pre-commit` / `prek` + separate typecheck job):**
  in polyglot or hook-standardized repos, CI runs `prek run --all-files --show-diff-on-failure`
  (or `pre-commit run --all-files --show-diff-on-failure`) for fast EditorConfig, JSON/YAML, and formatting hooks,
  paired with a dedicated dependency-installed `tsc --noEmit --pretty false` job.
- **Mode C (official SHA-pinned GitHub Action):** on GitHub Actions, optionally run
  `biomejs/setup-biome@<COMMIT_SHA>` (reading `biome.json` and detecting the Biome version from `package.json`/lockfile)
  to execute `biome ci --reporter=concise .`, alongside a `tsc --noEmit --pretty false` job.

**CI security and gate invariants:**
set top-level `permissions: {}`, job-level `permissions: contents: read`,
and `persist-credentials: false` on `actions/checkout`.
Trigger on `pull_request` and default-branch `push`
(GitLab `workflow: rules:` with modular `include:`), never `pull_request_target` on untrusted code.
Pin external GitHub Actions by `<COMMIT_SHA>` and GitLab container images by `<IMAGE_DIGEST>`.
Never mask failures with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
Expose a single required `quality-gate` summary job (`if: always()` on GitHub Actions)
and never place `paths:` filters on a required quality workflow.

## Governance, Maintenance, and Reference Assets

**Decision ownership:**
human maintainers decide line width (`80` default vs. `100`/`120`) and style guide,
stack selection (Biome v2 vs. Oxlint vs. ESLint v10 + Stylelint/Markuplint),
TypeScript tier (`baseline` vs. `strict`), TypeScript version (`5.x` vs. native `7.x`) or pure JS (`allowJs` + `checkJs`),
hook runner and CI mode, legacy adoption strategy,
rule downgrades in `biome.json` / `tsconfig.json` / `eslint.config.*`,
`.git-blame-ignore-revs` bulk reformat commits, and CI gate edits.
Agents run `biome check --write` (safe fixes), fix `tsc` diagnostics, remove dead code,
write TSDoc/JSDoc comments, and add justified `@ts-expect-error -- <reason>`
or `// biome-ignore <rule>: <reason>` waivers when external types or verified tool bugs require them.
`@ts-ignore`, uncoded suppressions, `--no-verify`, and weakening CI gates are forbidden for everyone.

**Keep in sync and drain debt:**

- Keep `@biomejs/biome`, `typescript`, and Node LTS versions synchronized across `package.json`,
  the lockfile, `.nvmrc` / container definitions, and CI workflows.
- Audit `@ts-expect-error` and `biome-ignore` waivers periodically
  (`tsc` already flags stale `@ts-expect-error` lines automatically),
  and drain per-file `// @ts-check` or `strict` package exceptions until the whole workspace meets the chosen tier.

**Reference-copy asset mapping:**
templates under `assets/` omit leading dots where needed for portability;
adapt placeholders (`<COMMIT_SHA>`, `<IMAGE_DIGEST>`) and omit `biome` or `lefthook` files
when the decision tree selects ESLint v10 or `husky`/`simple-git-hooks`:

| Reference asset | Target repository path |
| --- | --- |
| [assets/editorconfig-web](assets/editorconfig-web) | `.editorconfig` (2-space indent, LF) |
| [assets/biome.json](assets/biome.json) | `biome.json` (Biome v2 schema) |
| [assets/tsconfig-strict.json](assets/tsconfig-strict.json) | `tsconfig.json` (strict TypeScript config) |
| [assets/lefthook-web.yml](assets/lefthook-web.yml) | `lefthook.yml` (staged Biome + EditorConfig pre-commit, `tsc` pre-push) |
| [assets/github-web-quality.yml](assets/github-web-quality.yml) | `.github/workflows/web-quality.yml` |
| [assets/gitlab-web-quality.yml](assets/gitlab-web-quality.yml) | `.gitlab/ci/web-quality.yml` (included from root `.gitlab-ci.yml`) |

## References

- Biome v2 documentation (<https://biomejs.dev/>):
  `biome.json` v2 schema (`assist.actions.source.organizeImports`, `files.includes`),
  `biome check`, `biome ci`, `--reporter=concise`, and `// biome-ignore` syntax.
- `biomejs/setup-biome` (<https://github.com/biomejs/setup-biome>):
  official GitHub Action reading local `package.json` / lockfile Biome versions.
- TypeScript TSConfig Reference (<https://www.typescriptlang.org/docs/handbook/tsconfig-json.html>):
  `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `allowJs`, `checkJs`, and `@ts-expect-error`.
- Google TypeScript Style Guide (<https://google.github.io/styleguide/tsguide.html>),
  StandardJS (<https://standardjs.com/>), and TSDoc (<https://tsdoc.org/>):
  alternative style conventions and TypeScript doc-comment norms.
- Oxlint & Oxfmt (<https://oxc.rs/docs/guide/usage/linter>):
  Rust-based linting with `--type-aware` (`oxlint-tsgolint`) and Prettier-compatible formatting.
- ESLint v10 Flat Config (<https://eslint.org/docs/latest/use/configure/configuration-files>):
  `eslint.config.*` format, removal of `.eslintrc.*`, and Node.js LTS requirements.
- Stylelint (<https://stylelint.io/>) and Markuplint (<https://markuplint.dev/>):
  specialized CSS/SCSS and HTML/a11y linting.
- `lefthook` (<https://lefthook.dev/>):
  primary Git hook runner, with alternatives `husky` (<https://typicode.github.io/husky/>),
  `simple-git-hooks` (<https://github.com/toplenboren/simple-git-hooks>),
  and `lint-staged` (<https://github.com/lint-staged/lint-staged>).
- `code-quality-core` (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  cross-language clean-code, EditorConfig, hook, and CI conventions.
