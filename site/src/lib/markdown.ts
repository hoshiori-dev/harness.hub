import { posix } from "node:path";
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

/** True when rendered Markdown carries its own first-level heading. */
export function hasTopHeading(html: string): boolean {
  return /<h1[\s>]/.test(html);
}

/** Everything the site does to Markdown rendered from a repository file. */
export function prepare(html: string, sourceDir: string, known: Record<string, string> = {}): string {
  return rewriteLinks(html, sourceDir, known);
}
