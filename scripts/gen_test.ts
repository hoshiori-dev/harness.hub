import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeTree, runScript } from "./lib/testing.ts";

const MANIFEST = {
  $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  name: "fixture-hub",
  version: "0.1.0",
  description: "Fixture Harness Markdown hub.",
  author: { name: "Fixture Team", url: "https://example.com" },
  homepage: "https://example.com/hub/",
  repository: "https://example.com/fixture-hub",
  license: "Apache-2.0",
  keywords: ["harness", "harness-md"],
  extensions: {
    "com.openai": {
      interface: {
        displayName: "Fixture Hub",
        shortDescription: "Fixture Harness Markdown hub.",
        developerName: "Fixture Team",
        category: "Productivity",
        websiteURL: "https://example.com/hub/",
      },
    },
  },
};

test("gen writes every client file, is deterministic, and --check passes afterwards", () => {
  const root = makeTree({ "plugin.json": `${JSON.stringify(MANIFEST, null, 2)}\n` });
  const first = runScript("gen.ts", [], root);
  assert.equal(first.code, 0, first.output);
  const read = (p: string) => readFileSync(join(root, p), "utf8");
  const second = runScript("gen.ts", [], root);
  assert.equal(second.code, 0, second.output);
  assert.equal(second.output.includes("wrote"), false, "second run must write nothing");
  const check = runScript("gen.ts", ["--check"], root);
  assert.equal(check.code, 0, check.output);
  assert.equal(check.output, "gen --check: ok\n");

  const claude = JSON.parse(read(".claude-plugin/plugin.json"));
  assert.equal(claude.name, "fixture-hub");
  assert.equal(claude.version, "0.1.0");
  assert.equal(claude.$schema, undefined, "Claude manifest must not carry the spec $schema");
  assert.equal(claude.extensions, undefined, "Claude manifest must not carry other clients' data");
  const claudeMarket = JSON.parse(read(".claude-plugin/marketplace.json"));
  assert.equal(claudeMarket.plugins[0].source, "./");
  assert.deepEqual(claudeMarket.owner, { name: "Fixture Team" });
  const market = JSON.parse(read(".agents/plugins/marketplace.json"));
  assert.deepEqual(market.plugins[0].source, { source: "local", path: "./" });
  assert.equal(market.plugins[0].category, "Productivity");

  const list = runScript("gen.ts", ["--list"], root);
  assert.equal(list.code, 0, list.output);
  assert.deepEqual(list.output.trim().split("\n"), [
    ".agents/plugins/marketplace.json",
    ".claude-plugin/marketplace.json",
    ".claude-plugin/plugin.json",
  ]);
});

test("gen --check reports stale and missing files", () => {
  const root = makeTree({ "plugin.json": `${JSON.stringify(MANIFEST, null, 2)}\n` });
  assert.equal(runScript("gen.ts", [], root).code, 0);
  writeFileSync(join(root, ".claude-plugin/plugin.json"), "{}\n");
  rmSync(join(root, ".agents/plugins/marketplace.json"));
  const check = runScript("gen.ts", ["--check"], root);
  assert.equal(check.code, 1);
  assert.match(check.output, /\.claude-plugin\/plugin\.json: gen-stale/);
  assert.match(check.output, /\.agents\/plugins\/marketplace\.json: gen-missing/);
});

test("gen rejects a manifest that violates the schema, lacks category, or gets bad flags", () => {
  const invalid = makeTree({ "plugin.json": JSON.stringify({ name: 7 }) });
  const result = runScript("gen.ts", [], invalid);
  assert.equal(result.code, 2);
  assert.match(result.output, /plugin\.json violates the Agent Plugins 1\.0\.0 schema/);

  const extraKey = structuredClone(MANIFEST) as Record<string, unknown>;
  extraKey.skills = "./skills";
  const withExtra = makeTree({ "plugin.json": JSON.stringify(extraKey) });
  assert.equal(runScript("gen.ts", [], withExtra).code, 2);

  const noCategory = structuredClone(MANIFEST) as Record<string, unknown>;
  delete noCategory.extensions;
  const bare = makeTree({ "plugin.json": JSON.stringify(noCategory) });
  const missing = runScript("gen.ts", [], bare);
  assert.equal(missing.code, 2);
  assert.match(missing.output, /interface\.category is missing/);

  const flag = runScript("gen.ts", ["--nope"], invalid);
  assert.equal(flag.code, 2);
});

test("gen rejects symlinked plugin.json without reading external target", () => {
  const outside = makeTree({ "secret.json": '{"SECRET_LEAK": true}\n' });
  const root = makeTree({ "plugin.json": { symlink: join(outside, "secret.json") } });
  for (const args of [[], ["--check"]]) {
    const result = runScript("gen.ts", args, root);
    assert.equal(result.code, 2, result.output);
    assert.match(result.output, /symbolic link/);
    assert.ok(!result.output.includes("SECRET_LEAK"), result.output);
  }
});

test("gen rejects symlinked output manifests and parent directories in both check and write modes", () => {
  const outside = makeTree({
    "external-plugin.json": "ORIGINAL\n",
    "dir/marketplace.json": "DIR_ORIGINAL\n",
  });
  const root = makeTree({
    "plugin.json": `${JSON.stringify(MANIFEST, null, 2)}\n`,
    ".claude-plugin/plugin.json": { symlink: join(outside, "external-plugin.json") },
    ".agents/plugins": { symlink: join(outside, "dir") },
  });

  for (const args of [["--check"], []]) {
    const result = runScript("gen.ts", args, root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.claude-plugin\/plugin\.json: gen-symlink:/);
    assert.match(result.output, /\.agents\/plugins\/marketplace\.json: gen-symlink:/);
  }
  assert.equal(readFileSync(join(outside, "external-plugin.json"), "utf8"), "ORIGINAL\n");
  assert.equal(readFileSync(join(outside, "dir/marketplace.json"), "utf8"), "DIR_ORIGINAL\n");
});

test("gen reports gen-not-file when a directory sits at a generated manifest path", () => {
  const root = makeTree({ "plugin.json": `${JSON.stringify(MANIFEST, null, 2)}\n` });
  mkdirSync(join(root, ".claude-plugin/plugin.json"), { recursive: true });
  for (const args of [["--check"], []]) {
    const result = runScript("gen.ts", args, root);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\.claude-plugin\/plugin\.json: gen-not-file:/);
  }
});
