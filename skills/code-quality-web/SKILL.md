---
name: code-quality-web
description: >-
  [HARNESS.md] A composable Web and Node.js code quality harness design covering
  formatting, linting, TypeScript and JSDoc type checking, TSDoc and inline
  comment conventions, agent clean-code discipline, EditorConfig, Git hooks,
  and GitHub Actions or GitLab CI quality gates across TS, JS, JSX/TSX, HTML,
  and CSS/SCSS. Defaults to Biome v2 (v2 schema), strict tsc, lefthook hooks,
  and an explicit framework decision tree for Oxlint or ESLint v10 Flat Config,
  leaving tests, secret scanning, deployment, sandboxing, and general repository
  budgets to companion designs.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Web and Node.js Code Quality

This file designs only the **Web and Node.js code quality layer** of an agent harness:
the formatting, linting, static type checking, TSDoc/JSDoc and comment conventions,
EditorConfig settings, Git hooks, and CI quality pipelines for Node.js,
TypeScript, JavaScript, JSX/TSX, HTML, and CSS/SCSS codebases.
It is a composable reference—handed to an agent by URL or path,
or read by a person—when establishing or updating web quality gates,
and is not loaded by agents on ordinary tasks.

Because hub designs compose,
this design covers only web static quality and pairs cleanly
with cross-language conventions (`code-quality-core`,
<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and the project's general harness:

- **Governed here:** style guide choice, Biome v2 (`biome check`, `biome format`,
  `biome lint` using the v2 schema), `tsc` type checking (`baseline` vs. `strict`,
  pure JS `checkJs` mode, and TypeScript 7 native `tsc`), framework decision tree
  (`Oxlint` + `Oxfmt`/`Prettier`, or ESLint v10 Flat Config + Prettier + Stylelint
  + Markuplint/`@html-eslint/eslint-plugin`), TSDoc/JSDoc without redundant TS types,
  `@ts-expect-error` and `biome-ignore` discipline, `.editorconfig`,
  `lefthook` (or `husky` / `simple-git-hooks` + `lint-staged`), legacy adoption, and GitHub Actions
  plus GitLab CI pipelines.
- **Left to the project or companion harness:** unit/integration/end-to-end test runners,
  secret scanning, bundle/runtime performance budgets, release publishing,
  container sandboxing, branching/pull-request policies,
  and general `AGENTS.md` line or token budgets.

These quality decisions always stay with a human maintainer:

- choosing the style guide, line width (`80` vs. `100`/`120`),
  `baseline` vs. `strict` TypeScript flags, and linter/framework stack;
- accepting a bulk legacy reformat commit into `.git-blame-ignore-revs`
  or choosing a changed-files ratchet;
- approving rule suppressions in shared configs (`biome.json`, `tsconfig.json`,
  `eslint.config.*`) or relaxing any CI gate.

## How to use this file

Weigh the premises in **Context** and the framework decision tree in **Style**
against your repository before copying commands or templates.
Settle **Open Questions** with the project owner first
(line width, Biome v2 vs. Oxlint/ESLint v10 for non-standard templates,
`baseline` vs. `strict` TypeScript compiler flags, hook manager, and CI mode).
Template files under `assets/` omit leading dots where needed so they travel safely
inside this design directory; map them to the exact target paths under **File Structure**.
Nothing in this file authorises an action:
what an agent may modify or execute is settled between the agent and the maintainer.

## Context

These premises shape every decision below;
revisit a rule whenever a project departs from them:

- **Cost of a wrong change: low per file, expensive across packages.**
  Unchecked `any` types, bare `@ts-ignore` comments, or drifted formatter settings
  spread rapidly across shared components and monorepo packages,
  turning minor edits into noisy diffs and runtime type mismatches.
- **Schema and version shifts (Biome v2 and ESLint v10):**
  Biome v2 changed its configuration schema (`assist.actions.source.organizeImports`,
  `files.includes` with `!` exclusions) and added built-in type-aware rules,
  removing top-level `organizeImports` and `linter.all`.
  ESLint v10 completely removed legacy `.eslintrc.*` support (requiring Flat Config
  `eslint.config.*`) and requires Node.js `>=20.19`, `>=22.13`, or `>=24` LTS.
  Copy-pasting older v1/v8 snippets breaks immediately on current toolchains.
- **Stack coverage premise:** Biome v2 handles TypeScript, JavaScript, JSX/TSX,
  CSS, and JSON in one binary, whereas Vue, Svelte, Astro, SCSS, and rich HTML
  accessibility linting require specialized parsers covered by the decision tree.
- **Agent context economy:** full diagnostic code frames from Biome or `tsc`
  consume thousands of tokens on multi-file errors.
  Quality commands default to single-line or unformatted output
  (`--reporter=concise`, `--pretty false`).
- **Orthogonal layers (external to this design):** test execution,
  secret scanning, deployment, container isolation, and general `AGENTS.md`
  structure belong to companion repository harness layers.

## Invariants

1. **Formatting is enforced solely by tools, never by agent prose.**
   Agents never format code manually or restate spacing, semicolon, or quote rules
   inside `AGENTS.md`; `biome format` (or `oxfmt`/`prettier` when selected) is authoritative.
2. **Use Biome v2 schema keys exclusively; never use deprecated v1 keys.**
   Configure import sorting under `assist.actions.source.organizeImports: "on"`
   and exclusions under `files.includes` with `!` prefixes;
   never write top-level `organizeImports`, `files.ignore`, or `linter.all`.
3. **Strict types at module boundaries; TSDoc/JSDoc omits redundant TS types.**
   TypeScript runs with `strict: true` (plus `noUncheckedIndexedAccess` and
   `exactOptionalPropertyTypes` in `strict` tier); pure JavaScript projects enable
   `allowJs` + `checkJs` with JSDoc annotations.
   TSDoc comments document *what* and *why* on exports without duplicating
   `{Type}` annotations that TypeScript signatures already express.
4. **No bare suppressions, no `@ts-ignore`, and no hook bypasses.**
   `@ts-ignore` is banned because it hides future type regressions once fixed;
   use `@ts-expect-error -- <reason>` so `tsc` flags stale suppressions.
   Lint waivers require rule code and reason (`// biome-ignore <rule>: <reason>`),
   dead code is deleted rather than commented out, and `git commit --no-verify` is forbidden.
5. **Local hooks and CI enforce the same standard with zero silent waivers.**
   `lefthook` (or `husky` / `simple-git-hooks` + `lint-staged`) checks staged files locally,
   while CI runs check-only parity jobs with zero `|| true` or `continue-on-error: true` escapes.

## Style

- **Style guide and line width (Biome/Prettier 80-column default).**
  Default to the Biome/Prettier opinionated standard: 2-space indentation,
  LF line endings, and **line width 80** (the community default for Prettier and Biome
  that keeps JSX attributes, chained calls, and side-by-side diffs readable).
  Teams with deeply nested TypeScript types or wide JSX props may consciously select
  `lineWidth: 100` or `120`.
  Alternatives (**Google TypeScript Style Guide**, legacy **Airbnb** ESLint,
  and **StandardJS**) are detailed in [references/styles-and-tools.md](references/styles-and-tools.md).
- **Default toolchain for TS/JS/JSX/CSS/JSON (Biome v2 + `tsc`).**
  Use **Biome v2** (`biome check --reporter=concise`) to combine formatting,
  import organization (`assist.actions.source.organizeImports = "on"`),
  and linting (including v2's type-aware rules via its project scanner) in a single
  dependency-light binary.
  Pair it with **`tsc --noEmit --pretty false`** as the authoritative compiler type check
  (upgrading to **TypeScript 7 (`typescript` 7.x)** for native-speed checking when available).
- **Framework and file-type decision tree.**
  When a project moves beyond standard TS/JS/JSX/CSS/JSON, switch deliberately
  rather than stacking conflicting formatters:
  - **Large TS/JS monorepos needing ESLint plugin parity at Rust speed:**
    use **`oxlint --type-aware`** (backed by `oxlint-tsgolint`) paired with
    **`oxfmt`** (or **`prettier`**) plus `tsc`.
  - **Vue, Svelte, Astro, or custom ESLint plugin ecosystems:**
    use **ESLint v10** with **Flat Config (`eslint.config.*`) ONLY**
    (`.eslintrc.*` was removed in ESLint v10, which also requires Node
    `>=20.19`, `>=22.13`, or `>=24` LTS) paired with **Prettier** for formatting.
  - **SCSS or advanced CSS architectures:** add **Stylelint** (since Biome supports
    standard CSS/CSS Modules/Tailwind directives but does not parse SCSS).
  - **Standalone HTML templates and accessibility (`a11y`) checks:**
    add **Markuplint** or **`@html-eslint/eslint-plugin`** for semantic HTML and WCAG attribute linting.
  See [references/styles-and-tools.md](references/styles-and-tools.md) for exact wiring.
- **Rule and compiler tiers (`baseline` vs. `strict`).**
  - **`baseline`:** Biome `recommended` preset (`rules.preset: "recommended"`),
    `files.includes` exclusions, `organizeImports: "on"`, and `tsconfig.json`
    with `"strict": true`.
  - **`strict`:** enables Biome's stricter `correctness`/`suspicious`/`style` rules
    (such as `noUnusedImports`, `noUnusedVariables`, `noExplicitAny`)
    plus TypeScript `"noUncheckedIndexedAccess": true` and
    `"exactOptionalPropertyTypes": true` ([assets/tsconfig-strict.json](assets/tsconfig-strict.json)).
- **Docs, comments, dead code, and anti-suppression.**
  - Document exported functions, classes, types, and components with TSDoc/JSDoc;
    in `.ts`/`.tsx` files, omit `{Type}` inside `@param` and `@returns`
    (write `@param timeout - Request budget in milliseconds`, not `@param {number} timeout`).
    In pure `.js` files checked via `allowJs` + `checkJs`, include JSDoc `{Type}` tags.
  - Keep inline comments strictly for *why* (DOM quirks, invariants, ordering);
    never narrate *what* the code does.
  - Delete unused exports, unreachable branches, and commented-out code blocks.
  - Ban `@ts-ignore` completely; permit `@ts-expect-error -- <reason>` and
    `// biome-ignore <rule>: <reason>` (or `// eslint-disable-next-line <rule> -- <reason>`)
    only with a concrete rule/reason.
- **Compact CLI flags.**
  Always pass `--reporter=concise` to `biome check` / `biome ci`
  and `--pretty false` to `tsc --noEmit` so failures print compact single-line diagnostics
  instead of full colorized source excerpts.
- **Legacy adoption.**
  - For formatting: run one dedicated format commit (`biome format --write .`)
    and record its SHA in `.git-blame-ignore-revs`.
  - For linting and types: enable `strict` flags per package in a monorepo,
    or apply a changed-files ratchet in CI while upgrading pure JS modules via
    `// @ts-check` file-by-file before enabling repo-wide `checkJs`.

## File Structure

Assets omit leading dots where needed so this directory packages cleanly;
place each file at the exact target path below (leaving out `lefthook` or `biome`
files if the decision tree selects `husky`/`simple-git-hooks` or ESLint v10):

```text
.editorconfig                      <- from assets/editorconfig-web (2-space indent, LF)
biome.json                         <- from assets/biome.json (Biome v2 schema)
tsconfig.json                      <- from assets/tsconfig-strict.json (strict TypeScript config)
lefthook.yml                       <- from assets/lefthook-web.yml (staged Biome + EditorConfig pre-commit, tsc pre-push)
.github/workflows/web-quality.yml  <- from assets/github-web-quality.yml (GitHub Actions Modes A/B/C + gate)
.gitlab/ci/web-quality.yml         <- from assets/gitlab-web-quality.yml (included from root .gitlab-ci.yml)
.git-blame-ignore-revs             <- optional: initial bulk reformat SHA on legacy repositories
```

Link templates directly:
- [assets/editorconfig-web](assets/editorconfig-web)
- [assets/biome.json](assets/biome.json)
- [assets/tsconfig-strict.json](assets/tsconfig-strict.json)
- [assets/lefthook-web.yml](assets/lefthook-web.yml)
- [assets/github-web-quality.yml](assets/github-web-quality.yml)
- [assets/gitlab-web-quality.yml](assets/gitlab-web-quality.yml)

## Environment

- **Node.js and package lockfile:** pin Node.js to an active LTS (`>=20.19`, `>=22.13`,
  or `>=24`, which ESLint v10 also requires) via `.nvmrc` / `package.json#engines`,
  and lock `@biomejs/biome`, `typescript`, and optional plugins in `pnpm-lock.yaml`
  or `package-lock.json` so local hooks and CI install identical binaries (`--frozen-lockfile` / `npm ci`).
- **Hook runner:** default to **`lefthook`** (single Go binary maintained by Evil Martians,
  installable directly via `pnpm`/`npm` devDependency or system package):
  one `lefthook.yml` replaces both `husky` and `lint-staged` with parallel execution,
  native `{staged_files}` globbing, and consistent conventions across polyglot repositories.
  Alternatives for JS-only repos are **`husky` + `lint-staged`** (widely established,
  auto-stashes `git add -p` partial staging; note `husky` itself is single-maintainer with infrequent releases)
  or **`simple-git-hooks` + `lint-staged`** (minimalist `package.json` config).
  Never install more than one hook runner in the same repository.

## Knowledge

Keep `AGENTS.md` free of style prose and rule tables;
provide only a neutral integration slot listing the check commands
(`pnpm exec biome check --reporter=concise .`, `pnpm exec tsc --noEmit --pretty false`)
and pointing to `biome.json` and `tsconfig.json`.
Read [references/styles-and-tools.md](references/styles-and-tools.md)
for style guide comparisons, the framework/SCSS/HTML decision tree,
Biome v2 vs. Oxlint vs. ESLint v10 migration details, and TypeScript 7 notes.

## Feedback

Run checks in increasing cost while developing, keeping output compact:

1. **Format, import sort, and lint (milliseconds):**
   `pnpm exec biome check --reporter=concise .`
   (or `pnpm exec biome check --write .` while editing;
   add `--unsafe` only after inspecting each change).
2. **Compiler type check (seconds):**
   `pnpm exec tsc --noEmit --pretty false`.
3. **Optional framework/CSS/HTML linters (when chosen by the decision tree):**
   `oxlint --type-aware`, `eslint --format compact .`, `stylelint`, or `markuplint`.

**Hook split:** `lefthook` runs check-only `biome check --reporter=concise`
and `editorconfig-checker` in parallel on staged files in under 5 seconds at `pre-commit`
(use the optional `--write` + `stage_fixed: true` variant only with whole-file staging, not `git add -p`),
while whole-project `tsc --noEmit --pretty false` runs on `pre-push` or CI
so type checking across workspace packages never stalls commits.

## Gates

Enforce quality deterministically across all three CI execution modes
(templates in [assets/github-web-quality.yml](assets/github-web-quality.yml)
and [assets/gitlab-web-quality.yml](assets/gitlab-web-quality.yml)):

- **Mode A — Local-parity default:** CI installs locked dependencies
  (`pnpm install --frozen-lockfile --ignore-scripts` or `npm ci`) and runs
  `pnpm exec biome ci --reporter=concise .` (or `biome check --reporter=concise .`)
  plus `pnpm exec tsc --noEmit --pretty false` (and any Stylelint/Markuplint/ESLint jobs).
  Prefer this mode across GitHub Actions and GitLab CI because `tsc`
  and plugin-based linters require resolved `node_modules`.
- **Mode B — `pre-commit` / `prek` lightweight + separate typecheck job:**
  in polyglot or hook-standardized repos, CI runs `prek run --all-files --show-diff-on-failure`
  (or `pre-commit run --all-files --show-diff-on-failure`) for fast EditorConfig,
  JSON/YAML, and formatting hooks, paired with a dedicated dependency-installed
  `tsc --noEmit --pretty false` job.
- **Mode C — Official SHA-pinned GitHub Action:** on GitHub Actions, optionally run
  `biomejs/setup-biome@<COMMIT_SHA>` (which reads `biome.json` and detects the Biome
  version from `package.json`/lockfile) running `biome ci --reporter=concise .`,
  alongside a `tsc --noEmit --pretty false` job.

CI workflow invariants:
- Use least privilege: top-level `permissions: {}`, job-level `permissions: contents: read`,
  and `persist-credentials: false` on `actions/checkout`.
- Trigger on `pull_request` and default-branch `push` (GitLab `workflow: rules:`
  with modular `include:`), never `pull_request_target` on untrusted code.
- Pin external GitHub Actions by immutable `<COMMIT_SHA>` and GitLab container images
  by `<IMAGE_DIGEST>`.
- Never suppress failures with `|| true`, `continue-on-error: true`, or `allow_failure: true`.
- Expose a single required `quality-gate` summary job (`if: always()` on GitHub Actions)
  and never place `paths:` filters on a required quality workflow.

## Authority

- **Agents may:** run `biome check --write` (safe fixes), fix `tsc` diagnostics,
  remove dead code, write TSDoc/JSDoc comments, and add justified
  `@ts-expect-error -- <reason>` or `// biome-ignore <rule>: <reason>` waivers
  when external types or verified tool bugs require them.
- **Human maintainers decide:** line width (`80` vs. `100`/`120`),
  Biome vs. Oxlint/ESLint v10 stack, `baseline` vs. `strict` TypeScript flags,
  rule downgrades in `biome.json` or `eslint.config.*`,
  `.git-blame-ignore-revs` bulk reformat commits, and CI workflow or gate edits.
- **Forbidden for everyone:** `@ts-ignore`, uncoded `biome-ignore` or `eslint-disable`
  blocks without reasons, `--no-verify` hook bypasses, and weakening CI gates.

## Entropy

- **Lockfile and CI alignment:** keep `@biomejs/biome`, `typescript`, and Node LTS versions
  synchronized across `package.json`, the lockfile, `.nvmrc` / container definitions,
  and CI workflows.
- **Suppression and migration cleanup:** audit `@ts-expect-error` and `biome-ignore`
  comments periodically (`tsc` already catches stale `@ts-expect-error` lines automatically);
  drain per-file `// @ts-check` or `strict` package exceptions until the whole workspace
  meets the chosen tier.

## Open Questions

Settle these project choices before copying configuration templates:

- **Line width and style guide:** Biome/Prettier `80` (default), `100`/`120`,
  Google TS Style, legacy Airbnb, or StandardJS?
- **Framework and file-type scope:** standard TS/JS/JSX/CSS/JSON (`Biome v2` default),
  large monorepo (`Oxlint --type-aware` + `Oxfmt`/`Prettier`),
  or Vue/Svelte/Astro/SCSS/HTML (`ESLint v10` Flat Config + `Prettier` + `Stylelint` + `Markuplint`)?
- **TypeScript strictness and runtime:** `baseline` (`strict: true`) or `strict`
  (adding `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`),
  TypeScript version (`typescript` 5.x vs. native `typescript` 7.x `tsc`), or pure JS (`allowJs` + `checkJs`)?
- **Hook runner:** `lefthook` (default), `husky` + `lint-staged`, or `simple-git-hooks` + `lint-staged`?
- **CI execution mode:** Mode A (local parity, default),
  Mode B (`pre-commit`/`prek` + `tsc`),
  or Mode C (SHA-pinned `setup-biome` + `tsc`)?
- **Legacy adoption:** bulk format commit in `.git-blame-ignore-revs`,
  or workspace-by-workspace / changed-files ratchet?

## References

- Biome v2 documentation (<https://biomejs.dev/>): `biome.json` v2 schema
  (`assist.actions.source.organizeImports`, `files.includes`), `biome check`,
  `biome ci`, `--reporter=concise`, and `// biome-ignore` syntax.
- `biomejs/setup-biome` (<https://github.com/biomejs/setup-biome>): official GitHub Action
  reading local `package.json` / lockfile Biome versions.
- TypeScript TSConfig Reference (<https://www.typescriptlang.org/docs/handbook/tsconfig-json.html>):
  `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `allowJs`, `checkJs`,
  and `@ts-expect-error`.
- Google TypeScript Style Guide (<https://google.github.io/styleguide/tsguide.html>),
  StandardJS (<https://standardjs.com/>), and TSDoc (<https://tsdoc.org/>):
  alternative style conventions and TypeScript doc-comment norms.
- Oxlint & Oxfmt (<https://oxc.rs/docs/guide/usage/linter>): Rust-based linting
  with `--type-aware` (`oxlint-tsgolint`) and Prettier-compatible formatting.
- ESLint v10 Flat Config (<https://eslint.org/docs/latest/use/configure/configuration-files>):
  `eslint.config.*` format, removal of `.eslintrc.*`, and Node.js LTS requirements.
- Stylelint (<https://stylelint.io/>) and Markuplint (<https://markuplint.dev/>):
  specialized CSS/SCSS and HTML/a11y linting.
- `lefthook` (<https://lefthook.dev/>): primary Git hook runner
  (installable via npm/pnpm or native binary), with alternatives `husky` (<https://typicode.github.io/husky/>),
  `simple-git-hooks` (<https://github.com/toplenboren/simple-git-hooks>),
  and `lint-staged` (<https://github.com/lint-staged/lint-staged>).
- Companion `code-quality-core` entry (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  cross-language clean-code, EditorConfig, hook, and CI conventions.
