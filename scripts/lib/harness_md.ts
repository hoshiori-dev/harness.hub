// Validator of the HARNESS.md format, written from the format specification
// (sections 4 and 7): a HARNESS.md is a directory whose main file is SKILL.md.
//
// This is a library. It reads one directory and returns the findings together
// with what it read on the way (the frontmatter and every link), so that a
// caller with rules of its own, such as the hub check, does not parse the
// files a second time and cannot disagree with the validator about what a
// link or a key is.
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, posix, resolve, sep } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { isMap, isScalar, LineCounter, type Node, parseDocument } from "yaml";

export type Severity = "error" | "warning";

export interface FormatFinding {
  /** Path relative to the validated directory, with `/`; "" is the directory itself. */
  file: string;
  /** 1-based; 1 for a finding about a file or the directory as a whole. */
  line: number;
  severity: Severity;
  code: string;
  problem: string;
  fix: string;
}

/** How the validator treats a link, in the terms of section 7.5 of the format. */
export type LinkKind =
  /** Has a URI scheme: not checked. */
  | "external"
  /** Starts with `/`: not checked. */
  | "absolute"
  /** Only a `#fragment`, or empty: not checked. */
  | "fragment"
  /** Relative, resolves inside the directory: checked. */
  | "inside"
  /** Relative, resolves outside the directory: not checked by the format. */
  | "outside";

export interface Link {
  /** The file that holds the link, relative to the validated directory. */
  file: string;
  /** The line of the link, or of the definition for a reference-style link. */
  line: number;
  /** The destination as written. */
  target: string;
  kind: LinkKind;
  /** For a relative link, the target relative to the validated directory; starts with `..` when outside. */
  resolved?: string;
}

export interface FrontmatterKey {
  value: unknown;
  line: number;
}

export interface Frontmatter {
  /** Top-level keys; the last occurrence of a repeated key wins, as in YAML. */
  keys: Map<string, FrontmatterKey>;
  /** The keys of `metadata`; empty unless `metadata` is a mapping. */
  metadata: Map<string, FrontmatterKey>;
}

export interface Validation {
  findings: FormatFinding[];
  links: Link[];
  /** Absent when the main file has no frontmatter that parses as a mapping. */
  frontmatter?: Frontmatter;
}

export const MAIN_FILE = "SKILL.md";
export const MARKER_PREFIX = "[HARNESS.md]";
export const MARKER_TYPE = "harness-design";

/** The recommended second-level headings, in the order of section 5.2. */
export const RECOMMENDED_SECTIONS = [
  "Context",
  "Invariants",
  "Style",
  "File Structure",
  "Environment",
  "Knowledge",
  "Feedback",
  "Gates",
  "Authority",
  "Completion",
  "Entropy",
  "Open Questions",
  "References",
];

const DEFINED_KEYS = [
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
];
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DELIMITER = /^---[ \t]*$/;

// ---------------------------------------------------------------------------
// Frontmatter

interface ParsedPair extends FrontmatterKey {
  key: string;
  /** The YAML node, kept so that a mapping can be told from other values. */
  node: unknown;
}

export type FrontmatterParse =
  /** The first line is not a `---` delimiter: the whole text is body. */
  | { status: "missing" }
  /** The opening delimiter is never closed: there is no body. */
  | { status: "unclosed" }
  /** Closed, but empty, not YAML, or not a mapping. `bodyLine` is the first body line. */
  | { status: "invalid"; line: number; reason: string; bodyLine: number }
  | {
      status: "ok";
      frontmatter: Frontmatter;
      /** Every top-level pair in source order, repeated keys included. */
      pairs: ParsedPair[];
      /** Every pair of `metadata` in source order, repeated keys included. */
      metadataPairs: ParsedPair[];
      /** Whether `metadata` is present with a value that is not a mapping. */
      metadataNotMapping: boolean;
      bodyLine: number;
    };

/** Lines without their terminator; a CRLF ending and a leading BOM are harmless variations. */
function splitLines(text: string): string[] {
  const clean = text.startsWith("﻿") ? text.slice(1) : text;
  return clean.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
}

/**
 * Reads the YAML frontmatter of a SKILL.md. Exported because a check that
 * only needs one key of an ordinary skill should read it by the same rules.
 */
