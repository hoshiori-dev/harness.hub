import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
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
const WINDOWS_HOME = ["C:", "Users", "jane"].join("\\");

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
      // A package at a version and an asset at a pixel density are no addresses.
      "typescript@7.0.0-dev.next, pkg@1.0.0-rc.ab, foo@2x.png, icon@3x.SVG.",
      "Remote ssh://git@github.com/octo/app.git, about ~10/s, in src/root/ and ~/root/.",
      "写信到 t@example.com的地址。",
      // A directory named `home`, `Users`, or `root` inside a URL or a
      // relative path is nobody's home directory.
      "See https://docs.example.com/home/getting-started and https://example.com/Users/list.",
      "Pages site/src/pages/home/index.astro, ./home/index.md, ../Users/table.md, app/root/x.",
      "At https://example.com/root/page, and the /root/ of the tree.",
      "Built ${SITE}/home/index.html, $(pwd)/home/x, **/home/*.astro, and @/home/index.astro.",
      // Accounts and folders that name no person.
      "/home/vscode/.cache /home/node/app /home/ubuntu/x /home/codespace/x /home/root/x",
      "/Users/Shared/tools /Users/Public/x /Users/runner/work C:\\Users\\Public\\Documents",
    ].join("\n"),
  });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.code, 0, result.output);
  assert.equal(result.output, "check_publish: ok\n");
});

test("check_publish reports an e-mail address, a home path, and a secret", () => {
  const { root, env } = setup({
    "body.md": `Ping ${PERSON_EMAIL}.\nLog at ${PERSON_HOME}/.cache/x and ${WINDOWS_HOME}\\x.\n`,
    "comment.md": "fine\ntoken FAKE-SECRET\n",
  });
  const result = runScript("check_publish.ts", ["body.md", "comment.md"], root, env);
  assert.equal(result.code, 1);
  assert.match(result.output, /body\.md:1: publish-email: e-mail address jane\.doe@corp\.co\.jp/);
  assert.match(result.output, /body\.md:2: publish-path: local path \/home\/jane/);
  assert.ok(result.output.includes(`publish-path: local path ${WINDOWS_HOME} names`));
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

/** One finding per line of `lines`, each naming its line and matching `rule`. */
function assertEachLineReported(lines: string[], rule: string): void {
  const { root, env } = setup({ "body.md": `${lines.join("\n")}\n` });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.code, 1, result.output);
  const printed = result.output.trimEnd().split("\n");
  for (const [index, line] of lines.entries()) {
    assert.ok(
      printed[index]?.startsWith(`body.md:${index + 1}: ${rule}: `),
      `${line}\n${result.output}`,
    );
  }
  assert.equal(printed.length, lines.length + 1, result.output);
}

test("check_publish still reports the addresses next to what it lets through", () => {
  const at = (local: string, domain: string): string => [local, domain].join("@");
  assertEachLineReported(
    [
      at("someone", "corp-mail.io"),
      at("a.b+tag", "sub.corp-mail.io"),
      // A mail domain may start with digits, and may be written in another alphabet.
      at("someone", "163.com"),
      at("name", "bücher.de"),
      // `git` is let through only as the SSH user of a remote.
      at("git", "corp-mail.io"),
      `${at("git", "corp-mail.io")}: see above`,
    ],
    "publish-email",
  );
});

test("check_publish reports an address with letters outside ASCII whole", () => {
  const at = (local: string, domain: string): string => [local, domain].join("@");
  const addresses = [
    at("rené", "corp-mail.io"),
    at("张伟", "corp-mail.io"),
    at("josé.garcía", "corp-mail.io"),
    // The same name with its accents as combining marks.
    at("josé.garcía".normalize("NFD"), "corp-mail.io"),
  ];
  const { root, env } = setup({ "body.md": `${addresses.join("\n")}\n` });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.code, 1, result.output);
  for (const [index, address] of addresses.entries()) {
    assert.ok(
      result.output.includes(`body.md:${index + 1}: publish-email: e-mail address ${address}. `),
      `${address}\n${result.output}`,
    );
  }
  assert.match(result.output, /check_publish: 4 finding/);
  // The domain still ends where text in a script without spaces begins.
  assertEachLineReported(
    [
      `写信到 ${at("t", "corp-mail.io")}的地址。`,
      // A safe folder name does not cover a person's address beside it.
      `${at("t", "example.com")}的地址和 ${at("someone", "corp-mail.io")}`,
    ],
    "publish-email",
  );
});

