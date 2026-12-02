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
      console.log(outputLine(`${where}: ${f.rule}: ${f.problem} Fix: ${f.fix}`));
    }
    if (this.items.length === 0) {
      console.log(`${label}: ok`);
      return 0;
    }
    console.log(`${label}: ${this.items.length} finding(s)`);
    return 1;
  }
}

const NAMED_ESCAPES: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t" };
// The C0 and C1 control characters and DEL (the category Cc), the two
// Unicode line separators, and the format characters nobody sees: those that
// turn the direction of the text around (U+202A to U+202E, U+2066 to U+2069,
// U+200E, U+200F, U+061C) and those of no width (U+200B to U+200D, U+FEFF,
// U+2060, the soft hyphen, the tag characters from U+E0000), which is the
// whole category Cf. Left in, they show a reader one line while the terminal
// holds another.
const CONTROL_CHARACTERS = /\p{Cc}|\p{Cf}|[\u2028\u2029]/gu;

/**
 * `text` with every control character, line separator, and invisible
 * format character written as a visible escape (`\n`, `\x1b`, `\u2028`,
 * `\u202e`). Text taken from a contributed
 * file, a file name, or the environment is printed only through this: a
 * newline in it would otherwise start an output line of its own, which a
 * reader takes for a finding, a summary, or a command of the CI runner.
 */
export function printable(text: string): string {
  return text.replace(CONTROL_CHARACTERS, (character) => {
    const named = NAMED_ESCAPES[character];
    if (named !== undefined) return named;
    const code = character.codePointAt(0) ?? 0;
    if (code > 0xffff) return `\\u{${code.toString(16)}}`;
    return code > 0xff
      ? `\\u${code.toString(16).padStart(4, "0")}`
      : `\\x${code.toString(16).padStart(2, "0")}`;
  });
}

/**
 * One line of output made of `text`. A line that starts with `::` or `##[`
 * is a workflow command to the GitHub Actions runner, which ignores leading
 * spaces; a finding starts with a file name, so such a name gets `./` in front.
 */
export function outputLine(text: string): string {
  const line = printable(text);
  return /^\s*(?:::|##\[)/.test(line) ? `./${line}` : line;
}

/**
 * The check itself cannot go on: print why and exit 2. The message is put on
 * one line; `usage`, a constant of the script, follows on its own line.
 */
export function fail(message: string, usage?: string): never {
  console.error(`error: ${printable(message)}`);
  if (usage !== undefined) console.error(usage);
  process.exit(2);
}

/**
 * An error nobody planned for is a failure of the check, never a finding and
 * never a pass: print its message on one line, then the stack frames, and
 * exit 2. The frames come from the engine; the message may quote a file.
 */
export function failUnexpected(error: unknown): never {
  if (!(error instanceof Error)) fail(String(error));
  console.error(`error: ${printable(`${error.name}: ${error.message}`)}`);
  for (const frame of (error.stack ?? "").split("\n")) {
    if (/^\s+at /.test(frame)) console.error(printable(frame));
  }
  process.exit(2);
}

/** Whether `path` exists; a symbolic link counts even when its target is gone. */
export function exists(path: string): boolean {
  // No file name holds a null byte, and Node refuses to ask the system.
  if (path.includes("\0")) return false;
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    // ENAMETOOLONG: a name longer than the file system allows cannot exist.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "ENAMETOOLONG") return false;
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
