// `just hub-check`: every entry under skills/ against the HARNESS.md format
// and the hub's own entry rules, and no other SKILL.md visible to installers.
//
// Usage: node scripts/check_hub.ts [<repo root>]
//
// An entry has to be clean, so a warning of the format validator fails the
// check exactly as an error does: the website and a reader's agent take an
// entry as it is, with nobody there to judge whether a warning was intended.
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { exists, Findings, fail, failUnexpected, gitFiles } from "./lib/findings.ts";
import {
  type Frontmatter,
  MAIN_FILE,
  parseFrontmatter,
  validateHarnessMd,
} from "./lib/harness_md.ts";

const ENTRIES = "skills";
const README_FILE = "README.md";
const USAGE = "usage: node scripts/check_hub.ts [<repo root>]";

/** The keys the hub lets SKILL.md keep under `metadata`: only the format's own. */
const SKILL_METADATA_KEYS = ["type", "version"];
/** The keys allowed in an entry's `README.md` frontmatter. */
const README_KEYS = ["tags", "based-on"];
const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HARNESS_WORD_RE = /\bharness\b/i;

/**
 * An http(s) URL with a host and no credentials. The parser alone is too
 * kind: it reads `https:example.com` as a URL with a host, and a URL with
 * `user:password@` in it would publish that pair on the entry's page.
 */
