import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseFrontmatter, type Validation, validateHarnessMd } from "./harness_md.ts";
import { type FileSpec, makeTree } from "./testing.ts";

const NAME = "my-design";

/** A conforming main file; `frontmatter` and `body` replace the default parts. */
function skill(
  options: { frontmatter?: string; body?: string; extra?: string; metadata?: string } = {},
): string {
  const frontmatter =
    options.frontmatter ??
    [
      `name: ${NAME}`,
      'description: "[HARNESS.md] A design for small libraries."',
      ...(options.extra === undefined ? [] : [options.extra]),
      "metadata:",
      options.metadata ?? "  type: harness-design",
    ].join("\n");
  return `---\n${frontmatter}\n---\n${options.body ?? "\n# My design\n\nText.\n"}`;
}

/** Validates a directory named `my-design` holding `files`. */
function validate(files: Record<string, FileSpec>, directory = NAME): Validation {
  const tree: Record<string, FileSpec> = {};
  for (const [path, spec] of Object.entries(files)) tree[`${directory}/${path}`] = spec;
  return validateHarnessMd(join(makeTree(tree), directory));
}

function codes(result: Validation): string[] {
  return result.findings.map((finding) => finding.code);
}

/** `file:line code` for each finding, for the tests that care where a finding points. */
function places(result: Validation): string[] {
  return result.findings.map((finding) => `${finding.file}:${finding.line} ${finding.code}`);
}

function only(result: Validation, code: string) {
  assert.deepEqual(codes(result), [code]);
  const finding = result.findings[0];
  assert.ok(finding);
  return finding;
}

const INVALID_UTF8 = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]);

// ---------------------------------------------------------------------------
// The clean case and the harmless variations

test("a conforming directory has no finding", () => {
  const result = validate({
    "SKILL.md": skill({
      body: "\n# My design\n\nSee [gates](references/gates.md).\n\n## Context\n\n## Gates\n",
    }),
    "references/gates.md": "Run [the check](../scripts/check.py).\n",
    "scripts/check.py": "print('ok')\n",
  });
  assert.deepEqual(result.findings, []);
  assert.equal(result.frontmatter?.keys.get("name")?.value, NAME);
  assert.equal(result.frontmatter?.metadata.get("type")?.value, "harness-design");
});

test("a block scalar description carries the marker", () => {
  const result = validate({
    "SKILL.md": skill({
      frontmatter: `name: ${NAME}\ndescription: >-\n  [HARNESS.md] A design\n  on two lines.\nmetadata:\n  type: harness-design`,
    }),
  });
  assert.deepEqual(result.findings, []);
});

test("a BOM, CRLF endings, and spaces after a delimiter are accepted", () => {
  const text = `﻿${skill().replace("---\n", "--- \t\n").replaceAll("\n", "\r\n")}`;
  assert.deepEqual(validate({ "SKILL.md": text }).findings, []);
});

test("findings carry a severity, a problem, and a fix", () => {
  const finding = only(validate({ "SKILL.md": skill({ extra: "tags: a, b" }) }), "key-unknown");
  assert.equal(finding.severity, "warning");
  assert.equal(finding.file, "SKILL.md");
  assert.equal(finding.line, 4);
  assert.match(finding.problem, /tags/);
  assert.match(finding.fix, /metadata/);
});

// ---------------------------------------------------------------------------
// Errors

test("encoding-invalid: the main file is the only finding", () => {
  const root = makeTree({ [`${NAME}/SKILL.md`]: "", [`${NAME}/stray.txt`]: "x" });
  writeFileSync(join(root, NAME, "SKILL.md"), INVALID_UTF8);
  const finding = only(validateHarnessMd(join(root, NAME)), "encoding-invalid");
  assert.equal(finding.severity, "error");
  assert.equal(`${finding.file}:${finding.line}`, "SKILL.md:1");
});

