import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type FileSpec, gitInit, makeTree, runScript } from "./lib/testing.ts";

const ENTRY = "skills/solo-library";

/** A clean entry's main file; the options replace or extend its parts. */
function skill(
  options: { name?: string; top?: string; metadata?: string; body?: string } = {},
): string {
  return [
    "---",
    `name: ${options.name ?? "solo-library"}`,
    'description: "[HARNESS.md] A complete harness design for a small public library."',
    options.top ?? "license: Apache-2.0",
    "metadata:",
    "  type: harness-design",
    options.metadata ?? "  tags: open-source, library",
    "---",
    "",
    "# Solo library",
    "",
    options.body ?? "Text.",
    "",
  ].join("\n");
}

/** Runs the check on a repository holding `files`, the way `just hub-check` does. */
function check(files: Record<string, FileSpec>, args: string[] = []) {
  const root = makeTree(files);
  gitInit(root);
  const result = runScript("check_hub.ts", args, root);
  return { ...result, lines: result.output.trimEnd().split("\n") };
}

/** Asserts that the check fails with exactly one finding, and returns its line. */
function oneFinding(files: Record<string, FileSpec>): string {
  const result = check(files);
  assert.equal(result.code, 1, result.output);
  assert.equal(result.lines.length, 2, result.output);
  assert.equal(result.lines[1], "hub-check: 1 finding(s)");
  return result.lines[0] ?? "";
}

function passes(files: Record<string, FileSpec>): void {
  assert.deepEqual(check(files), { code: 0, output: "hub-check: ok\n", lines: ["hub-check: ok"] });
}

// ---------------------------------------------------------------------------
// Clean cases

test("an empty skills/ with its placeholder passes", () => {
  passes({ "skills/.gitkeep": "", "README.md": "# Hub\n", "README.zh.md": "# Hub\n" });
});

test("a clean entry passes and prints only the summary", () => {
  passes({
    [`${ENTRY}/SKILL.md`]: skill({
      metadata:
        '  version: "1"\n  tags: open-source, library ,solo\n  based-on: https://example.com/a, http://example.org/b?x=1',
      body: "See [gates](references/gates.md) and <https://example.com/guide>.",
    }),
    [`${ENTRY}/references/gates.md`]:
      "Run [the check](../scripts/check.sh), then [back](../SKILL.md).\n",
    [`${ENTRY}/scripts/check.sh`]: "#!/bin/sh\n",
    "README.md": "# Hub\n",
  });
});

test("the repository root can be given as an argument", () => {
  const root = makeTree({ [`${ENTRY}/SKILL.md`]: skill({ top: "owner: me" }) });
  gitInit(root);
  const elsewhere = makeTree({});
  const result = runScript("check_hub.ts", [root], elsewhere);
  assert.equal(result.code, 1);
  assert.match(result.output, /^skills\/solo-library\/SKILL\.md:4: format\/key-unknown: /);
});

// ---------------------------------------------------------------------------
// What skills/ may hold

test("a stray file beside the entries fails", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill(), "skills/README.md": "# Hub\n" });
  assert.match(line, /^skills\/README\.md: hub\/entries-only: .* Fix: /);
});

test("a symbolic link or a dot-named directory in skills/ is not an entry", () => {
  const result = check({
    [`${ENTRY}/SKILL.md`]: skill(),
    "skills/alias": { symlink: "solo-library" },
    "skills/.cache/SKILL.md": skill(),
  });
  assert.equal(result.code, 1);
  assert.deepEqual(
    result.lines.map((line) => line.split(": ").slice(0, 2).join(": ")),
    [
      "skills/.cache: hub/entries-only",
      "skills/alias: hub/entries-only",
      "hub-check: 2 finding(s)",
    ],
  );
});

test("the placeholder fails once an entry exists", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill(), "skills/.gitkeep": "" });
  assert.match(line, /^skills\/\.gitkeep: hub\/entries-only: .* Fix: delete/);
});

