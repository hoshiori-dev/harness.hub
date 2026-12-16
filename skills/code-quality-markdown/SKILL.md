---
name: code-quality-markdown
description: >-
  [Harness Markdown] Composable Markdown code-quality harness covering
  CommonMark/GFM linting, Semantic Line Breaks, EditorConfig, hooks, and CI
  gates (defaults to rumdl with MD013 disabled; documents markdownlint-cli2 +
  Prettier/dprint). Leaves tests, secrets, and branching open. Use when
  designing or auditing documentation quality gates; not for drafting or
  editing ordinary Markdown prose.
license: Apache-2.0
metadata:
  type: harness-markdown
  version: "1.0.0"
---

# Markdown Code Quality

This design covers only the **Markdown quality layer** of an engineering harness:
syntax and structural linting, formatting, EditorConfig alignment, local Git hooks,
and CI checks for documentation, READMEs, specifications, and agent-facing Markdown.
It is a partial, composable reference meant to pair with `code-quality-core`
(<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>)
and a repository's general harness.

- **Governed here:** CommonMark + GitHub Flavored Markdown (GFM) baseline,
  Semantic Line Breaks (`MD013` disabled by default),
  `rumdl` default tooling and Node/Rust alternatives (`markdownlint-cli2` + `Prettier`, `dprint`),
  structural and frontmatter rules, `.editorconfig` alignment for `MD009`,
  suppression discipline, `baseline` vs. `strict` tiers, legacy adoption,
  local Git hooks, and GitHub Actions / GitLab CI gates.
- **Deliberately omitted:** general clean-code conventions and hook architecture (`code-quality-core`),
  automated test suites, secret scanning, container sandboxing,
  branching and pull-request workflow, release publishing,
  general `AGENTS.md` line budgets, and prose clarity or technical accuracy
  (which linters cannot judge and remain human review responsibilities).

## Dialect, Line Wrapping, and Structural Rules

Follow **CommonMark + GFM** for syntax and align document structure with the
**Google Developer Documentation Style Guide**
(single H1, descriptive link text rather than raw URLs as labels,
semantic breaks in long sentences, and explicit language tags on code fences).
Detailed rule mappings and style comparisons live in
[references/styles-and-tools.md](references/styles-and-tools.md).

- **Mechanical formatting belongs in tools, never in prose.**
  Because `AGENTS.md` context is spent on every task,
  list markers, heading spacing, and trailing whitespace are enforced deterministically
  by the linter and `.editorconfig` rather than repeated as prose instructions.
- **Semantic Line Breaks by default (`MD013` disabled).**
  Because Markdown files live in Git alongside code and are edited by both humans and agents,
  hard-wrapping paragraphs at 80 columns causes cascading line shifts when a single sentence changes,
  burying the real edit in diff noise and triggering false failures on long URLs and tables.
  Disable `MD013` by default and break prose at clause or sentence boundaries;
  adopt a fixed column cap (`80`, `100`, or `120`) only when a team explicitly prefers fixed-width wrapping.
- **One explicit convention for hard line breaks (`MD009` <-> `.editorconfig`).**
  Many editors enable `trim_trailing_whitespace = true` via `.editorconfig`,
  which silently strips Markdown's invisible two-space `<br>` line breaks unless both tools agree.
  Default to forbidding invisible two-space breaks
  (`[MD009] br_spaces = 0` paired with `trim_trailing_whitespace = true`),
  or explicitly allow them across both tools
  (`br_spaces = 2` paired with `trim_trailing_whitespace = false` for `*.md, *.markdown`).
  The baseline `.editorconfig` settings in
  [assets/editorconfig-markdown](assets/editorconfig-markdown)
  enforce `indent_style = space`, `indent_size = 2`, `charset = utf-8`,
  `end_of_line = lf`, `insert_final_newline = true`, and `trim_trailing_whitespace = true`.
- **Structural and document hygiene.**
  Enforce a single `# Title` H1 (`MD025`), monotonic heading levels with no skipped ranks (`MD001`),
  no duplicate sibling headings (`MD024`),
  explicit language identifiers on every fenced code block (`MD040`; use `text` for plain diagrams or directory trees),
  consistent 2-space list indentation with blank lines around headings, lists, and fences,
  valid YAML frontmatter where frontmatter is used,
  and zero dead leftovers (no empty placeholder headings, orphaned reference link definitions,
  or commented-out prose blocks in shipped docs).

## Toolchain Selection, Tiers, and Legacy Adoption

Because many Go, Rust, Python, and shell repositories have no Node.js runtime,
requiring Node solely to lint Markdown adds toolchain weight and duplicate lockfiles.
Choose the single toolchain that matches the repository's existing stack
and pin its version in the lockfile, tool-version manifest, or container image:

