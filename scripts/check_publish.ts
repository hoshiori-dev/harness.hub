// Checks text before it leaves the machine for good: an issue or pull request
// body, a comment, or the commits a push adds (authors, messages, and diffs).
// Two scans run on every input: betterleaks for secrets, and a scan for
// personal data, namely e-mail addresses and home directories that name a
// user. Issues, pull requests, and pushed commits cannot be fully deleted,
// so this runs before the write, not after, and a finding is fixed, never
// waived: no ignore file, baseline, or inline allow comment is honoured.
//
//   check_publish.ts [<file>...] [--commits <range>]...
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exists, Findings, fail, readText, run } from "./lib/findings.ts";

// Addresses that identify no one: reserved example domains (RFC 2606, 6761)
// and GitHub's no-reply addresses, which carry only a public login.
const SAFE_EMAIL_DOMAIN =
  /(^|\.)(example\.(com|org|net)|example|invalid|test|localhost|noreply\.github\.com)$/i;
// GitHub's own service addresses: web-flow commits and bot sign-offs.
const SAFE_EMAILS = new Set(["noreply@github.com", "support@github.com"]);
// A letter of a domain name. The scripts written without spaces between
// words are left out: in `t@example.com的地址` the address ends at `com`.
const DOMAIN_LETTER = String.raw`(?:(?![\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}])\p{L})`;
// The local part starts with a letter or digit, so a decorator on an added
// diff line (`+@pytest.fixture`) is not read as an address. Both parts may
// be written in any alphabet (`rené@…`, `name@bücher.example`); the local
// part also takes combining marks, so a decomposed `é` does not cut it short.
// Its length is bounded (64 characters is the most a mailbox name may have),
// so that one line of a megabyte without an `@` is read once, not once from
// every character of it.
const EMAIL = new RegExp(
  String.raw`[\p{L}\p{N}][\p{L}\p{M}\p{N}._%+-]{0,63}@(?:(?:${DOMAIN_LETTER}|[\p{N}-])+\.)+${DOMAIN_LETTER}{2,}`,
  "gu",
);
// `name@7.0.0-dev.next` is a package at a version, not an address: no mail
// domain starts with two labels of digits alone (`163.com` is still one).
const VERSION_AFTER_AT = /^\d+\.\d+(?:\.|$)/;
// `icon@2x.png` is an asset at a pixel density, and so on for the files a
// repository holds. Only image extensions are listed: `md` and the like
// are also countries' domains, and an address there must be reported.
const ASSET_EXTENSION = /\.(?:png|jpe?g|gif|svg|webp|ico)$/i;
// `git@host:path` and `ssh://git@host/path` name the SSH user of a remote,
// not a person; `git@host` anywhere else is an address like any other.
const SSH_REMOTE_AFTER = /^:[^\s:]/;
const SSH_URL_BEFORE = /:\/\/$/;

