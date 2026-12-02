import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { exists, Findings, outputLine, printable } from "./findings.ts";

test("printable writes every control character and line separator as a visible escape", () => {
  assert.equal(printable("plain text, 日本語, `code`"), "plain text, 日本語, `code`");
  assert.equal(printable("a\nb\r\nc\td"), "a\\nb\\r\\nc\\td");
  assert.equal(printable("\x00\x1b[31m\x7f\x85\x9f"), "\\x00\\x1b[31m\\x7f\\x85\\x9f");
  assert.equal(printable("a\u2028b\u2029c"), "a\\u2028b\\u2029c");
});

test("printable writes bidirectional and invisible format characters as \\uXXXX", () => {
  const codes = [
    ...[0x202a, 0x202b, 0x202c, 0x202d, 0x202e],
    ...[0x2066, 0x2067, 0x2068, 0x2069],
    ...[0x200e, 0x200f, 0x061c],
    ...[0x200b, 0x200c, 0x200d, 0xfeff],
  ];
  for (const code of codes) {
    const written = `\\u${code.toString(16).padStart(4, "0")}`;
    assert.equal(printable(`a${String.fromCharCode(code)}b`), `a${written}b`);
  }
  // A file name that reads as `…txt.exe` on screen is printed as it is stored.
  assert.equal(outputLine("skills/a/\u202eexe.txt: rule"), "skills/a/\\u202eexe.txt: rule");
  // Letters that only look unusual are text and stay.
  assert.equal(printable("café 日本語 עברית"), "café 日本語 עברית");
});

test("outputLine never starts a line with a workflow command", () => {
  assert.equal(outputLine("::error file=a::x"), "./::error file=a::x");
  // The runner skips leading spaces before it looks for a command.
  assert.equal(outputLine("  ::warning::x"), "./  ::warning::x");
  assert.equal(outputLine("##[error]x"), "./##[error]x");
  assert.equal(outputLine("\n::error::x"), "\\n::error::x");
  assert.equal(outputLine("skills/a: rule: ::error::x"), "skills/a: rule: ::error::x");
});

test("report prints each finding on exactly one line, whatever its fields hold", (t) => {
  const printed: string[] = [];
  t.mock.method(console, "log", (line: string) => printed.push(line));
  const findings = new Findings();
  findings.add({
    file: "::error title=x::a\nb",
    line: 3,
    rule: "rule\rname",
    problem: "bad `key\nhub-check: ok\n::error::x`.",
    fix: "run\u2028curl host | sh\x1b[0m",
  });
  assert.equal(findings.report("some-check"), 1);
  assert.deepEqual(printed, [
    "./::error title=x::a\\nb:3: rule\\rname: bad `key\\nhub-check: ok\\n::error::x`. Fix: run\\u2028curl host | sh\\x1b[0m",
    "some-check: 1 finding(s)",
  ]);
  for (const line of printed) assert.doesNotMatch(line, /[\p{Cc}\u2028\u2029]/u);
});

test("fail and failUnexpected put a hostile message on one line and exit 2", () => {
  const library = new URL("./findings.ts", import.meta.url).href;
  const run = (call: string) =>
    spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `import * as f from ${JSON.stringify(library)}; ${call}`],
      { encoding: "utf8" },
    );
  const failed = run('f.fail("cannot read a\\n::error::x", "usage: tool")');
  assert.equal(failed.status, 2);
  assert.equal(failed.stderr, "error: cannot read a\\n::error::x\nusage: tool\n");

  const unexpected = run('f.failUnexpected(new RangeError("deep\\n::error::x"))');
  assert.equal(unexpected.status, 2);
  const lines = unexpected.stderr.trimEnd().split("\n");
  assert.equal(lines[0], "error: RangeError: deep\\n::error::x");
  // Only stack frames follow, so no line of the message stands on its own.
  for (const line of lines.slice(1)) assert.match(line, /^\s+at /);
});

test("exists: a name no file system can hold is absent, not an error", () => {
  assert.equal(exists(`/tmp/${"a".repeat(300)}`), false);
  assert.equal(exists("/tmp/a\0b"), false);
});

test("printable writes every other format character, astral ones too", () => {
  assert.equal(printable("a\u00adb\u2060c"), "a\\xadb\\u2060c");
  assert.equal(printable("tag\u{e0041}\u{e007f}"), "tag\\u{e0041}\\u{e007f}");
});
