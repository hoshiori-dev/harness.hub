---
name: code-quality-markdown
description: >-
  [HARNESS.md] A composable Markdown code-quality harness design covering
  CommonMark and GitHub Flavored Markdown (GFM) linting, formatting,
  structural hygiene, EditorConfig rules, Git hooks, and CI quality gates.
  Defaults to rumdl with MD013 disabled and Semantic Line Breaks, with
  markdownlint-cli2 plus Prettier and dprint as documented alternatives.
  Leaves tests, secret scanning, deployment, sandboxing, and branching open.
license: Apache-2.0
metadata:
  type: harness-design
  version: "1.0.0"
---

# Markdown Code Quality

This file defines only the **Markdown quality layer** of an agent harness:
the formatting, structural linting, EditorConfig settings, local hooks,
and CI checks needed to keep documentation, READMEs, specifications,
and agent-facing Markdown clean without noisy diffs or toolchain bloat.
It is a partial, composable reference—paired with `code-quality-core`
(at `https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core`)
and the project's general engineering harness—and is not loaded by agents on ordinary tasks.

Because hub designs compose, this design governs only Markdown syntax, structure, and layout:

- **Governed here:** Markdown dialect (`CommonMark` + `GFM`),
  line-wrapping policy (Semantic Line Breaks with `MD013` disabled by default),
  `rumdl` default tooling and Node/Rust alternatives (`markdownlint-cli2` + `Prettier`, `dprint`),
  structural and frontmatter rules,
  `.editorconfig` alignment for `MD009`,
  anti-suppression rules, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI quality gates.
- **Left to the project or companion designs:**
  general clean-code conventions and hook architecture (`code-quality-core`),
  tests, secret scanning, container sandboxing, branching and PR workflow,
  release publishing, and general `AGENTS.md` line budgets.

These Markdown policy choices stay with a human maintainer:

- choosing between Semantic Line Breaks (`MD013` disabled) and fixed-width wrapping (80, 100, or 120 columns);
- choosing `rumdl` vs. `markdownlint-cli2` + `Prettier` or `dprint`;
- permitting or banning two-space hard line breaks (`MD009`);
- adopting `strict` prose/link extensions (`typos`/`cspell`, `lychee`) as blocking gates;
- approving any suppression rule addition or relaxing a CI Markdown gate.

## How to use this file

Weigh this design against the repository's actual stack and prose conventions
before writing configuration files.
Notice that the template filenames under [assets/](assets/rumdl.toml) omit leading dots
to keep this entry portable;
state the exact target dot-names when mapping them into a repository
(`.editorconfig`, `rumdl.toml`, `.markdownlint-cli2.jsonc`, `.pre-commit-config.yaml`,
`.github/workflows/markdown-quality.yml`, `.gitlab-ci.yml`).
Read **Context** first, settle **Open Questions** with the project owner,
and adapt the templates rather than copying files blindly.
Nothing in this file authorises an action;
agent permissions follow the project's own authority rules.

## Context

Every rule below rests on these conditions;
revisit the design where a condition differs in your repository:

- **Markdown is read by both humans and coding agents.**
  Documentation, `README.md` files, ADRs, and skill/harness files live in Git alongside code.
  Hard-wrapping paragraphs at 80 columns causes cascading line shifts when an agent edits one sentence,
  burying the real change in diff noise.
- **Many repositories have no Node.js runtime.**
  Requiring Node solely to lint Markdown slows down Go, Rust, Python, or shell projects
  and duplicates package-manager lockfiles.
  A single static Rust binary (`rumdl`) avoids that dependency unless Node and Prettier already exist in the repo.
- **Editor defaults and Markdown rules collide silently.**
  Many editors enable `trim_trailing_whitespace = true` via `.editorconfig`,
  which strips Markdown's invisible two-space `<br>` line breaks (`MD009`)
  unless both tools agree on the same convention.
- **Prose quality vs. mechanical syntax.**
  Linters catch broken heading levels, untagged fenced code blocks, and bad links;
  they do not judge clarity or accuracy,
  which belong to human review and writing checklists.
- **Orthogonal context (external to this design):**
  CI provider governance, secret scanning, container image management,
  and general `AGENTS.md` budgets belong to the project's core harness.

## Invariants

1. **Mechanical formatting lives in tools, never in prose.**
   Never spend `AGENTS.md` lines instructing agents on list markers, blank lines around headings,
   or trailing spaces; configure `rumdl` (or `markdownlint-cli2`) and `.editorconfig`
   to enforce and auto-fix them deterministically.