function isHttpUrl(text: string): boolean {
  if (/\s/.test(text) || !/^https?:\/\//i.test(text) || !URL.canParse(text)) return false;
  const { hostname, username, password } = new URL(text);
  return hostname !== "" && username === "" && password === "";
}

function splitLines(text: string): string[] {
  const clean = text.startsWith("\uFEFF") ? text.slice(1) : text;
  return clean.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
}

function readUtf8(path: string): string | undefined {
  const bytes = readFileSync(path);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

function isAbsent(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP" || code === "ENAMETOOLONG";
}

function isInsideDir(path: string, parentReal: string): boolean {
  let real: string;
  try {
    real = realpathSync(path);
  } catch (error) {
    if (isAbsent(error)) return false;
    throw error;
  }
  return real === parentReal || real.startsWith(parentReal + sep);
}

interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  position?: { start: { line: number } };
  url?: string;
  identifier?: string;
  depth?: number;
}

function atxTitleText(line: string): string | undefined {
  const match = /^ {0,3}#(?:[ \t]+(.*))?$/.exec(line);
  if (!match) return undefined;
  const text = (match[1] ?? "").trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end--;
  const closed =
    end < text.length && (end === 0 || text[end - 1] === " " || text[end - 1] === "\t");
  return closed ? text.slice(0, end).trim() : text;
}

function collectAtxTitles(tree: MarkdownNode, lines: string[]): { line: number; text: string }[] {
  const titles: { line: number; text: string }[] = [];
  for (const node of tree.children ?? []) {
    if (node.type !== "heading" || node.depth !== 1) continue;
    const line = node.position?.start.line ?? 1;
    const text = atxTitleText(lines[line - 1] ?? "");
    if (text !== undefined) titles.push({ line, text });
  }
  return titles;
}

function checkTitlesNoHarness(
  file: string,
  titles: { line: number; text: string }[],
  findings: Findings,
): void {
  for (const title of titles) {
    if (!HARNESS_WORD_RE.test(title.text)) continue;
    findings.add({
      file,
      line: title.line,
      rule: "hub/title-harness",
      problem:
        "The first-level heading includes the word `Harness`, which repeats what every hub entry already is.",
      fix: "remove `Harness` from the first-level heading.",
    });
  }
}

function collectDestinations(tree: MarkdownNode): { line: number; target: string }[] {
  const found: { line: number; target: string }[] = [];
  const definitions: MarkdownNode[] = [];
  const referenced = new Set<string>();
  const visit = (node: MarkdownNode): void => {
    if (node.type === "link" || node.type === "image") {
      found.push({ line: node.position?.start.line ?? 1, target: node.url ?? "" });
    } else if (node.type === "definition") {
      definitions.push(node);
    } else if (node.type === "linkReference" || node.type === "imageReference") {
      if (node.identifier !== undefined) referenced.add(node.identifier);
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  for (const definition of definitions) {
    if (definition.identifier !== undefined && referenced.has(definition.identifier)) {
      found.push({ line: definition.position?.start.line ?? 1, target: definition.url ?? "" });
    }
  }
  return found.sort((a, b) => a.line - b.line);
}

/** The hub's rules on what SKILL.md frontmatter states, beyond the format's. */
function checkSkillMetadata(file: string, frontmatter: Frontmatter, findings: Findings): void {
  const license = frontmatter.keys.get("license");
  // A licence of another type is already the format validator's finding.
  if (license === undefined || (typeof license.value === "string" && license.value.trim() === "")) {
    findings.add({
      file,
      line: license?.line ?? 1,
      rule: "hub/license",
      problem:
        "The entry does not state `license`, so nobody knows on what terms it may be reused.",
      fix: "add a top-level `license` to the frontmatter, for example `license: Apache-2.0`.",
    });
  }

  for (const [key, entry] of frontmatter.metadata) {
    if (SKILL_METADATA_KEYS.includes(key)) continue;
    const movedToReadme = key === "tags" || key === "based-on";
    findings.add({
      file,
      line: entry.line,
      rule: "hub/metadata-key",
      problem: movedToReadme
        ? `\`metadata.${key}\` belongs in \`${README_FILE}\` frontmatter rather than \`${MAIN_FILE}\`.`
        : `\`metadata.${key}\` is not a key the hub defines in \`${MAIN_FILE}\`; it allows only ${SKILL_METADATA_KEYS.map((name) => `\`${name}\``).join(", ")}.`,
      fix: movedToReadme
        ? `move \`${key}\` to \`${README_FILE}\` frontmatter as a YAML list and delete \`metadata.${key}\` from \`${MAIN_FILE}\`.`
        : `delete \`metadata.${key}\`, or say what it records in the body.`,
    });
  }
}

function checkStringList(
  file: string,
  key: "tags" | "based-on",
  entry: { value: unknown; line: number },
  findings: Findings,
): string[] | undefined {
  if (!Array.isArray(entry.value)) {
    const rule = key === "tags" ? "hub/tags" : "hub/based-on";
    findings.add({
      file,
      line: entry.line,
      rule,
      problem: `\`${key}\` in \`${README_FILE}\` must be a YAML list of strings.`,
      fix:
        key === "tags"
          ? "write `tags` as a YAML list of lowercase hyphenated tags, for example `tags: [open-source, library]`."
          : "write `based-on` as a YAML list of `https://` URLs, or remove the key when the entry has no source.",
    });
    return undefined;
  }
  if (entry.value.length === 0) {
    const rule = key === "tags" ? "hub/tags" : "hub/based-on";
    findings.add({
      file,
      line: entry.line,
      rule,
      problem: `\`${key}\` in \`${README_FILE}\` is an empty list.`,
      fix:
        key === "tags"
          ? "add at least one lowercase hyphenated tag to `tags`."
          : "add at least one `https://` URL, or delete `based-on` when the entry has no source.",
    });
    return undefined;
  }
  const items: string[] = [];
  for (const item of entry.value) {
    if (typeof item !== "string" || item.trim() === "") {
      findings.add({
        file,
        line: entry.line,
        rule: key === "tags" ? "hub/tags" : "hub/based-on",
        problem: `An item of \`${key}\` in \`${README_FILE}\` is not a non-empty string.`,
        fix: `write every item of \`${key}\` as a non-empty string.`,
      });
      continue;
    }
    items.push(item);
  }
  return items;
}

function checkReadme(root: string, rootReal: string, entry: string, findings: Findings): void {
  const file = `${entry}/${README_FILE}`;
  const fullPath = join(root, entry, README_FILE);
  let stat: ReturnType<typeof lstatSync>;
  try {
    stat = lstatSync(fullPath);
  } catch (error) {
    if (isAbsent(error)) {
      findings.add({
        file: entry,
        line: 1,
        rule: "hub/readme-missing",
        problem: `The entry has no \`${README_FILE}\` file for human readers.`,
        fix: `add \`${README_FILE}\` beside \`${MAIN_FILE}\` with \`tags\` in its frontmatter and a short overview for people.`,
      });
      return;
    }
    throw error;
  }
  if (stat.isSymbolicLink()) return;
  if (!isInsideDir(fullPath, rootReal) || !statSync(fullPath).isFile()) {
    findings.add({
      file,
      line: 1,
      rule: "hub/readme-missing",
      problem: `\`${README_FILE}\` is not a regular file.`,
      fix: `replace it with a regular \`${README_FILE}\` file carrying \`tags\` in its frontmatter.`,
    });
    return;
  }

  let text: string | undefined;
  try {
    text = readUtf8(fullPath);
  } catch (error) {
    const problem = readFailure(root, error);
    if (problem !== undefined) {
      findings.add({ file, rule: "hub/unreadable", problem, fix: READ_FAILURE_FIX });
      return;
    }
    throw error;
  }
  if (text === undefined) {
    findings.add({
      file,
      line: 1,
      rule: "hub/readme-encoding",
      problem: `\`${README_FILE}\` is not valid UTF-8 text.`,
      fix: "save the file as UTF-8.",
    });
    return;
  }

  const parsed = parseFrontmatter(text);
  const lines = splitLines(text);
  let bodyLine = 1;
  if (parsed.status === "unclosed") {
    findings.add({
      file,
      line: 1,
      rule: "hub/readme-frontmatter",
      problem: "The frontmatter opened on line 1 is never closed.",
      fix: `add a line holding only \`---\` after the last frontmatter key of \`${README_FILE}\`.`,
    });
    return;
  }
  if (parsed.status === "missing" || parsed.status === "invalid") {
    const line = parsed.status === "invalid" ? parsed.line : 1;
    if (parsed.status === "invalid") bodyLine = parsed.bodyLine;
    findings.add({
      file,
      line,
      rule: "hub/readme-frontmatter",
      problem:
        parsed.status === "missing"
          ? `\`${README_FILE}\` has no YAML frontmatter.`
          : `The frontmatter ${parsed.reason}.`,
      fix: `start \`${README_FILE}\` with YAML frontmatter between two \`---\` lines carrying \`tags\` as a YAML list.`,
    });
  } else {
    bodyLine = parsed.bodyLine;
    const seenKeys = new Set<string>();
    for (const pair of parsed.pairs) {
      if (seenKeys.has(pair.key)) {
        findings.add({
          file,
          line: pair.line,
          rule: "hub/readme-key-duplicate",
          problem: `The top-level key \`${pair.key}\` appears more than once in \`${README_FILE}\` frontmatter.`,
          fix: `keep one \`${pair.key}\` and delete the other.`,
        });
        continue;
      }
      seenKeys.add(pair.key);
      if (!README_KEYS.includes(pair.key)) {
        findings.add({
          file,
          line: pair.line,
          rule: "hub/readme-key-unknown",
          problem: `\`${pair.key}\` is not a frontmatter key allowed in \`${README_FILE}\`; allowed keys are ${README_KEYS.map((k) => `\`${k}\``).join(", ")}.`,
          fix: `delete \`${pair.key}\` from \`${README_FILE}\` frontmatter.`,
        });
      }
    }

    const tagsEntry = parsed.frontmatter.keys.get("tags");
    if (tagsEntry === undefined) {
      findings.add({
        file,
        line: 1,
        rule: "hub/tags",
        problem: `\`${README_FILE}\` has no \`tags\`; the hub's search and filters are built from it.`,
        fix: `add \`tags\` to \`${README_FILE}\` frontmatter as a YAML list of lowercase hyphenated tags, for example \`tags: [open-source, library]\`.`,
      });
    } else {
      const tags = checkStringList(file, "tags", tagsEntry, findings);
      if (tags !== undefined) {
        const seen = new Set<string>();
        const repeated = new Set<string>();
        for (const tag of tags) {
          if (!TAG_PATTERN.test(tag)) {
            findings.add({
              file,
              line: tagsEntry.line,
              rule: "hub/tags",
              problem: `The tag \`${tag}\` in \`tags\` is not made of lowercase letters and digits joined by single hyphens.`,
              fix: "write each tag in lowercase with hyphens between words.",
            });
          } else if (seen.has(tag) && !repeated.has(tag)) {
            repeated.add(tag);
            findings.add({
              file,
              line: tagsEntry.line,
              rule: "hub/tags",
              problem: `The tag \`${tag}\` appears more than once in \`tags\`.`,
              fix: "keep it once.",
            });
          }
          seen.add(tag);
        }
      }
    }

    const basedOnEntry = parsed.frontmatter.keys.get("based-on");
    if (basedOnEntry !== undefined) {
      const sources = checkStringList(file, "based-on", basedOnEntry, findings);
      if (sources !== undefined) {
        const seen = new Set<string>();
        const repeated = new Set<string>();
        for (const item of sources) {
          if (!isHttpUrl(item)) {
            findings.add({
              file,
              line: basedOnEntry.line,
              rule: "hub/based-on",
              problem: `The item \`${item}\` of \`based-on\` is not an http(s) URL with a host and without a user name or password.`,
              fix: "give each source as a full `https://` URL without credentials, and name any other source in the body.",
            });
          } else if (seen.has(item) && !repeated.has(item)) {
            repeated.add(item);
            findings.add({
              file,
              line: basedOnEntry.line,
              rule: "hub/based-on",
              problem: `The URL \`${item}\` appears more than once in \`based-on\`.`,
              fix: "keep it once.",
            });
          }
          seen.add(item);
        }
      }
    }
  }

  const bodyLines = lines.slice(bodyLine - 1);
  if (bodyLines.join("\n").trim() === "") {
    findings.add({
      file,
      line: bodyLine,
      rule: "hub/readme-empty",
      problem: `\`${README_FILE}\` has no body content after its frontmatter.`,
      fix: `add a \`# Title\` heading and a concise human-readable overview of the entry.`,
    });
    return;
  }

  const blanked = lines.map((line, index) => (index + 1 < bodyLine ? "" : line)).join("\n");
  const tree = fromMarkdown(blanked) as unknown as MarkdownNode;
  const titles = collectAtxTitles(tree, lines);
  if (titles.length === 0) {
    findings.add({
      file,
      line: bodyLine,
      rule: "hub/readme-title-missing",
      problem: `\`${README_FILE}\` has no first-level heading.`,
      fix: `add one \`# Title\` line at the start of \`${README_FILE}\`'s body.`,
    });
  } else if (titles.length > 1) {
    findings.add({
      file,
      line: titles[1]?.line ?? bodyLine,
      rule: "hub/readme-title-multiple",
      problem: `\`${README_FILE}\` has more than one first-level heading.`,
      fix: "keep one `# Title` and make the others second-level headings.",
    });
  }
  checkTitlesNoHarness(file, titles, findings);

  const entryReal = realpathSync(join(root, entry));
  for (const { line, target } of collectDestinations(tree)) {
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target) || target.startsWith("/")) continue;
    const hash = target.indexOf("#");
    const written = hash === -1 ? target : target.slice(0, hash);
    if (written === "") continue;
    let decoded = written;
    try {
      decoded = decodeURIComponent(written);
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
    }
    const joined = posix.normalize(decoded);
    const resolved = joined.length > 1 && joined.endsWith("/") ? joined.slice(0, -1) : joined;
    if (resolved === ".." || resolved.startsWith("../")) {
      findings.add({
        file,
        line,
        rule: "hub/link-outside",
        problem: `The relative link to \`${target}\` leaves the entry's directory, so it breaks wherever the entry is read on its own.`,
        fix: "give the source as a full URL or name it in plain text, or copy what is needed into the entry.",
      });
      continue;
    }
    const targetPath = join(root, entry, ...resolved.split("/"));
    let targetExists = false;
    if (
      !resolved.includes("\0") &&
      (resolved === "." || isInsideDir(dirname(targetPath), entryReal))
    ) {
      try {
        const lstat = lstatSync(targetPath);
        targetExists = lstat.isDirectory() ? true : statSync(targetPath).isFile();
      } catch (error) {
        if (!isAbsent(error)) throw error;
      }
    }
    if (!targetExists) {
      findings.add({
        file,
        line,
        rule: "hub/readme-link-missing",
        problem: `The link to \`${target}\` targets \`${resolved}\`, which does not exist in the directory.`,
        fix: "correct the path, add the file, or remove the link.",
      });
    }
  }
}