test("encoding-invalid: a reached file is reported and the rest is still checked", () => {
  const root = makeTree({
    [`${NAME}/SKILL.md`]: skill({ body: "\n# T\n\n[a](bad.md) [b](gone.md)\n" }),
    [`${NAME}/bad.md`]: "",
    [`${NAME}/stray.txt`]: "x",
  });
  writeFileSync(join(root, NAME, "bad.md"), INVALID_UTF8);
  assert.deepEqual(places(validateHarnessMd(join(root, NAME))), [
    "SKILL.md:10 link-missing",
    "bad.md:1 encoding-invalid",
    "stray.txt:1 file-unreachable",
  ]);
});

test("main-file-missing: a directory without SKILL.md gets that finding alone", () => {
  const finding = only(
    validate({ "README.md": "# Hi\n", "HARNESS.md": skill() }),
    "main-file-missing",
  );
  assert.equal(finding.severity, "error");
  assert.equal(`${finding.file}:${finding.line}`, ":1");
});

test("main-file-missing: a main file linked from outside the directory is not opened", () => {
  const root = makeTree({
    "outside.md": skill(),
    [`${NAME}/SKILL.md`]: { symlink: "../outside.md" },
  });
  only(validateHarnessMd(join(root, NAME)), "main-file-missing");
});

test("frontmatter-missing: a file of one paragraph also lacks a title, and nothing else", () => {
  const result = validate({ "SKILL.md": "Only a paragraph.\n" });
  assert.deepEqual(places(result), ["SKILL.md:1 frontmatter-missing", "SKILL.md:1 title-missing"]);
  assert.equal(result.findings[0]?.severity, "error");
  assert.equal(result.frontmatter, undefined);
});

test("frontmatter-invalid: an unclosed frontmatter is the only finding", () => {
  const result = validate({
    "SKILL.md": `---\nname: ${NAME}\n\n# Title\n\n[x](gone.md)\n`,
    "stray.txt": "x",
  });
  const finding = only(result, "frontmatter-invalid");
  assert.equal(finding.line, 1);
  assert.deepEqual(result.links, []);
});

test("frontmatter-invalid: empty, not a mapping, or not YAML", () => {
  for (const frontmatter of ["", "- a\n- b", "just text", "name: [unclosed"]) {
    const result = validate({ "SKILL.md": `---\n${frontmatter}\n---\n\n# Title\n` });
    assert.equal(only(result, "frontmatter-invalid").severity, "error", frontmatter);
  }
});

test("frontmatter-invalid: an unquoted marker prefix gets its own advice", () => {
  const result = validate({
    "SKILL.md": skill({
      frontmatter: `name: ${NAME}\ndescription: [HARNESS.md] A design\nmetadata:\n  type: harness-design`,
    }),
  });
  const finding = only(result, "frontmatter-invalid");
  assert.match(finding.fix, /quote/);
  assert.match(finding.fix, /block scalar/);
});

test("key-missing: name absent, null, empty, or blank", () => {
  for (const line of ["", "name:", 'name: ""', 'name: "  "']) {
    const frontmatter = `${line}\ndescription: "[HARNESS.md] x"\nmetadata:\n  type: harness-design`;
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "key-missing");
    assert.equal(finding.severity, "error");
    assert.match(finding.problem, /`name`/);
  }
});

test("key-missing: an absent or empty description is not also a missing marker", () => {
  for (const line of ["", 'description: ""']) {
    const frontmatter = `name: ${NAME}\n${line}\nmetadata:\n  type: harness-design`;
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "key-missing");
    assert.match(finding.problem, /`description`/);
  }
});

