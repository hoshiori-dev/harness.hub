import assert from "node:assert/strict";
import { chmodSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exists } from "./lib/findings.ts";
import { makeTree, runScript } from "./lib/testing.ts";

// A stand-in for gh, so the tests need neither a login nor the network. It
// answers `label list` from remote.json in the working directory and writes
// every other call to gh.log, one line per call with `|` between arguments.
const FAKE_GH = `#!/bin/sh
if [ "$1 $2" = "label list" ]; then
  if [ ! -f remote.json ]; then echo "HTTP 401: Bad credentials" >&2; exit 4; fi
  cat remote.json
  exit 0
fi
for arg in "$@"; do printf '%s|' "$arg" >> gh.log; done
echo >> gh.log
`;

const WANTED = [
  { name: "type:bug", color: "d73a4a", description: "A bug" },
  { name: "area:entry", color: "c5def5", description: "An entry" },
  { name: "area:site", color: "c5def5", description: "The site" },
];

function setup(
  wanted: unknown,
  remote?: unknown,
): { root: string; env: Record<string, string>; calls: () => string[] } {
  const root = makeTree({
    ".github/labels.json": JSON.stringify(wanted),
    "bin/gh": FAKE_GH,
    ...(remote === undefined ? {} : { "remote.json": JSON.stringify(remote) }),
  });
  chmodSync(join(root, "bin/gh"), 0o755);
  const log = join(root, "gh.log");
  return {
    root,
    env: { PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}` },
    calls: () => (exists(log) ? readFileSync(log, "utf8").trimEnd().split("\n") : []),
  };
}

test("sync_labels passes when every declared label matches", () => {
  const remote = WANTED.map((label) => ({ ...label, color: label.color.toUpperCase() }));
  const { root, env, calls } = setup(WANTED, remote);
  const result = runScript("sync_labels.ts", [], root, env);
  assert.equal(result.code, 0, result.output);
  assert.equal(result.output, "sync_labels: ok\n");
  const applied = runScript("sync_labels.ts", ["--apply"], root, env);
  assert.equal(applied.code, 0, applied.output);
  assert.equal(applied.output, "sync_labels: ok\n");
  assert.deepEqual(calls(), []);
});

test("sync_labels reports drift with exit 1 and writes nothing", () => {
  const { root, env, calls } = setup(WANTED, [
    { name: "type:bug", color: "d73a4a", description: "A bug" },
    { name: "area:site", color: "ffffff", description: "" },
    { name: "wontfix", color: "ffffff", description: "" },
  ]);
  const result = runScript("sync_labels.ts", [], root, env);
  assert.equal(result.code, 1, result.output);
  assert.match(
    result.output,
    /^\.github\/labels\.json: label-missing: label "area:entry" does not exist in the repository\. Fix: /m,
  );
  assert.match(
    result.output,
    /^\.github\/labels\.json: label-differs: label "area:site" color is ffffff in the repository, c5def5 in the file; description is "" in the repository\. Fix: /m,
  );
  assert.match(result.output, /only in the repository, left untouched: wontfix/);
  assert.match(result.output, /sync_labels: 2 finding/);
  assert.deepEqual(calls(), []);
});

test("sync_labels --apply creates and edits, and never deletes", () => {
  const { root, env, calls } = setup(WANTED, [
    { name: "type:bug", color: "d73a4a", description: "A bug" },
    { name: "area:site", color: "c5def5", description: "Old words" },
    { name: "wontfix", color: "ffffff", description: "" },
  ]);
  const result = runScript("sync_labels.ts", ["--apply"], root, env);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /sync_labels: applied create area:entry, edit area:site\n$/);
  assert.deepEqual(calls(), [
    "label|create|area:entry|--color|c5def5|--description|An entry|--force|",
    "label|edit|area:site|--color|c5def5|--description|The site|",
  ]);
});

test("sync_labels takes names that differ in letter case as one label, and renames it", () => {
  const wanted = [
    { name: "Bug", color: "d73a4a", description: "A bug" },
    { name: "area:Site", color: "c5def5", description: "The site" },
  ];
  const { root, env, calls } = setup(wanted, [
    { name: "bug", color: "d73a4a", description: "A bug" },
    { name: "AREA:site", color: "ffffff", description: "The site" },
  ]);
  const result = runScript("sync_labels.ts", [], root, env);
  assert.equal(result.code, 1, result.output);
  assert.equal(
    result.output.replaceAll(/ Fix: [^\n]*/g, ""),
    [
      '.github/labels.json: label-case: label "Bug" is named "bug" in the repository; the two differ in letter case only.',
      '.github/labels.json: label-case: label "area:Site" is named "AREA:site" in the repository; the two differ in letter case only.',
      '.github/labels.json: label-differs: label "area:Site" color is ffffff in the repository, c5def5 in the file.',
      "sync_labels: 3 finding(s)",
      "",
    ].join("\n"),
  );
  assert.deepEqual(calls(), []);

  const applied = runScript("sync_labels.ts", ["--apply"], root, env);
  assert.equal(applied.code, 0, applied.output);
  assert.equal(
    applied.output,
    "sync_labels: applied rename bug to Bug, rename AREA:site to area:Site\n",
  );
  // The label is addressed by the name it has, and nothing is created.
  assert.deepEqual(calls(), [
    "label|edit|bug|--name|Bug|--color|d73a4a|--description|A bug|",
    "label|edit|AREA:site|--name|area:Site|--color|c5def5|--description|The site|",
  ]);
});

test("sync_labels takes a description of 100 characters and refuses one of 101", () => {
  const label = (length: number) => [
    { name: "long", color: "0e8a16", description: "y".repeat(length) },
  ];
  const fits = setup(label(100), label(100));
  const accepted = runScript("sync_labels.ts", [], fits.root, fits.env);
  assert.equal(accepted.code, 0, accepted.output);
  assert.equal(accepted.output, "sync_labels: ok\n");
  // Refused before the listing: this stand-in has no remote.json to answer with.
  const over = setup(label(101));
  const refused = runScript("sync_labels.ts", ["--apply"], over.root, over.env);
  assert.equal(refused.code, 2, refused.output);
  assert.match(refused.output, /label "long" description is 101 characters; GitHub allows 100/);
  assert.deepEqual(over.calls(), []);
});

test("sync_labels exits 2 when gh fails or prints something else", () => {
  const failing = setup(WANTED);
  const refused = runScript("sync_labels.ts", [], failing.root, failing.env);
  assert.equal(refused.code, 2, refused.output);
  assert.match(refused.output, /gh label list .* exited 4: HTTP 401: Bad credentials/);

  const odd = setup(WANTED, { message: "Not Found" });
  assert.equal(runScript("sync_labels.ts", ["--apply"], odd.root, odd.env).code, 2);
  assert.deepEqual(odd.calls(), []);
});

test("sync_labels rejects a malformed declaration before any gh call", () => {
  const cases: [unknown, RegExp][] = [
    [
      [{ name: "long", color: "0e8a16", description: "y".repeat(101) }],
      /label "long" description is 101 characters/,
    ],
    [[{ name: "bad", color: "#0e8a16", description: "x" }], /color must be 6 hex digits/],
    [[{ name: "bare", color: "0e8a16" }], /label "bare" needs a string "description"/],
    [[{ name: "--repo", color: "0e8a16", description: "x" }], /must not be empty or start with -/],
    [[WANTED[0], WANTED[0]], /label "type:bug" is declared twice/],
    [[WANTED[0], { ...WANTED[0], name: "Type:Bug" }], /label "Type:Bug" is declared twice/],
    [{ labels: [] }, /expected an array of labels/],
  ];
  for (const [wanted, problem] of cases) {
    // No remote.json: a gh call would fail with the stub's own message instead.
    const { root, env } = setup(wanted);
    const result = runScript("sync_labels.ts", [], root, env);
    assert.equal(result.code, 2, result.output);
    assert.match(result.output, problem);
  }
  const { root, env } = setup(WANTED, []);
  assert.equal(runScript("sync_labels.ts", ["--force"], root, env).code, 2);
});

// The script reads the declaration only when it runs, and its one caller in
// CI runs after a merge. This runs its validation on the committed file, so
// a bad colour, an overlong description, or a repeated name fails the tests
// of the pull request that writes it.
test("the repository's own .github/labels.json is a declaration sync_labels accepts", () => {
  const declared: unknown = JSON.parse(
    readFileSync(new URL("../.github/labels.json", import.meta.url), "utf8"),
  );
  // The stand-in answers with the same labels: nothing differs, nothing is written.
  const { root, env, calls } = setup(declared, declared);
  const result = runScript("sync_labels.ts", [], root, env);
  assert.equal(result.code, 0, result.output);
  assert.equal(result.output, "sync_labels: ok\n");
  assert.deepEqual(calls(), []);
});

test("sync_labels prints a label name from the repository on one line", () => {
  const { root, env } = setup(WANTED, [...WANTED, { name: "x\n::error::y", color: "ffffff" }]);
  const result = runScript("sync_labels.ts", [], root, env);
  assert.equal(result.code, 0, result.output);
  assert.equal(
    result.output,
    "sync_labels: only in the repository, left untouched: x\\n::error::y\nsync_labels: ok\n",
  );
});
