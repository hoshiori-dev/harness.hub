// Checks this repository's own agent harness: the entrypoint, the knowledge
// files, the project skills, and the README mirror. A harness that names a
// path or a recipe that is gone misleads every later reader with confidence,
// so these rules run next to the code checks (`just harness-check`).
//
// Usage: node scripts/check_harness.ts [<repo root>]
//
// Known limits of how the documents are read. Each one is a reference the
// check does not see, or sees wrongly, and none is a reason to trust a
// pointer written that way:
// - a reference-style link (`[text][ref]` with `[ref]: target`), an
//   autolink, and an HTML `<a href>` are not checked;
// - a link target in angle brackets, or one that holds a space or a
//   parenthesis, is not read as a link;
// - a link or a code span that runs over a line break is not seen;
// - a percent-encoded target (`a%20b.md`) is looked up as written;
// - a code span opened with more than one backtick is read as several, and
//   one opened with three at the start of a line is read as a fence, which
//   hides the rest of the document from the check;
// - a code block made by indentation alone, without a fence, is read as
//   prose, and so is a fence inside a block quote or on the line of a list
//   marker itself; indentation is counted in spaces, so a fence indented
//   with tabs under a list item is prose too;
// - a named path is checked only when it starts with one of TOP_LEVEL_DIRS
//   or is one of ROOT_FILES, and a recipe only inside a code span.
import { lstatSync, readdirSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { join, posix, resolve, sep } from "node:path";
import { exists, Findings, fail, failUnexpected, readText } from "./lib/findings.ts";

const ENTRYPOINT = "AGENTS.md";
const ENTRYPOINT_LIMIT = 120;
const JUSTFILE = "justfile";
const KNOWLEDGE = ".agents/knowledge";
const SKILLS = ".agents/skills";
const SKILL_LINKS = ".claude/skills";
const SKILL_FILE = "SKILL.md";
/**
 * Project skills copied word for word from another repository. Their prose
 * names paths and commands of the place they come from, so the dead-path,
 * dead-link, and dead-recipe rules do not read them.
 */
const VENDORED_SKILLS = ["human-writing"];
// A skill's name ends up in paths and in the command a finding proposes, so
// it may hold nothing a shell would read as more than a name.
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const README = "README.md";
const README_MIRROR = "README.zh.md";

/** What the harness cannot work without; a trailing slash asks for a directory. */
const REQUIRED_PATHS = [
  ENTRYPOINT,
  JUSTFILE,
  `${KNOWLEDGE}/`,
  ".claude/settings.json",
  ".pre-commit-config.yaml",
  ".github/workflows/checks.yml",
  "skills/",
  `${KNOWLEDGE}/entries.md`,
  `${KNOWLEDGE}/environment.md`,
  `${KNOWLEDGE}/verification.md`,
  `${KNOWLEDGE}/checks.md`,
  `${KNOWLEDGE}/git-workflow.md`,
  `${KNOWLEDGE}/github-workflow.md`,
  `${KNOWLEDGE}/agent-authority.md`,
  `${KNOWLEDGE}/platform-settings.md`,
  `${KNOWLEDGE}/review.md`,
  `${KNOWLEDGE}/maintenance.md`,
  `${KNOWLEDGE}/harness-decisions.md`,
];

/** A code span that starts with one of these directories names a path of this repository. */
const TOP_LEVEL_DIRS = [
  ".agents",
  ".claude",
  ".claude-plugin",
  ".github",
  ".devcontainer",
  "scripts",
  "site",
  "skills",
];

/** Root files a code span can name. */
const ROOT_FILES = [
  JUSTFILE,
  ENTRYPOINT,
  README,
  README_MIRROR,
  "DESIGN.md",
  "biome.json",
  "tsconfig.json",
  "package.json",
  "pnpm-workspace.yaml",
  "pnpm-lock.yaml",
  ".gitignore",
  ".pre-commit-config.yaml",
  "plugin.json",
];

/** Gitignored build/install directories that do not exist in a fresh checkout. */
const BUILD_OUTPUTS = ["site/dist", "site/.astro", "site/node_modules"];

/** How many lines from the top a knowledge file has to say when it is read. */
const READ_WHEN_WINDOW = 10;
/** Kept in a directory only so that git tracks it; never a skill or a link. */
const PLACEHOLDER_FILE = ".gitkeep";

// A list item's marker and the spaces after it; what follows is its content.
const LIST_ITEM_RE = /^( *)(?:[-*+]|\d{1,9}[.)])( +)\S/;
const CODE_SPAN_RE = /`([^`\n]+)`/g;
const RECIPE_MENTION_RE = /(?<![\w-])just +([A-Za-z_][A-Za-z0-9_-]*)/g;
// A span with one of these is a pattern or an example, not one path.
const PLACEHOLDER_RE = /[<>*…]|\.\.\./;

interface Line {
  number: number;
  text: string;
}

const args = process.argv.slice(2);
if (args.length > 1 || args[0]?.startsWith("-")) {
  console.error("usage: node scripts/check_harness.ts [<repo root>]");
  process.exit(2);
}
const root = resolve(args[0] ?? process.cwd());
let rootReal = root;
const findings = new Findings();
/** The documents that are symbolic links: reported once, and never opened. */
const linkedDocs = new Set<string>();

try {
  if (!isDirectory(root)) fail(`${root} is not a directory`);
  rootReal = realpathSync(root);
  main();
} catch (error) {
  // An error nobody planned for is the check failing, not a finding.
  failUnexpected(error);
}
process.exit(findings.report("harness-check"));

function main(): void {
  const { files: knowledgeList, symlinks: knowledgeSymlinks } = scanKnowledge();
  const skills = projectSkills();
  checkSymlinks([
    ENTRYPOINT,
    JUSTFILE,
    README,
    README_MIRROR,
    "plugin.json",
    ".claude-plugin/plugin.json",
    ".claude-plugin/marketplace.json",
    ".agents/plugins/marketplace.json",
    KNOWLEDGE,
    SKILLS,
    SKILL_LINKS,
    ...knowledgeSymlinks,
    ...knowledgeList,
    ...skills.map((name) => `${SKILLS}/${name}/${SKILL_FILE}`),
  ]);
  const knowledge = knowledgeList.filter(isDocument);
  const docs = (isDocument(ENTRYPOINT) ? [ENTRYPOINT] : []).concat(knowledge, skillFiles());
  checkRequiredPaths();
  checkEntrypoint();
  checkDocs(docs);
  checkKnowledge(knowledge);
  checkProjectSkills(skills);
  checkMirror();
}

function has(path: string): boolean {
  return exists(join(root, path));
}

function read(path: string): string {
  return readText(join(root, path));
}

/**
 * A harness document is a file of this repository. One that is a symbolic
 * link, or that sits behind one, holds whatever the link points to, a file
 * outside the repository included, and the other rules would quote from it.
 */
function checkSymlinks(paths: string[]): void {
  for (const path of paths) {
    const link = firstLink(path);
    if (link === null) continue;
    linkedDocs.add(path);
    findings.add({
      file: path,
      rule: "doc-symlink",
      problem:
        link === path
          ? "is a symbolic link, so it was not read."
          : `is reached through the symbolic link ${link}, so it was not read.`,
      fix: "replace the link with the file itself: a harness document is a regular file of this repository.",
    });
  }
}

/** The first part of `path`, from the root down, that is a symbolic link; null when none is. */
function firstLink(path: string): string | null {
  const parts = path.split("/");
  for (let depth = 1; depth <= parts.length; depth++) {
    const part = parts.slice(0, depth).join("/");
    if (!has(part)) return null;
    if (lstatSync(join(root, part)).isSymbolicLink()) return part;
  }
  return null;
}

/** A file the rules may open: it exists, and it is no symbolic link. */
function isDocument(path: string): boolean {
  return has(path) && !linkedDocs.has(path) && !hasDirectory(path);
}

/** Whether `relPath` stays inside `root` and resolves to an existing entry inside `rootReal`. */
function existsInRepo(relPath: string): boolean {
  const norm = posix.normalize(relPath.replaceAll("\\", "/").replace(/^\/+/, ""));
  if (norm === ".." || norm.startsWith("../")) return false;
  // A harness document that is a symlink already has a `doc-symlink` finding.
  if (linkedDocs.has(norm)) return true;
  const full = join(root, norm);
  if (!exists(full)) return false;
  try {
    const real = realpathSync(full);
    return real === rootReal || real.startsWith(rootReal + sep);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP" || code === "ENAMETOOLONG") {
      return false;
    }
    throw error;
  }
}

/** Follows symbolic links on `root` itself when validating the CLI argument. */
function isDirectory(path: string): boolean {
  return exists(path) && statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

/** Never follows symbolic links inside the repository. */
function hasDirectory(path: string): boolean {
  if (firstLink(path) !== null) return false;
  return lstatSync(join(root, path), { throwIfNoEntry: false })?.isDirectory() === true;
}

/** Entry names of a directory, sorted; none when the directory is missing or behind a symlink. */
function entries(path: string): string[] {
  if (!hasDirectory(path)) return [];
  return readdirSync(join(root, path))
    .filter((name) => name !== PLACEHOLDER_FILE)
    .sort();
}

/** Every Markdown file and any symlinked entries under the knowledge directory, at any depth. */
function scanKnowledge(): { files: string[]; symlinks: string[] } {
  if (firstLink(KNOWLEDGE) !== null) return { files: [], symlinks: [] };
  const files: string[] = [];
  const symlinks: string[] = [];
  const walk = (directory: string): void => {
    for (const name of entries(directory)) {
      const path = `${directory}/${name}`;
      if (lstatSync(join(root, path)).isSymbolicLink()) {
        symlinks.push(path);
        continue;
      }
      if (hasDirectory(path)) {
        walk(path);
      } else if (name.endsWith(".md")) {
        files.push(path);
      }
    }
  };
  walk(KNOWLEDGE);
  return { files, symlinks };
}

/** The directories (and symlinked entries, for doc-symlink reporting) under the skills directory. */
function projectSkills(): string[] {
  return entries(SKILLS).filter(
    (name) => firstLink(`${SKILLS}/${name}`) !== null || hasDirectory(`${SKILLS}/${name}`),
  );
}

/** The main file of every project skill whose prose is this repository's own. */
function skillFiles(): string[] {
  return projectSkills()
    .filter((name) => !VENDORED_SKILLS.includes(name))
    .map((name) => `${SKILLS}/${name}/${SKILL_FILE}`)
    .filter(isDocument);
}

/**
 * The lines outside fenced code blocks. A fence holds an example or a
 * transcript, which may name paths and commands of some other project.
 * A fence may be indented by up to three spaces, counted from the content
 * of the list item it sits in.
 */
function proseLines(text: string): Line[] {
  const lines: Line[] = [];
  let fence: string | null = null;
  // The content columns of the list items the current line is inside of.
  const items: number[] = [];
  text.split("\n").forEach((line, index) => {
    const indent = line.length - line.trimStart().length;
    const blank = indent === line.length;
    if (fence === null && !blank) {
      while (indent < (items.at(-1) ?? 0)) items.pop();
      const item = LIST_ITEM_RE.exec(line);
      if (item !== null) {
        // Five spaces or more after the marker start an indented block.
        const spaces = item[2]?.length ?? 1;
        items.push(item[0].length - 1 - (spaces > 4 ? spaces - 1 : 0));
      }
    }
    const marker = line.match(/^ *(`{3,}|~{3,})/)?.[1];
    // An open fence is closed at any indentation: a missed end would hide
    // the rest of the document from every rule.
    if (marker !== undefined && (fence !== null || indent <= (items.at(-1) ?? 0) + 3)) {
      if (fence === null) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      return;
    }
    if (fence === null) lines.push({ number: index + 1, text: line });
  });
  return lines;
}

