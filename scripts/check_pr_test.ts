import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { makeTree } from "./lib/testing.ts";

const TEMPLATE = [
  "## What",
  "",
  "<!-- What changes, in a few sentences. -->",
  "",
  "## Why",
  "",
  "<!-- The issue this closes, or the reason. -->",
  "",
  "## How it was checked",
  "",
  "<!-- Commands run and their results. -->",
  "",
].join("\n");
const GOOD_BODY =
  "## What\n\nAdds an entry.\n\n## Why\n\nCloses #1\n\n## How it was checked\n\n`just check`\n";
const BOT = "dependabot[bot]";
const BOT_BODY = "Bumps typescript from 6.0.3 to 7.0.2.\n";
const LONG_TITLE =
  "ci: bump astral-sh/setup-uv from 10.3.2 to 10.3.3 in /.github/actions/setup-tools";

const script = fileURLToPath(new URL("./check_pr.ts", import.meta.url));

// The script is run with exactly the variables a test names: the shared
// runner passes the caller's environment on, and a PR_TITLE or PR_BODY set
// around the test run would then answer for a variable the test left out.
function check(
  env: Record<string, string>,
  files: Record<string, string> = { ".github/pull_request_template.md": TEMPLATE },
  args: string[] = [],
): { code: number; output: string } {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: makeTree(files),
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", ...env },
  });
  if (result.error) throw result.error;
  return { code: result.status ?? -1, output: result.stdout + result.stderr };
}

test("check_pr accepts a conventional title and a filled body", () => {
  for (const title of [
    "feat(entry): add example entry",
    "fix: correct a rule",
    "feat!: drop the old layout",
    "chore(deps): 2 updates",
    // A scope that names a script, a path, or a file.
    "fix(check_hub): correct a rule",
    "feat(entry/solo): add example entry",
    "docs(spec.zh): explain entries",
    "chore(deps-dev): bump a tool",
    // A noun that is also a verb form opens a subject that is right, and
    // only the first word is looked at.
    "docs: changes file moved",
    "docs: fixes for the review round",
    "test: tests for the label check",
    "docs: updates policy and added notes",
    "docs: docs for the hub rules",
    "fix: uses of the old name removed",
  ]) {
    const result = check({ PR_TITLE: title, PR_BODY: GOOD_BODY, PR_AUTHOR: "someone" });
    assert.equal(result.code, 0, result.output);
    assert.equal(result.output, "check_pr: ok\n");
  }
  // The web form sends CRLF, and people leave the hints in above their text.
  const crlf = TEMPLATE.replaceAll("-->", "-->\ndone").replaceAll("\n", "\r\n");
  assert.equal(check({ PR_TITLE: "docs: explain entries", PR_BODY: crlf }).code, 0);
});

test("check_pr rejects a title that is not a lowercase imperative subject of 72 characters", () => {
  const cases: [string, RegExp][] = [
    ["Add Example Entry", /not a Conventional Commits subject/],
    ["feat: Add example entry", /not a Conventional Commits subject/],
    ["feature: add example entry", /not a Conventional Commits subject/],
    ["feat:add example entry", /not a Conventional Commits subject/],
    ["feat(Entry): add example entry", /not a Conventional Commits subject/],
    ["feat: added example entry", /starts with "added"/],
    ["feat: adding example entry", /starts with "adding"/],
    ["fix(entry): removed a rule", /starts with "removed"/],
    ["fix(check_hub): fixing a rule", /starts with "fixing"/],
    // Third person, for the verbs whose -s form is no noun.
    ["feat: adds example entry", /starts with "adds"/],
    ["fix: removes a rule", /starts with "removes"/],
    ["fix: correct a rule.", /the subject ends with a period\. Fix: remove the period/],
    // A scope that is not accepted, with the accepted form named.
    [
      "fix(check hub): correct a rule",
      /not a Conventional Commits subject.*a scope of lowercase letters, digits, and `_ \. \/ -`/,
    ],
    ["fix(_hub): correct a rule", /`<type>\(<scope>\): <subject>`/],
    ["fix(): correct a rule", /not a Conventional Commits subject/],
    [LONG_TITLE, /is 81 characters \(limit 72\)/],
  ];
  for (const [title, problem] of cases) {
    const result = check({ PR_TITLE: title, PR_BODY: GOOD_BODY, PR_AUTHOR: "someone" });
    assert.equal(result.code, 1, title);
    assert.match(result.output, /^pull request title: pr-title: .* Fix: /m);
    assert.match(result.output, problem);
    assert.match(result.output, /check_pr: 1 finding/);
  }
});

test("check_pr prints a hostile title on one line with control characters escaped", () => {
  const result = check({ PR_TITLE: "x\n::error::injected", PR_BODY: GOOD_BODY });
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.output, /^::/m);
  assert.match(result.output, /"x\\n::error::injected"/);
});