// ---------------------------------------------------------------------------
// Clean under the format: errors and warnings both fail

test("a name that differs from the directory fails with the validator's finding", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill({ name: "solo-lib" }) });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:2: format\/name-directory: /);
  assert.match(line, /solo-lib`.*solo-library`/);
});

test("a directory without a main file fails", () => {
  const line = oneFinding({ [`${ENTRY}/HARNESS.md`]: skill() });
  assert.match(line, /^skills\/solo-library:1: format\/main-file-missing: /);
});

test("a validator warning fails the entry", () => {
  const order = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ body: "## Gates\n\n## Context" }),
  });
  assert.match(order, /^skills\/solo-library\/SKILL\.md:14: format\/section-order: /);
  const title = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill().replace("# Solo library", "Solo library"),
  });
  assert.match(title, /format\/title-missing: /);
});

test("a file no link reaches fails", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill(), [`${ENTRY}/scripts/check.sh`]: "x" });
  assert.match(line, /^skills\/solo-library\/scripts\/check\.sh:1: format\/file-unreachable: /);
});

test("tags written as a list fail with the validator's finding alone", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill({ metadata: "  tags: [a, b]" }) });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:7: format\/metadata-value: /);
});

// ---------------------------------------------------------------------------
// Hub metadata

test("an entry without a licence fails", () => {
  for (const top of ["compatibility: any", 'license: " "', 'license: ""', "license: ''"]) {
    const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill({ top }) });
    assert.match(line, /^skills\/solo-library\/SKILL\.md:\d+: hub\/license: .* Fix: /);
  }
});

test("an entry without tags fails and says what reads them", () => {
  const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill({ metadata: '  version: "1"' }) });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:5: hub\/tags: /);
  assert.match(line, /search and filters/);
});

test("an empty tag item fails naming the key", () => {
  for (const tags of ["open-source,,library", "open-source, library,", '""']) {
    const line = oneFinding({ [`${ENTRY}/SKILL.md`]: skill({ metadata: `  tags: ${tags}` }) });
    assert.match(
      line,
      /^skills\/solo-library\/SKILL\.md:7: hub\/tags: .*`metadata\.tags` is empty/,
    );
  }
});

test("a repeated tag fails naming it, once", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ metadata: "  tags: library, solo ,library,library" }),
  });
  assert.match(line, /hub\/tags: The tag `library` appears more than once/);
});

test("a tag outside the character rules fails naming it", () => {
  for (const tag of ["Open-Source", "open source", "open_source", "open--source", "-open"]) {
    const line = oneFinding({
      [`${ENTRY}/SKILL.md`]: skill({ metadata: `  tags: library, ${tag}` }),
    });
    assert.ok(line.includes(`hub/tags: The tag \`${tag}\``), line);
  }
});

test("provenance that is not an http(s) URL fails naming the value", () => {
  for (const value of ["my earlier project", "ftp://example.com/a", "example.com/a", "https://"]) {
    const line = oneFinding({
      [`${ENTRY}/SKILL.md`]: skill({ metadata: `  tags: library\n  based-on: ${value}` }),
    });
    assert.ok(line.includes(`hub/based-on: The item \`${value}\``), line);
    assert.match(line, /^skills\/solo-library\/SKILL\.md:8: /);
  }
});

test("a URL that contains a comma is split there", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({
      metadata: "  tags: library\n  based-on: https://example.com/a,b",
    }),
  });
  assert.match(line, /hub\/based-on: The item `b`/);
});

test("an empty provenance item fails", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({
      metadata: "  tags: library\n  based-on: https://example.com/a,",
    }),
  });
  assert.match(line, /hub\/based-on: An item of `metadata\.based-on` is empty/);
});

test("a metadata key the hub does not define fails", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ metadata: "  tags: library\n  author: someone" }),
  });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:8: hub\/metadata-key: `metadata\.author`/);
});