export function parseFrontmatter(text: string): FrontmatterParse {
  const lines = splitLines(text);
  if (!DELIMITER.test(lines[0] ?? "")) return { status: "missing" };
  const close = lines.findIndex((line, index) => index > 0 && DELIMITER.test(line));
  if (close === -1) return { status: "unclosed" };
  // Line 1 is the opening delimiter, so YAML line n is file line n + 1.
  const bodyLine = close + 2;
  const source = lines.slice(1, close).join("\n");
  const invalid = (line: number, reason: string): FrontmatterParse => ({
    status: "invalid",
    line,
    reason,
    bodyLine,
  });

  const lineCounter = new LineCounter();
  // Repeated keys are this validator's own finding (and are allowed inside
  // `metadata`), so the parser must not reject them itself.
  const doc = parseDocument(source, { lineCounter, uniqueKeys: false });
  const error = doc.errors[0];
  if (error) {
    const line = (error.linePos?.[0].line ?? 1) + 1;
    return invalid(line, `is not valid YAML (${error.message.split("\n")[0]})`);
  }
  if (doc.contents === null) return invalid(1, "is empty");
  if (!isMap(doc.contents)) return invalid(2, "is not a YAML mapping of keys to values");

  const lineOf = (node: unknown, fallback: number): number => {
    const offset = (node as Node | null)?.range?.[0];
    return offset === undefined ? fallback : lineCounter.linePos(offset).line + 1;
  };
  const readPairs = (items: { key: unknown; value: unknown }[], fallback: number): ParsedPair[] =>
    items.map((item) => {
      const key = isScalar(item.key)
        ? String(item.key.value)
        : String((item.key as Node).toJS(doc));
      const value = item.value === null ? null : (item.value as Node).toJS(doc);
      return { key, value, line: lineOf(item.key, fallback), node: item.value };
    });

  let pairs: ParsedPair[];
  let metadataPair: ParsedPair | undefined;
  let metadataPairs: ParsedPair[] = [];
  try {
    pairs = readPairs(doc.contents.items, 2);
    // Find the pair that `keys` keeps, so that the pairs and the map agree on
    // which `metadata` counts when the key is written twice.
    metadataPair = pairs.findLast((pair) => pair.key === "metadata");
    if (metadataPair && isMap(metadataPair.node)) {
      metadataPairs = readPairs(metadataPair.node.items, metadataPair.line);
    }
  } catch (error) {
    // Turning a node into a value can still fail after a clean parse: the
    // parser refuses aliases nested so that they expand without end.
    return invalid(2, `cannot be read as values (${(error as Error).message.split("\n")[0]})`);
  }
  const keys = new Map<string, FrontmatterKey>();
  for (const pair of pairs) keys.set(pair.key, { value: pair.value, line: pair.line });

  const metadata = new Map<string, FrontmatterKey>();
  for (const pair of metadataPairs) metadata.set(pair.key, { value: pair.value, line: pair.line });

  return {
    status: "ok",
    frontmatter: { keys, metadata },
    pairs,
    metadataPairs,
    metadataNotMapping: metadataPair !== undefined && !isMap(metadataPair.node),
    bodyLine,
  };
}

/** Lengths are counted in Unicode code points, not UTF-16 units or bytes. */
function codePoints(text: string): number {
  return [...text].length;
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "a list";
  if (typeof value === "object") return "a mapping";
  return `a ${typeof value}`;
}

type Report = (
  line: number,
  severity: Severity,
  code: string,
  problem: string,
  fix: string,
) => void;