test("check_pr rejects an empty body, a missing section, and an unfilled section", () => {
  for (const body of ["", " \r\n", "<!-- nothing yet -->\n"]) {
    const empty = check({ PR_TITLE: "fix: correct a rule", PR_BODY: body });
    assert.equal(empty.code, 1, JSON.stringify(body));
    assert.match(empty.output, /^pull request body: pr-body: is empty\. Fix: /m);
    assert.match(empty.output, /check_pr: 1 finding/);
  }

  const untouched = check({ PR_TITLE: "fix: correct a rule", PR_BODY: TEMPLATE });
  assert.equal(untouched.code, 1);
  assert.match(untouched.output, /section "## What" is empty/);
  assert.match(untouched.output, /check_pr: 3 finding/);

  const partial = check({
    PR_TITLE: "Add Example Entry",
    PR_BODY: GOOD_BODY.replace("## Why\n\nCloses #1\n\n", "").replace("`just check`", "<!-- -->"),
  });
  assert.equal(partial.code, 1);
  assert.match(partial.output, /pr-title/);
  assert.match(partial.output, /pr-template: section "## Why" is missing\. Fix: /);
  assert.match(partial.output, /pr-template: section "## How it was checked" is empty\. Fix: /);
  assert.match(partial.output, /check_pr: 3 finding/);

  // An unclosed comment hides what follows it on the page, so it hides it here.
  const unclosed = check({
    PR_TITLE: "fix: correct a rule",
    PR_BODY: GOOD_BODY.replace("Closes #1", "<!-- Closes #1"),
  });
  assert.equal(unclosed.code, 1);
  assert.match(unclosed.output, /section "## Why" is empty/);
  assert.match(unclosed.output, /section "## How it was checked" is missing/);
});

test("check_pr ends a section only at a heading of the template", () => {
  const ok = (body: string) => {
    const result = check({ PR_TITLE: "fix: correct a rule", PR_BODY: body });
    assert.equal(result.code, 0, `${JSON.stringify(body)}\n${result.output}`);
  };
  // A shell comment, a first-level heading, and a heading of the author's own are section text.
  ok(GOOD_BODY.replace("`just check`", "# just check"));
  ok(GOOD_BODY.replace("`just check`", "# Evidence\n\nran it"));
  ok(GOOD_BODY.replace("`just check`", "## Notes\n\nran it"));
  // Extra spaces after the marks and closing hashes are the same heading.
  ok(GOOD_BODY.replace("## What\n", "##  What  \n").replace("## Why\n", "## Why ##\n"));
  ok(GOOD_BODY.replace("## How it was checked\n", "##\tHow it was checked #\n"));

  // Hashes that touch the text are part of it, so this is another heading.
  const other = check({
    PR_TITLE: "fix: correct a rule",
    PR_BODY: GOOD_BODY.replace("## Why\n", "## Why##\n"),
  });
  assert.equal(other.code, 1);
  assert.match(other.output, /section "## Why" is missing/);
});

test("check_pr reads a heading line in one pass, however long its run of spaces", () => {
  // Close to the longest value one environment variable may carry.
  const body = GOOD_BODY.replace("Adds an entry.", `## ${" ".repeat(120_000)}x`);
  const started = performance.now();
  const result = check({ PR_TITLE: "fix: correct a rule", PR_BODY: body });
  const elapsed = performance.now() - started;
  assert.equal(result.code, 0, result.output);
  // The backtracking pattern needed several seconds here; one pass needs none.
  assert.ok(elapsed < 2000, `took ${Math.round(elapsed)} ms`);
});

test("check_pr checks only the title form of a pull request Dependabot opened", () => {
  const bot = check({
    PR_TITLE: "chore: bump typescript from 6.0.3 to 7.0.2",
    PR_BODY: BOT_BODY,
    PR_AUTHOR: BOT,
  });
  assert.equal(bot.code, 0, bot.output);
  assert.equal(bot.output, "check_pr: ok\n");

  assert.ok(LONG_TITLE.length > 72);
  // Neither the body nor the template is read for the bot.
  const long = check({ PR_TITLE: LONG_TITLE, PR_AUTHOR: BOT }, {});
  assert.equal(long.code, 0, long.output);

  const badTitle = check({ PR_TITLE: "Bump typescript", PR_BODY: BOT_BODY, PR_AUTHOR: BOT });
  assert.equal(badTitle.code, 1);
  assert.match(badTitle.output, /not a Conventional Commits subject/);

  // The same title and body from anyone else get the full check.
  for (const author of ["someone", "dependabot", ""]) {
    const person = check({
      PR_TITLE: "chore: bump typescript from 6.0.3 to 7.0.2",
      PR_BODY: BOT_BODY,
      PR_AUTHOR: author,
    });
    assert.equal(person.code, 1, author);
    assert.match(person.output, /pr-template/);
  }
});

test("check_pr exits 2 when it is not given what it needs", () => {
  const good = { PR_TITLE: "fix: correct a rule", PR_BODY: GOOD_BODY };
  assert.equal(check({ PR_BODY: GOOD_BODY }).code, 2);
  assert.equal(check({ PR_TITLE: "fix: correct a rule" }).code, 2);
  assert.equal(check(good, {}).code, 2);
  assert.equal(check(good, { ".github/pull_request_template.md": "No headings.\n" }).code, 2);
  const withArgument = check(good, undefined, ["--title", "fix: correct a rule"]);
  assert.equal(withArgument.code, 2);
  assert.match(withArgument.output, /no arguments are accepted/);
});