test("check_publish reports home directories in every spelling", () => {
  const path = (...parts: string[]): string => parts.join("/");
  const lines = [
    // A Windows path as JSON writes it.
    JSON.stringify({ cwd: `${WINDOWS_HOME}\\work` }),
    path("", "root", ".ssh", "config"),
    `cd ${path("~jane", "work")}`,
    path("", "home", "田中", "work"),
    path("", "Users", "josé", "work"),
    // Under the roots other systems put in front, and the Windows forms.
    path("", "var", "home", "jane", "work"),
    path("", "mnt", "c", "Users", "jane"),
    path("C:", "Users", "jane", "work"),
    `see ${path("file://", "C:", "Users", "jane", "a.txt")}`,
    path("file://", "home", "jane", "a.txt"),
    // After each delimiter that can stand in front of an absolute path.
    `cwd=${path("", "home", "jane")}`,
    `"${path("", "home", "jane")}"`,
    `(${path("", "Users", "jane")})`,
    `[${path("", "home", "jane")}]`,
    `<${path("", "home", "jane")}>`,
    `\`${path("", "home", "jane", "x")}\``,
    `host:${path("", "home", "jane", "x")}`,
    `cc -I${path("", "home", "jane", "include")}`,
    // A generic account does not cover the person beside it.
    `${path("", "home", "vscode")} ${path("", "home", "jane")}`,
    path("", "Users", "vscode", "x"),
    path("", "home", "Shared", "x"),
  ];
  assertEachLineReported(lines, "publish-path");
});

test("check_publish passes a commit that adds, and one that renames, a directory named home", () => {
  const { root, git, scan } = repository();
  mkdirSync(join(root, "src/pages/home"), { recursive: true });
  writeFileSync(join(root, "src/pages/home/index.astro"), "<h1>Home</h1>\n");
  git("add", "src");
  git("commit", "-qm", "feat: add src/pages/home/index.astro");
  const added = scan("HEAD~1..HEAD");
  assert.equal(added.code, 0, added.output);
  git("mv", "src/pages/home", "src/pages/start");
  git("commit", "-qm", "refactor: rename the home page");
  const renamed = scan("HEAD~1..HEAD");
  assert.equal(renamed.code, 0, renamed.output);
  // A home directory in an added line of such a file is still reported.
  writeFileSync(join(root, "src/pages/start/index.astro"), `${PERSON_HOME}/site\n`);
  git("commit", "-qam", "chore: note a path");
  const path = scan("HEAD~1..HEAD");
  assert.equal(path.code, 1, path.output);
  assert.match(
    path.output,
    /src\/pages\/start\/index\.astro\): publish-path: local path \/home\/jane /,
  );
  assert.match(path.output, /check_publish: 1 finding/);
});

test("check_publish reads the author a commit carries, not the one a .mailmap prints", () => {
  const { root, scan } = repository();
  const env = { GIT_AUTHOR_EMAIL: AUTHOR_EMAIL, GIT_COMMITTER_EMAIL: AUTHOR_EMAIL };
  const commit = spawnSync(
    "git",
    ["-c", "user.name=t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"],
    { cwd: root, encoding: "utf8", env: { ...process.env, ...env } },
  );
  assert.equal(commit.status, 0, commit.stderr);
  // Untracked: the file never reaches the remote, the address does.
  writeFileSync(join(root, ".mailmap"), `t <t@example.com> <${AUTHOR_EMAIL}>\n`);
  const result = scan("HEAD~1..HEAD");
  assert.equal(result.code, 1, result.output);
  assert.match(
    result.output,
    /\(commit [0-9a-f]{7}\): publish-email: e-mail address me@private\.dev/,
  );
});

test("check_publish refuses a file that is not UTF-8 text instead of passing it", () => {
  const { root, env } = setup({});
  const files: [string, Buffer][] = [
    ["utf16-bom.txt", Buffer.from(`\ufeff${PERSON_EMAIL}\n`, "utf16le")],
    ["utf16.txt", Buffer.from(`${PERSON_EMAIL}\n`, "utf16le")],
    ["nul.txt", Buffer.from(`a\0b ${PERSON_EMAIL}\n`)],
    ["latin1.txt", Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a])],
  ];
  for (const [name, bytes] of files) {
    writeFileSync(join(root, name), bytes);
    const result = runScript("check_publish.ts", [name], root, env);
    assert.equal(result.code, 2, `${name}: ${result.output}`);
    assert.match(result.output, /cannot be scanned as text: .* convert it to UTF-8/);
  }
});

test("check_publish prints a hostile file name on one line", () => {
  const { root, env } = setup({});
  const result = runScript("check_publish.ts", ["gone\n::error::x"], root, env);
  assert.equal(result.code, 2);
  assert.match(result.output, /^error: cannot read gone\\n::error::x: [^\n]*\n$/);
});

