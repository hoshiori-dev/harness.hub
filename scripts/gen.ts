// Generates the client-specific manifests derived from the portable plugin
// manifest (plugin.json):
//
//   Claude Code   .claude-plugin/plugin.json, .claude-plugin/marketplace.json
//   Codex         .agents/plugins/marketplace.json
//   Antigravity   nothing: it reads plugin.json and skills/ natively
//
// The plugin ships no agents or MCP server, so only manifests are generated.
//
//   gen.ts            write files that differ from the expected content
//   gen.ts --check    write nothing; report gen-stale and gen-missing findings
//   gen.ts --list     print the paths this run would generate
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { exists, Findings, fail, readText } from "./lib/findings.ts";

const SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const NAME_PATTERN = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const ALLOWED_TOP_KEYS = new Set([
  "$schema",
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "extensions",
]);
const ALLOWED_AUTHOR_KEYS = new Set(["name", "email", "url"]);
const METADATA_KEYS = [
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
] as const;

interface PluginManifest {
  $schema: string;
  name: string;
  version?: string;
  description?: string;
  author?: { name?: string; email?: string; url?: string };
  homepage?: string;
  repository?: string;
  license?: string;
  keywords?: string[];
  extensions?: Record<string, Record<string, unknown>>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateManifest(data: unknown): string[] {
  if (!isPlainObject(data)) return ["(root) must be a JSON object"];
  const errors: string[] = [];
  for (const key of Object.keys(data)) {
    if (!ALLOWED_TOP_KEYS.has(key))
      errors.push(`(root) must NOT have additional properties (${key})`);
  }
  if (data.$schema !== SCHEMA_URL) {
    errors.push(`/$schema must equal "${SCHEMA_URL}"`);
  }
  if (typeof data.name !== "string") {
    errors.push("/name must be a string");
  } else if (data.name.length < 1 || data.name.length > 64 || !NAME_PATTERN.test(data.name)) {
    errors.push(`/name "${data.name}" does not match Agent Plugins name format`);
  }
  for (const key of ["version", "description", "homepage", "repository", "license"] as const) {
    if (data[key] !== undefined && typeof data[key] !== "string") {
      errors.push(`/${key} must be a string`);
    }
  }
  if (data.author !== undefined) {
    if (!isPlainObject(data.author)) {
      errors.push("/author must be an object");
    } else {
      for (const [key, value] of Object.entries(data.author)) {
        if (!ALLOWED_AUTHOR_KEYS.has(key)) {
          errors.push(`/author must NOT have additional properties (${key})`);
        } else if (typeof value !== "string") {
          errors.push(`/author/${key} must be a string`);
        }
      }
    }
  }
  if (data.keywords !== undefined) {
    if (!Array.isArray(data.keywords) || data.keywords.some((item) => typeof item !== "string")) {
      errors.push("/keywords must be an array of strings");
    }
  }
  if (data.extensions !== undefined) {
    if (!isPlainObject(data.extensions)) {
      errors.push("/extensions must be an object");
    } else {
      for (const [ns, value] of Object.entries(data.extensions)) {
        if (!isPlainObject(value)) errors.push(`/extensions/${ns} must be an object`);
      }
    }
  }
  return errors;
}

function firstSymlink(root: string, relPath: string): string | null {
  const parts = relPath.split("/");
  for (let depth = 1; depth <= parts.length; depth++) {
    const part = parts.slice(0, depth).join("/");
    const full = join(root, part);
    if (!exists(full)) return null;
    if (lstatSync(full).isSymbolicLink()) return part;
  }
  return null;
}

function isContainedInRoot(root: string, rootReal: string, relPath: string): boolean {
  const parts = relPath.split("/");
  for (let depth = parts.length; depth >= 1; depth--) {
    const part = parts.slice(0, depth).join("/");
    const full = join(root, part);
    if (!exists(full)) continue;
    try {
      const real = realpathSync(full);
      return real === rootReal || real.startsWith(rootReal + sep);
    } catch {
      return false;
    }
  }
  return true;
}

function loadManifest(root: string, rootReal: string): PluginManifest {
  const path = join(root, "plugin.json");
  if (!exists(path)) fail(`${path} not found: the plugin root must hold plugin.json`);
  if (
    firstSymlink(root, "plugin.json") !== null ||
    !isContainedInRoot(root, rootReal, "plugin.json")
  ) {
    fail("plugin.json is a symbolic link or resolves outside the repository root.");
  }
  if (!lstatSync(path).isFile()) fail("plugin.json is not a regular file.");
  let data: unknown;
  try {
    data = JSON.parse(readText(path));
  } catch (error) {
    return fail(`plugin.json is not valid JSON: ${(error as Error).message}`);
  }
  const errors = validateManifest(data);
  if (errors.length > 0) {
    fail(`plugin.json violates the Agent Plugins 1.0.0 schema:\n  ${errors.join("\n  ")}`);
  }
  return data as PluginManifest;
}

function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function pick<T extends object>(source: T, keys: readonly (keyof T)[]): Partial<T> {
  const out: Partial<T> = {};
  for (const key of keys) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

function generateClaudeCode(manifest: PluginManifest): [string, string][] {
  // Only fields Claude Code knows: an unknown top-level key fails `claude plugin validate`.
  const claude: Record<string, unknown> = pick(manifest, METADATA_KEYS);
  const marketplace: Record<string, unknown> = { name: manifest.name };
  if (manifest.author?.name !== undefined) marketplace.owner = { name: manifest.author.name };
  if (manifest.description !== undefined) marketplace.description = manifest.description;
  marketplace.plugins = [{ name: manifest.name, source: "./", description: manifest.description }];
  return [
    [".claude-plugin/plugin.json", stableJson(claude)],
    [".claude-plugin/marketplace.json", stableJson(marketplace)],
  ];
}

function generateCodex(manifest: PluginManifest): [string, string][] {
  const iface = (
    manifest.extensions?.["com.openai"] as { interface?: { category?: unknown } } | undefined
  )?.interface;
  if (typeof iface?.category !== "string" || iface.category.trim() === "") {
    fail(
      'plugin.json: extensions.com.openai.interface.category is missing; the Codex marketplace entry requires a category. Fix: add it (for example "Productivity").',
    );
  }
  const marketplace = {
    name: manifest.name,
    plugins: [
      {
        name: manifest.name,
        source: { source: "local", path: "./" },
        policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
        category: iface.category,
      },
    ],
  };
  return [[".agents/plugins/marketplace.json", stableJson(marketplace)]];
}

const root = process.cwd();
const rootReal = realpathSync(root);
const flags = new Set(process.argv.slice(2));
for (const flag of flags) {
  if (flag !== "--check" && flag !== "--list") fail(`unknown flag ${flag}; use --check or --list`);
}

const manifest = loadManifest(root, rootReal);
const expected = new Map<string, string>([
  ...generateClaudeCode(manifest),
  ...generateCodex(manifest),
]);

if (flags.has("--list")) {
  for (const path of [...expected.keys()].sort()) console.log(path);
  process.exit(0);
}

const findings = new Findings();
for (const [path, content] of [...expected].sort()) {
  const link = firstSymlink(root, path);
  if (link !== null || !isContainedInRoot(root, rootReal, path)) {
    findings.add({
      file: path,
      rule: "gen-symlink",
      problem:
        link !== null
          ? link === path
            ? "is a symbolic link, so it was neither read nor written."
            : `passes through symbolic link ${link}, so it was neither read nor written.`
          : "resolves outside the repository root, so it was neither read nor written.",
      fix: "remove the symbolic link and run `just gen`.",
    });
    continue;
  }
  const full = join(root, path);
  const current = exists(full) && lstatSync(full).isFile() ? readText(full) : null;
  if (current === content) continue;
  if (flags.has("--check")) {
    findings.add({
      file: path,
      rule: current === null ? "gen-missing" : "gen-stale",
      problem:
        current === null
          ? "generated file is missing."
          : "generated file differs from its sources.",
      fix: "run `just gen` and commit the result.",
    });
    continue;
  }
  if (exists(full) && !lstatSync(full).isFile()) {
    findings.add({
      file: path,
      rule: "gen-not-file",
      problem: "exists and is not a regular file.",
      fix: "remove it and run `just gen`.",
    });
    continue;
  }
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  console.log(`wrote ${path}`);
}
process.exit(findings.report(flags.has("--check") ? "gen --check" : "gen"));