function checkRequiredPaths(): void {
  for (const required of REQUIRED_PATHS) {
    const wantsDirectory = required.endsWith("/");
    const path = required.replace(/\/$/, "");
    // Already reported by checkSymlinks; never probe through a symlink.
    if (firstLink(path) !== null) continue;
    if (!has(path)) {
      findings.add({
        file: path,
        rule: "required-path",
        problem: `the ${wantsDirectory ? "directory" : "file"} is missing.`,
        fix: "restore it, or remove it from REQUIRED_PATHS in scripts/check_harness.ts when the harness no longer has it.",
      });
    } else if (hasDirectory(path) !== wantsDirectory) {
      findings.add({
        file: path,
        rule: "required-path",
        problem: wantsDirectory ? "is not a directory." : "is a directory, not a file.",
        fix: `make it a ${wantsDirectory ? "directory" : "file"}.`,
      });
    }
  }
}

function checkEntrypoint(): void {
  if (isDocument(ENTRYPOINT)) {
    // A final newline ends the last line; it does not start another one.
    const lines = read(ENTRYPOINT).replace(/\n$/, "").split("\n").length;
    if (lines > ENTRYPOINT_LIMIT) {
      findings.add({
        file: ENTRYPOINT,
        rule: "entrypoint-budget",
        problem: `has ${lines} lines (limit ${ENTRYPOINT_LIMIT}).`,
        fix: `move detail into a file under ${KNOWLEDGE}/ and leave a when-to-read pointer.`,
      });
    }
  }
  // Two rule-bearing files at the root drift apart; a client that looks for
  // CLAUDE.md reads AGENTS.md when there is none.
  if (has("CLAUDE.md")) {
    findings.add({
      file: "CLAUDE.md",
      rule: "single-entrypoint",
      problem: `exists next to ${ENTRYPOINT}, which must stay the only file that carries rules.`,
      fix: `move its rules into ${ENTRYPOINT} and delete it.`,
    });
  }
}