// ---------------------------------------------------------------------------
// Links stay inside the entry

test("a relative link out of the entry fails with file, line, and target", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [the format](../../spec/spec.md)." }),
    "spec/spec.md": "# Spec\n",
  });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:12: hub\/link-outside: /);
  assert.ok(line.includes("`../../spec/spec.md`"), line);
});

test("a link to another entry from a reached file fails naming that file", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [gates](references/gates.md)." }),
    [`${ENTRY}/references/gates.md`]: "x\n\n[other](../../production/SKILL.md)\n",
    "skills/production/SKILL.md": skill({ name: "production" }),
  });
  assert.match(line, /^skills\/solo-library\/references\/gates\.md:3: hub\/link-outside: /);
});

// ---------------------------------------------------------------------------
// Files an entry does not hold

test("index.html directly in the entry fails although a link reaches it", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [page](index.html)." }),
    [`${ENTRY}/index.html`]: "<p>x</p>\n",
  });
  assert.match(line, /^skills\/solo-library\/index\.html: hub\/index-html: .*entry's own page/);
});

test("index.html in a subdirectory of the entry is allowed", () => {
  passes({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [page](assets/index.html)." }),
    [`${ENTRY}/assets/index.html`]: "<p>x</p>\n",
  });
});

test("a symbolic link in an entry fails although a link reaches it", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [notes](notes.md) and [real](real.md)." }),
    [`${ENTRY}/real.md`]: "x\n",
    [`${ENTRY}/notes.md`]: { symlink: "real.md" },
  });
  assert.match(line, /^skills\/solo-library\/notes\.md: hub\/symlink: /);
});

test("a dot-named file or directory in an entry fails, at any depth", () => {
  const result = check({
    [`${ENTRY}/SKILL.md`]: skill({ body: "See [a](assets/a.txt)." }),
    [`${ENTRY}/.mcp.json`]: "{}",
    [`${ENTRY}/assets/a.txt`]: "x",
    [`${ENTRY}/assets/.cache/data.json`]: "{}",
  });
  assert.equal(result.code, 1);
  assert.deepEqual(
    result.lines.map((line) => line.split(": ").slice(0, 2).join(": ")),
    [
      "skills/solo-library/.mcp.json: hub/dot-name",
      "skills/solo-library/assets/.cache: hub/dot-name",
      "hub-check: 2 finding(s)",
    ],
  );
});

// ---------------------------------------------------------------------------
// Skills outside skills/ stay hidden from installers

const projectSkill = (frontmatter: string): string => `---\n${frontmatter}\n---\n\n# Review\n`;

test("a project skill without the internal marker fails and says why", () => {
  const cases = [
    "name: review\ndescription: Reviews a change.",
    "name: review\ndescription: Reviews a change.\nmetadata:\n  internal: false",
    'name: review\ndescription: Reviews a change.\nmetadata:\n  internal: "yes"',
    "name: review\ndescription: Reviews a change.\nmetadata:\n  internal: 1",
    "name: review\ndescription: Reviews a change.\nmetadata: internal",
    "name: [unclosed",
  ];
  for (const frontmatter of cases) {
    const line = oneFinding({
      "skills/.gitkeep": "",
      ".agents/skills/review/SKILL.md": projectSkill(frontmatter),
    });
    assert.match(
      line,
      /^\.agents\/skills\/review\/SKILL\.md:\d+: hub\/internal-skill: /,
      frontmatter,
    );
    assert.match(line, /third-party skill installers scan/);
    // The value is quoted: a metadata value is a string.
    assert.match(
      line,
      /Fix: add `internal: "true"` under `metadata` .*` {2}internal: "true"` on the next/,
    );
  }
});

