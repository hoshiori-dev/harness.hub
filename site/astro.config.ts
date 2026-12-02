import { satteri } from "@astrojs/markdown-satteri";
import { defineConfig } from "astro/config";
import { DEFAULT_LANG, LANGS } from "./src/lib/languages";
import { sanitizeEntryHast, sanitizeEntryMdast } from "./src/lib/sanitize";

// Deployed to GitHub Pages as a project site, so every internal URL carries
// the `/harness.hub/` base. Build internal links with `href()` from
// `src/lib/paths.ts`, never by hand. `trailingSlash: "ignore"` lets both
// directory pages (`/skills/<name>/`) and raw entry files
// (`/skills/<name>/SKILL.md`, `/llms.txt`) return 200 in `astro dev`.
export default defineConfig({
  site: "https://hoshiori-dev.github.io",
  base: "/harness.hub/",
  trailingSlash: "ignore",
  // The project is developed in a dev container: listen on every interface
  // so the forwarded port reaches the dev and preview servers from the host.
  server: { host: true, port: 4321 },
  build: { format: "directory" },
  i18n: {
    defaultLocale: DEFAULT_LANG,
    locales: [...LANGS],
    routing: { prefixDefaultLocale: false },
  },
  markdown: {
    processor: satteri({
      mdastPlugins: [sanitizeEntryMdast],
      hastPlugins: [sanitizeEntryHast],
    }),
    shikiConfig: { theme: "github-light", wrap: false },
  },
  devToolbar: { enabled: false },
});