test("key-type: a defined key that is not a string", () => {
  const cases = [
    `name: 12\ndescription: "[HARNESS.md] x"`,
    `name: ${NAME}\ndescription: [a, b]`,
    `name: ${NAME}\ndescription: "[HARNESS.md] x"\nlicense: true`,
    `name: ${NAME}\ndescription: "[HARNESS.md] x"\nlicense:`,
    `name: ${NAME}\ndescription: "[HARNESS.md] x"\ncompatibility: 3`,
    `name: ${NAME}\ndescription: "[HARNESS.md] x"\nallowed-tools: [Read]`,
  ];
  for (const head of cases) {
    const frontmatter = `${head}\nmetadata:\n  type: harness-design`;
    // A list of tools is `key-type` alone: neither `key-allowed-tools` nor `key-unknown`.
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "key-type");
    assert.equal(finding.severity, "error", head);
  }
});

test("key-duplicate: a top-level key written twice", () => {
  const result = validate({ "SKILL.md": skill({ extra: "license: MIT\nlicense: MIT" }) });
  const finding = only(result, "key-duplicate");
  assert.equal(finding.severity, "error");
  assert.equal(finding.line, 5);
});

test("name-format: characters, hyphens at the ends, and doubled hyphens", () => {
  for (const name of ["my_design", "My-Design", "-design", "design-", "my--design"]) {
    const frontmatter = `name: "${name}"\ndescription: "[HARNESS.md] x"\nmetadata:\n  type: harness-design`;
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }, name), "name-format");
    assert.equal(finding.severity, "error", name);
  }
});

test("name-length: 64 characters pass and 65 do not", () => {
  for (const [length, expected] of [
    [64, []],
    [65, ["name-length"]],
  ] as const) {
    const name = "a".repeat(length);
    const frontmatter = `name: ${name}\ndescription: "[HARNESS.md] x"\nmetadata:\n  type: harness-design`;
    assert.deepEqual(codes(validate({ "SKILL.md": skill({ frontmatter }) }, name)), expected);
  }
});

test("name-directory: the finding names both", () => {
  const finding = only(validate({ "SKILL.md": skill() }, "team-harness"), "name-directory");
  assert.equal(finding.severity, "error");
  assert.match(finding.problem, /my-design/);
  assert.match(finding.problem, /team-harness/);
});

test("description-length: counted in code points, 1024 pass and 1025 do not", () => {
  const withLength = (length: number, filler: string): Validation => {
    const description = `[HARNESS.md]${filler.repeat(length - 12)}`;
    const frontmatter = `name: ${NAME}\ndescription: "${description}"\nmetadata:\n  type: harness-design`;
    return validate({ "SKILL.md": skill({ frontmatter }) });
  };
  assert.deepEqual(codes(withLength(1024, "a")), []);
  assert.equal(only(withLength(1025, "a"), "description-length").severity, "error");
  // 600 Chinese characters are more than 1024 bytes and still within the limit.
  assert.deepEqual(codes(withLength(600, "设")), []);
  // A character outside the basic plane is two UTF-16 units and one code point.
  assert.deepEqual(codes(withLength(1024, "𝒳")), []);
});

test("compatibility-length: empty or over 500 characters", () => {
  for (const [value, expected] of [
    ["", ["compatibility-length"]],
    ["a".repeat(500), []],
    ["a".repeat(501), ["compatibility-length"]],
  ] as const) {
    const result = validate({ "SKILL.md": skill({ extra: `compatibility: "${value}"` }) });
    assert.deepEqual(codes(result), expected);
  }
});

test("marker-prefix: a description without the exact prefix", () => {
  for (const description of ["A harness design for small libraries.", "[harness.md] x"]) {
    const frontmatter = `name: ${NAME}\ndescription: "${description}"\nmetadata:\n  type: harness-design`;
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "marker-prefix");
    assert.equal(finding.severity, "error");
  }
});

test("marker-type: metadata absent, without type, or with another type", () => {
  const head = `name: ${NAME}\ndescription: "[HARNESS.md] x"`;
  for (const tail of ["", "\nmetadata:\n  version: alpha", "\nmetadata:\n  type: skill"]) {
    const finding = only(
      validate({ "SKILL.md": skill({ frontmatter: head + tail }) }),
      "marker-type",
    );
    assert.equal(finding.severity, "error");
  }
});

