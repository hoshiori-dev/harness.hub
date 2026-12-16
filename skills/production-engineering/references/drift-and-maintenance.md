# Drift Control and Maintenance

Reference details for keeping harness documentation, checks, and remote settings
aligned with the repository over a multi-year horizon
in the Production Engineering harness.

## Sync Rules

End `AGENTS.md` with a **Keep in sync** table of roughly ten rows at most.
Each row names a concrete change, the document and section to update,
and the verification command to run first
(for example: "task-runner entry added, renamed, or removed → Validation table
and any knowledge file naming it → run `just --list`").

Two standing rules accompany the table:

1. Before finishing any edit to a harness document,
   run the check for every row naming that document and fix or report mismatches.
2. When documentation and code disagree on a current fact,
   the code wins and the document is updated.

Move frequent or branching maintenance procedures into a project skill
instead of keeping a table row for them.

## Harness Self-Check (`just harness-check`)

Run a repository-owned self-check (`scripts/check_harness.*`,
written in a language the team reads, with zero external calls)
as part of both `just check` and the CI `gate`.
It fails with a message naming the exact fix whenever:

- a path, link, or heading referenced by `AGENTS.md`, a knowledge file,
  or a project skill does not exist;
- a task-runner entry named in a harness document does not exist;
- `AGENTS.md` exceeds its line limit;
- a knowledge file is unreachable from `AGENTS.md`
  or does not open with `"Read this when"`;
- a project skill lacks `name` or `description`,
  or a client skills symlink is broken;
- a required path from the project's harness layout is missing;
- a generated file differs from its generator's output.

## Handling Drift Discovered During Other Work

When an agent encounters a contradiction between the harness and the repository
while working on another task, it never merely mentions it in passing.
It takes one of three actions:

1. Fix it in the current pull request if within scope.
2. Add it to the pending decisions list if the fix requires human judgement.
3. Open an issue labelled `type:task` with concrete evidence
   if unrelated and issue creation is pre-authorised.

## Periodic Maintenance Sweep

Sync rules catch drift at edit time; the sweep catches silent rot where nothing was edited.
Run the harness maintenance skill on a fixed cadence
(each release or end of each quarter)
and record `Last run: <YYYY-MM-DD>` in `.agents/knowledge/maintenance.md`.

The sweep audits:

- commands that fail and referenced paths that no longer exist;
- rules contradicted by code and rules duplicated across files;
- unrouted knowledge files and routing conditions an agent cannot recognise;
- **zero-hit constraints:** checks, rules, or permissions whose target failure mode
  no longer occurs only slow agents down;
  report them with evidence (the rule, history, zero hits) for human-approved removal;
- remote settings that differ from the register in `.agents/knowledge/platform-workflow.md`.

Assign each finding one disposition (**update**, **reconnect**, **merge**, **thin**, or **delete**)
backed by current evidence.
Deletion requires unambiguous current evidence or human approval.
When repeated agent failures on an instruction trigger a sweep,
produce a report and recommendation rather than auto-rewriting the harness from failure logs.

## Changing the Harness Design

Change the recorded design first, in a human-approved pull request,
and update the runtime artifacts (hooks, checks, permissions) second.
Editing artifacts alone creates drift.

- **Default record:** `AGENTS.md` and `.agents/knowledge/` state each rule with its reason;
  changes start there before concrete configs follow.
- **Optional project design document:** a long-lived codebase may also keep its own
  Harness Markdown directory stating the project's actual context and design intent,
  giving the periodic sweep a single baseline to compare against.
  When kept, open it only to build, audit, or revise the harness—never on routine tasks.
  When it disagrees with artifacts on *intent*, fix the artifact or revise the design first;
  when it disagrees with code on *current fact*, the code wins.
  Nothing in this harness requires keeping such a document.