/** A repository with one clean commit, and a `git` that commits as an example author. */
function repository(): {
  root: string;
  env: Record<string, string>;
  git: (...args: string[]) => void;
  scan: (range: string) => { code: number; output: string };
} {
  const { root, env } = setup({ "a.txt": "a\n" });
  const git = (...args: string[]): void => {
    const r = spawnSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-q", "-b", "main");
  git("add", "a.txt");
  git("commit", "-qm", "chore: first");
  return {
    root,
    env,
    git,
    scan: (range) => runScript("check_publish.ts", ["--commits", range], root, env),
  };
}

test("check_publish scans files git would not print: binary, -diff, and UTF-16", () => {
  const { root, git, scan } = repository();
  const cases: [string, string | Buffer][] = [
    ["nul.bin", Buffer.from(`bin\0 ${PERSON_EMAIL}\nFAKE-SECRET\n`)],
    ["data.dat", `${PERSON_EMAIL}\nFAKE-SECRET\n`],
    ["utf16.txt", Buffer.from(`\ufeff${PERSON_EMAIL}\r\nFAKE-SECRET\r\n`, "utf16le")],
  ];
  writeFileSync(join(root, ".gitattributes"), "*.dat -diff\n");
  git("add", ".gitattributes");
  git("commit", "-qm", "chore: attributes");
  for (const [name, content] of cases) {
    writeFileSync(join(root, name), content);
    git("add", name);
    git("commit", "-qm", `chore: add ${name}`);
    const result = scan("HEAD~1..HEAD");
    assert.equal(result.code, 1, `${name}: ${result.output}`);
    const place = `\\(commit [0-9a-f]{7}, ${name.replace(".", "\\.")}\\)`;
    assert.match(result.output, new RegExp(`${place}: publish-email`), name);
    // The secret scan is given the same text.
    assert.match(result.output, new RegExp(`${place}: publish-secret`), name);
  }
});

test("check_publish scans what a merge commit itself adds", () => {
  const { root, git, scan } = repository();
  git("checkout", "-qb", "side");
  writeFileSync(join(root, "side.txt"), "side\n");
  git("add", "side.txt");
  git("commit", "-qm", "chore: side");
  git("checkout", "-q", "main");
  writeFileSync(join(root, "main.txt"), "main\n");
  git("add", "main.txt");
  git("commit", "-qm", "chore: main");
  git("merge", "-q", "--no-ff", "--no-commit", "side");
  // In no parent: only the merge commit holds this file.
  writeFileSync(join(root, "merged.txt"), `${PERSON_EMAIL}\nFAKE-SECRET\n`);
  git("add", "merged.txt");
  git("commit", "-qm", "chore: merge side");
  const result = scan("HEAD~1..HEAD");
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /\(commit [0-9a-f]{7}, merged\.txt\): publish-email/);
  assert.match(result.output, /\(commit [0-9a-f]{7}, merged\.txt\): publish-secret/);
});

test("check_publish exits 2 on a range that is a path or names no commit", () => {
  const { root, git, scan } = repository();
  writeFileSync(join(root, "a.txt"), `${PERSON_EMAIL}\n`);
  git("commit", "-qam", "chore: second");
  // git alone would take a file name as a path that limits the log.
  const path = scan("a.txt");
  assert.equal(path.code, 2, path.output);
  assert.match(path.output, /^error: git log a\.txt exited 128: /);
  const reversed = scan("HEAD..HEAD~1");
  assert.equal(reversed.code, 2, reversed.output);
  assert.match(reversed.output, /the range HEAD\.\.HEAD~1 names no commit.*<base>\.\.HEAD/);
  assert.equal(scan("HEAD~1..HEAD").code, 1);
});

test("check_publish passes an added file that is not text", () => {
  const { root, git, scan } = repository();
  // Bytes no text holds, with what reads as a home path and an address
  // between them, as compressed data has by chance.
  const noise = Buffer.from([0xff, 0xd8, 0x01, 0x02, 0x9c, 0xfe, 0x03, 0x80]);
  const noisyLine = Buffer.concat([
    noise,
    Buffer.from(` ${["~yF", "x"].join("/")} ${["k", "V.EFy"].join("@")} ${PERSON_HOME}/x `),
    noise,
  ]);
  writeFileSync(join(root, "img.png"), Buffer.concat([noisyLine, Buffer.from("\n"), noisyLine]));
  git("add", "img.png");
  git("commit", "-qm", "chore: add an image");
  const result = scan("HEAD~1..HEAD");
  assert.equal(result.output, "check_publish: ok\n");
  assert.equal(result.code, 0);
});

