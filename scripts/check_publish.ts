// Checks text before it leaves the machine for good: an issue or pull request
// body, a comment, or the commits a push adds (authors, messages, and diffs).
// Two scans run on every input: betterleaks for secrets, and a scan for
// personal data, namely e-mail addresses and home directories that name a
// user. Issues, pull requests, and pushed commits cannot be fully deleted,
// so this runs before the write, not after, and a finding is fixed, never
// waived: no ignore file, baseline, or inline allow comment is honoured.
//
//   check_publish.ts [<file>...] [--commits <range>]...
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exists, Findings, fail, readText, run } from "./lib/findings.ts";

// Addresses that identify no one: reserved example domains (RFC 2606, 6761)
// and GitHub's no-reply addresses, which carry only a public login.
const SAFE_EMAIL_DOMAIN =
  /(^|\.)(example\.(com|org|net)|example|invalid|test|localhost|noreply\.github\.com)$/i;
// GitHub's own service addresses: web-flow commits and bot sign-offs.
const SAFE_EMAILS = new Set(["noreply@github.com", "support@github.com"]);
// `git@host` is the SSH user of a remote URL, not a person.
const SAFE_EMAIL_LOCAL = new Set(["git"]);
// The local part starts with a letter or digit, so a decorator on an added
// diff line (`+@pytest.fixture`) is not read as an address.
const EMAIL = /[A-Za-z0-9][A-Za-z0-9._%+-]*@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;
// A home directory with a user name in it; `runner` is GitHub's CI account.
const HOME_PATH = /(?:\/home\/|\/Users\/|[A-Za-z]:\\Users\\)([A-Za-z0-9._-]+)/g;
const SAFE_HOME_USERS = new Set(["runner"]);

interface Input {
  label: string;
  lines: string[];
  /** A `git log -p` listing: findings name the commit, not a line of the listing. */
  isLog: boolean;
}

interface Place {
  file: string;
  line?: number;
}

const inputs: Input[] = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? "";
  if (arg === "--commits") {
    const range = args[++i];
    // A range that starts with a dash would be read by git as an option.
    if (range === undefined || range === "" || range.startsWith("-"))
      fail("--commits needs a git range, e.g. origin/main..HEAD");
    const log = run("git", ["log", "-p", "--format=fuller", "--no-color", "--no-textconv", range]);
    if (log.code !== 0) fail(`git log ${range} exited ${log.code}: ${log.stderr.trim()}`);
    // Removed lines are left out: they are already public on the base, and
    // a commit that deletes a leak must not be blocked for showing it.
    const lines = log.stdout.split("\n").filter((line) => !line.startsWith("-"));
    inputs.push({ label: `commits ${range}`, lines, isLog: true });
  } else if (arg.startsWith("-")) {
    fail(`unknown argument ${arg}; pass files and --commits <range>`);
  } else {
    inputs.push({ label: arg, lines: readText(arg).split("\n"), isLog: false });
  }
}
if (inputs.length === 0) fail("nothing to check: pass files or --commits <range>");

const findings = new Findings();
// The scratch directory holds the copies betterleaks scans and stays empty of
// any ignore file, so nothing in the repository can waive a finding.
const scratch = mkdtempSync(join(tmpdir(), "check-publish-"));
try {
  for (const [n, input] of inputs.entries()) {
    const places = locate(input);
    for (const leak of scanSecrets(input, n)) {
      findings.add({
        ...(places[leak.StartLine - 1] ?? { file: input.label }),
        rule: "publish-secret",
        problem: `betterleaks reports a secret (rule ${leak.RuleID}).`,
        fix: "remove the secret, and rotate it if it was ever pushed or posted; in a commit, rewrite the unpushed commit.",
      });
    }
    scanPersonalData(input, places);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(findings.report("check_publish"));

/** Where each line of the input is, in the words a finding uses. */
function locate(input: Input): Place[] {
  if (!input.isLog) return input.lines.map((_, index) => ({ file: input.label, line: index + 1 }));
  let commit = "";
  let path = "";
  return input.lines.map((line) => {
    const header = /^commit ([0-9a-f]{7})/.exec(line);
    if (header) commit = header[1] ?? "";
    if (header || line.startsWith("diff --git ")) path = "";
    const added = /^\+\+\+ b\/(.+)$/.exec(line);
    if (added) path = added[1] ?? "";
    return { file: `${input.label} (commit ${commit}${path === "" ? "" : `, ${path}`})` };
  });
}

interface Leak {
  RuleID: string;
  StartLine: number;
}

function scanSecrets(input: Input, n: number): Leak[] {
  const copy = join(scratch, `${n}.txt`);
  const report = join(scratch, `${n}.json`);
  writeFileSync(copy, input.lines.join("\n"));
  const scan = run("betterleaks", [
    "dir",
    copy,
    "--no-banner",
    "--no-color",
    "--redact",
    "--ignore-gitleaks-allow",
    "--gitleaks-ignore-path",
    scratch,
    "--report-format",
    "json",
    "--report-path",
    report,
  ]);
  if (scan.code === 0) return [];
  // betterleaks exits 1 both for leaks and for its own fatal errors; only a
  // report that lists leaks tells the two apart.
  const why = `betterleaks exited ${scan.code} on ${input.label}`;
  if (scan.code !== 1 || !exists(report)) fail(`${why}: ${scan.stderr.trim()}`);
  let leaks: unknown;
  try {
    leaks = JSON.parse(readText(report));
  } catch (error) {
    fail(`${why} and its report is not JSON: ${(error as Error).message}`);
  }
  if (!Array.isArray(leaks) || leaks.length === 0) {
    fail(`${why} but its report lists no leak: ${scan.stderr.trim()}`);
  }
  return leaks.map((leak: Partial<Leak> | null) => ({
    RuleID: typeof leak?.RuleID === "string" ? leak.RuleID : "unknown",
    StartLine: typeof leak?.StartLine === "number" ? leak.StartLine : 0,
  }));
}

function scanPersonalData(input: Input, places: Place[]): void {
  for (const [index, line] of input.lines.entries()) {
    const place = places[index] ?? { file: input.label };
    for (const m of line.matchAll(EMAIL)) {
      const [local = "", domain = ""] = m[0].split("@");
      if (SAFE_EMAIL_DOMAIN.test(domain) || SAFE_EMAIL_LOCAL.has(local)) continue;
      if (SAFE_EMAILS.has(m[0].toLowerCase())) continue;
      findings.add({
        ...place,
        rule: "publish-email",
        problem: `e-mail address ${m[0]}.`,
        fix: "remove it, or use an example.com address or a GitHub no-reply address; for a commit author, fix user.email and rewrite the unpushed commit.",
      });
    }
    for (const m of line.matchAll(HOME_PATH)) {
      if (SAFE_HOME_USERS.has(m[1] ?? "")) continue;
      findings.add({
        ...place,
        rule: "publish-path",
        problem: `local path ${m[0]} names a user.`,
        fix: "write the path relative to the repository, or as ~ or <user>.",
      });
    }
  }
}