/** Links, named paths, and recipes in the entrypoint, the knowledge files, and the project skills. */
function checkDocs(docs: string[]): void {
  // Without a justfile every mention would be reported; the missing file is
  // already one finding.
  const recipes = isDocument(JUSTFILE) ? recipeNames(read(JUSTFILE)) : null;
  for (const doc of docs) {
    for (const line of proseLines(read(doc))) {
      checkLinks(doc, line);
      for (const match of line.text.matchAll(CODE_SPAN_RE)) {
        const span = match[1] ?? "";
        checkNamedPath(doc, line, span);
        if (recipes !== null) checkRecipes(doc, line, span, recipes);
      }
    }
  }
}

/** Extracts targets of inline links `[text](target)` in linear time without backtracking. */
function extractLinkTargets(text: string): string[] {
  const targets: string[] = [];
  const lastDoubleQuote = text.lastIndexOf('"');
  const lastSingleQuote = text.lastIndexOf("'");
  let open = -1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "[") {
      open = i;
      i++;
      continue;
    }
    if (ch !== "]" || text[i + 1] !== "(" || open === -1) {
      if (ch === "]") open = -1;
      i++;
      continue;
    }
    open = -1;
    let cursor = i + 2;
    while (cursor < text.length && (text[cursor] === " " || text[cursor] === "\t")) cursor++;
    const targetStart = cursor;
    while (
      cursor < text.length &&
      text[cursor] !== ")" &&
      text[cursor] !== "(" &&
      !/\s/.test(text[cursor] ?? "")
    ) {
      cursor++;
    }
    if (cursor === text.length) break;
    if (cursor === targetStart || text[cursor] === "(") {
      i += 2;
      continue;
    }
    const target = text.slice(targetStart, cursor);
    while (cursor < text.length && (text[cursor] === " " || text[cursor] === "\t")) cursor++;
    const quote = text[cursor];
    if (quote === '"' || quote === "'") {
      const last = quote === '"' ? lastDoubleQuote : lastSingleQuote;
      const endQuote = cursor < last ? text.indexOf(quote, cursor + 1) : -1;
      if (endQuote === -1) {
        i += 2;
        continue;
      }
      cursor = endQuote + 1;
      while (cursor < text.length && (text[cursor] === " " || text[cursor] === "\t")) cursor++;
    }
    if (text[cursor] === ")") {
      targets.push(target);
      i = cursor + 1;
    } else {
      i += 2;
    }
  }
  return targets;
}