test("metadata-value: metadata that is not a mapping is reported alone", () => {
  for (const value of ["harness-design", "", "[a]"]) {
    const frontmatter = `name: ${NAME}\ndescription: "[HARNESS.md] x"\nmetadata: ${value}`;
    const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "metadata-value");
    assert.equal(finding.severity, "error");
  }
});

test("metadata-value: one finding for each value that is not a string", () => {
  const metadata = [
    "  type: harness-design",
    "  tags: [a, b]",
    "  nested:",
    "    key: value",
    "  version: 1.0",
    "  flag: true",
    "  nothing:",
  ].join("\n");
  const result = validate({ "SKILL.md": skill({ metadata }) });
  assert.deepEqual(places(result), [
    "SKILL.md:6 metadata-value",
    "SKILL.md:7 metadata-value",
    "SKILL.md:9 metadata-value",
    "SKILL.md:10 metadata-value",
    "SKILL.md:11 metadata-value",
  ]);
});

// ---------------------------------------------------------------------------
// Warnings

test("key-unknown: a top-level version points to metadata.version", () => {
  const finding = only(validate({ "SKILL.md": skill({ extra: 'version: "1.0"' }) }), "key-unknown");
  assert.equal(finding.severity, "warning");
  assert.match(finding.fix, /metadata\.version/);
});

test("key-allowed-tools: a string value, without key-unknown", () => {
  const result = validate({ "SKILL.md": skill({ extra: "allowed-tools: Read" }) });
  assert.equal(only(result, "key-allowed-tools").severity, "warning");
});

test("link-missing: on the line of the link, in the main file and in a reached file", () => {
  const result = validate({
    "SKILL.md": skill({
      body: "\n# T\n\n[gates](references/gates.md)\n[rules](references/rules.md)\n",
    }),
    "references/rules.md": "a\nb\nc\nd\ne\nf\nSee [missing](missing.md).\n",
  });
  assert.deepEqual(places(result), [
    "SKILL.md:10 link-missing",
    "references/rules.md:7 link-missing",
  ]);
  assert.equal(result.findings[0]?.severity, "warning");
});

test("link-missing: a reference-style link is reported on its definition", () => {
  const result = validate({
    "SKILL.md": skill({
      body: "\n# T\n\n[the gates][g] and [more][m]\n\n[g]: gates.md\n[m]: gone.md\n",
    }),
    "gates.md": "x\n",
  });
  assert.deepEqual(places(result), ["SKILL.md:13 link-missing"]);
});

test("link-missing: a target no file system can hold is missing, not a crash", () => {
  // A path component over 255 bytes, and a null byte written as %00.
  const result = validate({
    "SKILL.md": skill({ body: `\n# T\n\n[long](${"a".repeat(300)}.md)\n[null](a%00b.md)\n` }),
  });
  assert.deepEqual(places(result), ["SKILL.md:10 link-missing", "SKILL.md:11 link-missing"]);
});

