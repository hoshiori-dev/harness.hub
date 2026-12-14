---
tags:
  - web
  - nodejs
  - typescript
  - javascript
  - code-quality
  - biome
  - composable
based-on:
  - https://biomejs.dev/
  - https://www.typescriptlang.org/docs/handbook/tsconfig-json.html
  - https://google.github.io/styleguide/tsguide.html
  - https://eslint.org/docs/latest/use/configure/configuration-files
  - https://oxc.rs/docs/guide/usage/linter
  - https://lefthook.dev/
---

# Web and Node.js Code Quality

A composable code quality design for Node.js, TypeScript, JavaScript, JSX/TSX,
HTML, and CSS/SCSS repositories covering formatting, linting, type checking,
TSDoc/JSDoc comments, EditorConfig, Git hooks, and CI quality gates.

## Why this layer exists

JavaScript and TypeScript tooling shifts fast, and stale configs break loudly:
Biome v2 replaced top-level `organizeImports` and `files.ignore`,
while ESLint v10 removed `.eslintrc.*` files altogether and raised its Node floor.
Meanwhile, repositories using TypeScript, plain JavaScript with JSDoc,
or component frameworks like Vue, Svelte, and Astro have distinct parsing needs.
This entry gives you a fast Biome v2 plus `tsc` default alongside a clear
framework decision tree when you need Oxlint, ESLint v10, Stylelint, or Markuplint.

## Scope and boundaries

- **Included:** style guide options (Biome/Prettier 80-column default,
  100/120-column alternatives, Google TS Style, Airbnb, StandardJS),
  Biome v2 formatting and linting, `tsc` type checking (including `strict` flags,
  `checkJs` for pure JS, and TypeScript 7 native `tsc`), Oxlint/Oxfmt and ESLint v10 Flat Config
  alternatives, TSDoc/JSDoc rules, `@ts-expect-error` and `biome-ignore` discipline,
  `.editorconfig`, `lefthook` (or `husky` / `simple-git-hooks` + `lint-staged`), and three CI execution modes.
- **Left open:** test frameworks, bundle size or Lighthouse budgets,
  secret scanning, package publishing, container sandboxing, branching rules,
  and general `AGENTS.md` line budgets.

## Defaults at a glance

- **Format and lint (TS/JS/JSX/CSS/JSON):** Biome v2 (`biome check --reporter=concise`)
  with 2-space indent, 80-column width, `files.includes` exclusions,
  and `assist.actions.source.organizeImports = "on"`.
- **Type check:** `tsc --noEmit --pretty false` with `strict: true` in `baseline`,
  adding `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` in `strict`.
- **Frameworks and markup/SCSS:** decision tree routing Vue, Svelte, Astro,
  SCSS, and HTML/a11y projects to Oxlint (`--type-aware`) + Oxfmt/Prettier,
  or ESLint v10 Flat Config + Prettier + Stylelint + Markuplint.
- **Hooks and CI:** `lefthook` (default, installable via `pnpm`/`npm` or native binary; `husky` or `simple-git-hooks` + `lint-staged` as alternatives),
  and check-only parity jobs in GitHub Actions and GitLab CI.

## Files in this entry

- [SKILL.md](SKILL.md): complete composable design and decision rationale.
- [Style Guides, Framework Decision Tree, and Tooling Reference](references/styles-and-tools.md):
  style guides, Biome v2 vs. Oxlint vs. ESLint v10, TypeScript 7, pure JS typing,
  and legacy migration options.
- Templates ready to adapt: [editorconfig-web](assets/editorconfig-web),
  [biome.json](assets/biome.json),
  [tsconfig-strict.json](assets/tsconfig-strict.json),
  [lefthook-web.yml](assets/lefthook-web.yml),
  [github-web-quality.yml](assets/github-web-quality.yml),
  and [gitlab-web-quality.yml](assets/gitlab-web-quality.yml).