- **Default: `rumdl` (standalone Rust linter + formatter).**
  Implements `markdownlint`-compatible rules (`MD001`–`MD060+`),
  includes built-in formatting (`rumdl fmt`),
  reads `rumdl.toml` (or `.markdownlint-cli2.jsonc` during migration),
  and requires zero Node.js dependencies.
  Install as a pinned static binary via package manager, Cargo/binstall, or container layer.
  - Check lint: `rumdl check .` (or `rumdl check --output-format concise .` for compact diagnostics).
  - Check formatting: `rumdl fmt --check .` (or `rumdl check --diff .` to inspect diffs).
  - Auto-fix: `rumdl fmt .` (or `rumdl check --fix .` for safe lint fixes).
  - Configuration template: [assets/rumdl.toml](assets/rumdl.toml)
    (`flavor = "gfm"`, `[MD013] enabled = false`, `[MD009] br_spaces = 0`).
- **Alternative 1: `markdownlint-cli2` + `Prettier` (existing Node/Web repositories).**
  Pin both in `package.json` and the lockfile (`pnpm`/`npm`),
  and run via `pnpm exec` or `--frozen-lockfile`.
  Because Prettier rewrites list indentation, emphasis markers, horizontal rules, and wrapping
  (`proseWrap: "preserve"` recommended for Semantic Line Breaks),
  disable conflicting `markdownlint` layout rules
  (`MD004`, `MD007`, `MD013`, `MD029`, `MD030`, `MD035`, `MD049`, `MD050`,
  or use `markdownlint`'s Prettier compatibility preset)
  and run Prettier before `markdownlint-cli2`.
  Configuration template: [assets/markdownlint-cli2.jsonc](assets/markdownlint-cli2.jsonc).
- **Alternative 2: `dprint` (`dprint-plugin-markdown`).**
  Fits polyglot repositories already formatting JSON, TOML, or TypeScript with `dprint`.
  Pair with `rumdl check` because `dprint` formats layout without checking structural rules such as `MD040` or `MD001`.
- **Optional EditorConfig verifier:** `editorconfig-checker` (`ec`) verifies `.editorconfig` conformance
  for files edited without an EditorConfig plugin.

**Rule tiers (`baseline` vs. `strict`):**

- **`baseline` (default):** `rumdl check .` and `rumdl fmt --check .` with `MD013` disabled,
  `MD009` disallowing invisible trailing breaks, and structural rules (`MD001`, `MD025`, `MD040`) enforced.
- **`strict`:** adds stricter frontmatter and heading checks, forbids unlabelled bare URLs (`MD034`),
  and supports optional non-default extensions: `typos` or `cspell` for spelling,
  and `lychee` (`lychee --offline` locally) for link checking.
  External network link checks are intentionally excluded from default blocking gates
  because remote hosts flake without curated allowlists.

**Legacy adoption:**
avoid silencing rules across an existing repository;
either run one dedicated reformat commit and record its SHA in `.git-blame-ignore-revs`
so `git blame` skips formatting churn,
or enforce `rumdl check` and `rumdl fmt --check` via a changed-files ratchet in CI
while cleaning up legacy documents incrementally.

## Verification Loop, Hooks, and CI Gates

Keep `AGENTS.md` free of formatting catalogs;
include only a one-line statement of the chosen wrapping policy (`MD013` disabled + Semantic Line Breaks, or fixed width),
the two-space break rule (`MD009` + `.editorconfig`), and the check commands.

**Local verification order (fast, compact diagnostics):**

1. Auto-format and apply safe fixes: `rumdl fmt .` (or `rumdl check --fix .`).
2. Verify check-only parity: `rumdl check --output-format concise .` (or `rumdl check .`)
   and `rumdl fmt --check .`, emitting compact `file:line: rule: message` lines
   without dumping rewritten files into agent context.
   In the Node alternative, run `pnpm exec prettier --check "**/*.md"` followed by `pnpm exec markdownlint-cli2 "**/*.md"`.
3. Run opted-in `strict` extensions (`typos` / `cspell`, `lychee --offline`) when enabled.

**Suppression discipline:**
inline suppressions (`<!-- rumdl-disable-next-line MDxxx -->` or `<!-- markdownlint-disable-next-line MDxxx -->`)
must name specific rule codes and state a concrete reason on the same or adjacent comment.
Bare file-wide disables and `git commit --no-verify` bypasses are forbidden.

**Git hooks:**
use [assets/pre-commit-markdown.yaml](assets/pre-commit-markdown.yaml) for `pre-commit` or `prek`.
In `lefthook`, run `rumdl check --fix {staged_files}` with `stage_fixed: true`
(observing the `git add -p` partial-staging caveat in `code-quality-core`).
In Node/Web repositories already running `husky + lint-staged`,
configure `"*.{md,markdown}": ["prettier --write", "markdownlint-cli2"]`.

**CI execution modes (select one; Mode A is the default):**

- **Mode A (default — local-parity CLI):** CI installs the pinned `rumdl` binary (or Node toolchain)
  and runs `rumdl check .` and `rumdl fmt --check .`, matching local commands identically.
- **Mode B (`pre-commit` / `prek` all-files):** CI runs `pre-commit run --all-files --show-diff-on-failure`
  (or `prek`) so hook definitions remain the single source of truth.
- **Mode C (optional GitHub-only SHA-pinned action):** when using `markdownlint-cli2`,
  run `DavidAnson/markdownlint-cli2-action@<COMMIT_SHA>` reading `.markdownlint-cli2.jsonc` directly.

**CI security and gate invariants:**
local, hook, and CI checks run the same commands with zero `|| true`, `continue-on-error: true`, or `allow_failure: true` waivers.
The GitHub Actions template ([assets/github-markdown-quality.yml](assets/github-markdown-quality.yml))
sets top-level `permissions: {}`, job-level `contents: read`, `persist-credentials: false`,
triggers on `pull_request` and default-branch `push` (never `pull_request_target`),
pins third-party actions by `<COMMIT_SHA>`,
and exposes a `quality-gate` summary job (`if: always()`) on a workflow without `paths:` filters
so branch protection never stalls on skipped runs.
The GitLab CI template ([assets/gitlab-markdown-quality.yml](assets/gitlab-markdown-quality.yml))
uses `workflow: rules:` to prevent duplicate MR/branch pipelines,
pins container images by `<IMAGE_DIGEST>`, and ends with a summary gate job.

## Governance, Maintenance, and Reference Assets

**Decision ownership:**
human maintainers decide line wrapping (`MD013` disabled vs. `80`/`100`/`120` columns),
toolchain (`rumdl` vs. `markdownlint-cli2` + `Prettier` vs. `dprint`),
two-space hard line breaks (`MD009`),
`baseline` vs. `strict` extensions (`typos`/`cspell`, `lychee`),
legacy rollout strategy (`.git-blame-ignore-revs` vs. changed-files ratchet),
hook runner and CI mode, and any rule relaxation, CI gate edit, or `--no-verify` exception.
Agents run `rumdl fmt .` and `rumdl check .`, resolve structural findings,
and add coded, justified inline suppressions only where genuinely required.

**Keep in sync and prune drift:**

- `rumdl.toml` (`[MD009] br_spaces`) <-> `.editorconfig` (`trim_trailing_whitespace` for `*.md, *.markdown`).
- `rumdl.toml` (or `.markdownlint-cli2.jsonc`) <-> `.pre-commit-config.yaml` and CI pinned tool versions.
- `prettier` config <-> disabled layout rules in `.markdownlint-cli2.jsonc` (Node alternative).
- Bulk reformat commits <-> `.git-blame-ignore-revs`.
- Audit inline `rumdl-disable` / `markdownlint-disable` comments quarterly and remove stale waivers.

**Reference-copy asset mapping:**
templates under `assets/` omit leading dots for portability;
adapt placeholders (`<COMMIT_SHA>`, `<IMAGE_DIGEST>`) and map only the files matching the chosen toolchain and forge:

| Reference asset | Target repository path |
| --- | --- |
| [assets/editorconfig-markdown](assets/editorconfig-markdown) | `.editorconfig` (`*.md, *.markdown` section) |
| [assets/rumdl.toml](assets/rumdl.toml) | `rumdl.toml` (default Rust linter + formatter) |
| [assets/markdownlint-cli2.jsonc](assets/markdownlint-cli2.jsonc) | `.markdownlint-cli2.jsonc` (Node alternative) |
| [assets/pre-commit-markdown.yaml](assets/pre-commit-markdown.yaml) | `.pre-commit-config.yaml` (or adapt for `lefthook.yml`) |
| [assets/github-markdown-quality.yml](assets/github-markdown-quality.yml) | `.github/workflows/markdown-quality.yml` |
| [assets/gitlab-markdown-quality.yml](assets/gitlab-markdown-quality.yml) | `.gitlab-ci.yml` (or modular include) |

## References

- `rumdl` (<https://github.com/rvben/rumdl>):
  Rust Markdown linter and formatter compatible with `markdownlint` rules.
- `markdownlint-cli2` (<https://github.com/DavidAnson/markdownlint-cli2>):
  Node CLI and configuration-driven linter for Markdown/CommonMark.
- `dprint-plugin-markdown` (<https://github.com/dprint/dprint-plugin-markdown>):
  `dprint` Markdown formatter plugin.
- CommonMark specification (<https://spec.commonmark.org/>):
  unambiguous Markdown syntax standard.
- GitHub Flavored Markdown (GFM) specification (<https://github.github.com/gfm/>):
  tables, task lists, strikethrough, and autolinks.
- Google Developer Documentation Style Guide (<https://developers.google.com/style/>):
  heading, link-text, and code-block conventions.
- Semantic Line Breaks (`sembr`) (<https://sembr.org/>):
  clause- and sentence-boundary line wrapping for readable Git diffs.
- `code-quality-core` (<https://github.com/hoshiori-dev/harness.hub/tree/main/skills/code-quality-core>):
  shared clean-code, EditorConfig, Git hook, and CI pipeline patterns.
