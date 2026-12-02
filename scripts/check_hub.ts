// `just hub-check`: every entry under skills/ against the HARNESS.md format
// and the hub's own entry rules, and no other SKILL.md visible to installers.
//
// Usage: node scripts/check_hub.ts [<repo root>]
//
// An entry has to be clean, so a warning of the format validator fails the
// check exactly as an error does: the website and a reader's agent take an
// entry as it is, with nobody there to judge whether a warning was intended.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { exists, Findings, fail, failUnexpected, gitFiles } from "./lib/findings.ts";
import {
  type Frontmatter,
  MAIN_FILE,
  parseFrontmatter,
  validateHarnessMd,
} from "./lib/harness_md.ts";

const ENTRIES = "skills";
const USAGE = "usage: node scripts/check_hub.ts [<repo root>]";

/** The keys the hub lets an entry keep under `metadata`: two of the format, two of its own. */
const METADATA_KEYS = ["type", "version", "tags", "based-on"];
const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Splits a comma-separated metadata value the way the hub's readers do. */
function items(value: string): string[] {
  return value.split(",").map((item) => item.trim());
}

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

/** The hub's rules on what the frontmatter states, beyond the format's. */
function checkMetadata(file: string, frontmatter: Frontmatter, findings: Findings): void {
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
    if (METADATA_KEYS.includes(key)) continue;
    findings.add({
      file,
      line: entry.line,
      rule: "hub/metadata-key",
      problem: `\`metadata.${key}\` is not a key the hub defines; it defines only ${METADATA_KEYS.map((name) => `\`${name}\``).join(", ")}.`,
      fix: `delete \`metadata.${key}\`, or say what it records in the body.`,
    });
  }

  const tags = frontmatter.metadata.get("tags");
  if (tags === undefined) {
    findings.add({
      file,
      line: frontmatter.keys.get("metadata")?.line ?? 1,
      rule: "hub/tags",
      problem: "The entry has no `metadata.tags`; the hub's search and filters are built from it.",
      fix: "add `tags` under `metadata` as one string of lowercase, hyphenated tags separated by commas, for example `tags: open-source, library`.",
    });
  } else if (typeof tags.value === "string") {
    // A value that is not a string is already the format validator's finding.
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const tag of items(tags.value)) {
      if (tag === "") {
        findings.add({
          file,
          line: tags.line,
          rule: "hub/tags",
          problem:
            "An item of `metadata.tags` is empty: two commas follow each other, or the value starts or ends with one.",
          fix: "remove the extra comma so that every item is a tag.",
        });
      } else if (!TAG_PATTERN.test(tag)) {
        findings.add({
          file,
          line: tags.line,
          rule: "hub/tags",
          problem: `The tag \`${tag}\` in \`metadata.tags\` is not made of lowercase letters and digits joined by single hyphens.`,
          fix: "write each tag in lowercase with hyphens between words, and separate tags with commas.",
        });
      } else if (seen.has(tag) && !repeated.has(tag)) {
        repeated.add(tag);
        findings.add({
          file,
          line: tags.line,
          rule: "hub/tags",
          problem: `The tag \`${tag}\` appears more than once in \`metadata.tags\`.`,
          fix: "keep it once.",
        });
      }
      seen.add(tag);
    }
  }

  const basedOn = frontmatter.metadata.get("based-on");
  if (basedOn !== undefined && typeof basedOn.value === "string") {
    for (const item of items(basedOn.value)) {
      if (item === "") {
        findings.add({
          file,
          line: basedOn.line,
          rule: "hub/based-on",
          problem:
            "An item of `metadata.based-on` is empty: two commas follow each other, or the value starts or ends with one.",
          fix: "remove the extra comma, or delete `based-on` when the entry has no source.",
        });
      } else if (!isHttpUrl(item)) {
        findings.add({
          file,
          line: basedOn.line,
          rule: "hub/based-on",
          problem: `The item \`${item}\` of \`metadata.based-on\` is not an http(s) URL with a host and without a user name or password; the value is split at every comma.`,
          fix: "give each source as a full `https://` URL without credentials, write a comma inside a URL as `%2C`, and name any other source in the body.",
        });
      }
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
          fix: "rename it, for example to `README.md` or a name that says what it holds, and update the links to it.",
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
}

function checkEntry(root: string, entry: string, findings: Findings): void {
  const validation = validateHarnessMd(join(root, entry));
  for (const finding of validation.findings) {
    findings.add({
      file: finding.file === "" ? entry : `${entry}/${finding.file}`,
      line: finding.line,
      rule: `format/${finding.code}`,
      problem: finding.problem,
      fix: finding.fix,
    });
  }
  if (validation.frontmatter !== undefined) {
    checkMetadata(`${entry}/${MAIN_FILE}`, validation.frontmatter, findings);
  }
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
  const entriesPath = join(root, ENTRIES);
  if (!exists(entriesPath) || !lstatSync(entriesPath).isDirectory()) {
    fail(`${root} has no ${ENTRIES}/ directory, so it is not the repository root`, USAGE);
  }

  const findings = new Findings();
  for (const entry of listEntries(root, findings)) {
    try {
      checkEntry(root, entry, findings);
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
