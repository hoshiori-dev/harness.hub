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
  strippedH1Target?: string;
  demoteHeadings?: boolean;
  preserveUnconflictedIds?: boolean;
}

const TAG_RE = /<(\/?)([a-z][a-z0-9:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTR_RE = /\s+([a-z_:][a-z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
const CONTAINER_TAGS = new Set(["blockquote", "ul", "ol", "table"]);

function getIdAttr(attrs: string): string | undefined {
  for (const attr of attrs.matchAll(ATTR_RE)) {
    if (attr[1]?.toLowerCase() === "id") return attr[2] ?? attr[3] ?? attr[4];
  }
  return undefined;
}

/**
 * Strips the first top-level `<h1>` (not nested inside containers such as
 * `<blockquote>`), drops its matching entry from `headings`, and demotes any
 * leftover `<h1>` (e.g. a quoted `> # Note`) to `<h2>` so the page keeps one `<h1>`.
 */
function stripTopLevelH1(
  html: string,
  headings: MarkdownHeading[],
): { html: string; headings: MarkdownHeading[]; strippedId?: string } {
  let depth = 0;
  let openStart = -1;
  let openAttrs = "";
  let closeEnd = -1;

  for (const match of html.matchAll(TAG_RE)) {
    const isClose = match[1] === "/";
    const tagName = (match[2] ?? "").toLowerCase();
    const index = match.index ?? 0;
    if (CONTAINER_TAGS.has(tagName)) {
      depth += isClose ? -1 : 1;
      if (depth < 0) depth = 0;
      continue;
    }
    if (tagName === "h1" && depth === 0) {
      if (!isClose && openStart === -1) {
        openStart = index;
        openAttrs = match[3] ?? "";
      } else if (isClose && openStart !== -1) {
        closeEnd = index + match[0].length;
        break;
      }
    }
  }

  let workingHtml = html;
  let workingHeadings = headings;
  let strippedId: string | undefined;

  if (openStart !== -1 && closeEnd !== -1) {
    let trailing = closeEnd;
    while (trailing < workingHtml.length && /\s/.test(workingHtml[trailing] ?? "")) trailing++;
    const attrId = getIdAttr(openAttrs);
    workingHtml = `${workingHtml.slice(0, openStart)}${workingHtml.slice(trailing)}`;
    const dropIndex =
      attrId !== undefined
        ? workingHeadings.findIndex((heading) => heading.slug === attrId)
        : workingHeadings.findIndex((heading) => heading.depth === 1);
    const resolvedDropIndex =
      dropIndex !== -1 ? dropIndex : workingHeadings.findIndex((heading) => heading.depth === 1);
    strippedId = attrId ?? (resolvedDropIndex !== -1 ? workingHeadings[resolvedDropIndex]?.slug : undefined);
    if (resolvedDropIndex !== -1) {
      workingHeadings = workingHeadings.filter((_, index) => index !== resolvedDropIndex);
    }
  }

  if (/<h1\b/i.test(workingHtml)) {
    workingHtml = workingHtml.replace(
      /(<\/?)h1\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi,
      (_m, slash: string, attrs: string) => `${slash}h2${attrs}>`,
    );
    workingHeadings = workingHeadings.map((heading) => (heading.depth === 1 ? { ...heading, depth: 2 } : heading));
  }

  return { html: workingHtml, headings: workingHeadings, strippedId };
}

/**
 * Prepares rendered entry Markdown for embedding into the unified entry page:
 * optionally strips a duplicate top-level `<h1>`, optionally demotes heading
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
  const {
    prefix,
    usedIds,
    stripLeadingH1 = false,
    strippedH1Target,
    demoteHeadings = false,
    preserveUnconflictedIds = false,
  } = options;

  let workingHtml = html;
  let workingHeadings = headings;
  let strippedId: string | undefined;

  if (stripLeadingH1) {
    const stripped = stripTopLevelH1(workingHtml, workingHeadings);
    workingHtml = stripped.html;
    workingHeadings = stripped.headings;
    strippedId = stripped.strippedId;
  }

  const rawIds = new Set(workingHeadings.map((heading) => heading.slug));
  for (const tag of workingHtml.matchAll(TAG_RE)) {
    if (tag[1] === "/") continue;
    const id = getIdAttr(tag[3] ?? "");
    if (id !== undefined) rawIds.add(id);
  }

  const allocateUnique = (rawId: string): string => {
    const base = `${prefix}-${rawId}`;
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
  if (preserveUnconflictedIds) {
    for (const rawId of rawIds) {
      if (usedIds.has(rawId)) continue;
      usedIds.add(rawId);
      idMap.set(rawId, rawId);
    }
  }
  for (const rawId of rawIds) {
    if (idMap.has(rawId)) continue;
    idMap.set(rawId, allocateUnique(rawId));
  }
  if (strippedId !== undefined && strippedH1Target !== undefined && !idMap.has(strippedId)) {
    idMap.set(strippedId, strippedH1Target);
  }

  const assignedIds = new Set<string>();
  const shifted = demoteHeadings
    ? workingHtml.replace(
        /(<\/?)h([1-6])\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi,
        (_match, slash: string, rawDepth: string, attrs: string) => {
          const nextDepth = Math.min(Number(rawDepth) + 1, 6);
          return `${slash}h${nextDepth}${attrs}>`;
        },
      )
    : workingHtml;

  const transformed = shifted.replace(TAG_RE, (match, slash: string, name: string, attrs: string) => {
    if (slash === "/" || attrs === "") return match;
    const updated = attrs.replace(
      ATTR_RE,
      (attrMatch, rawAttr: string, dVal?: string, sVal?: string, bVal?: string) => {
        const attrName = rawAttr.toLowerCase();
        const val = dVal ?? sVal ?? bVal;
        if (val === undefined) return attrMatch;
        const quote = dVal !== undefined ? '"' : sVal !== undefined ? "'" : '"';
        if (attrName === "id") {
          const mapped = idMap.get(val);
          const finalId = mapped && !assignedIds.has(mapped) ? mapped : allocateUnique(val);
          assignedIds.add(finalId);
          return ` ${rawAttr}=${quote}${finalId}${quote}`;
        }
        if (attrName === "href" && val.startsWith("#")) {
          const rawFragment = val.slice(1);
          let decoded = rawFragment;
          try {
            decoded = decodeURIComponent(rawFragment);
          } catch {
            // Invalid percent-encoding: match raw fragment as written.
          }
          const mapped = idMap.get(decoded) ?? idMap.get(rawFragment);
          if (!mapped || mapped === decoded) return attrMatch;
          return ` ${rawAttr}=${quote}#${encodeURIComponent(mapped)}${quote}`;
        }
        if (attrName === "aria-labelledby" || attrName === "aria-describedby") {
          const rewritten = val
            .split(/\s+/)
            .map((tok) => idMap.get(tok) ?? tok)
            .join(" ");
          return ` ${rawAttr}=${quote}${rewritten}${quote}`;
        }
        return attrMatch;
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
