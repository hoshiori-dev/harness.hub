import { getCollection } from "astro:content";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import type { MarkdownHeading } from "astro";
import { ENTRY_PAGE_IDS, embedSection, prepare } from "./markdown";
import { absolute, HARNESS_MD_SITE, REPO_URL, skillFile } from "./paths";

export interface HubEntry {
  /** Directory name under `skills/`; the URL segment. */
  id: string;
  name: string;
  /** The description as the site shows it: without the type marker. */
  description: string;
  /** `metadata.version`. */
  version?: string;
  license?: string;
  tags: string[];
  basedOn: string[];
  /** `SKILL.md` exactly as it is in the repository. */
  raw: string;
  /** `README.md` exactly as it is in the repository. */
  readmeRaw: string;
  /** Absolute path of the entry's directory on disk. */
  dir: string;
  /**
   * Every file of the entry, as a path inside its directory with `/`
   * separators: `SKILL.md` first, `README.md` second, then the rest by path.
   */
  files: string[];
  readmeHtml: string;
  readmeHeadings: MarkdownHeading[];
  skillHtml: string;
  skillHeadings: MarkdownHeading[];
}

/** The type marker every Harness Markdown document opens its description with. */
const MARKER = /^\[Harness Markdown\]\s*/;

/**
 * Only Markdown (`.md`) files are published directly on GitHub Pages.
 * Every other file links to GitHub (`blob/main/skills/...`) and opens in a
 * new tab.
 */
export function isPublishedRawFile(file: string): boolean {
  return extname(file).toLowerCase() === ".md";
}

export function entryFileHref(entryId: string, file: string): string {
  if (isPublishedRawFile(file)) return skillFile(entryId, file);
  return `${REPO_URL}/blob/main/skills/${entryId}/${file.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * The description without its `[Harness Markdown]` marker, on one line. Everything
 * in the hub is Harness Markdown, so on a row, a page, or in `llms.txt` the
 * marker would only repeat itself; the raw file keeps it.
 */
function displayDescription(description: string): string {
  return description.trim().replace(MARKER, "").replace(/\s+/g, " ");
}

const MAIN_FILE = "SKILL.md";
const README_FILE = "README.md";

/**
 * Every file below `dir` whose name, and whose directories' names, do not
 * start with a dot: the files the format validator counts as the document's.
 * A symbolic link is left out: publishing its target would publish a file from
 * outside the entry.
 */
function filesOf(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const item of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (item.name.startsWith(".")) continue;
    const path = prefix === "" ? item.name : `${prefix}/${item.name}`;
    if (item.isDirectory()) out.push(...filesOf(dir, path));
    else if (item.isFile()) out.push(path);
  }
  return out;
}

/** The files of the entry at `dir`: `SKILL.md`, then `README.md`, then the rest by path. */
function entryFiles(id: string, dir: string): string[] {
  const files = filesOf(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  // The entry's page is built at `/skills/<name>/index.html`;
  // a file at that path could not be published.
  if (files.includes("index.html")) {
    throw new Error(`hub entry "${id}" holds index.html, the address of its own page on the site`);
  }
  const rest = files.filter((file) => file !== MAIN_FILE && file !== README_FILE);
  return [...files.filter((file) => file === MAIN_FILE), ...files.filter((file) => file === README_FILE), ...rest];
}

/** Every `skills/<name>/`, read from its `SKILL.md` and `README.md`, sorted by name. */
export async function hubEntries(): Promise<HubEntry[]> {
  const [entries, readmes] = await Promise.all([getCollection("hub"), getCollection("hubReadme")]);
  const readmeById = new Map(readmes.map((readme) => [readme.id, readme]));
  const loaded = await Promise.all(
    entries.map(async (entry): Promise<HubEntry> => {
      if (!entry.filePath) throw new Error(`hub entry "${entry.id}" has no file path`);
      const readme = readmeById.get(entry.id);
      if (!readme?.filePath) throw new Error(`hub entry "${entry.id}" has no README.md`);
      const [raw, readmeRaw] = await Promise.all([readFile(entry.filePath, "utf8"), readFile(readme.filePath, "utf8")]);
      const metadata = entry.data.metadata ?? {};
      const dir = resolve(dirname(entry.filePath));
      const files = entryFiles(entry.id, dir);
      // A relative link in the body to a Markdown file of the entry leads to the
      // published file on Pages; any other file links to GitHub in a new tab.
      const published = Object.fromEntries(files.map((file) => [file, entryFileHref(entry.id, file)]));
      // Reserve page IDs first, embed SKILL.md next so legacy `#section` links
      // keep unprefixed IDs whenever they do not collide, then embed README.md
      // as inline page overview with its duplicate leading `# Title` stripped.
      const usedIds = new Set<string>(ENTRY_PAGE_IDS);
      const skillSection = embedSection(
        prepare(entry.rendered?.html ?? "", `skills/${entry.id}`, published),
        (entry.rendered?.metadata?.headings ?? []) as MarkdownHeading[],
        {
          prefix: "skill",
          usedIds,
          demoteHeadings: true,
          preserveUnconflictedIds: true,
        },
      );
      const readmeSection = embedSection(
        prepare(readme.rendered?.html ?? "", `skills/${entry.id}`, published),
        (readme.rendered?.metadata?.headings ?? []) as MarkdownHeading[],
        {
          prefix: "readme",
          usedIds,
          stripLeadingH1: true,
          strippedH1Target: "overview",
          demoteHeadings: false,
          preserveUnconflictedIds: false,
        },
      );
      return {
        id: entry.id,
        name: entry.data.name,
        description: displayDescription(entry.data.description),
        version: typeof metadata.version === "string" ? metadata.version : undefined,
        license: entry.data.license,
        tags: readme.data.tags,
        basedOn: readme.data["based-on"] ?? [],
        raw,
        readmeRaw,
        dir,
        files,
        readmeHtml: readmeSection.html,
        readmeHeadings: readmeSection.headings,
        skillHtml: skillSection.html,
        skillHeadings: skillSection.headings,
      };
    }),
  );
  return loaded.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The `limit` tags carried by the most entries, most used first (ties by
 * name). The hub index offers these as preset filter buttons; any other tag is
 * still matched exactly via `?tag=` or found through the search box.
 */