test("frontmatter-invalid: aliases nested beyond what the parser expands", () => {
  const list = (alias: string): string => `[${Array(10).fill(alias).join(", ")}]`;
  const frontmatter = [
    `name: ${NAME}`,
    'description: "[HARNESS.md] A design."',
    `a: &a ${list("x")}`,
    `b: &b ${list("*a")}`,
    `c: &c ${list("*b")}`,
    `d: ${list("*c")}`,
    "metadata:",
    "  type: harness-design",
  ].join("\n");
  const finding = only(validate({ "SKILL.md": skill({ frontmatter }) }), "frontmatter-invalid");
  assert.match(finding.problem, /cannot be read as values \(Excessive alias count/);
  assert.equal(parseFrontmatter(`---\n${frontmatter}\n---\n`).status, "invalid");
});

test("file-unreachable: a file no link reaches, at line 1", () => {
  const result = validate({ "SKILL.md": skill(), "scripts/check.py": "x" });
  const finding = only(result, "file-unreachable");
  assert.equal(finding.severity, "warning");
  assert.equal(`${finding.file}:${finding.line}`, "scripts/check.py:1");
});

test("title-missing: no first-level ATX heading in the body", () => {
  for (const body of [
    "\nText.\n",
    "\nTitle\n=====\n",
    "\n## Context\n",
    "\n```\n# in a fence\n```\n",
    "\n#NoSpace\n",
  ]) {
    const finding = only(validate({ "SKILL.md": skill({ body }) }), "title-missing");
    assert.equal(finding.severity, "warning", body);
  }
});

test("title-multiple: reported once however many titles there are", () => {
  const result = validate({ "SKILL.md": skill({ body: "\n# One\n\n# Two\n\n   # Three #\n" }) });
  const finding = only(result, "title-multiple");
  assert.equal(finding.severity, "warning");
  assert.equal(finding.line, 10);
});

test("section-duplicate: once for each repeated name", () => {
  const body = "\n# T\n\n## Gates\n\n## Gates\n\n## Gates ##\n\n## Entropy\n\n## Entropy\n";
  const result = validate({ "SKILL.md": skill({ body }) });
  assert.deepEqual(places(result), [
    "SKILL.md:12 section-duplicate",
    "SKILL.md:18 section-duplicate",
  ]);
  assert.equal(result.findings[0]?.severity, "warning");
});

test("section-order: recommended sections out of the specification's order", () => {
  const body = "\n# T\n\n## Authority\n\n## Custom\n\n## Environment\n\n## Context\n";
  const finding = only(validate({ "SKILL.md": skill({ body }) }), "section-order");
  assert.equal(finding.severity, "warning");
  assert.equal(finding.line, 14);
  assert.match(finding.problem, /Environment/);
  assert.match(finding.problem, /Authority/);
});

test("a closing sequence is no part of a section's name, a trailing word with # is", () => {
  const closed = "\n# T\n\n## Gates ##\n\n## Gates   #   \n\n## Gates#\n\n## Gates #x\n";
  assert.deepEqual(places(validate({ "SKILL.md": skill({ body: closed }) })), [
    "SKILL.md:12 section-duplicate",
  ]);
});

test("a heading line of a megabyte of spaces is read at once", () => {
  const body = `\n# T\n\n## Gates${" ".repeat(1_000_000)}x #\n`;
  const started = Date.now();
  validate({ "SKILL.md": skill({ body }) });
  assert.ok(Date.now() - started < 5000, "the heading took over five seconds");
});

test("several problems are reported in one run, ordered by line", () => {
  const frontmatter = `name: ${NAME}\nowner: me\nmetadata:\n  type: harness-design`;
  const body = "\n# T\n\n## Gates\n\n## Gates\n";
  const result = validate({ "SKILL.md": skill({ frontmatter, body }) });
  assert.deepEqual(places(result), [
    "SKILL.md:1 key-missing",
    "SKILL.md:3 key-unknown",
    "SKILL.md:12 section-duplicate",
  ]);
});

test("findings are ordered main file first, then by path, then by line", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[b](b.md) [a](a/a.md)\n\n[x](gone.md)\n" }),
    "a/a.md": "\n\n[x](gone.md)\n[y](gone-too.md)\n",
    "b.md": "[x](gone.md)\n",
    "Zed.txt": "x",
  });
  assert.deepEqual(places(result), [
    "SKILL.md:12 link-missing",
    "Zed.txt:1 file-unreachable",
    "a/a.md:3 link-missing",
    "a/a.md:4 link-missing",
    "b.md:1 link-missing",
  ]);
});

// ---------------------------------------------------------------------------
// What is never reported