test("a SKILL.md without frontmatter outside skills/ fails, wherever it sits", () => {
  const result = check({
    "skills/.gitkeep": "",
    "SKILL.md": "# Root\n",
    "docs/examples/demo/SKILL.md": "# Demo\n",
  });
  assert.equal(result.code, 1);
  assert.deepEqual(
    result.lines.map((line) => line.split(": ").slice(0, 2).join(": ")),
    [
      "SKILL.md:1: hub/internal-skill",
      "docs/examples/demo/SKILL.md:1: hub/internal-skill",
      "hub-check: 2 finding(s)",
    ],
  );
});

test("the internal marker as true, 'true', or '1' passes", () => {
  for (const value of ["true", '"true"', '"1"']) {
    passes({
      "skills/.gitkeep": "",
      ".agents/skills/review/SKILL.md": projectSkill(
        `name: review\ndescription: Reviews a change.\nmetadata:\n  internal: ${value}`,
      ),
      // Git lists a link to a directory as one path, so it is not read twice.
      ".claude/skills/review": { symlink: "../../.agents/skills/review" },
    });
  }
});

test("a symlinked SKILL.md outside skills/ fails, whatever it points to", () => {
  const marked = projectSkill(
    'name: review\ndescription: Reviews a change.\nmetadata:\n  internal: "true"',
  );
  const targets: FileSpec[] = [marked, ""].map((content) => ({
    symlink: `${makeTree({ "outside.md": content })}/outside.md`,
  }));
  // Inside the repository, to a file that carries the marker, and to nothing.
  targets.push({ symlink: "REVIEW.md" }, { symlink: "gone.md" });
  for (const target of targets) {
    const line = oneFinding({
      "skills/.gitkeep": "",
      ".agents/skills/review/REVIEW.md": marked,
      ".agents/skills/review/SKILL.md": target,
    });
    assert.match(
      line,
      /^\.agents\/skills\/review\/SKILL\.md: hub\/internal-skill: .* is a symbolic link, so its `metadata\.internal` cannot be checked here; .* Fix: replace the link with a regular file and add `internal: "true"`/,
    );
  }
});

test("a file that cannot be opened is a finding in its own words, with paths from the root", (t) => {
  // The superuser opens a file whatever its mode says.
  if (process.getuid?.() === 0) return t.skip("runs as root");
  const cases: [string, RegExp][] = [
    [
      `${ENTRY}/SKILL.md`,
      /^skills\/solo-library: hub\/unreadable: `skills\/solo-library\/SKILL\.md` could not be read: the system refused to open it \(EACCES\)\. Fix: fix its permissions /,
    ],
    [
      ".agents/skills/review/SKILL.md",
      /^\.agents\/skills\/review\/SKILL\.md: hub\/unreadable: `\.agents\/skills\/review\/SKILL\.md` could not be read: .*\(EACCES\)\. Fix: fix its permissions /,
    ],
  ];
  for (const [locked, expected] of cases) {
    const root = makeTree({
      [`${ENTRY}/SKILL.md`]: skill(),
      ".agents/skills/review/SKILL.md": projectSkill(
        'name: review\ndescription: Reviews.\nmetadata:\n  internal: "true"',
      ),
    });
    gitInit(root);
    chmodSync(join(root, locked), 0o000);
    const result = runScript("check_hub.ts", [], root);
    assert.equal(result.code, 1, result.output);
    const lines = result.output.trimEnd().split("\n");
    assert.equal(lines.length, 2, result.output);
    assert.match(lines[0] ?? "", expected);
    // Neither the advice for a parser's limit nor a path of this machine.
    assert.ok(!result.output.includes("simplify") && !result.output.includes(root), result.output);
  }
});

test("a SKILL.md that git ignores is not checked", () => {
  passes({
    "skills/.gitkeep": "",
    ".gitignore": "node_modules/\n",
    "node_modules/some-package/SKILL.md": "# Not ours\n",
  });
});

