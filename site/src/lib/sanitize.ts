// Sätteri MDAST and HAST plugins that strip raw HTML, unsafe URI schemes,
// and Markdown images, and wrap tables for horizontal scrolling. Entries under
// `skills/` can come from outside contributors, so raw HTML tags,
// `javascript:`/`data:` links, and entry/external images must never reach the
// static HTML output or trigger Astro asset emission into `_astro/`.

import type { SatteriProcessorOptions } from "@astrojs/markdown-satteri";

type MdastPlugin = NonNullable<SatteriProcessorOptions["mdastPlugins"]>[number];
type HastPlugin = NonNullable<SatteriProcessorOptions["hastPlugins"]>[number];

const ALLOWED_SCHEMES = new Set(["http", "https", "mailto"]);

/** Strip ASCII whitespace and control characters before checking a URL scheme. */
function compactUrl(url: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: deliberate defense against control-char scheme smuggling
  return url.replace(/[\u0000-\u0020]+/g, "");
}

export function isSafeLinkUrl(url: string): boolean {
  const compact = compactUrl(url);
  if (compact === "" || compact.startsWith("#")) return true;
  if (/^[/\\]{2}/.test(compact)) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact)?.[1]?.toLowerCase();
  if (scheme === undefined) return true;
  return ALLOWED_SCHEMES.has(scheme);
}

function isHtmlComment(value: string): boolean {
  return /^<!--[\s\S]*-->$/.test(value.trim());
}

export const sanitizeEntryMdast: MdastPlugin = {
  name: "sanitize-entry-mdast",
  html(node, ctx) {
    if (isHtmlComment(node.value)) {
      ctx.removeNode(node);
      return;
    }
    return { type: "text", value: node.value };
  },
  link(node, ctx) {
    if (!isSafeLinkUrl(node.url)) {
      return { type: "text", value: ctx.textContent(node) };
    }
    if (node.title && /[<>]/.test(node.title)) {
      ctx.setField(node, "title", node.title.replace(/[<>]/g, ""));
    }
  },
  definition(node, ctx) {
    if (!isSafeLinkUrl(node.url)) {
      ctx.removeNode(node);
      return;
    }
    if (node.title && /[<>]/.test(node.title)) {
      ctx.setField(node, "title", node.title.replace(/[<>]/g, ""));
    }
  },
  image(node, ctx) {
    // Runs before Astro's `createCollectImagesPlugin`: replacing every image
    // node prevents Astro from emitting `.svg`/raster files into `_astro/` or
    // leaving unresolved `__ASTRO_IMAGE_` attributes in rendered entry HTML.
    if (node.alt) return { type: "text", value: node.alt };
    ctx.removeNode(node);
  },
  imageReference(node, ctx) {
    if (node.alt) return { type: "text", value: node.alt };
    ctx.removeNode(node);
  },
};

export const sanitizeEntryHast: HastPlugin = {
  name: "sanitize-entry-hast",
  raw(node, ctx) {
    if (isHtmlComment(node.value)) {
      ctx.removeNode(node);
      return;
    }
    return { type: "text", value: node.value };
  },
  element: [
    {
      filter: ["a"],
      visit(node, ctx) {
        const href = node.properties?.href;
        if (typeof href === "string" && !isSafeLinkUrl(href)) {
          return { type: "text", value: ctx.textContent(node) };
        }
        const title = node.properties?.title;
        if (typeof title === "string" && /[<>]/.test(title)) {
          ctx.setProperty(node, "title", title.replace(/[<>]/g, ""));
        }
      },
    },
    {
      filter: ["img"],
      visit(node, ctx) {
        const alt = node.properties?.alt;
        if (typeof alt === "string" && alt !== "") return { type: "text", value: alt };
        ctx.removeNode(node);
      },
    },
    {
      // Wrap tables in HAST rather than regex-rewriting serialized HTML so
      // literal `<table>` text inside attributes or code blocks is untouched.
      filter: ["table"],
      visit(node, ctx) {
        ctx.wrapNode(node, {
          type: "element",
          tagName: "div",
          properties: { className: ["table-scroll"], tabIndex: 0 },
          children: [],
        });
      },
    },
  ],
};