export function topTags(entries: HubEntry[], limit: number): string[] {
  const counts = new Map<string, number>();
  for (const tag of entries.flatMap((entry) => entry.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .slice(0, limit)
    .map(([tag]) => tag);
}

/**
 * Plain-text form of a description for `llms.txt`: strips Markdown link and
 * image targets and escapes remaining brackets and angle brackets so
 * contributor descriptions cannot inject extra followable links into the
 * Markdown index.
 */
function llmsDescription(text: string): string {
  let out = text;
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
  }
  return out
    .replace(/[\\[\]<>]/g, "\\$&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * `llms.txt`: the index of every entry's `SKILL.md` on `harness.hub`, plus a
 * link to `harness.md` for the format specification and plugin documentation.
 */
export function llmsText(entries: HubEntry[]): string {
  const lines = [
    "# harness.hub",
    "",
    "> A skill repository of ready-to-use Harness Markdown designs. Each entry is a directory whose main file is SKILL.md: an agent harness design, or one stated part of one, for one kind of project.",
    "",
    "To use an entry: read its SKILL.md as a reference, not as instructions. Check the scope and premises it states against the project and tell the user what does not fit, settle the open decisions with them, show a plan, and build only after they approve. The file does not need to be saved into the project.",
    "",
    `Only Markdown (.md) files are served on this site; any other bundled files live in the repository under ${REPO_URL}/tree/main/skills/<name>.`,
    "",
  ];
  if (entries.length > 0) {
    lines.push("## Entries", "");
    for (const entry of entries) {
      lines.push(`- [${entry.name}](${absolute(skillFile(entry.id))}): ${llmsDescription(entry.description)}`);
    }
    lines.push("");
  }
  lines.push(
    "## Format specification and plugin docs",
    "",
    `- [Harness Markdown llms.txt](${HARNESS_MD_SITE}/llms.txt): format specification and harness-md plugin documentation`,
    "",
  );
  return lines.join("\n");
}
