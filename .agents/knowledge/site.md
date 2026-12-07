# Site

Read when editing anything under `site/`, `DESIGN.md`, the `site-*` recipes,
or `.github/workflows/site.yml`.

The website is built from `site/` with Astro and Pagefind and served
by GitHub Pages at `https://hoshiori-dev.github.io/harness.hub/`.

## Layout and rules

- `site/` is its own pnpm workspace package with its own Biome configuration;
  the root `biome.json` ignores it. Install with `just site-install`.
- The site renders `skills/<name>/README.md`, its file tree, and
  `skills/<name>/SKILL.md` together at build time
  and holds no copy of any entry: to change entry text, edit the source under `skills/`.
  `tags` and `based-on` are read from `README.md` frontmatter.
- `DESIGN.md` at the repository root is the site's visual design
  (tokens in frontmatter, guidance in prose).
  Read it before changing a colour, a type size, spacing, a corner,
  or a component, and before adding a component.
  Intent comes from `DESIGN.md`; the values in force are the custom properties
  in `site/src/styles/global.css`. A visual change updates both in the same change.
  No new colour, shadow, or card without changing `DESIGN.md` first.
- Each entry has one page at `/skills/<name>/` (and `/zh/skills/<name>/`),
  combining three hairline-separated sections in order after the header
  (title, fact list, and agent prompt): the overview prose rendered directly from
  `README.md`, the file tree, and `SKILL.md`.
  `README.md` has its duplicate leading `<h1>` stripped (`stripLeadingH1`) and keeps
  unshifted heading levels with `readme-` ID prefixes.
  `SKILL.md` demotes headings by one level (`h1` to `h2`, styled with `.prose-demoted`)
  and preserves unconflicted original IDs so existing `#section` deep links keep
  working, falling back to `skill-` only on collision with statically reserved
  page IDs (`ENTRY_PAGE_IDS`), and decoding percent-encoded `#` fragments before
  matching (`embedSection()` in `site/src/lib/markdown.ts`).
  `<link rel="alternate" type="text/markdown">` points to raw `SKILL.md`, while
  `FileTree` and raw `/skills/<name>/README.md` remain published alongside it.
  Header metadata and both Markdown sections carry `data-pagefind-body` under the same
  entry ID so full-text search indexes both `README.md` and `SKILL.md` on that single URL.
  The home page (`/` and `/zh/`) is navigation and search, and has no Markdown version.
  `/llms.txt` (`llmsText()` in `site/src/lib/hub.ts`) is the index an agent starts from:
  it lists every entry's `SKILL.md` with a plain-text description
  (Markdown link targets stripped and brackets and angle brackets escaped)
  and links to `https://hoshiori-dev.github.io/harness.md/llms.txt`
  for the format specification and plugin docs.
- Only Markdown (`.md`) files of an entry's directory
  (`isPublishedRawFile()` in `site/src/lib/hub.ts`) are published at
  `/skills/<name>/<path>`, byte for byte (`site/src/pages/skills/[name]/[...path].ts`),
  except files and directories whose name starts with a dot:
  the same set the format validator counts.
  Every other file is not published on Pages and opens on GitHub
  (`blob/main/skills/...`) in a new tab (`target="_blank" rel="noopener"`)
  from both `FileTree.astro` and rewritten relative body links.
  The list comes from `entryFiles()` and `isPublishedRawFile()` in `site/src/lib/hub.ts`;
  a file added under `skills/<name>/` needs no edit under `site/`.
  An entry may not hold `index.html` at its top, the address of its own page:
  `just hub-check` reports it, and the build fails naming the entry.
- Each entry page shows its files as a tree (`site/src/components/FileTree.astro`)
  in its own section between the overview section and `SKILL.md`, for every entry;
  each file opens in a new tab.
  A relative link in the body to a file of the entry is rewritten
  to its published or GitHub address, the same on the page of either language;
  any other relative link points at GitHub.
  Markdown images are rendered as their alt text (or omitted when empty),
  so no entry image is copied into site assets or loaded from an external origin.
- On an entry's page the split menu (copy, view, download `SKILL.md`,
  the entry's directory on GitHub) acts on `SKILL.md`
  and sits beside the primary button that copies the agent prompt.
  `/llms.txt` lists each entry's `SKILL.md` URL and notes that non-Markdown bundled files live in the repository under `skills/<name>`,
  and the agent prompt gives the `SKILL.md` URL plus the entry's GitHub directory URL when the entry holds non-Markdown files.
  The home page shows preset filter buttons for the five most used tags only;
  other tags are found through the search box,
  and a `?tag=<name>` address applies an exact tag filter for any tag
  (showing a removable active tag button when outside the top five)
  without filling the search box;
  clicking "All" clears it.
- `just site-dev` serves the site with live reload
  and `just site-preview` serves a fresh build (search works only there);
  both are at `http://localhost:4321/harness.hub/`, and the bare root is a 404.
  Astro leaves its server running in the background,
  and a server that outlived a rename or removal under `site/src/` serves errors:
  both recipes stop leftovers first, and `just site-stop` does only that.
- Languages are listed once in `site/src/lib/languages.ts`;
  the header's language menu and the routes are built from that list.
- English is served at the root and Chinese under `/zh/`;
  every page exists in both and the language switch leads to the same page,
  preserving `?tag=` and `#`. Entries are English and shown unchanged in both.
- The base path is `/harness.hub/`:
  every internal link and asset goes through `href()`, `asset()`, or `skillFile()`
  in `site/src/lib/paths.ts`, never a bare `/…` path.
- Header links to Specification and Plugin point to `https://hoshiori-dev.github.io/harness.md/`
  (matching `/spec/`, `/zh/spec/`, `/plugin/`, `/zh/plugin/`).
- No request to another origin at runtime:
  fonts are self-hosted (`@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`),
  and there is no analytics.
- The home page opens with the search box over entries;
  the short introduction comes after it.
- Copy (home page, interface text) is for people:
  draft and review it with the `human-writing` skill, in both languages,
  and write the Chinese as Chinese, not as translated English.
  The Chinese strings change in the same change as their English source.

## Checks

`just site-check` (Astro and Biome checks for the site) and `just site-build`
(the static output plus the Pagefind index) both run in `just check`.
`just site-dev` serves the site locally.
An agent without a browser tool cannot see the result:
say so instead of claiming the page looks right.

## Deployment

A pull request builds the site inside `checks.yml` (`checks / site`).
`.github/workflows/site.yml` builds and deploys `site/dist` on a push to `main`
that touches `site/**`, `skills/**`, `package.json`, `pnpm-lock.yaml`,
`pnpm-workspace.yaml`, `justfile`, `.github/workflows/site.yml`,
or `.github/actions/setup-tools/action.yml`.
Enabling Pages (source: GitHub Actions) is a remote setting
(`.agents/knowledge/platform-settings.md`); nothing is ever deployed from a session.
