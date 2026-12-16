# Style Guides, Tooling, and Tiers

Read alongside [../SKILL.md](../SKILL.md) when choosing between `rumdl` and Node/Rust alternatives,
configuring wrapping and whitespace rules, or setting up legacy adoption.

## Dialect and Style Guides

- **CommonMark + GFM (default):** ensures predictable rendering of tables, task lists,
  strikethrough, fenced code blocks, and autolinks across GitHub, GitLab, and site generators.
  Set `flavor = "gfm"` in `rumdl.toml`.
- **Google Developer Documentation Style Guide:** reinforces structural clarity that syntax linters check partially:
  - one `# Title` (H1) per document;
  - descriptive link text instead of raw URLs or "click here";
  - explicit language identifiers on every fenced code block (`MD040`; use `text` for non-code blocks);
  - no skipped heading levels (`MD001`) and no duplicate sibling headings (`MD024`).

## Wrapping: Semantic Line Breaks vs. Fixed Width

| Policy | `MD013` setting | Diff behaviour | Best for |
|---|---|---|---|
| **Semantic Line Breaks (`sembr`)** (default) | `enabled = false` | Edits touch only the changed clause or sentence | Agent-edited docs, long URLs, tables, specs |
| **Fixed column width** (80 / 100 / 120) | `line_length = 100` (with `tables = false`, `code_blocks = false`) | Re-wrapping a sentence shifts subsequent lines | Plain-text terminals or strict column-width teams |

When adopting Semantic Line Breaks, break lines at punctuation (`.`, `;`, `:`, `,`) or natural clause boundaries,
never mid-word or by arbitrary character count.
Keep `MD013` disabled in `rumdl.toml` so long URLs and Markdown tables never force ugly line splits or suppressions.

## Tooling Comparison

| Feature | `rumdl` (default) | `markdownlint-cli2` + `Prettier` | `dprint` + `rumdl` |
|---|---|---|---|
| Runtime dependency | Single Rust binary (zero Node) | Node.js + npm/pnpm packages | Rust binary + `rumdl` for lint |
| Formatting + linting | Unified (`rumdl fmt` + `rumdl check`) | Two tools (`prettier` then `markdownlint-cli2`) | Two tools (`dprint fmt` then `rumdl check`) |
| `markdownlint` rule IDs | Built-in (`MD001`–`MD060+`) | Native `markdownlint` engine | `dprint` formats only; needs linter |
| Config file | `rumdl.toml` | `.markdownlint-cli2.jsonc` + Prettier config | `dprint.json` + `rumdl.toml` |
| Speed on large repos | Milliseconds (Rust) | Seconds (Node startup) | Milliseconds |

### Avoiding `markdownlint-cli2` + Prettier Conflicts

When Prettier already formats Markdown in a Node repository:

1. Set `"proseWrap": "preserve"` in Prettier if using Semantic Line Breaks
   (or `"proseWrap": "always"` with matching `printWidth` if using fixed wrapping).
2. Run Prettier **before** `markdownlint-cli2` in hooks and CI.
3. Disable `markdownlint` rules whose layout choices Prettier owns:
   `MD004` (unordered list style), `MD007` (list indent), `MD013` (line length),
   `MD029` (ordered list prefix), `MD030` (spaces after list markers),
   `MD035` (horizontal rule style), `MD049` (emphasis style), and `MD050` (strong style).
   See [../assets/markdownlint-cli2.jsonc](../assets/markdownlint-cli2.jsonc) for the ready-to-adapt config.

## Whitespace Alignment: `MD009` and `.editorconfig`

Markdown interprets two trailing spaces as an HTML `<br>` line break,
while `.editorconfig` usually sets `trim_trailing_whitespace = true`.
Pick **one** side:

- **Recommended (ban invisible line breaks):**
  keep `trim_trailing_whitespace = true` in `.editorconfig`
  and set `[MD009] br_spaces = 0` in `rumdl.toml` (`"MD009": { "br-spaces": 0 }` in `.markdownlint-cli2.jsonc`).
  Use an explicit blank line (new paragraph) or trailing backslash `\` when a line break is intentional.
- **Legacy compatibility (allow two-space breaks):**
  set `trim_trailing_whitespace = false` specifically in the `[*.{md,markdown}]` section of `.editorconfig`
  and `[MD009] br_spaces = 2` in `rumdl.toml`.

## Anti-Suppression and Clean-Code Rules

- **Require rule code and reason:**
  Write `<!-- rumdl-disable-next-line MD033 -- embedded SVG diagram requires raw HTML -->`
  (or `<!-- markdownlint-disable-next-line MD033 -- ... -->`),
  never bare `<!-- rumdl-disable -->` without a rule ID and explanation.
- **No dead leftovers:**
  Remove unused reference link definitions (`MD053`), empty sections, and commented-out prose paragraphs instead of hiding them in HTML comments.
- **Compact diagnostic output:**
  Prefer `rumdl check --output-format concise .` (prints `file:line:col: [RULE] message`)
  so coding agents inspect violations without flooding context.

## Tiers (`baseline` vs. `strict`) and Legacy Adoption

- **`baseline` tier (recommended default):**
  `rumdl check .` + `rumdl fmt --check .` with `flavor = "gfm"`, `MD013` disabled, `MD009` aligned with `.editorconfig`,
  and structural checks (`MD001`, `MD024`, `MD025`, `MD040`, `MD053`) active.
- **`strict` tier:**
  enables bare-URL bans (`MD034`), disallowed raw HTML (`MD033`, except explicit allowlisted tags like `<details>`),
  and optional non-default extensions run separately:
  - `typos` (`typos-cli` on crates.io, `typos` on PyPI, or GitHub releases) or `cspell` for spelling checks;
  - `lychee --offline` (`lycheeverse/lychee` via crates.io or GitHub releases, not PyPI) for local anchor/file links (keep live network link checks scheduled or non-blocking so external outages do not block unrelated PRs).
- **Legacy adoption:**
  - *Option 1 (clean break):* run `rumdl fmt .` in one dedicated commit, then record its full SHA in `.git-blame-ignore-revs` so `git blame` ignores formatting noise.
  - *Option 2 (ratchet):* run `rumdl check` / `rumdl fmt --check` only on files changed in the PR (`git diff --name-only origin/main...HEAD -- '*.md' '*.markdown'`) until legacy docs are cleaned incrementally.