/** Files an entry must not hold: a copy of the entry carries them, the site and the validator do not. */
function checkFiles(root: string, entry: string, findings: Findings): void {
  const walk = (directory: string): void => {
    const items = readdirSync(join(root, directory), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const item of items) {
      const path = `${directory}/${item.name}`;
      if (item.isSymbolicLink()) {
        findings.add({
          file: path,
          rule: "hub/symlink",
          problem:
            "An entry holds a symbolic link, which a copy of the entry carries along without its target.",
          fix: "replace the link with the file itself, or delete it.",
        });
      }
      if (item.name.startsWith(".")) {
        findings.add({
          file: path,
          rule: "hub/dot-name",
          problem:
            "An entry holds a name that starts with a dot; the format validator and the entry's page leave it out, while a copy of the entry carries it along.",
          fix: "delete it, or rename it without the dot and link to it from the entry.",
        });
        // The directory is the finding; listing what it holds would repeat it.
        continue;
      }
      // An installer offers every SKILL.md it finds as a skill of its own,
      // and on a file system that ignores case `skill.md` is one too.
      if (item.name.toLowerCase() === MAIN_FILE.toLowerCase() && path !== `${entry}/${MAIN_FILE}`) {
        findings.add({
          file: path,
          rule: "hub/nested-skill",
          problem: `An entry holds exactly one file named \`${MAIN_FILE}\` in any letter case, its main file \`${entry}/${MAIN_FILE}\`; this one would be installed as a second skill.`,
          fix: `rename it, for example to a descriptive name other than \`${MAIN_FILE}\`, and update the links to it.`,
        });
      }
      if (item.isDirectory()) walk(path);
    }
  };
  walk(entry);

  if (exists(join(root, entry, "index.html"))) {
    findings.add({
      file: `${entry}/index.html`,
      rule: "hub/index-html",
      problem:
        "An entry holds `index.html` directly in its directory, the address that belongs to the entry's own page on the site.",
      fix: "rename the file or move it into a subdirectory, and update the links to it.",
    });
  }
  if (exists(join(root, entry, "skill", "index.html"))) {
    findings.add({
      file: `${entry}/skill/index.html`,
      rule: "hub/index-html",
      problem:
        "An entry holds `skill/index.html`, the address that belongs to the entry's rendered `SKILL.md` page on the site.",
      fix: "rename the file or move it elsewhere, and update the links to it.",
    });
  }
}

