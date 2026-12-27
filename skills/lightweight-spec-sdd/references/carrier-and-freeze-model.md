# Carrier Selection, Mutability Gradient, and In-PR Freeze

Read alongside [../SKILL.md](../SKILL.md) when deciding between Plan Mode and per-change `SPEC.md`,
adapting [../assets/SPEC.md](../assets/SPEC.md) or [../assets/PLAN.md](../assets/PLAN.md),
defining edit authority across tiers, or walking a change through freeze to merge.

## 1. Philosophy: Intent Alignment Without Tool Weight

`lightweight-spec-sdd` adopts the core premise of Spec-Driven Development without installing a dedicated CLI
(`openspec`, `specify`) or permanent spec store (`openspec/specs/`, `.specify/`):

- **Human-agent intent alignment comes first.**
  For non-trivial work, a short written agreement written before code exists prevents subtle drift
  across sessions, agents, and reviewers.
- **Disposability keeps lightweight specs honest.**
  Per-change `SPEC.md` and `PLAN.md` files are working scaffolds for one change, not permanent bureaucracy.
  Once implementation passes review, the team freezes the change inside the same pull or merge request:
  durable behavior moves into project documentation or code comments, and the temporary change folder disappears.
- **Smallest honest carrier wins.**
  If a quick bugfix does not cross boundaries or alter external behavior, forcing a `SPEC.md` slows work down without adding clarity;
  an interactive Plan Mode trace in the session is the right carrier.

Do not layer this design on top of an existing OpenSpec (`openspec/`) or Spec Kit (`.specify/`) repository
unless the team is intentionally migrating off that framework:
both tools already maintain their own directory structures, validators, and lifecycle commands.

## 2. Two-Carrier Decision Rule

| Signal on the task | Carrier | Location & persistence |
|---|---|---|
| Single file or tightly scoped bugfix, one execution task, no new or changed observable behavior, single session | **Plan Mode** | Session plan only; zero spec files committed |
| Multi-file feature, cross-cutting refactor, schema or API contract edit, irreversible step, or multi-session / multi-agent handoff | **Per-change `SPEC.md`** (plus optional `PLAN.md`) | Committed under `{{CHANGES_DIR}}/<slug>/`, deleted before merge |

Keep `PLAN.md` optional:

- Use `SPEC.md` alone (keeping its `## Approach` section) when implementation steps fit in a few bullets
  and one session executes them cleanly.
- Split out companion `PLAN.md` (and **omit** `## Approach` from `SPEC.md`) when implementation spans multiple sessions,
  requires phased tasks (`- [ ]`), or needs explicit risk and implementation-note tracking.
- Never place `SPEC.md` or `PLAN.md` at the repository root:
  concurrent branches collide there, and CI rejects root spec files so every change stays isolated under `{{CHANGES_DIR}}/<slug>/`.

## 3. What Every `SPEC.md` Must Answer Before Code Starts

An effective lightweight spec defines observable behavior (`## Goals`) alongside four concrete boundary questions:

1. **Observable behavior (`## Goals`):**
   group user- or caller-visible outcomes under `### <Goal>` headings,
   each paired with `- **Scenario: ...**` bullets covering both happy paths and failure cases.
   Write outcomes (`returns HTTP 409 on duplicate slug`), not file paths or function names.
2. **Boundary (`## Non-goals`):**
   list tempting adjacent changes the agent must leave alone (`None.` if strictly minimal, never left blank).
3. **Completion bar (`## Done when`):**
   name exact verification commands, test suites, or observable checks that prove the spec holds.
4. **Shipping surface (`## Deliverable`):**
   state what lands when the change merges (module behavior, CLI flag, migration, or doc update).
5. **Irreversible boundary (`## Pre-authorised irreversible actions`):**
   explicitly name approved destructive or external steps (column drops, public API breaks, remote pushes, third-party writes),
   or write `None.` so an agent stops before crossing an unapproved boundary.

Leave unresolved questions explicitly visible only during drafting;
clear every `{{PLACEHOLDER}}` and `[NEEDS CLARIFICATION...]` marker before requesting implementation review.