test("an entry needs no internal marker, and a project skill is checked beside it", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill(),
    ".agents/skills/review/SKILL.md": projectSkill("name: review\ndescription: Reviews."),
  });
  assert.match(line, /^\.agents\/skills\/review\/SKILL\.md:1: hub\/internal-skill: /);
});

// ---------------------------------------------------------------------------
// Arguments and failures of the check itself

test("every finding of a run is printed, one per line, before the summary", () => {
  const result = check({
    [`${ENTRY}/SKILL.md`]: skill({
      top: "owner: me",
      metadata: "  author: someone",
      body: "See [up](../x.md).",
    }),
    [`${ENTRY}/.env.example`]: "",
  });
  assert.equal(result.code, 1);
  assert.deepEqual(
    result.lines.map((line) => line.split(": ").slice(0, 2).join(": ")),
    [
      "skills/solo-library/SKILL.md:4: format/key-unknown",
      "skills/solo-library/SKILL.md:1: hub/license",
      "skills/solo-library/SKILL.md:7: hub/metadata-key",
      "skills/solo-library/SKILL.md:5: hub/tags",
      "skills/solo-library/SKILL.md:12: hub/link-outside",
      "skills/solo-library/.env.example: hub/dot-name",
      "hub-check: 6 finding(s)",
    ],
  );
  for (const line of result.lines.slice(0, -1)) assert.match(line, / Fix: \S/);
});

test("bad arguments exit 2 and check nothing", () => {
  const root = makeTree({ "skills/.gitkeep": "", "notes.txt": "x" });
  gitInit(root);
  for (const args of [["--strict"], [root, root], ["no-such-directory"], ["notes.txt"]]) {
    const result = runScript("check_hub.ts", args, root);
    assert.equal(result.code, 2, args.join(" "));
    assert.match(result.output, /^error: /);
    assert.doesNotMatch(result.output, /hub-check:/);
  }
});

test("--help prints the usage and exits 0", () => {
  const result = runScript("check_hub.ts", ["--help"], makeTree({}));
  assert.equal(result.code, 0);
  assert.match(result.output, /^usage: node scripts\/check_hub\.ts/);
});

test("a directory without skills/ is not a repository root: exit 2", () => {
  const root = makeTree({ "README.md": "# Hub\n" });
  gitInit(root);
  const result = runScript("check_hub.ts", [], root);
  assert.equal(result.code, 2);
  assert.match(result.output, /^error: .*no skills\/ directory/);
});

test("a failing git is a failure of the check, not a pass: exit 2", () => {
  // No `git init`: the list of tracked files cannot be read.
  const root = makeTree({ "skills/.gitkeep": "" });
  const result = runScript("check_hub.ts", [], root, { GIT_CEILING_DIRECTORIES: root });
  assert.equal(result.code, 2);
  assert.match(result.output, /^error: git ls-files exited/);
});

// ---------------------------------------------------------------------------
// What an entry holds cannot forge output or stop the run

test("text from an entry is printed on one line with control characters escaped", () => {
  const line = oneFinding({
    [`${ENTRY}/SKILL.md`]: skill({
      metadata: '  tags: a\n  "x\\nhub-check: ok\\n::error file=a::b\\u2028c\\e[0m": "v"',
    }),
  });
  assert.match(line, /^skills\/solo-library\/SKILL\.md:8: hub\/metadata-key: /);
  assert.ok(
    line.includes("`metadata.x\\nhub-check: ok\\n::error file=a::b\\u2028c\\x1b[0m`"),
    line,
  );
});

test("a file name that starts with a workflow command does not start the line", () => {
  const line = oneFinding({ "skills/.gitkeep": "", "::error title=x::y/SKILL.md": "# X\n" });
  assert.match(line, /^\.\/::error title=x::y\/SKILL\.md:1: hub\/internal-skill: /);
});