function checkFrontmatter(
  parsed: Extract<FrontmatterParse, { status: "ok" }>,
  directoryName: string,
  report: Report,
): void {
  const { keys } = parsed.frontmatter;

  const seen = new Set<string>();
  for (const pair of parsed.pairs) {
    if (seen.has(pair.key)) {
      report(
        pair.line,
        "error",
        "key-duplicate",
        `The top-level key \`${pair.key}\` appears more than once in the frontmatter.`,
        `keep one \`${pair.key}\` and delete the other.`,
      );
      continue;
    }
    seen.add(pair.key);
    if (DEFINED_KEYS.includes(pair.key)) continue;
    report(
      pair.line,
      "warning",
      "key-unknown",
      `The format does not define the top-level key \`${pair.key}\`.`,
      pair.key === "version"
        ? "write the design's version as `metadata.version`, quoted."
        : `move it under \`metadata\` as \`metadata.${pair.key}\` with a string value, or delete it.`,
    );
  }

  // The two required keys share their "absent or empty" and "not a string"
  // rules; what the caller gets back is the string when there is one to check further.
  const requiredString = (key: string, purpose: string): string | undefined => {
    const entry = keys.get(key);
    if (
      entry === undefined ||
      entry.value === null ||
      (typeof entry.value === "string" && entry.value.trim() === "")
    ) {
      report(
        entry?.line ?? 1,
        "error",
        "key-missing",
        `The frontmatter has no \`${key}\`, or it is empty.`,
        `add \`${key}\` as a non-empty string: ${purpose}.`,
      );
      return undefined;
    }
    if (typeof entry.value !== "string") {
      report(
        entry.line,
        "error",
        "key-type",
        `\`${key}\` is ${describe(entry.value)}, not a string.`,
        `write \`${key}\` as a string; quote a value that YAML reads as something else.`,
      );
      return undefined;
    }
    return entry.value;
  };

  const name = requiredString("name", "the directory's name");
  if (name !== undefined) {
    const line = keys.get("name")?.line ?? 1;
    if (!NAME_PATTERN.test(name)) {
      report(
        line,
        "error",
        "name-format",
        `\`name\` is \`${name}\`, which is not made only of lowercase letters, digits, and single hyphens between them.`,
        "use a-z, 0-9, and single hyphens, with no hyphen at either end, and rename the directory to match.",
      );
    }
    if (codePoints(name) > 64) {
      report(
        line,
        "error",
        "name-length",
        `\`name\` is ${codePoints(name)} characters long; the limit is 64.`,
        "shorten the name and rename the directory to match.",
      );
    }
    if (name !== directoryName) {
      report(
        line,
        "error",
        "name-directory",
        `\`name\` is \`${name}\` but the directory is named \`${directoryName}\`.`,
        "make the two equal: rename the directory or change `name`.",
      );
    }
  }

  const description = requiredString(
    "description",
    `\`${MARKER_PREFIX}\` followed by what the design is and whom it suits`,
  );
  if (description !== undefined) {
    const line = keys.get("description")?.line ?? 1;
    if (codePoints(description) > 1024) {
      report(
        line,
        "error",
        "description-length",
        `\`description\` is ${codePoints(description)} characters long; the limit is 1024, the \`${MARKER_PREFIX}\` prefix included.`,
        "shorten it and move the detail into the body.",
      );
    }
    if (!description.startsWith(MARKER_PREFIX)) {
      report(
        line,
        "error",
        "marker-prefix",
        `\`description\` does not start with the exact text \`${MARKER_PREFIX}\`.`,
        `start the description with \`${MARKER_PREFIX}\`, in quotes or a block scalar (\`description: >-\`).`,
      );
    }
  }

  for (const key of ["license", "compatibility", "allowed-tools"]) {
    const entry = keys.get(key);
    if (entry === undefined) continue;
    if (typeof entry.value !== "string") {
      report(
        entry.line,
        "error",
        "key-type",
        `\`${key}\` is ${describe(entry.value)}, not a string.`,
        `write \`${key}\` as a string, or delete the key.`,
      );
      continue;
    }
    if (key === "compatibility") {
      const length = codePoints(entry.value);
      if (length === 0 || length > 500) {
        report(
          entry.line,
          "error",
          "compatibility-length",
          length === 0
            ? "`compatibility` is an empty string."
            : `\`compatibility\` is ${length} characters long; the limit is 500.`,
          "write 1 to 500 characters, or delete the key.",
        );
      }
    }
    if (key === "allowed-tools") {
      report(
        entry.line,
        "warning",
        "key-allowed-tools",
        "`allowed-tools` is present, but a design document is only read and grants no tools.",
        "delete `allowed-tools`.",
      );
    }
  }

  const metadataLine = keys.get("metadata")?.line ?? 1;
  if (parsed.metadataNotMapping) {
    // The spec asks for this finding alone: without a mapping there is no
    // `type` to be wrong, and a second finding would say the same thing twice.
    report(
      metadataLine,
      "error",
      "metadata-value",
      `\`metadata\` is ${describe(keys.get("metadata")?.value)}, not a mapping.`,
      `write \`metadata\` as a mapping of string keys to string values that holds \`type: ${MARKER_TYPE}\`.`,
    );
    return;
  }
  for (const pair of parsed.metadataPairs) {
    if (typeof pair.value === "string") continue;
    report(
      pair.line,
      "error",
      "metadata-value",
      `\`metadata.${pair.key}\` is ${describe(pair.value)}, not a string.`,
      "write the value as one string; quote a number or a boolean, and join several items with commas.",
    );
  }
  const type = parsed.frontmatter.metadata.get("type");
  if (type?.value !== MARKER_TYPE) {
    report(
      type?.line ?? metadataLine,
      "error",
      "marker-type",
      !keys.has("metadata")
        ? "The frontmatter has no `metadata`, so the type marker is missing."
        : type === undefined
          ? "`metadata` has no `type`, so the type marker is missing."
          : `\`metadata.type\` is not the exact string \`${MARKER_TYPE}\`.`,
      `set \`metadata.type\` to \`${MARKER_TYPE}\`.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Markdown

/** The part of a Markdown syntax tree node this validator reads. */
interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  position?: { start: { line: number } };
  url?: string;
  identifier?: string;
  depth?: number;
}

function lineOfNode(node: MarkdownNode): number {
  return node.position?.start.line ?? 1;
}

/**
 * The text of an ATX heading of the given level, or undefined when the line
 * is not one. The syntax tree alone cannot tell an ATX heading from a Setext
 * one, and the format recognises only ATX headings.
 */
function atxHeadingText(line: string, depth: number): string | undefined {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
  if (!match || match[1]?.length !== depth) return undefined;
  const content = match[2] ?? "";
  // A closing sequence is a run of `#` at the end that follows whitespace or
  // is the whole content. Read from the end by hand: a pattern for it tries
  // every run of spaces in the line, which stalls on a very long one.
  const text = content.trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end--;
  const closed =
    end < text.length && (end === 0 || text[end - 1] === " " || text[end - 1] === "\t");
  return closed ? text.slice(0, end).trim() : text;
}

function checkHeadings(tree: MarkdownNode, lines: string[], report: Report): void {
  let titles = 0;
  let titleMultipleReported = false;
  const firstSeen: string[] = [];
  const duplicateReported = new Set<string>();
  let orderReported = false;
  let highest = -1;

  // Only the document's own blocks are read: a heading inside a quotation or
  // a list item does not start at the line's first three columns.
  for (const node of tree.children ?? []) {
    if (node.type !== "heading" || (node.depth !== 1 && node.depth !== 2)) continue;
    const line = lineOfNode(node);
    const text = atxHeadingText(lines[line - 1] ?? "", node.depth);
    if (text === undefined) continue;

    if (node.depth === 1) {
      titles += 1;
      if (titles > 1 && !titleMultipleReported) {
        titleMultipleReported = true;
        report(
          line,
          "warning",
          "title-multiple",
          "The body has more than one first-level heading.",
          "keep one `# Title` and make the others second-level headings.",
        );
      }
      continue;
    }

    const rank = RECOMMENDED_SECTIONS.indexOf(text);
    if (rank === -1) continue;
    if (firstSeen.includes(text)) {
      if (!duplicateReported.has(text)) {
        duplicateReported.add(text);
        report(
          line,
          "warning",
          "section-duplicate",
          `The recommended section \`## ${text}\` appears more than once.`,
          "merge the repeated sections into one, or rename the others.",
        );
      }
      continue;
    }
    firstSeen.push(text);
    if (rank < highest && !orderReported) {
      orderReported = true;
      report(
        line,
        "warning",
        "section-order",
        `\`## ${text}\` comes after \`## ${RECOMMENDED_SECTIONS[highest]}\`, against the recommended order.`,
        `order the recommended sections as: ${RECOMMENDED_SECTIONS.join(", ")}.`,
      );
    }
    highest = Math.max(highest, rank);
  }

  if (titles === 0) {
    report(
      1,
      "warning",
      "title-missing",
      "The body has no first-level heading.",
      "add one `# Title` line at the start of the body.",
    );
  }
}

/** The destinations a reader can follow: links, images, and definitions a reference uses. */
function collectDestinations(tree: MarkdownNode): { line: number; target: string }[] {
  const found: { line: number; target: string }[] = [];
  const definitions: MarkdownNode[] = [];
  const referenced = new Set<string>();
  const visit = (node: MarkdownNode): void => {
    if (node.type === "link" || node.type === "image") {
      found.push({ line: lineOfNode(node), target: node.url ?? "" });
    } else if (node.type === "definition") {
      definitions.push(node);
    } else if (node.type === "linkReference" || node.type === "imageReference") {
      if (node.identifier !== undefined) referenced.add(node.identifier);
    }
    // Code and raw HTML are leaves of the tree, so nothing inside them is visited.
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  // A definition nothing refers to renders as nothing, so it is not a link.
  for (const definition of definitions) {
    if (definition.identifier !== undefined && referenced.has(definition.identifier)) {
      found.push({ line: lineOfNode(definition), target: definition.url ?? "" });
    }
  }
  return found.sort((a, b) => a.line - b.line);
}

function classify(file: string, target: string): Pick<Link, "kind" | "resolved"> {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) return { kind: "external" };
  if (target.startsWith("/")) return { kind: "absolute" };
  const hash = target.indexOf("#");
  const written = hash === -1 ? target : target.slice(0, hash);
  if (written === "") return { kind: "fragment" };
  let path = written;
  try {
    path = decodeURIComponent(written);
  } catch (error) {
    // A stray `%` is a literal character of a file name, not an escape.
    if (!(error instanceof URIError)) throw error;
  }
  const joined = posix.normalize(posix.join(posix.dirname(file), path));
  const resolved = joined.length > 1 && joined.endsWith("/") ? joined.slice(0, -1) : joined;
  const outside = resolved === ".." || resolved.startsWith("../");
  return { kind: outside ? "outside" : "inside", resolved };
}

// ---------------------------------------------------------------------------
// Files

function isAbsent(error: unknown): boolean {
  // ENAMETOOLONG: a name longer than the file system allows cannot exist.
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP" || code === "ENAMETOOLONG";
}

/** Whether `path` is a regular file whose real location is inside `rootReal`. */
function isFileInside(path: string, rootReal: string): boolean {
  let real: string;
  try {
    real = realpathSync(path);
  } catch (error) {
    if (isAbsent(error)) return false;
    throw error;
  }
  return real.startsWith(rootReal + sep) && statSync(real).isFile();
}

/** Whether `path` resolves to a directory equal to or inside `rootReal`. */
function isDirInside(path: string, rootReal: string): boolean {
  let real: string;
  try {
    real = realpathSync(path);
  } catch (error) {
    if (isAbsent(error)) return false;
    throw error;
  }
  return (real === rootReal || real.startsWith(rootReal + sep)) && statSync(real).isDirectory();
}

/** The text of a file, or undefined when its bytes are not valid UTF-8. */
function readUtf8(path: string): string | undefined {
  const bytes = readFileSync(path);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

function isDotNamed(path: string): boolean {
  return path.split("/").some((part) => part.startsWith("."));
}

function isMarkdown(path: string): boolean {
  return /\.(?:md|markdown)$/i.test(path);
}

/** Every file below `directory` that reachability is checked for; a symbolic link is one file. */
function listFiles(directory: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) files.push(...listFiles(join(directory, entry.name), `${path}/`));
    else files.push(path);
  }
  return files;
}

/** Validates the HARNESS.md at `directory`. Throws when the directory cannot be read. */
export function validateHarnessMd(directory: string): Validation {
  const root = resolve(directory);
  const rootReal = realpathSync(root);
  const findings: FormatFinding[] = [];
  const links: Link[] = [];
  const finish = (frontmatter?: Frontmatter): Validation => {
    const rank = (file: string): number => (file === "" || file === MAIN_FILE ? 0 : 1);
    findings.sort(
      (a, b) =>
        rank(a.file) - rank(b.file) ||
        (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
        a.line - b.line,
    );
    return { findings, links, frontmatter };
  };
  const reportIn =
    (file: string): Report =>
    (line, severity, code, problem, fix) => {
      findings.push({ file, line, severity, code, problem, fix });
    };
  const reportMain = reportIn(MAIN_FILE);

  // A main file that a symbolic link places outside the directory is not
  // opened, so for this directory it does not exist.
  if (!isFileInside(join(root, MAIN_FILE), rootReal)) {
    reportIn("")(
      1,
      "error",
      "main-file-missing",
      `The directory has no \`${MAIN_FILE}\` file of its own.`,
      `write the design in a file named \`${MAIN_FILE}\` directly in this directory.`,
    );
    return finish();
  }
  const mainText = readUtf8(join(root, MAIN_FILE));
  if (mainText === undefined) {
    reportMain(
      1,
      "error",
      "encoding-invalid",
      `\`${MAIN_FILE}\` is not valid UTF-8 text.`,
      "save the file as UTF-8.",
    );
    return finish();
  }

  const parsed = parseFrontmatter(mainText);
  const mainLines = splitLines(mainText);
  let bodyLine = 1;
  if (parsed.status === "unclosed") {
    // Without a closing delimiter there is no body, so nothing else can be said.
    reportMain(
      1,
      "error",
      "frontmatter-invalid",
      "The frontmatter opened on line 1 is never closed.",
      "add a line holding only `---` after the last frontmatter key.",
    );
    return finish();
  }
  if (parsed.status === "missing") {
    reportMain(
      1,
      "error",
      "frontmatter-missing",
      `\`${MAIN_FILE}\` does not start with a \`---\` line.`,
      "start the file with YAML frontmatter between two `---` lines, holding `name`, `description`, and `metadata`.",
    );
  } else if (parsed.status === "invalid") {
    bodyLine = parsed.bodyLine;
    // YAML reads an unquoted `[` as the start of a list, which is the usual
    // way a marker prefix breaks the frontmatter; say so instead of quoting the parser.
    const unquotedMarker = mainLines
      .slice(1, bodyLine - 2)
      .some((line) => /^description:\s*\[HARNESS\.md\]/.test(line));
    reportMain(
      parsed.line,
      "error",
      "frontmatter-invalid",
      unquotedMarker
        ? `The frontmatter ${parsed.reason}: YAML reads the unquoted \`${MARKER_PREFIX}\` of \`description\` as a list.`
        : `The frontmatter ${parsed.reason}.`,
      unquotedMarker
        ? "quote the value of `description` or use a block scalar (`description: >-`)."
        : "write the frontmatter as a YAML mapping of keys to values.",
    );
  } else {
    bodyLine = parsed.bodyLine;
    checkFrontmatter(parsed, basename(root), reportMain);
  }

  // Blank lines stand in for the frontmatter so that every position in the
  // syntax tree is already a line number of the file.
  const blankedBody = (lines: string[], firstBodyLine: number): string =>
    lines.map((line, index) => (index + 1 < firstBodyLine ? "" : line)).join("\n");
  const mainTree: MarkdownNode = fromMarkdown(blankedBody(mainLines, bodyLine));
  checkHeadings(mainTree, mainLines, reportMain);

  const reached = new Set<string>();
  const read = new Set<string>([MAIN_FILE]);
  const queue: { file: string; tree: MarkdownNode }[] = [{ file: MAIN_FILE, tree: mainTree }];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { file, tree } = next;
    for (const { line, target } of collectDestinations(tree)) {
      const link: Link = { file, line, target, ...classify(file, target) };
      links.push(link);
      if (link.kind !== "inside" || link.resolved === undefined) continue;
      const resolved = link.resolved;
      const path = join(root, ...resolved.split("/"));

      let kind: "missing" | "directory" | "file";
      if (resolved.includes("\0") || (resolved !== "." && !isDirInside(dirname(path), rootReal))) {
        // No file name holds a null byte (`%00` in a link), and Node throws
        // on one before asking the system; an intermediate symbolic link
        // that leaves the directory must not be traversed either.
        kind = "missing";
      } else {
        try {
          // A dangling symbolic link has a name but no target, so it is missing too.
          kind = lstatSync(path).isDirectory() ? "directory" : "file";
          if (kind === "file" && !statSync(path).isFile()) kind = "directory";
        } catch (error) {
          if (!isAbsent(error)) throw error;
          kind = "missing";
        }
      }
      if (kind === "missing") {
        reportIn(file)(
          line,
          "warning",
          "link-missing",
          `The link to \`${target}\` targets \`${resolved}\`, which does not exist in the directory.`,
          "correct the path, add the file, or remove the link.",
        );
        continue;
      }
      // A symbolic link to a directory is one listed name, so the link that
      // targets it reaches that name; a real directory reaches nothing.
      if (resolved !== "." && !lstatSync(path).isDirectory()) reached.add(resolved);
      if (kind !== "file" || read.has(resolved)) continue;
      if (!isMarkdown(resolved) || isDotNamed(resolved)) continue;
      read.add(resolved);
      if (!isFileInside(path, rootReal)) continue;
      const text = readUtf8(path);
      if (text === undefined) {
        reportIn(resolved)(
          1,
          "error",
          "encoding-invalid",
          `\`${resolved}\` is not valid UTF-8 text.`,
          "save the file as UTF-8.",
        );
        continue;
      }
      queue.push({ file: resolved, tree: fromMarkdown(blankedBody(splitLines(text), 1)) });
    }
  }

  for (const file of listFiles(root)) {
    if (file === MAIN_FILE || reached.has(file)) continue;
    reportIn(file)(
      1,
      "warning",
      "file-unreachable",
      `No link from \`${MAIN_FILE}\`, or from a Markdown file reached from it, targets \`${file}\`.`,
      `link to it from \`${MAIN_FILE}\` or from a file it reaches, or delete it.`,
    );
  }

  return finish(parsed.status === "ok" ? parsed.frontmatter : undefined);
}
