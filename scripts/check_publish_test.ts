import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeTree, runScript } from "./lib/testing.ts";

// A stand-in for betterleaks, so the tests need neither the binary nor a
// real-looking key. Like the real one it writes a JSON report and exits 1 on
// a leak (a line holding FAKE-SECRET), and exits 1 without a report when it
// cannot scan at all (a file holding FAKE-CRASH).
const FAKE_BETTERLEAKS = `#!/bin/sh
file="$2"
report=""
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--report-path" ]; then report="$2"; fi
  shift
done
if grep -q FAKE-CRASH "$file"; then echo "FTL cannot scan" >&2; exit 1; fi
line=$(grep -n FAKE-SECRET "$file" | head -n 1 | cut -d: -f1)
if [ -n "$line" ]; then
  printf '[{"RuleID":"fake-rule","StartLine":%s}]' "$line" > "$report"
  exit 1
fi
echo "[]" > "$report"
`;

// Personal data is assembled at run time, so this file itself passes
// `just publish-check --commits` when it is pushed.
const PERSON_EMAIL = ["jane.doe", "corp.co.jp"].join("@");
const PERSON_HOME = ["", "home", "jane"].join("/");
const AUTHOR_EMAIL = ["me", "private.dev"].join("@");

function setup(files: Record<string, string>): { root: string; env: Record<string, string> } {
  const root = makeTree({ ...files, "bin/betterleaks": FAKE_BETTERLEAKS });
  chmodSync(join(root, "bin/betterleaks"), 0o755);
  return { root, env: { PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}` } };
}

test("check_publish passes text with no secret or personal data", () => {
  const { root, env } = setup({
    "body.md": [
      "Contact t@example.com or 49699333+dependabot[bot]@users.noreply.github.com.",
      "Remote git@github.com:octo/app.git, built in /home/runner/work and ~/repo.",
      "Pinned actions/checkout@v7.0.1 and react@18.3.1; see @types/node.",
      "+@pytest.fixture and a web-flow commit by noreply@github.com.",
    ].join("\n"),
  });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.code, 0, result.output);
  assert.equal(result.output, "check_publish: ok\n");
});

test("check_publish reports an e-mail address, a home path, and a secret", () => {
  const { root, env } = setup({
    "body.md": `Ping ${PERSON_EMAIL}.\nLog at ${PERSON_HOME}/.cache/x and C:\\Users\\jane\\x.\n`,
    "comment.md": "fine\ntoken FAKE-SECRET\n",
  });
  const result = runScript("check_publish.ts", ["body.md", "comment.md"], root, env);
  assert.equal(result.code, 1);
  assert.match(result.output, /body\.md:1: publish-email: e-mail address jane\.doe@corp\.co\.jp/);
  assert.match(result.output, /body\.md:2: publish-path: local path \/home\/jane/);
  assert.match(result.output, /publish-path: local path C:\\Users\\jane/);
  assert.match(result.output, /comment\.md:2: publish-secret: .*fake-rule.* Fix: /);
  assert.match(result.output, /check_publish: 4 finding/);
  // One line per finding and the summary, nothing else.
  assert.equal(result.output.trimEnd().split("\n").length, 5, result.output);
});

test("check_publish scans commit authors, messages, and added lines in a range", () => {
  const { root, env } = setup({ "a.txt": "a\n" });
  const git = (args: string[], email: string) => {
    const r = spawnSync(
      "git",
      ["-c", "user.name=t", "-c", `user.email=${email}`, "-c", "commit.gpgsign=false", ...args],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(r.status, 0, r.stderr);
  };
  git(["init", "-q"], "t@example.com");
  git(["add", "a.txt"], "t@example.com");
  git(["commit", "-qm", "chore: first"], "t@example.com");
  const clean = runScript("check_publish.ts", ["--commits", "HEAD"], root, env);
  assert.equal(clean.code, 0, clean.output);

  git(["commit", "-q", "--allow-empty", "-m", "chore: second"], AUTHOR_EMAIL);
  const author = runScript("check_publish.ts", ["--commits", "HEAD~1..HEAD"], root, env);
  assert.equal(author.code, 1);
  assert.match(author.output, /commits HEAD~1\.\.HEAD \(commit [0-9a-f]{7}\): publish-email/);

  writeFileSync(join(root, "a.txt"), `${PERSON_EMAIL}\nFAKE-SECRET\n`);
  git(["commit", "-qam", "chore: add"], "t@example.com");
  const added = runScript("check_publish.ts", ["--commits", "HEAD~1..HEAD"], root, env);
  assert.equal(added.code, 1);
  assert.match(added.output, /\(commit [0-9a-f]{7}, a\.txt\): publish-email/);
  assert.match(added.output, /\(commit [0-9a-f]{7}, a\.txt\): publish-secret/);

  // A commit that removes the data passes: removed lines are not scanned.
  writeFileSync(join(root, "a.txt"), "a\n");
  git(["commit", "-qam", "chore: remove"], "t@example.com");
  const removal = runScript("check_publish.ts", ["--commits", "HEAD~1..HEAD"], root, env);
  assert.equal(removal.code, 0, removal.output);
});

test("check_publish exits 2 on bad arguments", () => {
  const { root, env } = setup({});
  assert.equal(runScript("check_publish.ts", [], root, env).code, 2);
  assert.equal(runScript("check_publish.ts", ["--commits"], root, env).code, 2);
  assert.equal(runScript("check_publish.ts", ["--commits", "--all"], root, env).code, 2);
  assert.equal(runScript("check_publish.ts", ["--body"], root, env).code, 2);
  assert.equal(runScript("check_publish.ts", ["missing.md"], root, env).code, 2);
});

test("check_publish exits 2, not 1, when the scanner itself fails", () => {
  const { root, env } = setup({ "body.md": "FAKE-CRASH\n" });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.code, 2, result.output);
  assert.match(result.output, /betterleaks exited 1 on body\.md: FTL cannot scan/);
});