// A home directory with a user name in it, in any alphabet.
const USER_NAME = String.raw`[\p{L}\p{N}._-]+`;
// Where an absolute path may start: at the start of the line or after a
// delimiter (a space, a quote, `=`, `(`, `:`, the `+` of an added diff
// line), never after what a longer path or a host name ends with, which
// includes the end of an expression (`${base}/home/x`, `$(pwd)/home/x`), a
// glob (`**/home/*`), and an import alias (`@/home/x`). That keeps
// `site/src/pages/home/index.astro`, `https://host/home/start`, and the
// `a/…` and `b/…` paths of a diff from reading as somebody's home; of a URL
// only `file://` names a local path. A one-letter option glued to its value
// (`-I/home/…`) is a start as well.
const PATH_START = String.raw`(?:(?<![\p{L}\p{N}_.~\\/%@*})])|(?<=file:\/\/)|(?<=(?<![\p{L}\p{N}-])-[A-Za-z]))`;
// `/home/<user>` and `/Users/<user>`, also under the roots other systems put
// in front (`/var/home`, `/mnt/c/Users`, `/c/Users`), and the Windows forms:
// `C:/Users/<user>` ends up in the first branch, `C:\Users\<user>` in the
// second, which also takes the doubled backslashes JSON writes.
const HOME_PATH = new RegExp(
  String.raw`(?:${PATH_START}(?:(?:\/var|\/export)?\/(?<home>home)|(?:(?:\/mnt)?\/[A-Za-z]|\/System\/Volumes\/Data)?\/Users)\/|[A-Za-z]:\\{1,2}Users\\{1,2})(?<user>${USER_NAME})`,
  "gu",
);
// A tilde, a name, and a slash are that user's home directory; a bare `~/`
// names nobody. The name starts with a letter so that `~10/s` is not one,
// has a second character so that `~n/2` (about half of n) is not one either,
// and nothing that belongs to a longer word or path may stand in front.
const TILDE_PATH = /(?<![\p{L}\p{N}_./~\\-])~(?<user>[\p{L}_][\p{L}\p{N}._-]+)(?=\/)/gu;
// The home directory of root with something named inside it, as the start of
// a path: not a directory named `root` further down one (`src/root/`), and
// not the words "the /root/ of the tree".
const ROOT_HOME = new RegExp(String.raw`${PATH_START}\/root(?=\/[\p{L}\p{N}._-])`, "gu");
// Accounts that name no person: the default users of CI runners, dev
// containers, and cloud images, and the shared folders beside the users'
// own on macOS and Windows. The words a text uses in place of a name
// (`/home/user`, `/Users/you`) name nobody either.
const PLACEHOLDER_USERS = ["user", "username", "name", "you", "me", "agent", "app", "dev"];
const SAFE_HOME_USERS = new Set([
  "runner",
  "vscode",
  "node",
  "ubuntu",
  "codespace",
  "root",
  ...PLACEHOLDER_USERS,
]);
const SAFE_USERS_FOLDERS = new Set(["runner", "Shared", "Public", ...PLACEHOLDER_USERS]);
// A line of a file that is not text, as `git log --text` prints it: bytes
// that are no UTF-8 arrive as U+FFFD, and compressed data holds control
// characters. The patterns for addresses and paths match such bytes by
// chance (a tilde, two letters, a slash in an image), and nobody can fix that finding, so the
// personal-data scan leaves these lines out. The secret scan reads them.
// Up to two such characters are let through: the byte order mark of a
// UTF-16 file arrives as two U+FFFD in front of text that must be read.
const NOT_TEXT = /(?![\t\r])\p{Cc}|\ufffd/gu;
const NOT_TEXT_ALLOWED = 2;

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

// A scanner configuration named in the environment for another project
// could allow what this gate must report; the scan runs on the defaults.
delete process.env.BETTERLEAKS_CONFIG;
delete process.env.GITLEAKS_CONFIG;

const inputs: Input[] = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? "";
  if (arg === "--commits") {
    const range = args[++i];
    // A range that starts with a dash would be read by git as an option.
    if (range === undefined || range === "" || range.startsWith("-"))
      fail("--commits needs a git range, e.g. origin/main..HEAD");
    const log = run("git", [
      // With `log.showRoot=false` in somebody's configuration git prints no
      // diff for a commit without a parent, and it would pass unread.
      "-c",
      "log.showRoot=true",
      "log",
      "-p",
      // No context: the unchanged lines around a change are already public
      // on the base, and a finding in them is not this push's to fix.
      "-U0",
      "--format=fuller",
      "--no-color",
      "--no-textconv",
      // A `.mailmap` in the working tree rewrites the names and addresses
      // git prints; the pushed commit still carries the real ones.
      "--no-mailmap",
      // Without these two git prints no diff for a file it takes as binary
      // (a `-diff` attribute, a NUL byte, UTF-16) and none for what a merge
      // commit itself adds, and both would pass unread.
      "--text",
      "--diff-merges=first-parent",
      // Whatever follows is a revision and nothing after `--` exists, so a
      // file name given by mistake is an error, not a path that limits the log.
      "--end-of-options",
      range,
      "--",
    ]);
    if (log.code !== 0) fail(`git log ${range} exited ${log.code}: ${log.stderr.trim()}`);
    // A reversed or misspelt range lists nothing, and nothing scanned must
    // never read as a pass.
    if (log.stdout.trim() === "") {
      fail(
        `the range ${range} names no commit, so nothing would be scanned; write it as <base>..HEAD, for example origin/main..HEAD`,
      );
    }
    // UTF-16 text arrives with a NUL byte beside every character; without
    // them it reads as text again, for both scans.
    //
    // Removed lines are left out: they are already public on the base, and
    // a commit that deletes a leak must not be blocked for showing it. A
    // hunk header repeats a line of the base after its `@@`, so it goes too.
    const lines = log.stdout
      .replaceAll("\0", "")
      .split("\n")
      .filter((line) => !line.startsWith("-") && !line.startsWith("@@ "));
    inputs.push({ label: `commits ${range}`, lines, isLog: true });
  } else if (arg.startsWith("-")) {
    fail(`unknown argument ${arg}; pass files and --commits <range>`);
  } else {
    inputs.push({ label: arg, lines: readTextFile(arg).split("\n"), isLog: false });
  }
}
if (inputs.length === 0) fail("nothing to check: pass files or --commits <range>");

