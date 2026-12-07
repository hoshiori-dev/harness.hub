import { posix } from "node:path";
import type { MarkdownHeading } from "astro";
import { REPO_URL } from "./paths";
import { isSafeLinkUrl } from "./sanitize";

/** A relative link target as a path from its source's directory: `./a/../b%20c.md` is `b c.md`. */
function normalize(path: string): string {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Not percent-encoding; take the path as written.
  }
  return posix.normalize(decoded);
}

/**
 * Rewrites relative links in rendered Markdown that came from a file outside
 * the site. `known` maps a relative target (a path from the source's
 * directory, without `./`) to a site URL; any other relative target points at
 * the file on GitHub, next to its source. Unsafe link schemes and `<img>`
 * elements are stripped as defense-in-depth alongside Sätteri sanitization.
 */
export function rewriteLinks(html: string, sourceDir: string, known: Record<string, string> = {}): string {
  const sanitized = html
    .replace(/<a\b[^>]*?\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (match, target: string, inner: string) => {
      if (!isSafeLinkUrl(target.replaceAll("&amp;", "&"))) return inner;
      return match;
    })
    .replace(/<img\b[^>]*>/gi, "");

  return sanitized.replace(
    /(<a\b[^>]*?)\shref="([^"]+)"([^>]*)>/g,
    (match, before: string, target: string, after: string) => {
      if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return match;
      const [path = "", hash] = target.split("#");
      // The renderer escapes ampersands in href attributes before this lookup.
      const lookup = path.replaceAll("&amp;", "&");
      const normalized = normalize(lookup);
      const mapped = Object.hasOwn(known, lookup)
        ? known[lookup]
        : Object.hasOwn(known, normalized)
          ? known[normalized]
          : undefined;
      const url = mapped ?? `${REPO_URL}/blob/main/${sourceDir}/${path}`;
      const resolved = `${url}${hash ? `#${hash}` : ""}`;
      if (url.startsWith(`${REPO_URL}/`)) {
        const attrs = `${before}${after}`;
        const extra = `${/\btarget=/i.test(attrs) ? "" : ' target="_blank"'}${/\brel=/i.test(attrs) ? "" : ' rel="noopener"'}`;
        return `${before} href="${resolved}"${after}${extra}>`;
      }
      return `${before} href="${resolved}"${after}>`;
    },
  );
}

/**
 * Demotes every heading by one level (h1 -> h2 ... h5 -> h6) and prefixes
 * every element id and matching in-section reference (headings, footnotes) so
 * README.md and SKILL.md can be embedded on one entry page without introducing
 * a second h1 or duplicate DOM ids.
 */
export function embedSection(
  html: string,
  headings: MarkdownHeading[],
  prefix: string,
): { html: string; headings: MarkdownHeading[] } {
  const ids = new Set(headings.map((heading) => heading.slug));
  for (const tag of html.matchAll(/<[a-z][^>]*>/gi)) {
    const idMatch = /\sid=(["'])([^"']+)\1/i.exec(tag[0]);
    if (idMatch?.[2]) ids.add(idMatch[2]);
  }

  const transformed = html
    .replace(/(<\/?)h([1-6])\b([^>]*)>/gi, (_match, slash: string, rawDepth: string, attrs: string) => {
      const nextDepth = Math.min(Number(rawDepth) + 1, 6);
      return `${slash}h${nextDepth}${attrs}>`;
    })
    .replace(/<([a-z][a-z0-9:-]*)\b([^>]*)>/gi, (match, name: string, attrs: string) => {
      if (attrs === "") return match;
      const updated = attrs
        .replace(/\sid=(["'])([^"']+)\1/gi, (_m, quote: string, id: string) => ` id=${quote}${prefix}-${id}${quote}`)
        .replace(/\shref=(["'])#([^"']+)\1/gi, (hrefMatch, quote: string, slug: string) =>
          ids.has(slug) ? ` href=${quote}#${prefix}-${slug}${quote}` : hrefMatch,
        )
        .replace(
          /\s(aria-labelledby|aria-describedby)=(["'])([^"']+)\2/gi,
          (_ariaMatch, attr: string, quote: string, list: string) => {
            const rewritten = list
              .split(/\s+/)
              .map((tok) => (ids.has(tok) ? `${prefix}-${tok}` : tok))
              .join(" ");
            return ` ${attr}=${quote}${rewritten}${quote}`;
          },
        );
      return `<${name}${updated}>`;
    });

  return {
    html: transformed,
    headings: headings.map((heading) => ({
      ...heading,
      depth: Math.min(heading.depth + 1, 6),
      slug: `${prefix}-${heading.slug}`,
    })),
  };
}

/** Everything the site does to Markdown rendered from a repository file. */
export function prepare(html: string, sourceDir: string, known: Record<string, string> = {}): string {
  return rewriteLinks(html, sourceDir, known);
}