test("check_publish scans UTF-8 added lines even with control characters", () => {
  const { root, git, scan } = repository();
  const ansiLine = `\x1b[31m\x1b[1m\x1b[4m ${PERSON_EMAIL}\x1b[0m \x1b[32m ${PERSON_HOME}/x\x1b[0m\n`;
  writeFileSync(join(root, "ansi.log"), ansiLine);
  git("add", "ansi.log");
  git("commit", "-qm", "chore: add ansi log");
  const result = scan("HEAD~1..HEAD");
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /\(commit [0-9a-f]{7}, ansi\.log\): publish-email/);
  assert.match(result.output, /\(commit [0-9a-f]{7}, ansi\.log\): publish-path/);
});

function encodeUtf16Be(text: string): Buffer {
  const le = Buffer.from(text, "utf16le");
  for (let i = 0; i + 1 < le.length; i += 2) {
    const low = le[i] ?? 0;
    le[i] = le[i + 1] ?? 0;
    le[i + 1] = low;
  }
  return le;
}

test("check_publish scans non-ASCII UTF-16 files and mixed-encoding text files", () => {
  const { root, git, scan } = repository();
  // Non-ASCII UTF-16LE with BOM (café cannot be decoded by stripping NUL alone).
  writeFileSync(
    join(root, "utf16-nonascii.txt"),
    Buffer.from(`\ufeffcafé ${PERSON_EMAIL}\r\n${PERSON_HOME}/x\r\nFAKE-SECRET\r\n`, "utf16le"),
  );
  git("add", "utf16-nonascii.txt");
  git("commit", "-qm", "chore: add non-ascii utf16le");
  const utf16Result = scan("HEAD~1..HEAD");
  assert.equal(utf16Result.code, 1, utf16Result.output);
  assert.match(utf16Result.output, /utf16-nonascii\.txt\): publish-email/);
  assert.match(utf16Result.output, /utf16-nonascii\.txt\): publish-path/);
  assert.match(utf16Result.output, /utf16-nonascii\.txt\): publish-secret/);

  // Non-ASCII UTF-16BE with BOM and LF line endings (no \r), plus a BOM-less edit hunk.
  writeFileSync(join(root, "utf16be.txt"), encodeUtf16Be("\ufeffcafé header\n"));
  git("add", "utf16be.txt");
  git("commit", "-qm", "chore: add utf16be header");
  writeFileSync(
    join(root, "utf16be.txt"),
    encodeUtf16Be(`\ufeffcafé header\nrésumé ${PERSON_EMAIL}\n${PERSON_HOME}/be\nFAKE-SECRET\n`),
  );
  git("commit", "-qam", "chore: edit utf16be without bom");
  const beEditResult = scan("HEAD~1..HEAD");
  assert.equal(beEditResult.code, 1, beEditResult.output);
  assert.match(beEditResult.output, /utf16be\.txt\): publish-email/);
  assert.match(beEditResult.output, /utf16be\.txt\): publish-path/);
  assert.match(beEditResult.output, /utf16be\.txt\): publish-secret/);

  // Newline-terminated UTF-16BE with BOM directly in one commit.
  writeFileSync(
    join(root, "utf16be-single.txt"),
    encodeUtf16Be(`\ufeffcafé ${PERSON_EMAIL}\n${PERSON_HOME}/x\nFAKE-SECRET\n`),
  );
  git("add", "utf16be-single.txt");
  git("commit", "-qm", "chore: add non-ascii utf16be");
  const beSingleResult = scan("HEAD~1..HEAD");
  assert.equal(beSingleResult.code, 1, beSingleResult.output);
  assert.match(beSingleResult.output, /utf16be-single\.txt\): publish-email/);
  assert.match(beSingleResult.output, /utf16be-single\.txt\): publish-path/);
  assert.match(beSingleResult.output, /utf16be-single\.txt\): publish-secret/);

  // BOM-less edit to an existing UTF-16LE file with CJK-heavy non-ASCII characters (`一` has low byte 0x00).
  writeFileSync(join(root, "utf16le-edit.txt"), Buffer.from("\ufeffheader\n", "utf16le"));
  git("add", "utf16le-edit.txt");
  git("commit", "-qm", "chore: add utf16le header");
  writeFileSync(
    join(root, "utf16le-edit.txt"),
    Buffer.from(
      `\ufeffheader\n一${"二".repeat(25)} rené ${PERSON_EMAIL}\n${PERSON_HOME}/le\n`,
      "utf16le",
    ),
  );
  git("commit", "-qam", "chore: edit utf16le without bom");
  const leEditResult = scan("HEAD~1..HEAD");
  assert.equal(leEditResult.code, 1, leEditResult.output);
  assert.match(leEditResult.output, /utf16le-edit\.txt\): publish-email/);
  assert.match(leEditResult.output, /utf16le-edit\.txt\): publish-path/);

  // Text file with isolated invalid UTF-8 bytes (Latin-1 accents) and isolated BEL control bytes.
  writeFileSync(
    join(root, "mixed.txt"),
    Buffer.concat([
      Buffer.from([0x07, 0x63, 0x61, 0x66, 0xe9, 0x20, 0xe9, 0xe9, 0xe9, 0xe9, 0xe9, 0x20]),
      Buffer.from(`${PERSON_EMAIL} ${PERSON_HOME}/work\n`),
    ]),
  );
  git("add", "mixed.txt");
  git("commit", "-qm", "chore: add mixed-encoding text");
  const mixedResult = scan("HEAD~1..HEAD");
  assert.equal(mixedResult.code, 1, mixedResult.output);
  assert.match(mixedResult.output, /mixed\.txt\): publish-email/);
  assert.match(mixedResult.output, /mixed\.txt\): publish-path/);

  // Added lines starting with `++ ` must not be read as `+++ ` diff file headers.
  writeFileSync(join(root, "real.txt"), `++ b/spoofed.ts\n++ ${PERSON_EMAIL}\n`);
  git("add", "real.txt");
  git("commit", "-qm", "chore: add ++ lines");
  const plusPlusResult = scan("HEAD~1..HEAD");
  assert.equal(plusPlusResult.code, 1, plusPlusResult.output);
  assert.match(plusPlusResult.output, /\(commit [0-9a-f]{7}, real\.txt\): publish-email/);
});

