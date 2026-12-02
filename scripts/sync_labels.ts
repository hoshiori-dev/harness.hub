// Compares .github/labels.json with the labels of the GitHub repository `gh`
// is pointed at. Without arguments it reports each label that is missing or
// differs and exits 1; with --apply it creates and edits those labels.
// A label that exists only in the repository is named and left alone:
// deleting a label also takes it off every issue that carries it, which is
// a person's decision.
//
//   sync_labels.ts [--apply]
import { Findings, fail, outputLine, readText, run } from "./lib/findings.ts";

const FILE = ".github/labels.json";

interface Label {
  name: string;
  color: string;
  description: string;
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
for (const arg of args) {
  if (arg !== "--apply") fail(`unknown argument ${arg}; only --apply is accepted`);
}

const wanted = declaredLabels();
const remote = remoteLabels();

const byName = new Map(remote.map((label) => [key(label.name), label]));
const plan: {
  action: "create" | "edit";
  label: Label;
  /** The label's name in the repository, when it differs in case alone. */
  rename?: string;
  problems: { rule: string; problem: string }[];
}[] = [];
for (const label of wanted) {
  const current = byName.get(key(label.name));
  if (!current) {
    plan.push({
      action: "create",
      label,
      problems: [{ rule: "label-missing", problem: "does not exist in the repository." }],
    });
    continue;
  }
  const problems: { rule: string; problem: string }[] = [];
  const renamed = current.name !== label.name;
  if (renamed) {
    problems.push({
      rule: "label-case",
      problem: `is named "${current.name}" in the repository; the two differ in letter case only.`,
    });
  }
  const differs: string[] = [];
  if (current.color.toLowerCase() !== label.color.toLowerCase()) {
    differs.push(`color is ${current.color} in the repository, ${label.color} in the file`);
  }
  if (current.description !== label.description) {
    differs.push(`description is ${JSON.stringify(current.description)} in the repository`);
  }
  if (differs.length > 0) {
    problems.push({ rule: "label-differs", problem: `${differs.join("; ")}.` });
  }
  if (problems.length > 0) {
    plan.push({ action: "edit", label, ...(renamed ? { rename: current.name } : {}), problems });
  }
}

const declared = new Set(wanted.map((label) => key(label.name)));
const extra = remote.map((label) => label.name).filter((name) => !declared.has(key(name)));
if (extra.length > 0) {
  // A label's name is whatever someone typed on the website: one line of it.
  console.log(
    outputLine(`sync_labels: only in the repository, left untouched: ${extra.join(", ")}`),
  );
}

if (!apply) {
  const findings = new Findings();
  for (const { label, problems } of plan) {
    for (const { rule, problem } of problems) {
      findings.add({
        file: FILE,
        rule,
        problem: `label "${label.name}" ${problem}`,
        fix: "run `just labels --apply`, or change the file if the repository is right.",
      });
    }
  }
  process.exit(findings.report("sync_labels"));
}
for (const { action, label, rename } of plan) {
  gh([
    "label",
    action,
    // An edit addresses the label by the name it has now.
    rename ?? label.name,
    ...(rename === undefined ? [] : ["--name", label.name]),
    "--color",
    label.color,
    "--description",
    label.description,
    // Creating a label that appeared since the listing updates it instead of failing.
    ...(action === "create" ? ["--force"] : []),
  ]);
}
const done = plan
  .map((step) =>
    step.rename === undefined
      ? `${step.action} ${step.label.name}`
      : `rename ${step.rename} to ${step.label.name}`,
  )
  .join(", ");
console.log(plan.length === 0 ? "sync_labels: ok" : outputLine(`sync_labels: applied ${done}`));

/**
 * What two names of one label have in common. GitHub compares label names
 * without regard to case: `Bug` and `bug` are one label, and creating
 * either while the other exists updates it.
 */
function key(name: string): string {
  return name.toLowerCase();
}

function declaredLabels(): Label[] {
  const labels = parseJson(readText(FILE), FILE);
  if (!Array.isArray(labels)) fail(`${FILE}: expected an array of labels`);
  const seen = new Set<string>();
  for (const label of labels as Label[]) {
    for (const field of ["name", "color", "description"] as const) {
      if (typeof label?.[field] !== "string") {
        fail(`${FILE}: label ${JSON.stringify(label?.name ?? label)} needs a string "${field}"`);
      }
    }
    // A name is passed to gh as an argument; one that starts with a dash would be read as an option.
    if (label.name === "" || label.name.startsWith("-")) {
      fail(`${FILE}: label name ${JSON.stringify(label.name)} must not be empty or start with -`);
    }
    // In any letter case: GitHub would take the second for the first.
    if (seen.has(key(label.name))) fail(`${FILE}: label "${label.name}" is declared twice`);
    seen.add(key(label.name));
    if (!/^[0-9a-fA-F]{6}$/.test(label.color)) {
      fail(`${FILE}: label "${label.name}" color must be 6 hex digits without #`);
    }
    // GitHub rejects a longer description with HTTP 422, part-way through an apply.
    if (label.description.length > 100) {
      fail(
        `${FILE}: label "${label.name}" description is ${label.description.length} characters; GitHub allows 100`,
      );
    }
  }
  return labels as Label[];
}

function remoteLabels(): Label[] {
  const listing = ["label", "list", "--limit", "1000", "--json", "name,color,description"];
  const labels = parseJson(gh(listing), "the output of gh label list");
  if (!Array.isArray(labels)) fail("gh label list did not print an array");
  return labels.map((label: Partial<Label> | null) => {
    if (typeof label?.name !== "string" || typeof label.color !== "string") {
      fail(`gh label list printed a label without a name or color: ${JSON.stringify(label)}`);
    }
    return { name: label.name, color: label.color, description: label.description ?? "" };
  });
}

function gh(ghArgs: string[]): string {
  const result = run("gh", ghArgs);
  if (result.code !== 0) {
    fail(`gh ${ghArgs.join(" ")} exited ${result.code}: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    return fail(`${what} is not JSON: ${(error as Error).message}`);
  }
}
