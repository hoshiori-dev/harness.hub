// Checks a pull request's title and body against this repository's rules:
// the title is a Conventional Commits subject, and the body keeps every
// `## ` heading of .github/pull_request_template.md with something written
// under it.
// A pull request opened by Dependabot is checked only on the form of its
// title: the bot writes its own body and cannot keep the template, and it
// builds the title from the package, the versions, and the directory, so its
// length is not the bot's to shorten.
//
// The title and body are text anyone can write. They arrive in environment
// variables, never as arguments or interpolated into a shell command, and
// the title is quoted with its control characters escaped before it is
// printed.
//
//   PR_TITLE=... PR_BODY=... [PR_AUTHOR=...] check_pr.ts
import { Findings, fail, readText } from "./lib/findings.ts";

const TEMPLATE = ".github/pull_request_template.md";
const TYPES = "feat, fix, docs, refactor, test, chore, ci, build, perf, style, revert";
// A scope names a part of the repository, often a script or a path:
// `fix(check_hub): …`, `feat(entry/solo): …`, `chore(deps-dev): …`.
const TITLE_RE =
  /^(feat|fix|docs|refactor|test|chore|ci|build|perf|style|revert)(\([a-z0-9][a-z0-9_./-]*\))?!?: ([a-z0-9].*)$/;
const TITLE_FORM =
  "`<type>: <subject>` or `<type>(<scope>): <subject>`, with `!` before the colon for a breaking change";
const TITLE_MAX = 72;
// Mood cannot be decided by a pattern; this catches the usual slips in the
// first word of the subject: the past and -ing forms of the verbs that most
// often open one. Of the third-person forms only those that are no noun are
// listed: `changes`, `fixes`, `updates`, `moves`, `renames`, `deletes`,
// `implements`, `bumps`, `drops`, `uses`, and `makes` also open a subject
// that is right (`docs: fixes for the review round`), so they pass.
const NOT_IMPERATIVE =
  /^(add(ed|s|ing)|fix(ed|ing)|updat(ed|ing)|remov(ed|es|ing)|chang(ed|ing)|creat(ed|es|ing)|renam(ed|ing)|mov(ed|ing)|delet(ed|ing)|implement(ed|ing)|improv(ed|es|ing)|bump(ed|ing)|dropp(ed|ing)|us(ed|ing)|ma(de|king)|correct(ed|s|ing)|replac(ed|es|ing)|introduc(ed|es|ing))$/;
// Accounts whose pull requests are exempt from the body rules and the title
// length. A login in square brackets belongs to a GitHub App: no person can
// register it.
const BOT_AUTHORS = new Set(["dependabot[bot]"]);

if (process.argv.length > 2) {
  fail("no arguments are accepted; set PR_TITLE, PR_BODY, and PR_AUTHOR in the environment");
}
const title = process.env.PR_TITLE;
const author = process.env.PR_AUTHOR ?? "";
if (title === undefined) fail("PR_TITLE is not set");
const botAuthor = BOT_AUTHORS.has(author);

const findings = new Findings();
const subject = TITLE_RE.exec(title)?.[3];
const firstWord = subject?.split(" ")[0] ?? "";
if (subject === undefined) {
  findings.add({
    file: "pull request title",
    rule: "pr-title",
    problem: `${JSON.stringify(title)} is not a Conventional Commits subject.`,
    fix: `write it as ${TITLE_FORM}: a type from ${TYPES}; a scope of lowercase letters, digits, and \`_ . / -\` that starts with a letter or digit; one space after the colon; a subject that starts with a lowercase letter or a digit.`,
  });
} else if (subject.endsWith(".")) {
  findings.add({
    file: "pull request title",
    rule: "pr-title",
    problem: "the subject ends with a period.",
    fix: "remove the period: a subject is a title, not a sentence.",
  });
} else if (NOT_IMPERATIVE.test(firstWord)) {
  findings.add({
    file: "pull request title",
    rule: "pr-title",
    problem: `the subject starts with "${firstWord}", which is not the imperative mood.`,
    fix: 'start with the verb as a command, e.g. "add", "fix", "remove".',
  });
} else if (title.length > TITLE_MAX && !botAuthor) {
  findings.add({
    file: "pull request title",
    rule: "pr-title",
    problem: `is ${title.length} characters (limit ${TITLE_MAX}).`,
    fix: "shorten the subject; details belong in the body.",
  });
}

if (!botAuthor) checkBody();
process.exit(findings.report("check_pr"));

function checkBody(): void {
  const raw = process.env.PR_BODY;
  // GitHub gives a pull request without a body an empty string, so an unset
  // variable means the workflow is wrong, not the pull request.
  if (raw === undefined) fail("PR_BODY is not set");
  const headings = readText(TEMPLATE)
    .replaceAll("\r\n", "\n")
    .split("\n")
    .flatMap((line) => {
      const text = headingText(line);
      return text === undefined || text === "" ? [] : [text];
    });
  if (headings.length === 0) fail(`${TEMPLATE} has no "## " heading to check the body against`);

  // The web form sends CRLF line ends. The template's hints are HTML
  // comments: one left in place is not an answer, and an unclosed one hides
  // the rest of the body on the page as well.
  const body = raw.replaceAll("\r\n", "\n").replace(/<!--[\s\S]*?(-->|$)/g, "");
  if (body.trim() === "") {
    findings.add({
      file: "pull request body",
      rule: "pr-body",
      problem: "is empty.",
      fix: `fill in the sections of ${TEMPLATE}.`,
    });
    return;
  }
  // The text under each heading of the template, up to the next one. Any
  // other line that looks like a heading is text of its section: evidence
  // pasted under "How it was checked" often holds a shell comment (`# just
  // check`) or a heading of the author's own.
  const sections = new Map<string, string>();
  let current: string | undefined;
  for (const line of body.split("\n")) {
    const heading = headingText(line);
    if (heading !== undefined && headings.includes(heading)) {
      current = heading;
      if (!sections.has(current)) sections.set(current, "");
    } else if (current !== undefined) {
      sections.set(current, (sections.get(current) ?? "") + line);
    }
  }
  for (const heading of headings) {
    const text = sections.get(heading);
    if (text !== undefined && text.trim() !== "") continue;
    findings.add({
      file: "pull request body",
      rule: "pr-template",
      problem: `section "## ${heading}" is ${text === undefined ? "missing" : "empty"}.`,
      fix:
        text === undefined
          ? `keep every heading of ${TEMPLATE}.`
          : 'write the answer under the heading; "none" with a reason is an answer.',
    });
  }
}

/**
 * The text of a second-level heading, or undefined when the line is not one.
 * Extra spaces after the marks and a closing run of `#` are the same heading
 * to Markdown. Written without a backtracking pattern: the body is text
 * anyone can send, and a long run of spaces must cost one pass, not many.
 */
function headingText(line: string): string | undefined {
  if (!line.startsWith("## ") && !line.startsWith("##\t")) return undefined;
  const text = line.slice(3).trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end--;
  // The closing run counts only after a space, or when nothing else is there.
  const closed = end < text.length && (end === 0 || /[ \t]/.test(text[end - 1] ?? ""));
  return closed ? text.slice(0, end).trimEnd() : text;
}
