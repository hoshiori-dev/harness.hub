# Lifecycle, Schema, and Artifact Design

Read alongside [../SKILL.md](../SKILL.md) when settling OpenSpec domain boundaries,
designing artifact templates or a custom OpenSpec schema,
or running the two-gate specify-to-freeze loop.

## Specification lifetime and scope boundaries

Adopt **`spec-anchored`** living specifications under `openspec/specs/` whenever
shipped behaviour must stay verifiable across releases and agent sessions.
Separate product behaviour from repository machinery so specifications never become
a duplicate copy of deterministic checks:

| Change target | OpenSpec carrier | Authoritative enforcement |
|---|---|---|
| Shipped product behaviour, public formats, CLI/API contracts, shipped components | Active change with delta specs (`openspec/changes/<slug>/specs/`) | Living specs (`openspec/specs/`) + runnable acceptance checks |
| Routine harness, CI, check internals, docs, formatting, copy-only edits | Spec-less change (no OpenSpec directory; labelled `spec:skipped` in recorded mode) | Mechanical checks (`lint`, `harness-check`, CI) |
| Large internal refactor warranting a recorded architectural decision | Spec-less change record (`skip_specs: true` in `.openspec.yaml`: proposal + design + tasks, no delta specs) | Design `Checked by` verification plan + CI checks |

Never backfill specifications for untouched legacy modules;
create a domain spec only when a change introduces or modifies that domain.
For exploratory feasibility probes whose outcome cannot yet be stated,
keep specs off until the work graduates into maintained product code.

### Domain modelling

Choose one of two domain layouts at setup and record it in `.agents/knowledge/spec-workflow.md`:

- **Capability domains (`specs/<capability>/spec.md`):**
  group requirements by user-visible capability or format layer.
  Suited to applications, libraries, and multi-module services.
- **Two-tier catalog + 1-to-1 component domains (`specs/<catalog>/spec.md` + `specs/<catalog>/<name>/spec.md`):**
  store shared invariants once in the catalog spec and observable behaviour
  1-to-1 per shipped component (such as plugins, skills, MCP servers, or packaged agents).
  Pair this with a deterministic validator check ensuring every shipped component
  has a spec and deleting a component removes its spec in the same change.

When a component or domain moves or renames, move its spec directory in the same change
so living specs never leave orphaned paths behind.

## Artifact role separation

Each artifact in `openspec/changes/<slug>/` owns one concern and excludes the others.
Keeping roles disjoint lets humans review intent and approach bounds at Gate 1
before any implementation checklist exists:

| Artifact | Owns | Never holds |
|---|---|---|
| `proposal.md` | Why, observable **What Changes**, affected domains/components, **Non-goals**, **Deliverable and pre-authorised actions**, tracked issue link, and `## Acceptance` (`**Becomes true:**` and `**Stays true:**`) | Chosen implementation approach, ordered steps, or raw requirement blocks |
| `specs/<domain>/spec.md` | Normative behaviour contract: `## Purpose` (>= 50 chars for new domains), `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`, atomic `### Requirement:` statements, and judgeable `#### Scenario:` (`WHEN`/`THEN`) cases | Code diffs, internal file paths, or implementation tasks |
| `design.md` | Approach bounds: `## Goals / Non-Goals` (each carrying `Checked by <how>`), `## Decisions` with rejected alternatives and reasons | Restated proposal goals, ordered file-by-file steps, or secrets/private hosts |
| `tasks.md` | Ordered implementation steps written **only after Gate 1**, each naming its verification command or closed scenarios | Pre-approval acceptance criteria or an archive/freeze task |

Place an invariant in `proposal.md` (**Stays true**) when it must hold under *any* approach;
place it in `design.md` when it follows from the *chosen* approach.
Omit `design.md` on wording-only or trivial changes where only one reasonable approach exists.

### Specification quality rules

1. **Observable behaviour, never the diff:**
   write "duplicate email submission returns HTTP 409" rather than "add unique index on email".
2. **Atomic requirements and value-free scenario names:**
   keep each requirement concise (around 500 characters or fewer), splitting compound statements,
   and name scenarios neutrally (`"Omitted version"`, not `"Latest by default"`)
   so later `MODIFIED` deltas update expectations without renaming scenarios.
3. **Failure coverage and full `MODIFIED` copies:**
   include at least one failure or edge-path scenario per spec.
   When modifying an existing requirement, copy the entire requirement block and all existing
   scenarios into `## MODIFIED Requirements`, because archiving replaces the whole requirement block.