const findings = new Findings();
// The scratch directory holds the copies betterleaks scans and stays empty of
// any ignore file, so nothing in the repository can waive a finding.
const scratch = mkdtempSync(join(tmpdir(), "check-publish-"));
// On exit, not in a `finally`: a failed scanner run ends the process from
// inside the loop, and the copies hold the very text that must not stay.
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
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

/**
 * The text of a file to scan. Bytes that are not UTF-8 text (UTF-16, a NUL
 * byte, another encoding) hide an address from both scans, so such a file is
 * refused instead of passed.
 */
function readTextFile(path: string): string {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    fail(`cannot read ${path}: ${(error as Error).message}`);
  }
  let text: string | undefined;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  if (text === undefined || text.includes("\0")) {
    fail(
      `${path} cannot be scanned as text: it is not UTF-8 or holds a NUL byte; convert it to UTF-8`,
    );
  }
  return text;
}

function isPersonalEmail(address: string, line: string, index: number): boolean {
  const at = address.indexOf("@");
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  if (SAFE_EMAIL_DOMAIN.test(domain) || SAFE_EMAILS.has(address.toLowerCase())) return false;
  if (VERSION_AFTER_AT.test(domain) || ASSET_EXTENSION.test(domain)) return false;
  if (local === "git") {
    const sshRemote = SSH_REMOTE_AFTER.test(line.slice(index + address.length));
    if (sshRemote || SSH_URL_BEFORE.test(line.slice(0, index))) return false;
  }
  return true;
}

function scanPersonalData(input: Input, places: Place[]): void {
  for (const [index, line] of input.lines.entries()) {
    if (input.isLog && (line.match(NOT_TEXT)?.length ?? 0) > NOT_TEXT_ALLOWED) continue;
    const place = places[index] ?? { file: input.label };
    for (const m of line.matchAll(EMAIL)) {
      if (!isPersonalEmail(m[0], line, m.index)) continue;
      findings.add({
        ...place,
        rule: "publish-email",
        problem: `e-mail address ${m[0]}.`,
        fix: "remove it, or use an example.com address or a GitHub no-reply address; for a commit author, fix user.email and rewrite the unpushed commit.",
      });
    }
    for (const m of [...line.matchAll(HOME_PATH), ...line.matchAll(TILDE_PATH)]) {
      const user = m.groups?.user ?? "";
      // A tilde path and `/home/` are Unix homes; everything else is `Users`.
      const unixHome = m.groups?.home !== undefined || m[0].startsWith("~");
      if ((unixHome ? SAFE_HOME_USERS : SAFE_USERS_FOLDERS).has(user)) continue;
      findings.add({
        ...place,
        rule: "publish-path",
        problem: `local path ${m[0]} names a user.`,
        fix: "write the path relative to the repository, or as ~ or <user>.",
      });
    }
    for (const m of line.matchAll(ROOT_HOME)) {
      findings.add({
        ...place,
        rule: "publish-path",
        problem: `local path ${m[0]}/ is the home directory of the root user.`,
        fix: "write the path relative to the repository, or as ~.",
      });
    }
  }
}
