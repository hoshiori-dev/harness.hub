// Shared reporting for the checks under scripts/.
//
// A finding is a problem in a committed file that whoever hits it has to fix:
// it names the file, the rule, the problem, and the fix. A check collects its
// findings and exits 1 once, at the end. A failure of the check itself (an
// unreadable file, a missing tool) is not a finding: `fail` prints it and
// exits 2 at once.
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

export interface Finding {
  file: string;
  line?: number;
  rule: string;
  problem: string;
  fix: string;
}

export class Findings {
  readonly items: Finding[] = [];

  add(finding: Finding): void {
    this.items.push(finding);
  }

  /** Prints one line per finding, then a summary line; returns the exit code. */
  report(label: string): number {
    for (const f of this.items) {
      const where = f.line === undefined ? f.file : `${f.file}:${f.line}`;
      console.log(`${where}: ${f.rule}: ${f.problem} Fix: ${f.fix}`);
    }
    if (this.items.length === 0) {
      console.log(`${label}: ok`);
      return 0;
    }
    console.log(`${label}: ${this.items.length} finding(s)`);
    return 1;
  }
}

/** The check itself cannot go on: print why and exit 2. */
export function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(2);
}

/** Whether `path` exists; a symbolic link counts even when its target is gone. */
export function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}

export function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    return fail(`cannot read ${path}: ${(error as Error).message}`);
  }
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell; a program that cannot start ends the check. */
export function run(command: string, args: string[], cwd?: string): RunResult {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) fail(`cannot run ${command}: ${result.error.message}`);
  return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
}

/** Files git tracks or would track: committed files plus untracked ones it does not ignore. */
export function gitFiles(root: string): string[] {
  const result = run("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], root);
  if (result.code !== 0) fail(`git ls-files exited ${result.code}: ${result.stderr.trim()}`);
  return result.stdout
    .split("\0")
    .filter((path) => path.length > 0)
    .sort();
}