function checkLinks(doc: string, line: Line): void {
  if (!line.text.includes("](")) return;
  // A link written inside a code span shows syntax; it points nowhere.
  for (const target of extractLinkTargets(line.text.replace(CODE_SPAN_RE, ""))) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    // A fragment and a query address something inside the file.
    const path = target.split(/[?#]/)[0] ?? "";
    if (path === "") continue;
    const resolved = path.startsWith("/")
      ? path.replace(/^\/+/, "")
      : posix.join(posix.dirname(doc), path);
    if (existsInRepo(resolved)) continue;
    findings.add({
      file: doc,
      line: line.number,
      rule: "doc-link",
      problem: `link target ${target} does not exist.`,
      fix: "correct the path or remove the pointer.",
    });
  }
}

function checkNamedPath(doc: string, line: Line, span: string): void {
  // A span with a space is a command; one with a placeholder is a pattern.
  if (/\s/.test(span) || PLACEHOLDER_RE.test(span)) return;
  const path = (span.split("#")[0] ?? "").replace(/:\d+(-\d+)?$/, "").replace(/\/+$/, "");
  const first = path.split("/")[0] ?? "";
  const ofThisRepository = path.includes("/")
    ? TOP_LEVEL_DIRS.includes(first)
    : TOP_LEVEL_DIRS.includes(path) || ROOT_FILES.includes(path);
  if (
    !ofThisRepository ||
    BUILD_OUTPUTS.some((out) => path === out || path.startsWith(`${out}/`)) ||
    existsInRepo(path)
  ) {
    return;
  }
  findings.add({
    file: doc,
    line: line.number,
    rule: "doc-path",
    problem: `names \`${path}\`, which does not exist.`,
    fix: "correct the path, or remove the sentence when what it described is gone.",
  });
}

function checkRecipes(doc: string, line: Line, span: string, recipes: Set<string>): void {
  for (const match of span.matchAll(RECIPE_MENTION_RE)) {
    const recipe = match[1] ?? "";
    if (recipes.has(recipe)) continue;
    findings.add({
      file: doc,
      line: line.number,
      rule: "doc-recipe",
      problem: `mentions \`just ${recipe}\`, which is not a recipe.`,
      fix: `add the recipe to the ${JUSTFILE} or correct the document.`,
    });
  }
}

/**
 * Recipe and alias names, read from the justfile's text so that the check
 * needs no `just` on the machine. A recipe starts at column 0 and its name is
 * followed, after any parameters, by a colon that is not part of `:=`;
 * that leaves out settings, variables, and exports.
 */
function recipeNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const line of text.split("\n")) {
    const alias = line.match(/^alias\s+([A-Za-z_][A-Za-z0-9_-]*)\s*:=/)?.[1];
    const recipe = line.match(/^@?([A-Za-z_][A-Za-z0-9_-]*)(?:\s[^:]*)?:(?!=)/)?.[1];
    const name = alias ?? recipe;
    if (name !== undefined) names.add(name);
  }
  return names;
}

