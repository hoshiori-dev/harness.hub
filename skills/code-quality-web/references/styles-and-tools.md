# Web Style Guides, Framework Decision Tree, and Tooling Reference

This reference supplements [SKILL.md](../SKILL.md) with style guide comparisons,
the framework/SCSS/HTML tool decision tree, Biome v2 vs. Oxlint vs. ESLint v10
trade-offs, TypeScript tier options, and legacy adoption patterns.

## Style guides

| Option | Line width | Indent | Semicolons / quotes | Best fit |
|---|---|---|---|---|
| **Biome / Prettier standard (default)** | `80` (or `100`/`120`) | 2 spaces | Double quotes, semicolons on | Default for TS/JS/JSX/CSS/JSON; zero style bikeshedding |
| **Google TypeScript Style Guide** | `80` | 2 spaces | Single quotes, semicolons on | Strict TS teams banning `namespace`, default exports, and `any` |
| **Airbnb (legacy ESLint)** | `100` | 2 spaces | Single quotes, semicolons on | Older React/ESLint codebases; requires Flat Config adaptation for ESLint v10 |
| **StandardJS** | `80` (community) | 2 spaces | Single quotes, no semicolons | Minimalist JS repositories avoiding config files |

Why `80` is the community default for Biome and Prettier:
unlike Python signatures that place long type annotations inline on one line,
JSX props and chained promises break cleanly across lines at 80 columns
and align nicely in split-pane editors.
Choose `100` or `120` only when a codebase uses long Tailwind class strings
or deeply nested generic signatures that wrap excessively at 80.

## Framework and file-type decision tree

Pick **one** primary formatter and **one** primary JS/TS linter;
never run Prettier and Biome formatting on the same files without disabling one.

| Project profile | Format | JS / TS lint | CSS / SCSS / HTML lint | Type check |
|---|---|---|---|---|
| **TS, JS, JSX/TSX, CSS, JSON (default)** | Biome v2 (`biome format`) | Biome v2 (`biome lint`) | Biome v2 (CSS) + optional Markuplint (HTML) | `tsc --noEmit --pretty false` |
| **Large TS/JS monorepo wanting ESLint plugins at Rust speed** | `oxfmt` or Prettier | `oxlint --type-aware` (`oxlint-tsgolint`) | Stylelint (SCSS) / Markuplint (HTML) | `tsc --noEmit --pretty false` |
| **Vue, Svelte, Astro, or custom ESLint plugins** | Prettier | ESLint v10 (`eslint.config.*` Flat Config ONLY) | Stylelint (SCSS) + Markuplint / `@html-eslint/eslint-plugin` (HTML/a11y) | `tsc` / `vue-tsc` / `svelte-check` / `astro check` |
| **Pure JavaScript (no `.ts` build step)** | Biome v2 | Biome v2 | Biome v2 (CSS) | `tsc --noEmit` with `allowJs: true` + `checkJs: true` + JSDoc |

### Critical version notes

- **Biome v2 schema changes:**
  Biome v2 replaced top-level `organizeImports` with `assist.actions.source.organizeImports = "on"`,
  merged `files.include` and `files.ignore` into `files.includes` with `!` exclusions
  (or `!!` to exclude from project scanning completely),
  and removed `linter.all`.
  Projects migrating from Biome v1 can run `biome migrate --write`.
- **ESLint v10 breaking changes:**
  ESLint v10 completely removed `.eslintrc.*` configuration files (`LegacyESLint`),
  `ESLint_USE_FLAT_CONFIG`, and `--no-eslintrc`.
  Only Flat Config (`eslint.config.js`, `eslint.config.mjs`, or `eslint.config.ts`)
  is supported, and Node.js **`>=20.19.0`**, **`>=22.13.0`**, or **`>=24.0.0`** LTS is required.
- **Oxlint type-aware linting:**
  `oxlint --type-aware` delegates TypeScript type-dependent rules
  (such as `no-floating-promises`) through `oxlint-tsgolint` at native speed,
  pairing cleanly with `oxfmt` (Prettier-compatible Rust formatter) or Prettier.

## TypeScript tiers and native compiler

- **`baseline`:** `strict: true` (enables `strictNullChecks`, `noImplicitAny`,
  `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`),
  `noImplicitOverride: true`, `isolatedModules: true`, `skipLibCheck: true`.
- **`strict`:** adds `noUncheckedIndexedAccess: true` (array/record lookups include `undefined`),
  `exactOptionalPropertyTypes: true` (distinguishes omitted properties from explicit `undefined`),
  `noFallthroughCasesInSwitch: true`, and `useUnknownInCatchVariables: true`.
- **TypeScript 7 native `tsc`:**
  TypeScript 7 (`typescript` 7.x GA; the preview `@typescript/native-preview` / `tsgo` repo is archived)
  runs whole-project `tsc --noEmit --pretty false` at native speed,
  making full-repo type checks feasible in `pre-push` hooks or large CI pipelines.
- **Pure JavaScript projects:** set `"allowJs": true`, `"checkJs": true`, and `"noEmit": true`
  in `tsconfig.json`, and annotate function parameters and exports with JSDoc `{Type}` tags.

## TSDoc, JSDoc, and suppression rules

- **TSDoc in `.ts`/`.tsx`:** write concise doc-comments on exported functions, classes,
  interfaces, and React/UI component props.
  Do **not** write `{string}` or `{Promise<User>}` inside `@param` or `@returns`
  because TypeScript already checks the signature; mismatched JSDoc types only rot.
- **Suppressions:**
  - Ban `@ts-ignore` outright: it stays silent even after the underlying type error disappears.
  - Require `@ts-expect-error -- <reason>` so `tsc` errors when the suppression becomes unnecessary.
  - Require `// biome-ignore lint/<category>/<rule>: <reason>` (or ESLint `-- <reason>`).

## Hook runners

| Runner | Best fit | Trade-off |
|---|---|---|
| **`lefthook` (default)** | Standard Web repos, monorepos, and polyglot repos | Org-backed Go binary (installable via npm/pnpm devDependency); single `lefthook.yml` with parallel execution and native `{staged_files}` filtering; check-only default avoids `git add -p` partial-staging issues |
| **`husky` + `lint-staged`** | Existing JS-only repos already using it | Familiar `package.json` / `.lintstagedrc.json` workflow and built-in stash for `git add -p`; `husky` is single-maintainer with infrequent npm releases |
| **`simple-git-hooks` + `lint-staged`** | Minimalist JS libraries | Zero-dependency JSON block in `package.json`; sequential hooks without built-in file filtering |

Note on `lint-staged` vs. `lefthook` and partial staging (`git add -p`):
`lint-staged` stashes unstaged changes automatically before running formatters on staged files,
whereas `lefthook` defaults here to check-only `biome check` in `pre-commit`
so partially staged commits never pull unstaged hunks via `stage_fixed: true`.

## Legacy adoption

1. **Format once and ignore in blame:**
   Run `pnpm exec biome format --write .` in its own commit and record the commit SHA
   in `.git-blame-ignore-revs`.
2. **Gradual type and lint adoption:**
   In pure JS repos, enable `// @ts-check` at the top of newly touched files before
   turning on repo-wide `checkJs: true`.
   In monorepos, extend a shared `tsconfig.base.json` and enable `strict` flags
   (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) package by package.