2. **Semantic Line Breaks by default; no hard column cap unless chosen.**
   Disable `MD013` so long URLs, tables, and single-sentence lines do not trigger false failures,
   and break prose lines at punctuation or semantic boundaries (clauses and sentences)
   so Git diffs stay minimal and readable.
3. **One explicit convention for line breaks (`MD009` <-> `.editorconfig`).**
   Forbid invisible two-space trailing breaks (`br_spaces = 0` with `trim_trailing_whitespace = true`),
   or explicitly allow two-space breaks (`br_spaces = 2` with `trim_trailing_whitespace = false` for Markdown).
   Never mix opposite settings across editor config and linter.
4. **Structural integrity across every Markdown file.**
   Require a single `# Title` (H1), monotonic heading levels (never skip from `#` to `###`),
   explicit language identifiers on fenced code blocks (`MD040`),
   and valid YAML frontmatter where frontmatter is used.
5. **No silent rule suppression or hook bypass.**
   Inline suppressions (`<!-- rumdl-disable-next-line MDxxx -->` or `<!-- markdownlint-disable-next-line MDxxx -->`)
   must name specific rule codes and state a concrete reason on the same or adjacent comment;
   bare file-wide disables and `--no-verify` bypasses are forbidden.
6. **Local parity with CI.**
   The exact check commands run locally, in Git hooks, and in CI
   without `|| true`, `continue-on-error: true`, or `allow_failure: true`.

## Style

Follow **CommonMark + GitHub Flavored Markdown (GFM)** as the syntactic baseline
and align documentation structure with the **Google Developer Documentation Style Guide**
(one H1 per document, descriptive link text instead of raw URLs as labels,
semantic breaks in long sentences, and explicit language tags on code fences);
see [references/styles-and-tools.md](references/styles-and-tools.md) for rule mappings and alternatives.

- **Default tool: `rumdl` (Rust all-in-one linter + formatter).**
  `rumdl` implements `markdownlint`-compatible rules (`MD001`–`MD060+`),
  includes built-in formatting (`rumdl fmt`), reads `rumdl.toml` (or `.markdownlint-cli2.jsonc` during migration),
  and requires zero Node.js dependencies.
  - Check lint: `rumdl check .` (compact output, zero exit on clean tree).
  - Check formatting: `rumdl fmt --check .` (or `rumdl check --diff .` when inspecting diffs).
  - Auto-fix: `rumdl fmt .` (or `rumdl check --fix .` for safe lint fixes).
  - Config template: [assets/rumdl.toml](assets/rumdl.toml) -> target `rumdl.toml` (`flavor = "gfm"`, `[MD013] enabled = false`, `[MD009] br_spaces = 0`).