function checkKnowledge(knowledge: string[]): void {
  // A missing entrypoint is one finding already, not one more per file.
  const entrypoint = isDocument(ENTRYPOINT) ? read(ENTRYPOINT) : null;
  for (const file of knowledge) {
    if (entrypoint !== null && !entrypoint.includes(file)) {
      findings.add({
        file,
        rule: "knowledge-routed",
        problem: `its path does not appear in ${ENTRYPOINT}, so nothing sends a reader here.`,
        fix: `add a when-to-read row naming \`${file}\` to ${ENTRYPOINT}, or delete the file.`,
      });
    }
    const top = read(file).split("\n").slice(0, READ_WHEN_WINDOW).join("\n");
    if (!/\bread (?:this )?when\b/i.test(top)) {
      findings.add({
        file,
        rule: "knowledge-read-when",
        problem: `no "Read when" or "Read this when" sentence in its first ${READ_WHEN_WINDOW} lines.`,
        fix: 'open the file with a sentence that starts "Read when" or "Read this when" and names the situation it serves.',
      });
    }
  }
}

function linkTarget(path: string): string | null {
  try {
    return readlinkSync(join(root, path));
  } catch (error) {
    // EINVAL: the path exists and is no symbolic link.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EINVAL" || code === "ENOENT") return null;
    throw error;
  }
}

