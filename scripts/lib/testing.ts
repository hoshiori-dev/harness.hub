// Helpers for the tests of the checks: build a throwaway tree from a file map
// and run a script against it as a subprocess, the way `just` does.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type FileSpec = string | { symlink: string };

/** Creates a temporary directory holding `files`; keys are relative paths. */
export function makeTree(files: Record<string, FileSpec>): string {
  const root = mkdtempSync(join(tmpdir(), "hub-test-"));
  for (const [path, spec] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    if (typeof spec === "string") writeFileSync(full, spec);
    else symlinkSync(spec.symlink, full);
  }
  return root;
}

const scriptsDir = fileURLToPath(new URL("../", import.meta.url));

/** Runs scripts/<script> with `root` as the working directory; returns the exit code and all output. */
export function runScript(
  script: string,
  args: string[],
  root: string,
  env: Record<string, string> = {},
): { code: number; output: string } {
  const result = spawnSync(process.execPath, [join(scriptsDir, script), ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  return { code: result.status ?? -1, output: result.stdout + result.stderr };
}

/** `git init` and `git add -A`, for the checks that read `git ls-files`. */
export function gitInit(root: string): void {
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
  ]) {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr);
  }
}
