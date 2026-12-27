# Human-Facing Plugin README Design

Read alongside [../SKILL.md](../SKILL.md) when creating or updating a plugin repository's `README.md` (and any localized mirror).
A ready-to-adapt template lives at [../assets/README.md.tmpl](../assets/README.md.tmpl).

## Audience and section order

A plugin repository serves two distinct audiences:
agents read `AGENTS.md` and `skills/`, while humans land on `README.md` to decide in thirty seconds whether to install the plugin and what to run first.
Keep internal harness mechanics out of the main flow and order sections by how a new user reads:

1. **Hero (`<div align="center">`):**
   optional icon (`assets/icon.png` in Agent Plugins v1.1.0), `<h1>` plugin name, **one short line** matching the repository's About description, one horizontal row of `flat-square` badges, optional language switch, and quick-jump links.
2. **Short summary:**
   one or two plain paragraphs stating what problem the plugin solves and what it is not.
3. **`## Installation`:**
   placed immediately after the summary because installing is the most common action.
4. **`## Entry Points & Scenarios`:**
   explicit entries a user invokes directly, realistic copy-paste prompts, a compact `When to Use vs. Skip` Markdown table, and (for multi-stage plugins) a concise Mermaid `flowchart LR`.
5. **Approachable `Why` / `How` section:**
   explains why the plugin was built and the boundaries it enforces, using friendly, concrete headings (such as *Why It Works This Way*, *Why Prototypes Stay Isolated*, or *How Design and Code Stay Separate*—avoid heavy titles like *Philosophy* or *哲学*).
6. **`## What's Included`:**
   full skill table linking `skills/<name>/SKILL.md` (collapsing large sets of auto-invoked helper skills under `<details>` when helpful), plus additional components (such as client-specific agents or MCP servers).
7. **`## Development & Contributing`:**
   a peer top-level section with the local verification command and full repository URLs for internal docs such as `AGENTS.md` and `CONTRIBUTING.md`.
8. **`## License`:**
   license identifier and `[LICENSE](LICENSE)` link.

## Client ordering and copyable install blocks

Order installation instructions by how directly each client conforms to the open Agent Plugins specification:

1. **Codex** first (native `plugin.json` and `.agents/plugins/marketplace.json` support; use `codex plugin marketplace add` only when `.agents/plugins/marketplace.json` ships, and describe direct skill loading on portable-floor-only repos).
2. **Antigravity** second (native `plugin.json` and `skills/` loading).
3. **Other Agent Plugins v1.0.0 hosts** next (such as ChatGPT, offline release `.zip` installation, or standalone skill archives where maintained).
4. **Claude Code** last, because Claude Code has not aligned with the Agent Plugins v1.0.0 layout and requires adapter manifests or manual skill installation.

Keep **every install command in its own standalone single-line code block** so GitHub and GitLab render a one-click copy button per step.
When a client needs two commands (for example adding a marketplace and then adding the plugin), split them into two separate single-line code blocks instead of stacking them in one block.

## Visual hygiene and badge discipline

- **Single-line horizontal badges:** place all shields.io `flat-square` badges inside one `<p>` separated by `&nbsp;` with `alt=""` and hover `title="..."`.
  Omit `alt` text so Markdown renderers that turn images into blocks never print duplicate italic captions underneath; GitHub and GitLab render the row horizontally.
- **No hard-coded version badges:** static version badges drift whenever `plugin.json#version` bumps.
  Use a dynamic release badge (`https://img.shields.io/github/v/release/<owner>/<repo>?style=flat-square&color=4A5568`) only after the first tagged release exists, and omit release badges on untagged repositories.
- **Keep prose plain and direct:** use standard Markdown tables rather than multi-line raw HTML tables in the body, avoid promotional filler, and review human-facing prose for natural phrasing.

## Packaged README link boundary and sync checks

Because release archives (`dist/<name>-<version>.zip`) ship `README.md` (and any packaged localized mirror) without internal repository files:

- **Relative links inside `README*`:** target only files included in the release archive (`skills/<name>/SKILL.md`, `LICENSE`, `CHANGELOG.md`, `assets/icon.png`, client directories under `com.*`, and packaged README mirrors).
- **Full repository URLs:** use full `https://...` URLs for repository-only files excluded from `dist` (`AGENTS.md`, `CONTRIBUTING.md`, `spec/`, `.agents/`).
- **Machine-checked sync:** if automated checks verify skill tables across bilingual READMEs or update release-download markers (such as `<!-- skill-download:<skill> -->`), preserve those table headings and comment markers whenever editing READMEs.
