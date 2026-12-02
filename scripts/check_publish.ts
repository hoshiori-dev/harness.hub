// Checks text before it leaves the machine for good: an issue or pull request
// body, a comment, or the commits a push adds (authors, messages, and diffs).
// Two scans run on every input: betterleaks for secrets, and a scan for
// personal data, namely e-mail addresses and home directories that name a
// user. Issues, pull requests, and pushed commits cannot be fully deleted,
// so this runs before the write, not after, and a finding is fixed, never
// waived: no ignore file, baseline, or inline allow comment is honoured.
//
//   check_publish.ts [<file>...] [--commits <range>]...
import { spawnSync } from "node:child_process";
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
// Non-UTF-8 files (images, compressed archives) hold bytes that decode as
// U+FFFD and match address or path patterns by chance; personal-data
// scanning skips a file section only when non-UTF-8 or binary control
// bytes dominate its added payload. UTF-16 files with a BOM are decoded
// to UTF-8 first, and the secret scan always reads every file.

interface Input {
  label: string;
  lines: string[];
  /** A `git log -p` listing: findings name the commit, not a line of the listing. */
  isLog: boolean;
  /** Line indices belonging to non-UTF-8 / binary file sections in `isLog`. */
  skippedPersonalLines?: Set<number>;
}

interface Place {
  file: string;
  line?: number;
}

// A scanner configuration named in the environment for another project
// could allow what this gate must report; the scan runs on the defaults.
delete process.env.BETTERLEAKS_CONFIG;
delete process.env.BETTERLEAKS_CONFIG_TOML;
delete process.env.GITLEAKS_CONFIG;
delete process.env.GITLEAKS_CONFIG_TOML;

