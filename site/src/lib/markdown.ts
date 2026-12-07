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

/** Element IDs statically reserved on every entry page (`[name].astro` + `Base.astro`). */
export const ENTRY_PAGE_IDS = [
  "content",
  "language-menu",
  "page-actions-menu",
  "agent-prompt-heading",
  "agent-prompt-own",
  "overview",
  "files",
  "files-heading",
  "skill",
] as const;

export interface EmbedSectionOptions {
  prefix: string;
  usedIds: Set<string>;
  stripLeadingH1?: boolean;
  demoteHeadings?: boolean;
  preserveUnconflictedIds?: boolean;
}

/**
 * Prepares rendered entry Markdown for embedding into the unified entry page:
 * optionally strips a duplicate leading `<h1>`, optionally demotes heading
 * levels by one, preserves unconflicted IDs when requested (so existing
 * `#section` deep links into `SKILL.md` keep working), deduplicates collisions
 * against `usedIds`, and rewrites matching in-section `#fragment` (decoding
 * percent-encoding first), `aria-labelledby`, and `aria-describedby` targets.
 */
export function embedSection(
  html: string,
  headings: MarkdownHeading[],
  options: EmbedSectionOptions,
): { html: string; headings: MarkdownHeading[] } {
  const { prefix, usedIds, stripLeadingH1 = false, demoteHeadings = false, preserveUnconflictedIds = false } = options;

  let workingHtml = html;
  let workingHeadings = headings;

  if (stripLeadingH1) {
    const h1Match = /<h1\b([^>]*)>[\s\S]*?<\/h1>\s*/i.exec(workingHtml);
    if (h1Match) {
      const strippedId = /\bid=(["'])([^"']+)\1/i.exec(h1Match[1] ?? "")?.[2];
      workingHtml = `${workingHtml.slice(0, h1Match.index)}${workingHtml.slice(h1Match.index + h1Match[0].length)}`;
      const dropIndex =
        strippedId !== undefined
          ? workingHeadings.findIndex((heading) => heading.slug === strippedId)
          : workingHeadings.findIndex((heading) => heading.depth === 1);
      if (dropIndex !== -1) {
        workingHeadings = workingHeadings.filter((_, index) => index !== dropIndex);
      } else {
        const firstH1 = workingHeadings.findIndex((heading) => heading.depth === 1);
        if (firstH1 !== -1) workingHeadings = workingHeadings.filter((_, index) => index !== firstH1);
      }
    }
  }

  const rawIds = new Set(workingHeadings.map((heading) => heading.slug));
  for (const tag of workingHtml.matchAll(/<[a-z][^>]*>/gi)) {
    const idMatch = /\sid=(["'])([^"']+)\1/i.exec(tag[0]);
    if (idMatch?.[2]) rawIds.add(idMatch[2]);
  }

  const allocateUnique = (rawId: string): string => {
    const base = preserveUnconflictedIds && !usedIds.has(rawId) ? rawId : `${prefix}-${rawId}`;
    let candidate = base;
    let suffix = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix++;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const idMap = new Map<string, string>();
  for (const rawId of rawIds) {
    idMap.set(rawId, allocateUnique(rawId));
  }

  const assignedIds = new Set<string>();
  const shifted = demoteHeadings
    ? workingHtml.replace(/(<\/?)h([1-6])\b([^>]*)>/gi, (_match, slash: string, rawDepth: string, attrs: string) => {
        const nextDepth = Math.min(Number(rawDepth) + 1, 6);
        return `${slash}h${nextDepth}${attrs}>`;
      })
    : workingHtml;

  const transformed = shifted.replace(/<([a-z][a-z0-9:-]*)\b([^>]*)>/gi, (match, name: string, attrs: string) => {
    if (attrs === "") return match;
    const updated = attrs
      .replace(/\sid=(["'])([^"']+)\1/gi, (_m, quote: string, rawId: string) => {
        const mapped = idMap.get(rawId);
        const finalId = mapped && !assignedIds.has(mapped) ? mapped : allocateUnique(rawId);
        assignedIds.add(finalId);
        return ` id=${quote}${finalId}${quote}`;
      })
      .replace(/\shref=(["'])#([^"']+)\1/gi, (hrefMatch, quote: string, rawFragment: string) => {
        let decoded = rawFragment;
        try {
          decoded = decodeURIComponent(rawFragment);
        } catch {
          // Invalid percent-encoding: match raw fragment as written.
        }
        const mapped = idMap.get(decoded) ?? idMap.get(rawFragment);
        if (!mapped || mapped === decoded) return hrefMatch;
        return ` href=${quote}#${encodeURIComponent(mapped)}${quote}`;
      })
      .replace(
        /\s(aria-labelledby|aria-describedby)=(["'])([^"']+)\2/gi,
        (_ariaMatch, attr: string, quote: string, list: string) => {
          const rewritten = list
            .split(/\s+/)
            .map((tok) => idMap.get(tok) ?? tok)
            .join(" ");
          return ` ${attr}=${quote}${rewritten}${quote}`;
        },
      );
    return `<${name}${updated}>`;
  });

  return {
    html: transformed,
    headings: workingHeadings.map((heading) => ({
      ...heading,
      depth: demoteHeadings ? Math.min(heading.depth + 1, 6) : heading.depth,
      slug: idMap.get(heading.slug) ?? heading.slug,
    })),
  };
}

/** Everything the site does to Markdown rendered from a repository file. */
export function prepare(html: string, sourceDir: string, known: Record<string, string> = {}): string {
  return rewriteLinks(html, sourceDir, known);
}