function checkSkillTitle(root: string, rootReal: string, entry: string, findings: Findings): void {
  const mainPath = join(root, entry, MAIN_FILE);
  if (!exists(mainPath) || !isInsideDir(mainPath, rootReal)) return;
  try {
    if (lstatSync(mainPath).isSymbolicLink() || !statSync(mainPath).isFile()) return;
  } catch (error) {
    if (isAbsent(error)) return;
    throw error;
  }
  const text = readUtf8(mainPath);
  if (text === undefined) return;
  const parsed = parseFrontmatter(text);
  const lines = splitLines(text);
  const bodyLine =
    parsed.status === "ok" || parsed.status === "invalid"
      ? parsed.bodyLine
      : parsed.status === "unclosed"
        ? lines.length + 1
        : 1;
  const blanked = lines.map((line, index) => (index + 1 < bodyLine ? "" : line)).join("\n");
  const tree = fromMarkdown(blanked) as unknown as MarkdownNode;
  checkTitlesNoHarness(`${entry}/${MAIN_FILE}`, collectAtxTitles(tree, lines), findings);
}

function checkEntry(root: string, rootReal: string, entry: string, findings: Findings): void {
  const validation = validateHarnessMd(join(root, entry));
  for (const finding of validation.findings) {
    // README.md is required by the hub for human readers and need not be linked from SKILL.md.
    if (finding.file === README_FILE && finding.code === "file-unreachable") continue;
    findings.add({
      file: finding.file === "" ? entry : `${entry}/${finding.file}`,
      line: finding.line,
      rule: `format/${finding.code}`,
      problem: finding.problem,
      fix: finding.fix,
    });
  }
  if (validation.frontmatter !== undefined) {
    checkSkillMetadata(`${entry}/${MAIN_FILE}`, validation.frontmatter, findings);
  }
  checkSkillTitle(root, rootReal, entry, findings);
  // The format leaves these links unchecked because a document may sit
  // anywhere; an entry is read from its own address, where they lead nowhere.
  for (const link of validation.links) {
    if (link.kind !== "outside") continue;
    findings.add({
      file: `${entry}/${link.file}`,
      line: link.line,
      rule: "hub/link-outside",
      problem: `The relative link to \`${link.target}\` leaves the entry's directory, so it breaks wherever the entry is read on its own.`,
      fix: "give the source as a full URL or name it in plain text, or copy what is needed into the entry.",
    });
  }
  checkReadme(root, rootReal, entry, findings);
  checkFiles(root, entry, findings);
}