test("custom headings, omitted sections, and lower levels are not reported", () => {
  const body =
    "\n# A title unlike the name\n\n## Overview\n\n## context\n\n### Gates\n\n### Gates\n\n## 背景\n";
  assert.deepEqual(validate({ "SKILL.md": skill({ body }) }).findings, []);
});

test("headings in a fence, a quotation, or a list are not recognised", () => {
  const body =
    "\n# T\n\n## Gates\n\n```md\n# Another\n## Gates\n```\n\n> # Quoted\n> ## Gates\n\n- # Item\n\n    # indented code\n";
  assert.deepEqual(validate({ "SKILL.md": skill({ body }) }).findings, []);
});

test("metadata keys the format does not define are not reported", () => {
  const metadata =
    "  type: harness-design\n  version: alpha\n  tags: a, b\n  twice: x\n  twice: y\n  name: other";
  assert.deepEqual(validate({ "SKILL.md": skill({ metadata }) }).findings, []);
});

test("headings in a linked file are not reported", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n## Gates\n\n[more](more.md)\n" }),
    "more.md": "# One\n\n# Two\n\n## Gates\n\n## Gates\n\n## Context\n",
  });
  assert.deepEqual(result.findings, []);
});

// ---------------------------------------------------------------------------
// Links and reachability

test("a file linked only from an unreached file is unreachable too", () => {
  const result = validate({
    "SKILL.md": skill(),
    "notes.md": "[draft](draft.md) [gone](gone.md)\n",
    "draft.md": "x\n",
  });
  assert.deepEqual(places(result), ["draft.md:1 file-unreachable", "notes.md:1 file-unreachable"]);
});

test("links in code, comments, and raw HTML are not read", () => {
  const body = [
    "",
    "# T",
    "",
    "```",
    "[a](missing.md)",
    "```",
    "",
    "    [b](missing.md)",
    "",
    "`[c](missing.md)`",
    "",
    "<!-- [old](gone.md) -->",
    "",
    '<a href="scripts/check.py">check</a>',
    "",
  ].join("\n");
  const result = validate({ "SKILL.md": skill({ body }), "scripts/check.py": "x" });
  assert.deepEqual(places(result), ["scripts/check.py:1 file-unreachable"]);
  assert.deepEqual(result.links, []);
});

test("links that leave the directory, are absolute, or have a scheme are not checked", () => {
  const body =
    "\n# T\n\n[a](../other/README.md) [b](/etc/hosts) [c](https://example.com/a.md) [d](#gates) [e](mailto:a@example.com)\n";
  const result = validate({ "SKILL.md": skill({ body }) });
  assert.deepEqual(result.findings, []);
  assert.deepEqual(
    result.links.map((link) => [link.target, link.kind, link.resolved]),
    [
      ["../other/README.md", "outside", "../other/README.md"],
      ["/etc/hosts", "absolute", undefined],
      ["https://example.com/a.md", "external", undefined],
      ["#gates", "fragment", undefined],
      ["mailto:a@example.com", "external", undefined],
    ],
  );
});

test("a link in a subdirectory that climbs out of the directory is outside", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[r](references/gates.md)\n" }),
    "references/gates.md": "[up](../SKILL.md) [out](../../other/SKILL.md)\n",
  });
  assert.deepEqual(result.findings, []);
  assert.deepEqual(
    result.links.map((link) => `${link.file}:${link.line} ${link.kind} ${link.resolved}`),
    [
      "SKILL.md:10 inside references/gates.md",
      "references/gates.md:1 inside SKILL.md",
      "references/gates.md:1 outside ../other/SKILL.md",
    ],
  );
});

test("a fragment is ignored and an escaped path is decoded", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[a](gates.md#no-such-heading) ![b](my%20picture.png)\n" }),
    "gates.md": "x\n",
    "my picture.png": "x",
  });
  assert.deepEqual(result.findings, []);
});