test("an entry the validator cannot take is one finding, and the other entries are still checked", () => {
  const other = {
    "skills/zz-other/SKILL.md": skill({ name: "zz-other", metadata: '  tags: a\n  owner: "me"' }),
  };
  const otherLine = /^skills\/zz-other\/SKILL\.md:8: hub\/metadata-key: /;
  const aliases = (alias: string): string => `[${Array(10).fill(alias).join(", ")}]`;
  const cases: [string, string, RegExp][] = [
    [
      "a link with a name longer than a file system allows",
      skill({ body: `[x](${"a".repeat(300)}.md)` }),
      /^skills\/solo-library\/SKILL\.md:12: format\/link-missing: /,
    ],
    [
      "a link with a null byte",
      skill({ body: "[x](a%00b.md)" }),
      /^skills\/solo-library\/SKILL\.md:12: format\/link-missing: .*`a\\x00b\.md`/,
    ],
    [
      "aliases nested beyond what the parser expands",
      skill({
        top: `license: Apache-2.0\na: &a ${aliases("x")}\nb: &b ${aliases("*a")}\nc: &c ${aliases("*b")}\nd: ${aliases("*c")}`,
      }),
      /^skills\/solo-library\/SKILL\.md:2: format\/frontmatter-invalid: .*Excessive alias count/,
    ],
    [
      "quotations nested deeper than the stack",
      skill({ body: `${">".repeat(20000)} x` }),
      /^skills\/solo-library: hub\/unreadable: The entry could not be validated: .*`RangeError: Maximum call stack size exceeded`\. Fix: simplify /,
    ],
  ];
  for (const [what, main, expected] of cases) {
    const result = check({ [`${ENTRY}/SKILL.md`]: main, ...other });
    assert.equal(result.code, 1, `${what}:\n${result.output.slice(0, 2000)}`);
    assert.equal(result.lines.length, 3, what);
    assert.match(result.lines[0] ?? "", expected, what);
    assert.match(result.lines[1] ?? "", otherLine, what);
    assert.equal(result.lines[2], "hub-check: 2 finding(s)", what);
  }
});

test("a second SKILL.md inside an entry fails, in any letter case and although a link reaches it", () => {
  const result = check({
    [`${ENTRY}/SKILL.md`]: skill({ body: "[a](sub/SKILL.md) [b](other/Skill.md)" }),
    [`${ENTRY}/sub/SKILL.md`]: "---\nname: sub\ndescription: Another skill.\n---\n",
    [`${ENTRY}/other/Skill.md`]: "# Other\n",
  });
  assert.equal(result.code, 1, result.output);
  assert.match(
    result.lines[0] ?? "",
    /^skills\/solo-library\/other\/Skill\.md: hub\/nested-skill: /,
  );
  assert.match(result.lines[1] ?? "", /^skills\/solo-library\/sub\/SKILL\.md: hub\/nested-skill: /);
  assert.match(result.lines[1] ?? "", /Fix: rename it/);
  assert.equal(result.lines[2], "hub-check: 2 finding(s)");
});

test("provenance without `//` or with credentials is not a URL the hub takes", () => {
  for (const item of [
    "https:example.com",
    "https://user:pass@example.com/",
    "http://user@example.com/a",
  ]) {
    const line = oneFinding({
      [`${ENTRY}/SKILL.md`]: skill({ metadata: `  tags: a\n  based-on: "${item}"` }),
    });
    assert.match(line, /^skills\/solo-library\/SKILL\.md:8: hub\/based-on: /, item);
    assert.ok(line.includes(`\`${item}\``), line);
  }
});

test("a skill.md in another letter case outside skills/ needs the internal marker too", () => {
  const line = oneFinding({ "skills/.gitkeep": "", "tools/review/skill.md": "# Review\n" });
  assert.match(line, /^tools\/review\/skill\.md:1: hub\/internal-skill: /);
  passes({
    "skills/.gitkeep": "",
    "tools/review/Skill.MD": projectSkill(
      "name: review\ndescription: R.\nmetadata:\n  internal: true",
    ),
  });
});