/** The entry directories under skills/, after reporting everything else found there. */
function listEntries(root: string, findings: Findings): string[] {
  const all = readdirSync(join(root, ENTRIES), { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  const entries = all.filter((item) => item.isDirectory() && !item.name.startsWith("."));
  for (const item of all) {
    if (entries.includes(item)) continue;
    const path = `${ENTRIES}/${item.name}`;
    if (item.name === ".gitkeep" && item.isFile()) {
      // The placeholder only exists so that git keeps an empty directory.
      if (entries.length === 0) continue;
      findings.add({
        file: path,
        rule: "hub/entries-only",
        problem: `\`${ENTRIES}/\` holds an entry, so the placeholder that kept the empty directory is no longer needed.`,
        fix: `delete \`${path}\`.`,
      });
      continue;
    }
    findings.add({
      file: path,
      rule: "hub/entries-only",
      problem: `\`${ENTRIES}/\` may hold only entry directories, and \`${item.name}\` is not one.`,
      fix: `move it out of \`${ENTRIES}/\` (the README files live at the repository root), or make it an entry directory \`${ENTRIES}/<name>/\` with a \`${MAIN_FILE}\`.`,
    });
  }
  return entries.map((item) => `${ENTRIES}/${item.name}`);
}

/**
 * Skill installers scan a repository for every SKILL.md, not only skills/,
 * so a project skill kept for this repository's own agents would be offered
 * to users beside the entries unless it carries the marker that hides it.
 */
function checkInternalSkills(root: string, findings: Findings): void {
  for (const file of gitFiles(root)) {
    if (file.startsWith(`${ENTRIES}/`)) continue;
    // In any letter case: on a file system that ignores case an installer
    // looking for SKILL.md opens `skill.md` as well.
    if (file.slice(file.lastIndexOf("/") + 1).toLowerCase() !== MAIN_FILE.toLowerCase()) continue;
    const path = join(root, file);
    // Git still lists a tracked file that was deleted and not yet staged.
    if (!exists(path)) continue;

    const because =
      "third-party skill installers scan this directory too, and only that marker hides a skill from them.";
    // Quoted: an Agent Skills metadata value is a string.
    const fix =
      'add `internal: "true"` under `metadata` in the file\'s frontmatter (`metadata:` on one line, `  internal: "true"` on the next).';
    if (lstatSync(path).isSymbolicLink()) {
      findings.add({
        file,
        rule: "hub/internal-skill",
        problem: `This \`${MAIN_FILE}\` outside \`${ENTRIES}/\` is a symbolic link, so its \`metadata.internal\` cannot be checked here; ${because}`,
        fix: `replace the link with a regular file and ${fix}`,
      });
      continue;
    }
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      const problem = readFailure(root, error);
      if (problem === undefined) throw error;
      findings.add({ file, rule: "hub/unreadable", problem, fix: READ_FAILURE_FIX });
      continue;
    }
    const parsed = parseFrontmatter(text);
    const internal =
      parsed.status === "ok" ? parsed.frontmatter.metadata.get("internal") : undefined;
    if (internal?.value === true || internal?.value === "true" || internal?.value === "1") continue;
    findings.add({
      file,
      line: internal?.line ?? 1,
      rule: "hub/internal-skill",
      problem: `This \`${MAIN_FILE}\` outside \`${ENTRIES}/\` does not carry \`metadata.internal\` set to true; ${because}`,
      fix,
    });
  }
}

const READ_FAILURE_FIX =
  "fix its permissions so that it can be read (`chmod u+r`, and `u+x` on a directory), or remove it, then run the check again.";

/** `text` with every path under the repository root written relative to it. */
function withoutRoot(root: string, text: string): string {
  return text.replaceAll(root + sep, "").replaceAll(root, ".");
}

/**
 * The words for a file or directory the system would not open (a permission
 * or I/O error), or undefined when `error` is something else. The path is
 * given relative to the repository root: the output of a check is pasted
 * into issues and pull requests, where a local path does not belong.
 */
function readFailure(root: string, error: unknown): string | undefined {
  const { code, path, syscall } = error as NodeJS.ErrnoException;
  if (!(error instanceof Error) || typeof code !== "string" || typeof path !== "string") {
    return undefined;
  }
  const inside = relative(root, path);
  const where =
    inside === "" || inside.startsWith("..") ? "a file outside the repository" : `\`${inside}\``;
  return `${where} could not be read: the system refused to ${syscall ?? "read"} it (${code}).`;
}

function main(args: string[]): number {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(USAGE);
    return 0;
  }
  const option = args.find((arg) => arg.startsWith("-"));
  if (option !== undefined) fail(`unknown option ${option}`, USAGE);
  if (args.length > 1) fail(`expected at most one argument, got ${args.length}`, USAGE);

  const root = resolve(args[0] ?? ".");
  if (!exists(root) || !lstatSync(root).isDirectory()) {
    fail(`${args[0] ?? "."} is not a directory`, USAGE);
  }
  const rootReal = realpathSync(root);
  const entriesPath = join(root, ENTRIES);
  if (!exists(entriesPath) || !lstatSync(entriesPath).isDirectory()) {
    fail(`${root} has no ${ENTRIES}/ directory, so it is not the repository root`, USAGE);
  }

  const findings = new Findings();
  for (const entry of listEntries(root, findings)) {
    try {
      checkEntry(root, rootReal, entry, findings);
    } catch (error) {
      // What an entry holds must not stop the run: the other entries and the
      // remaining rules are still owed their findings. The usual cause is a
      // construct nested deeper than a parser can follow.
      const unread = readFailure(root, error);
      if (unread !== undefined) {
        findings.add({
          file: entry,
          rule: "hub/unreadable",
          problem: unread,
          fix: READ_FAILURE_FIX,
        });
        continue;
      }
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      findings.add({
        file: entry,
        rule: "hub/unreadable",
        problem: `The entry could not be validated: reading it failed with \`${withoutRoot(root, message)}\`.`,
        fix: "simplify the construct the message names (deep nesting of quotations or lists, YAML anchors, an unusual file name), then run the check again.",
      });
    }
  }
  checkInternalSkills(root, findings);
  return findings.report("hub-check");
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // An error outside any single entry: the check is broken, not the hub.
  failUnexpected(error);
}