test("check_publish leaves the unchanged lines around a change alone", () => {
  const { root, git, scan } = repository();
  const rest = `contact ${PERSON_EMAIL}\nlog at ${PERSON_HOME}/x\n`;
  writeFileSync(join(root, "README.md"), `# Title\n${rest}`);
  git("add", "README.md");
  git("commit", "-qm", "docs: add the readme");
  writeFileSync(join(root, "README.md"), `# Another title\n${rest}`);
  git("commit", "-qam", "docs: retitle");
  const result = scan("HEAD~1..HEAD");
  assert.equal(result.output, "check_publish: ok\n");
  assert.equal(result.code, 0);
});

test("check_publish reads a commit without a parent whatever log.showRoot says", () => {
  const { root, git, scan } = repository();
  git("checkout", "-q", "--orphan", "fresh");
  writeFileSync(join(root, "leak.txt"), `${PERSON_EMAIL}\n`);
  git("add", "leak.txt");
  git("commit", "-qm", "chore: start over");
  git("config", "log.showRoot", "false");
  const result = scan("HEAD");
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /leak\.txt\): publish-email/);
});

test("check_publish passes the words a text uses in place of a user name", () => {
  const { root, env } = setup({
    "body.md": [
      "Mount /home/user/.config, /home/agent/.claude, /home/app, /home/dev/x, /Users/you/x.",
      "It takes ~n/2 steps.",
    ].join("\n"),
  });
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.output, "check_publish: ok\n");
});

test("check_publish ignores a scanner configuration named in the environment", () => {
  const { root, env } = setup({ "body.md": "fine\n" });
  // This stand-in fails when any of these variables reaches it.
  writeFileSync(
    join(root, "bin/betterleaks"),
    `#!/bin/sh\nif [ -n "\${BETTERLEAKS_CONFIG:-}\${BETTERLEAKS_CONFIG_TOML:-}\${GITLEAKS_CONFIG:-}\${GITLEAKS_CONFIG_TOML:-}" ]; then exit 3; fi\nexit 0\n`,
  );
  const result = runScript("check_publish.ts", ["body.md"], root, {
    ...env,
    BETTERLEAKS_CONFIG: "/x/allow.toml",
    BETTERLEAKS_CONFIG_TOML: "allow = true",
    GITLEAKS_CONFIG: "/x/allow.toml",
    GITLEAKS_CONFIG_TOML: "allow = true",
  });
  assert.equal(result.output, "check_publish: ok\n");
});

test("check_publish reads one very long line in linear time", () => {
  const { root, env } = setup({ "body.md": `${"0123456789abcdef".repeat(40_000)}\n` });
  const started = Date.now();
  const result = runScript("check_publish.ts", ["body.md"], root, env);
  assert.equal(result.output, "check_publish: ok\n");
  assert.ok(Date.now() - started < 5000, "a line of 640 000 characters took over five seconds");
});