## 4. Three-Tier Mutability Gradient

Treat the lightweight artifacts as three authority tiers with distinct revision rules:

| Tier | Files / Sections | Role | Default revision rule |
|---|---|---|---|
| **Contract** | `SPEC.md` (`Goals`, `Non-goals`, `Done when`, `Deliverable`, `Pre-authorised irreversible actions`) | Minimal behavioral contract between human and agent | Requires explicit human agreement before changing behavior, expanding deliverables, or authorizing new irreversible actions |
| **Plan** | `PLAN.md` (`Approach`, `Implementation notes`, `Risks`), or `SPEC.md ## Approach` | High-level design guidance, not frozen boilerplate | **Risk-based default:** update reversible technical details cleanly and report in review; ask human confirmation first for architectural, schema, security, or migration shifts |
| **Tasks** | `PLAN.md ## Tasks` (`- [ ]` / `- [x]`) | Agent's local progress tracker | Agent splits, reorders, adds, and ticks tasks autonomously with zero approval overhead |

*(Prototype exception: single-maintainer experimental repos may opt into bidirectional contract adjustment,
recording behavioral refinements in PR notes rather than pausing mid-task.)*

## 5. Freeze Disposition: `spec-first` vs. `spec-anchored`

Choose one explicit freeze rule so changes never leave stale per-change specs on `{{DEFAULT_BRANCH}}`:

- **`spec-first` (default):**
  before marking the implementing PR ready for merge, extract any long-lived behavioral facts, API contracts,
  or constraints into the codebase's existing documentation (`README`, `docs/`, module docstrings, or architecture notes)
  if they matter after release, then remove `{{CHANGES_DIR}}/<slug>/`.
  If the change's tests and code already express everything future maintainers need, delete `{{CHANGES_DIR}}/<slug>/` directly.
- **`spec-anchored`:**
  keep permanent documentation (`{{DURABLE_DOCS_DIR}}`) aligned with every merged behavior change,
  requiring `{{DURABLE_DOCS_DIR}}` updates alongside `git rm -rf {{CHANGES_DIR}}/<slug>/` before merge.
  Reviewers verify that permanent docs actually reflect the final code before approving.

Supports both PR shapes:

- **`combined` (default):**
  one PR opens with `{{CHANGES_DIR}}/<slug>/SPEC.md` (plus code and optional `PLAN.md`), stays in draft or `checks / awaiting-freeze` while coding and reviewing,
  then freezes in the closing commit right before marking ready.
- **`split`:**
  PR 1 aligns only `{{CHANGES_DIR}}/<slug>/SPEC.md` (and optional `PLAN.md`) and merges to `{{DEFAULT_BRANCH}}`;
  PR 2 implements the change and deletes `{{CHANGES_DIR}}/<slug>/` before ready.
  Pass `--pr-mode split` to [../assets/spec_freeze_check.py](../assets/spec_freeze_check.py)
  (and pass `--slug <slug>` on `code-only` split PRs if other split specs sit open on `{{DEFAULT_BRANCH}}`;
  if PR 2 deletes its own `{{CHANGES_DIR}}/<slug>/` cleanly, unrelated active split specs are ignored).

## 6. Graduation Signals: When Lightweight Is Too Light

Move up to a dedicated SDD framework when any two of these signals recur:

- Multiple contributors or agents frequently edit overlapping system capabilities in parallel
  and manual `spec-anchored` folding causes merge conflicts or forgotten doc updates
  -> graduate to **`openspec-sdd`** (`ADDED`/`MODIFIED`/`REMOVED`/`RENAMED` delta specs).
- Project governance requires a versioned architectural constitution,
  distinct multi-command clarification/analysis artifacts, or installable presets/extensions
  -> graduate to **Spec Kit (`.specify/`)** (`constitution.md` and numbered feature snapshots).
- Teams ask for automated `spec:*` status/approval label boards across many concurrent PRs
  rather than relying solely on read-only commit checks.