const inputs: Input[] = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? "";
  if (arg === "--commits") {
    const range = args[++i];
    // A range that starts with a dash would be read by git as an option.
    if (range === undefined || range === "" || range.startsWith("-"))
      fail("--commits needs a git range, e.g. origin/main..HEAD");
    const log = runGitLogBytes([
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
    if (log.stdout.toString("utf8").trim() === "") {
      fail(
        `the range ${range} names no commit, so nothing would be scanned; write it as <base>..HEAD, for example origin/main..HEAD`,
      );
    }
    const { lines, skippedPersonalLines } = parseLogBytes(log.stdout);
    inputs.push({ label: `commits ${range}`, lines, isLog: true, skippedPersonalLines });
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
  let expectHeader = false;
  return input.lines.map((line) => {
    const header = /^commit ([0-9a-f]{7})/.exec(line);
    if (header) {
      commit = header[1] ?? "";
      path = "";
      expectHeader = false;
    } else if (line.startsWith("diff --git ")) {
      path = "";
      expectHeader = true;
    } else if (expectHeader && line.startsWith("+++ ")) {
      const added = /^\+\+\+ b\/(.+)$/.exec(line);
      if (added) path = added[1] ?? "";
      expectHeader = false;
    }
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

function runGitLogBytes(args: string[]): { code: number; stdout: Buffer; stderr: string } {
  const result = spawnSync("git", args, { maxBuffer: 64 * 1024 * 1024 });
  if (result.error) fail(`cannot run git: ${result.error.message}`);
  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? Buffer.alloc(0),
    stderr: result.stderr?.toString("utf8") ?? "",
  };
}

function utf8SeqLength(buf: Buffer, i: number): number {
  const b0 = buf[i] ?? 0;
  const b1 = buf[i + 1] ?? -1;
  const b2 = buf[i + 2] ?? -1;
  const b3 = buf[i + 3] ?? -1;
  const isCont = (b: number): boolean => b >= 0x80 && b <= 0xbf;
  if (b0 >= 0xc2 && b0 <= 0xdf && isCont(b1)) return 2;
  if (b0 === 0xe0 && b1 >= 0xa0 && b1 <= 0xbf && isCont(b2)) return 3;
  if (((b0 >= 0xe1 && b0 <= 0xec) || (b0 >= 0xee && b0 <= 0xef)) && isCont(b1) && isCont(b2)) {
    return 3;
  }
  if (b0 === 0xed && b1 >= 0x80 && b1 <= 0x9f && isCont(b2)) return 3;
  if (b0 === 0xf0 && b1 >= 0x90 && b1 <= 0xbf && isCont(b2) && isCont(b3)) return 4;
  if (b0 >= 0xf1 && b0 <= 0xf3 && isCont(b1) && isCont(b2) && isCont(b3)) return 4;
  if (b0 === 0xf4 && b1 >= 0x80 && b1 <= 0x8f && isCont(b2) && isCont(b3)) return 4;
  return 0;
}

function byteStats(buf: Buffer): { nonText: number; controlBytes: number } {
  let nonText = 0;
  let controlBytes = 0;
  let i = 0;
  while (i < buf.length) {
    const b = buf[i] ?? 0;
    if (b < 0x80) {
      // Allow tab, carriage return, and ESC (ANSI formatting) in text.
      if ((b < 0x20 && b !== 0x09 && b !== 0x0d && b !== 0x1b) || b === 0x7f) {
        nonText++;
        controlBytes++;
      }
      i++;
      continue;
    }
    const len = utf8SeqLength(buf, i);
    if (len > 0) {
      i += len;
    } else {
      nonText++;
      i++;
    }
  }
  return { nonText, controlBytes };
}

function joinAddedRaw(rawLines: Buffer[]): Buffer {
  const parts: Buffer[] = [];
  for (const [index, line] of rawLines.entries()) {
    if (index > 0) parts.push(Buffer.from([0x0a]));
    parts.push(line);
  }
  return Buffer.concat(parts);
}

function decodeUtf16WithBom(rawLines: Buffer[]): string | undefined {
  if (rawLines.length === 0) return undefined;
  const joined = joinAddedRaw(rawLines);
  if (joined.length < 2) return undefined;
  let encoding: "utf-16le" | "utf-16be" | undefined;
  if (joined[0] === 0xff && joined[1] === 0xfe) encoding = "utf-16le";
  else if (joined[0] === 0xfe && joined[1] === 0xff) encoding = "utf-16be";
  if (encoding === undefined) return undefined;
  let payload = joined.subarray(2);
  // Splitting `git log` on 0x0a strips the trailing 0x0a of a newline-terminated UTF-16BE file.
  if (encoding === "utf-16be" && payload.length % 2 === 1 && payload[payload.length - 1] === 0x00) {
    payload = Buffer.concat([payload, Buffer.from([0x0a])]);
  }
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(payload);
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

function hasBinaryControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d && code !== 0x1b) {
      return true;
    }
  }
  return false;
}

function decodeUtf16WithoutBom(rawLines: Buffer[], cleanJoined: Buffer): string | undefined {
  if (rawLines.length === 0) return undefined;
  const joined = joinAddedRaw(rawLines);
  if (joined.length < 4) return undefined;
  let nulCount = 0;
  for (const b of joined) {
    if (b === 0x00) nulCount++;
  }
  if (nulCount < 4) return undefined;
  if (nulCount * 4 < joined.length && byteStats(cleanJoined).nonText === 0) return undefined;
  // A mid-file hunk after a UTF-16LE `\n` (`0a 00`) begins with its stray `00`.
  const leSlice = joined[0] === 0x00 && joined.length % 2 === 1 ? joined.subarray(1) : joined;
  const beSlice =
    joined.length % 2 === 1 && joined[joined.length - 1] === 0x00
      ? Buffer.concat([joined, Buffer.from([0x0a])])
      : joined;
  const countNuls = (buf: Buffer, offset: number): number => {
    let n = 0;
    for (let i = offset; i < buf.length; i += 2) if (buf[i] === 0x00) n++;
    return n;
  };
  const tryOrder: ["utf-16le" | "utf-16be", Buffer][] =
    countNuls(leSlice, 1) >= countNuls(beSlice, 0)
      ? [
          ["utf-16le", leSlice],
          ["utf-16be", beSlice],
        ]
      : [
          ["utf-16be", beSlice],
          ["utf-16le", leSlice],
        ];
  for (const [encoding, slice] of tryOrder) {
    if (slice.length % 2 !== 0) continue;
    try {
      const decoded = new TextDecoder(encoding, { fatal: true }).decode(slice);
      if (!hasBinaryControlChar(decoded)) return decoded;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  return undefined;
}

/**
 * Splits raw `git log -p` output into filtered text lines (NUL bytes stripped,
 * UTF-16 sections decoded, removed lines and hunk headers dropped) and
 * marks genuinely binary lines so personal-data scanning skips them per line.
 */
function parseLogBytes(raw: Buffer): { lines: string[]; skippedPersonalLines: Set<number> } {
  const lines: string[] = [];
  const skippedPersonalLines = new Set<number>();
  const lossy = new TextDecoder("utf-8");

  let headerState: "message" | "diffHeader" | "inFile" = "message";
  let rawAdded: Buffer[] = [];
  let cleanAddedWithPlus: Buffer[] = [];
  let cleanAddedPayloads: Buffer[] = [];

  const flushFile = (): void => {
    if (rawAdded.length === 0) return;
    const cleanJoined = Buffer.concat(cleanAddedPayloads);
    const utf16 = decodeUtf16WithBom(rawAdded) ?? decodeUtf16WithoutBom(rawAdded, cleanJoined);
    if (utf16 !== undefined) {
      for (const line of utf16.split("\n")) lines.push(`+${line}`);
    } else {
      for (const buf of cleanAddedWithPlus) {
        const idx = lines.length;
        lines.push(lossy.decode(buf));
        const payload = buf.subarray(1);
        const { nonText, controlBytes } = byteStats(payload);
        if (controlBytes > 2 && nonText > 4 && nonText * 3 > payload.length) {
          skippedPersonalLines.add(idx);
        }
      }
    }
    rawAdded = [];
    cleanAddedWithPlus = [];
    cleanAddedPayloads = [];
  };

  let start = 0;
  for (let i = 0; i <= raw.length; i++) {
    if (i < raw.length && raw[i] !== 0x0a) continue;
    const rawLine = raw.subarray(start, i);
    start = i + 1;

    // Strip NUL bytes (for NUL-padded text) before line-prefix checks.
    const clean = rawLine.includes(0) ? Buffer.from(rawLine.filter((byte) => byte !== 0)) : rawLine;
    const text = lossy.decode(clean);
    if (text.startsWith("-") || text.startsWith("@@ ")) continue;

    if (/^commit [0-9a-f]{7}/.test(text)) {
      flushFile();
      headerState = "message";
      lines.push(text);
      continue;
    }
    if (text.startsWith("diff --git ")) {
      flushFile();
      headerState = "diffHeader";
      lines.push(text);
      continue;
    }
    if (headerState === "diffHeader" && text.startsWith("+++ ")) {
      headerState = "inFile";
      lines.push(text);
      continue;
    }
    if (headerState === "inFile" && rawLine[0] === 0x2b) {
      rawAdded.push(rawLine.subarray(1));
      cleanAddedWithPlus.push(clean);
      cleanAddedPayloads.push(clean.subarray(1));
      continue;
    }
    lines.push(text);
  }
  flushFile();
  return { lines, skippedPersonalLines };
}

function scanPersonalData(input: Input, places: Place[]): void {
  for (const [index, line] of input.lines.entries()) {
    if (input.skippedPersonalLines?.has(index)) continue;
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
