# Harness Maintenance

Read when about to edit `AGENTS.md`, a knowledge file, a project skill,
or a check; when `AGENTS.md` passes 120 lines;
when the harness contradicts the repository;
and at every tenth merged pull request.

## Which side wins

- The code and the `justfile` win over any document that describes them.
- English wins over a mirror.
- A harness file that only catches up with the code needs no decision.
  A change of intent (a rule, a check's strictness, a permission)
  is the maintainer's, in its own pull request.

## Editing `AGENTS.md` or a knowledge file

- `AGENTS.md` is the only file with always-applying rules,
  and stays at or under 120 lines.
  When a rule applies only to one kind of task,
  it belongs in a knowledge file.
- Every knowledge file opens with a one-line title
  and a "Read when ..." sentence,
  and has a row in the "When To Read What" table of `AGENTS.md`.
  A file nothing routes to is never read.
- A fact goes where it stays true, and is stated once:
  a command in the `justfile`, a rule of entries in `README.md`,
  a remote setting in `.agents/knowledge/platform-settings.md`.
  Other files point to it; they do not repeat it.
- Name only paths and recipes that exist. `just harness-check` fails on others.
- Write for the least capable model that works here:
  explicit, short, one instruction per sentence.
  Delete every sentence that would not change what an agent does.
- Break Markdown lines at punctuation or another semantic boundary,
  never inside a word and never by width alone.
- A project skill under `.agents/skills/` carries `metadata.internal: "true"`
  in its frontmatter and has a relative symbolic link under `.claude/skills/`.
- No secret, personal name, or e-mail address: say "the maintainer".

## Before and after an edit

Before editing a harness file,
look at what its row in the "Keep In Sync" table of `AGENTS.md` names,
and fix or report every mismatch found, not only the one that prompted you.
After editing a rule, confirm that the recipe, script, or path it describes
behaves as written: run it.
`just harness-check` catches broken links, unknown paths and recipes,
a budget overrun, link drift, and mirror structure.
It cannot catch a stale sentence.

## When the harness contradicts the repository

- Small and certain: fix it in the same change.
- Otherwise: it becomes an issue labelled `type:task` and `area:harness`.
  Opening an issue beyond your task is a pending decision
  (`.agents/knowledge/agent-authority.md`), so queue it with the issue text.

Saying it in the conversation alone is not an outcome.

## Periodic reclamation

When: every tenth merged pull request,
or when `AGENTS.md` passes its budget.

1. Delete every rule that nothing has ever triggered.
   Run the paths and commands the harness names; do not trust them.
2. Merge rules that say the same thing.
3. Ask of each condition recorded in `AGENTS.md`
   and `.agents/knowledge/conditions.md`: does it still hold?
   For one that does not, propose to the maintainer
   which parts of the harness to decide again. Do not redecide them yourself.
4. `just harness-check` passes.

Dispose of every finding in the same run:
update, reconnect, merge, thin, or delete. Then add a row below.

### Runs

| Date | Merged pull requests since last run | Findings and what was done |
|---|---|---|
| 2026-12-01 | first build of the harness | none; baseline |

## Changing a check

One change, finished with `just check`:

- **A recipe or CI job:** the list in `.agents/knowledge/checks.md`,
  "Adding, renaming, or removing a recipe or a job".
- **A rule of a check script:** the script, its `*_test.ts`,
  and the document that states the rule.
  A change to what a check reports needs an issue first
  (`.agents/knowledge/github-workflow.md`).
- **The hook:** `.pre-commit-config.yaml`;
  the whole run stays under 10 seconds. Secret scanning stays.
- **Authority:** `.agents/knowledge/agent-authority.md`
  and `.claude/settings.json`, by the maintainer's decision.

A change that makes any check, hook, workflow, or permission weaker
is never an agent's judgement, and never rides along with another change.

## Arriving later

The entries (with `README.md`'s rules) and the website
arrive in later tasks.
Each adds its own knowledge file, routing row, and sync rows
in the change that brings it.