4. **Judgeable without opening code:**
   every `## Acceptance` item and scenario must be verifiable by running a command,
   inspecting output, or executing a clean-context check—never subjective phrases like "code feels clean".

## Thin `openspec/config.yaml` vs. custom `openspec/schemas/`

OpenSpec reads project context and artifact guidance from `openspec/config.yaml`
(and optionally a custom schema under `openspec/schemas/<name>/schema.yaml`):

- **Small or standard projects:**
  use the built-in `spec-driven` schema and put concise `context:`, per-artifact `rules:`,
  and `operations.apply` / `operations.archive` pointers in `openspec/config.yaml`.
- **Mature repositories with strict domain skeletons (for example component catalogs):**
  define a custom `openspec/schemas/<name>/schema.yaml` holding fixed requirement skeletons
  (such as `Trigger:` and `Behavior:` / `Outcomes` scenarios)
  and artifact templates.
  Keep `openspec/config.yaml` thin—pointing to `.agents/knowledge/spec-workflow.md`
  and stating `apply`/`archive` guardrails—so rules never duplicate across two files.

## Two-gate specify-to-freeze workflow

Execute every specification change inside a single pull or merge request:

1. **Scaffold via CLI:**
   run `openspec --help` first, then create the change with `openspec new change <slug>`
   (never hand-create `.openspec.yaml`). Set `skip_specs: true` only for spec-less design records.
2. **Draft and Clarify:**
   write `proposal.md`, delta `specs/`, and `design.md` (when warranted).
   Resolve every ambiguity with the user (one recommended option + one-sentence alternatives)
   and write answers directly into the spec so zero `[NEEDS CLARIFICATION]` markers remain.
   Run `openspec validate --all --strict --no-interactive`.
3. **Publish package and Gate 1 (Approval):**
   push the branch and open a draft pull or merge request carrying only the approval package
   (keep any tool-generated `tasks.md` out of the approved package or clearly marked after-approval).
   Wait for the human maintainer to close Gate 1
   (by adding `spec:approved` in recorded mode, or confirming in conversation or the request body in conversational mode).
4. **Reconcile and Write `tasks.md`:**
   list unresolved review threads, requested adjustments, and contradictions;
   confirm open items with the approver, then write ordered `tasks.md` where every task
   names its verification command or closed scenarios and no task archives the change.
5. **Implement and Handle deviations:**
   work task by task, ticking a task only after its verification runs and passes,
   and keeping strict validation green.
   If implementation reveals an impossible bound or missing API, stop immediately,
   revise the active change files (via OpenSpec's update workflow or direct file edits followed by strict validation),
   obtain fresh Gate 1 approval, and continue.
6. **Verify and Mark ready (Still unarchived):**
   execute every Acceptance item and scenario against the running system
   (or clean-context subagent runs when testing prompt deliverables),
   report any unverifiable check explicitly, validate strictly,
   and mark the request ready *without archiving*.
   In automated setups, the withheld archive gate holds merge until freeze.
7. **Gate 2 and Freeze (Archive on branch):**
   once the maintainer closes implementation review, reconcile review threads,
   run the guarded local `spec_changes archive` command (which refuses open tasks, empty `tasks.md`,
   or dirty `openspec/` paths, handles `--skip-specs`, validates strictly, and rolls back `openspec/` on failure),
   commit the archive on the branch, and verify the archive gate reports green.
   Never edit files under `openspec/changes/archive/`; any commit after the archive commit
   reopens review.

## Authoring principles for specs and harness contracts

Apply these authoring habits (drawn from `great-skill-writing` and `agentic-writing`)
to `spec-workflow.md`, `openspec/config.yaml`, and custom schemas:

- **One source of truth per meaning:**
  state each rule in one authoritative file and link to it;
  tracker issues and PR/MR descriptions link to the branch change directory rather than copying spec text.
- **Environment as live truth:**
  never cache volatile `openspec` subcommands or generated skill names in prose contracts;
  instruct agents to read `openspec --help` at runtime.
- **Value test and model-floor calibration:**
  write contracts for the weakest model tier in scope—provide concrete traps and strict checklists
  for fragile steps (like `MODIFIED` full-block copying or pre-archive task checks),
  while preserving *why* wherever an agent must exercise judgement.
- **Positive framing and pruning:**
  pair every prohibition with the positive target ("read `spec:*` labels; only the maintainer sets `spec:approved`"),
  split references by loading frequency with explicit `Read when` triggers,
  and periodically prune redundant sentences and no-ops.