test("a definition no reference uses is not a link", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[unused]: notes.md\n" }),
    "notes.md": "x\n",
  });
  assert.deepEqual(places(result), ["notes.md:1 file-unreachable"]);
});

test("a link to a directory resolves and reaches no file in it", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[scripts](scripts/) [same](scripts)\n" }),
    "scripts/a.py": "x",
    "scripts/b.py": "x",
  });
  assert.deepEqual(places(result), [
    "scripts/a.py:1 file-unreachable",
    "scripts/b.py:1 file-unreachable",
  ]);
});

test("names starting with a dot are neither checked nor read", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[hidden](.hidden.md)\n" }),
    ".hidden.md": "[x](missing.md)\n",
    ".gitkeep": "",
    ".cache/data.json": "{}",
  });
  assert.deepEqual(result.findings, []);
});

test("Markdown files are recognised by ending, in any letter case", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[a](NOTES.MD) [b](guide.markdown) [c](data.txt)\n" }),
    "NOTES.MD": "[one](one.txt)\n",
    "guide.markdown": "[two](two.txt)\n",
    // Not Markdown, so the link in it is not read.
    "data.txt": "[three](three.txt)\n",
    "one.txt": "x",
    "two.txt": "x",
    "three.txt": "x",
  });
  assert.deepEqual(places(result), ["three.txt:1 file-unreachable"]);
});

test("a file that a symbolic link places outside the directory is reached and not opened", () => {
  const root = makeTree({
    "outside.md": "[x](missing.md)\n",
    [`${NAME}/SKILL.md`]: skill({ body: "\n# T\n\n[ref](ref.md)\n" }),
    [`${NAME}/ref.md`]: { symlink: "../outside.md" },
  });
  assert.deepEqual(validateHarnessMd(join(root, NAME)).findings, []);
});

test("a link through a symlinked directory that leaves the root is missing", () => {
  const root = makeTree({
    "outside/secret.md": "secret\n",
    [`${NAME}/SKILL.md`]: skill({ body: "\n# T\n\n[ref](sub/secret.md)\n" }),
    [`${NAME}/sub`]: { symlink: "../outside" },
  });
  const result = validateHarnessMd(join(root, NAME));
  assert.deepEqual(places(result), ["SKILL.md:10 link-missing", "sub:1 file-unreachable"]);
});

test("a relative link to the directory itself (.) or (./) is valid", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[here](.) and [also](./).\n" }),
  });
  assert.deepEqual(result.findings, []);
});

test("a symbolic link whose target is gone is a missing link", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[ref](ref.md)\n" }),
    "ref.md": { symlink: "nowhere.md" },
  });
  assert.deepEqual(places(result), ["SKILL.md:10 link-missing", "ref.md:1 file-unreachable"]);
});

test("files that link to each other are read once", () => {
  const result = validate({
    "SKILL.md": skill({ body: "\n# T\n\n[a](a.md)\n" }),
    "a.md": "[b](b.md) [main](SKILL.md)\n",
    "b.md": "[a](a.md)\n",
  });
  assert.deepEqual(result.findings, []);
  assert.equal(result.links.length, 4);
});

// ---------------------------------------------------------------------------
// The frontmatter reader on its own

test("parseFrontmatter tells missing, unclosed, invalid, and ok apart", () => {
  assert.equal(parseFrontmatter("# Title\n").status, "missing");
  assert.equal(parseFrontmatter("---\nname: a\n").status, "unclosed");
  assert.equal(parseFrontmatter("---\n- a\n---\n").status, "invalid");
  const parsed = parseFrontmatter("---\nname: a\nmetadata:\n  internal: true\n---\nbody\n");
  assert.equal(parsed.status, "ok");
  if (parsed.status !== "ok") return;
  assert.equal(parsed.bodyLine, 6);
  assert.deepEqual(parsed.frontmatter.metadata.get("internal"), { value: true, line: 4 });
});