- **Alternative 1: `markdownlint-cli2` + `Prettier` (for existing Node/Web repositories).**
  Use [assets/markdownlint-cli2.jsonc](assets/markdownlint-cli2.jsonc) -> target `.markdownlint-cli2.jsonc`
  when Node and Prettier already format the repository.
  Because Prettier rewrites list indentation, emphasis markers, horizontal rules, and wrapping (`proseWrap: "preserve"` recommended for semantic line breaks),
  explicitly disable conflicting `markdownlint` layout rules (`MD004`, `MD007`, `MD013`, `MD029`, `MD030`, `MD035`, `MD049`, `MD050`, or use `markdownlint`'s Prettier compatibility config)
  and run Prettier before `markdownlint-cli2`.
- **Alternative 2: `dprint` (`dprint-plugin-markdown`).**
  Suitable for multi-language repositories already using `dprint` for JSON/TOML/TypeScript;
  pair with `rumdl check` because `dprint` formats layout without checking structural rules like `MD040` or `MD001`.
- **Doc & structure hygiene:**
  - Single H1 (`MD025`), heading increments by one (`MD001`), no duplicate sibling headings (`MD024`).
  - Language identifier on every fenced code block (`MD040`; use `text` for plain diagrams or directory trees).
  - Consistent list indentation (2 spaces, matching `.editorconfig`) and blank lines around headings, lists, and fences.
  - Zero dead leftovers: no empty placeholder headings, orphaned reference link definitions, or commented-out prose blocks left in shipped docs.
- **EditorConfig alignment:**
  Target `.editorconfig` from [assets/editorconfig-markdown](assets/editorconfig-markdown) sets:
  `indent_style = space`, `indent_size = 2`, `charset = utf-8`, `end_of_line = lf`, `insert_final_newline = true`,
  and `trim_trailing_whitespace = true` (paired with `[MD009] br_spaces = 0`; switch to `trim_trailing_whitespace = false` only if the project explicitly allows two-space hard line breaks).
- **Tiers (`baseline` vs. `strict`) and legacy adoption:**
  - `baseline`: `rumdl check .` + `rumdl fmt --check .` with `MD013` disabled, `MD009` disallowing invisible breaks, and structural rules (`MD001`, `MD025`, `MD040`) enforced.
  - `strict`: adds stricter frontmatter/heading checks, zero unlabelled bare URLs (`MD034`), and optional non-default extensions—`typos` or `cspell` for spelling, and `lychee` for external/internal link checking (noted as optional extensions, never gated by default because network link checks flake without allowlists).
  - Legacy repos: either reformat once and record the commit hash in `.git-blame-ignore-revs` so `git blame` skips formatting churn,
    or enforce `rumdl check` / `rumdl fmt --check` via a changed-files ratchet in CI until existing docs are cleaned up.

## File Structure

Paths below show where each template from `assets/` lands inside a target repository;
keep all other repository files under the project's general harness:

```text
.editorconfig                         from assets/editorconfig-markdown (*.md, *.markdown section)
rumdl.toml                            from assets/rumdl.toml (default Rust linter + formatter config)
.markdownlint-cli2.jsonc              optional alternative from assets/markdownlint-cli2.jsonc (Node repos)
.pre-commit-config.yaml               hook integration from assets/pre-commit-markdown.yaml (or lefthook.yml)
.github/workflows/markdown-quality.yml  GitHub Actions workflow from assets/github-markdown-quality.yml
.gitlab-ci.yml                        GitLab CI pipeline from assets/gitlab-markdown-quality.yml
```

## Environment

Install only the chosen Markdown toolchain in the development container and CI image;
pin versions in the repository's lockfile, tool-version manifest, or container definition:

- **Default (`rumdl`):** single static binary (`rumdl`) installed via package manager, Cargo/binstall, or pinned container layer. Zero Node.js runtime needed.
- **Node alternative:** `markdownlint-cli2` (and `prettier` if shared) pinned in `package.json` + lockfile (`pnpm`/`npm`), executed with `pnpm exec` or `--frozen-lockfile`.
- **EditorConfig check (optional companion):** `editorconfig-checker` (`ec`) verifies `.editorconfig` conformance across files that editors wrote without plugins.

## Knowledge

Include a short neutral pointer in the project's `AGENTS.md` (keeping general line budgets in the core harness):

- **Authoritative style and tool rules:**
  - `CommonMark` specification (<https://spec.commonmark.org/>) and `GitHub Flavored Markdown` (<https://github.github.com/gfm/>);
  - Google Developer Documentation Style Guide (<https://developers.google.com/style/>) for heading, link-text, and code-block prose conventions;
  - Semantic Line Breaks (<https://sembr.org/>) for why Markdown lines break at clause/sentence boundaries;
  - `rumdl` documentation (<https://github.com/rvben/rumdl>) or `markdownlint-cli2` (<https://github.com/DavidAnson/markdownlint-cli2>).
- **Project-local rule:** state the project's chosen wrapping policy (`MD013` disabled + semantic breaks, or fixed column width)
  and two-space break rule (`MD009` + `.editorconfig`) in one line so agents do not guess.

## Feedback

Run Markdown checks in order of speed and auto-fix safely before asking for review:

1. **Format and auto-fix locally:**
   `rumdl fmt .` (or `rumdl check --fix .`) resolves spacing, list markers, and blank-line issues deterministically.
2. **Verify check-only parity with compact diagnostics:**
   `rumdl check --output-format concise .` (or `rumdl check .`) and `rumdl fmt --check .`
   report exact `file:line: rule: message` lines without dumping full rewritten files into agent context.
   In the Node alternative, run `pnpm exec prettier --check "**/*.md"` followed by `pnpm exec markdownlint-cli2 "**/*.md"`.
3. **Optional `strict` extensions (non-blocking unless opted in):**
   run `typos` / `cspell` for spelling or `lychee --offline` for internal links when enabled by the project.

## Gates

Enforce Markdown checks both on commit and in CI so unformatted or broken docs never reach the default branch:

- **Git hooks (`pre-commit` / `prek` or `lefthook`, alt `husky + lint-staged`):**
  Use [assets/pre-commit-markdown.yaml](assets/pre-commit-markdown.yaml) for `pre-commit` / `prek`
  (or the equivalent `lefthook` staged-file command `rumdl check --fix {staged_files}` with `stage_fixed: true`—noting the `git add -p` partial-staging caveat covered in `code-quality-core`).
  For Node/Web repos already running `husky + lint-staged`, add `"*.{md,markdown}": ["prettier --write", "markdownlint-cli2"]`.
  Never bypass hooks with `--no-verify`.
- **Three CI execution modes (select one, Mode A default):**
  - **Mode A (default — local-parity CLI):** CI installs the pinned `rumdl` binary (or project toolchain) and runs `rumdl check .` and `rumdl fmt --check .`, matching local commands identically.
  - **Mode B (`pre-commit` / `prek` all-files):** CI runs `pre-commit run --all-files --show-diff-on-failure` (or `prek`) so hook definitions are the single source of truth.
  - **Mode C (optional GitHub-only SHA-pinned official action):** when using `markdownlint-cli2`, run `DavidAnson/markdownlint-cli2-action@<COMMIT_SHA>` reading `.markdownlint-cli2.jsonc` directly.
- **GitHub Actions and GitLab CI hygiene:**
  Use [assets/github-markdown-quality.yml](assets/github-markdown-quality.yml) for GitHub Actions
  (`permissions: {}` at top level, job `contents: read`, `persist-credentials: false`, `pull_request` + default-branch `push`,
  never `pull_request_target`, no `|| true` or `continue-on-error: true`, third-party actions pinned by `<COMMIT_SHA>`,
  and a `quality-gate` summary job with `if: always()` on a workflow without `paths:` filters when branch protection requires the gate).
  Use [assets/gitlab-markdown-quality.yml](assets/gitlab-markdown-quality.yml) for GitLab CI
  (`workflow: rules:` preventing duplicate MR/branch pipelines, digest-pinned container image `<IMAGE_DIGEST>`,
  no `allow_failure: true`, and a summary gate job).

## Authority

- **Agents** may run `rumdl fmt .`, `rumdl check .`, fix structural Markdown issues,
  and add inline suppressions only with a specific rule code (`MDxxx`) and an explicit reason comment.
- **Human maintainers** approve rule relaxations (`rumdl.toml` / `.markdownlint-cli2.jsonc`),
  CI gate modifications, `--no-verify` exceptions, and bulk legacy reformatting commits (`.git-blame-ignore-revs`).

## Entropy

- **Keep in sync:**
  - `rumdl.toml` (`[MD009] br_spaces`) <-> `.editorconfig` (`trim_trailing_whitespace` for `*.md, *.markdown`);
  - `rumdl.toml` (or `.markdownlint-cli2.jsonc`) <-> `.pre-commit-config.yaml` / CI pinned tool versions;
  - `prettier` config <-> disabled layout rules in `.markdownlint-cli2.jsonc` (when using the Node alternative);
  - bulk reformat commits <-> `.git-blame-ignore-revs`.
- **Periodic hygiene:**
  audit inline `rumdl-disable` / `markdownlint-disable` comments quarterly and remove stale exceptions when underlying docs are cleaned up.

## Open Questions

Settle these before writing files into a repository:

- **Line wrapping:** disable `MD013` and adopt Semantic Line Breaks (recommended), or set a fixed width (`80`, `100`, or `120`)?
- **Toolchain:** use standalone `rumdl` (recommended), `markdownlint-cli2` + `Prettier` (existing Node repos), or `dprint`?
- **Hard line breaks:** forbid two-space trailing breaks (`br_spaces = 0`, `trim_trailing_whitespace = true`) or allow them (`br_spaces = 2`, `trim_trailing_whitespace = false`)?
- **Tier & legacy strategy:** start with `baseline` or `strict` (with optional `typos`/`cspell` or `lychee`), and on existing repos choose single reformat commit (`.git-blame-ignore-revs`) vs. changed-files ratchet?
- **Hook runner & CI mode:** choose `pre-commit`/`prek`, `lefthook`, or `husky + lint-staged`, and CI Mode A (local-parity CLI), Mode B (`pre-commit --all-files`), or Mode C (SHA-pinned GitHub Action)?

## References

- `rumdl`: Rust Markdown linter and formatter compatible with `markdownlint` rules:
  <https://github.com/rvben/rumdl>
- `markdownlint-cli2`: Node CLI and configuration-driven linter for Markdown/CommonMark:
  <https://github.com/DavidAnson/markdownlint-cli2>
- `dprint-plugin-markdown`: `dprint` Markdown formatter plugin:
  <https://github.com/dprint/dprint-plugin-markdown>
- CommonMark specification: unambiguous Markdown syntax standard:
  <https://spec.commonmark.org/>
- GitHub Flavored Markdown (GFM) specification: tables, task lists, strikethrough, and autolinks:
  <https://github.github.com/gfm/>
- Google Developer Documentation Style Guide: heading, link, and code-block conventions:
  <https://developers.google.com/style/>
- Semantic Line Breaks (`sembr`): clause- and sentence-boundary line wrapping for readable Git diffs:
  <https://sembr.org/>
- `code-quality-core`: shared clean-code, EditorConfig, Git hook, and CI pipeline patterns:
  <https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>