function checkProjectSkills(skills: string[]): void {
  if (firstLink(SKILLS) !== null || firstLink(SKILL_LINKS) !== null) return;
  const badName = (path: string): void => {
    findings.add({
      file: path,
      rule: "skill-name",
      problem:
        "the name is not made of lowercase letters, digits, and single hyphens between them only.",
      fix: "rename it to such a name, by hand.",
    });
  };
  for (const name of skills) {
    if (!SKILL_NAME_RE.test(name)) {
      // Nothing more is said about it: the link rule below would build a
      // command from the name.
      badName(`${SKILLS}/${name}`);
      continue;
    }
    if (
      !linkedDocs.has(`${SKILLS}/${name}/${SKILL_FILE}`) &&
      !isDocument(`${SKILLS}/${name}/${SKILL_FILE}`)
    ) {
      findings.add({
        file: `${SKILLS}/${name}`,
        rule: "skill-file",
        problem: "the directory has no SKILL.md.",
        fix: "write its SKILL.md, or remove the directory.",
      });
    }
    const link = `${SKILL_LINKS}/${name}`;
    const expected = `../../${SKILLS}/${name}`;
    const target = linkTarget(link);
    if (target === expected) continue;
    let problem = `points to ${target}, not ${expected}.`;
    if (target === null) {
      problem = has(link)
        ? "is not a symbolic link, so it can drift from the skill."
        : "the symbolic link is missing; a client that reads only this folder does not see the skill.";
    }
    findings.add({
      file: link,
      rule: "skill-link",
      problem,
      fix: `make ${link} a symbolic link whose target is ${expected}.`,
    });
  }
  // The links of existing skills were judged above; what is left is stale.
  for (const name of entries(SKILL_LINKS)) {
    if (!SKILL_NAME_RE.test(name)) {
      badName(`${SKILL_LINKS}/${name}`);
      continue;
    }
    if (skills.includes(name)) continue;
    findings.add({
      file: `${SKILL_LINKS}/${name}`,
      rule: "skill-link",
      problem: `no project skill ${SKILLS}/${name} exists.`,
      fix: "remove the entry; this folder holds only links to project skills.",
    });
  }
}

/** ATX headings outside fenced code blocks. */
function headings(text: string): { level: number; line: number }[] {
  return proseLines(text).flatMap((line) => {
    const marks = line.text.match(/^ {0,3}(#{1,6})(?:\s|$)/)?.[1];
    return marks === undefined ? [] : [{ level: marks.length, line: line.number }];
  });
}

// The Chinese README mirrors the English one section by section. Only the
// sequence of heading levels is compared: a translation never matches in text,
// and a section added to one side alone is the cheapest drift to catch.
function checkMirror(): void {
  if (!has(README_MIRROR)) return;
  if (!has(README)) {
    findings.add({
      file: README,
      rule: "readme-mirror",
      problem: `is missing while its mirror ${README_MIRROR} exists.`,
      fix: `restore ${README}; the English text is the source of the mirror.`,
    });
    return;
  }
  // A link in either place is its own finding; nothing is compared with it.
  if (!isDocument(README) || !isDocument(README_MIRROR)) return;
  const source = headings(read(README));
  const mirror = headings(read(README_MIRROR));
  const fix = `bring the mirror in line with ${README}: every section there has one section here, at the same level and in the same order.`;
  for (const [index, theirs] of mirror.entries()) {
    const ours = source[index];
    if (ours === undefined || ours.level === theirs.level) continue;
    // Later headings differ only because this one does: one finding.
    findings.add({
      file: README_MIRROR,
      line: theirs.line,
      rule: "readme-mirror",
      problem: `heading ${index + 1} is level ${theirs.level}; in ${README} it is level ${ours.level} (line ${ours.line}).`,
      fix,
    });
    return;
  }
  if (source.length !== mirror.length) {
    findings.add({
      file: README_MIRROR,
      rule: "readme-mirror",
      problem: `has ${mirror.length} heading(s); ${README} has ${source.length}.`,
      fix,
    });
  }
}
