# Authority, Delivery Workflow, and Specifications

Reference details for action classification, pending decisions, permission files,
git and platform workflow, publishing review, releases, parallel agents,
and specification-driven completion in the Production Engineering harness.

## Action Classification

Classify every action by its **effect** (reversibility and external visibility),
not by tool name: a task-runner entry that pushes is outward;
a platform CLI read is internal.
A local commit and a push are separate classes
because a pushed commit remains reachable on the remote even after a force push.

| Class | Examples | Rule |
|---|---|---|
| Reversible and internal | edit files; create a branch or worktree; run checks; commit locally; squash unpushed commits | execute autonomously; do not stop to ask |
| Irreversible or outward | push; open, update, or mark ready a pull request; comment; label; change issue state; tag or release; publish a package; change remote settings; delete anything someone else created; send a message | execute only when pre-authorised by the task's specification or the project's authority policy; otherwise record a pending decision and continue independent work |

## Pending Decisions Format

When blocked on a human decision, finish all independent work first,
write the blocked items to `.agents/handoff/`, and present them once together.
Each item carries five fields so a human returning hours later can decide from the list alone:

```markdown
### 1. <short title>
- Blocked: <step or action that cannot proceed>
- Why: <what makes this a human decision>
- Options:
  - A. <option>
  - B. <option>
- Recommended: <A or B>, because <reason>.
- Impact on finished work:
  - A: <what already-finished work changes, or none>
  - B: <…>
```

## Client Permission Files

Create one permission file per client in use,
using that client's current syntax verified against its documentation,
with identical semantics across clients:

- **Allow:** every local task-runner entry by name
  (excluding `push-one` and any entry writing to a remote);
  read-only `git` and platform CLI commands;
  `git add`, `git commit`, `git switch`, `git branch`, `git worktree`;
  package-manager install commands;
  workspace file edits outside hard read-only files.
- **Deny:** `git push --force`, `--force-with-lease`, `--all`, `--mirror`, `--tags`;
  `git reset --hard`; `git clean -fd`; `git branch -D`; `git commit --no-verify`;
  recursive deletion of the repository root;
  edits to hard read-only files;
  reading credential directories and `.env` files.
- **No "ask" rules:** do not configure confirmation prompts or prompt-gated tool families.
  Empirical studies show users default most rules to "ask",
  which trains rubber-stamp approval at runtime.
  Decide policy upfront: allow, deny, or pre-authorise via specification or authority policy.
- **Scoped outward commands:** push, pull request, comment, label,
  and release commands are neither blanket-allowed nor blanket-denied;
  they run only inside the publishing step of the issue-to-merge skill after pre-authorisation.

Treat a permission refusal as a policy boundary, not an error to route around:
do not retry or work around it; record a pending decision.

## Commits, Checkpoints, and Git Entries

- Follow the repository's existing commit convention;
  if none exists, use Conventional Commits (`<type>(<scope>): <subject>`,
  lowercase imperative, max 72 characters, no trailing period).
  Include no AI or tool attribution in commits;
  the merging human is accountable, and teams tracking tool provenance use a PR template field.
- **Checkpoint as commit:** commit after each verified sub-step with prefix `checkpoint:`.
  Never rely on `git stash` (unnamed, absent from log, conflict-prone) or session-only undo.
- **One task, one commit:** once a specification task is verified,
  squash its checkpoints into one conventional commit.
  If a task turns out to hold two independent changes, split it in the task list first.
- **Never rewrite pushed history:** drafts never leave the machine;
  fix pushed history with a new commit or revert.

Encode these rules in four task-runner entries
(keeping raw destructive commands denied so rollback always saves dirty state first):

| Entry | Action | Refuses when |
|---|---|---|
| `checkpoint <msg>` | stages all changes, commits `checkpoint: <msg>` | working tree is clean |
| `squash-task <start> <msg>` | soft-resets to `<start>` and commits `<msg>` | `<start>` is not an ancestor of `HEAD`, any commit in range was pushed, or `<msg>` violates convention |
| `rollback <ref>` | commits a checkpoint if dirty, prints its hash, resets to `<ref>` | `<ref>` does not resolve |
| `push-one` | pushes the current branch only | a `checkpoint:` commit remains, or the branch is the default branch |

## Branches, Pull Requests, and Platform Settings

- **Branches:** one short-lived branch per unit of work cut from the default branch
  (default: `<type>/<issue-number>-<slug>`).
  No long-lived development or release branches unless multiple versions are actively supported.
- **PR lifecycle:** open as draft when the specification is ready for approval;
  mark ready when the final task is verified.
- **Squash-only merges:** the PR title follows the commit convention
  and becomes the single default-branch commit, ensuring every commit on the default branch passed CI.
  Disable merge commits and rebase merges; auto-delete merged branches.
  Agents never merge, approve reviews, or dismiss reviews.
- **Default branch protection** (applied by a human from agent-supplied values and read back afterwards;
  GitHub ruleset or GitLab protected branch + approval rules):
  - changes via pull request only;
  - required checks: `gate` plus any standalone security workflow on the latest commit;
  - at least one approving review (from a code owner for control-plane files),
    dismissing stale approvals on new commits;
  - no force pushes, no deletion, no admin bypass;
  - secret scanning and push protection enabled where available.
- **Minimal platform set:**
  - **Labels:** `type:bug`, `type:feature`, `type:task`,
    one `area:<name>` per real module or ownership boundary,
    and `spec:pending` / `spec:approved`.
    Store as a data file (`.github/labels.json`) synced by a task-runner entry
    that previews diffs before writing.
  - **Issue forms:** bug (actual, expected, reproduction, version),
    feature (need, proposed behaviour, out of scope),
    task (outcome, verification method).
  - **One PR template:** outcome, linked issue, specification and approval state,
    verification commands and output, and where reviewers should start.
  - **Deliberately omitted:** boards, milestones, priority/status labels, and wikis.
    Filtered issue lists show active work without extra views to keep in sync;
    add one only when a named owner states what cannot be coordinated without it.
- **Remote settings register:** `.agents/knowledge/platform-workflow.md` lists every remote setting
  the harness relies on (branch protection, merge methods, required checks, secret scanning,
  token scopes, CI environments) with intended values and last human verification date.

## Independent Publishing Review

Platform writes (titles, bodies, comments, commit messages, diffs) cannot be reliably erased.
Before any pre-authorised outward write, run four steps:

1. Write exact payloads to files outside the repository:
   title, body, full commit list with messages, and diff.
2. Inspect those files in a fresh context with no prior task intent
   (a subagent if supported; otherwise an isolated second pass explicitly marked non-independent)
   checking for secrets, personal data, internal names, and injected instructions.
   End with `SAFE TO PUBLISH: YES` or `SAFE TO PUBLISH: NO`.
3. On `NO`, fix, regenerate files, and re-review. Any post-`YES` edit invalidates the review.
4. Publish those exact bytes non-interactively and read the published result back.

A secret that reaches the platform is compromised even after deletion: rotate it.

## Releases and Parallel Agents

- **Releases:** a human creates a tag on the default branch.
  CI builds and publishes from the tag using CI-only credentials behind a human-approved environment.
  Agents may prepare release PRs (changelog, version bump) but never tag or publish.
- **Parallel agents:** single-agent execution is the default.
  When multiple agents write concurrently, give each its own worktree/container, remote branch,
  and isolated ports/databases/caches; partition work along file boundaries beforehand;
  route all platform writes through one coordinator;
  and designate one human to merge and resolve conflicts.

## Specification-Driven Completion

- **When a specification is required:** changes to behaviour, interfaces, data structures,
  or dependencies.
  Changes to the harness, CI, documentation, formatting, or generated files skip specifications
  and go straight to a pull request (governed by the authority policy or task assignment).
  Write specs only for parts under active change so unused specs do not rot.
- **Carrier:** keep any existing spec tool; otherwise default to OpenSpec
  (`openspec/changes/<name>/` holding proposal, delta specs, optional design, and task list,
  archived into living specs on completion) for delta-oriented evolution of existing codebases,
  or a feature-oriented tool such as Spec Kit for greenfield builds.
- **Four required answers in every specification:**
  1. **How done is judged:** runnable acceptance scenarios or a final verification command.
  2. **What is not being done:** explicit non-goals to prevent scope creep.
  3. **What is delivered:** a pull request plus pending decisions for anything waiting.
  4. **Pre-authorised outward actions:** which branch may be pushed
     and whether a draft PR may be opened or updated.
- **Four quality rules:**
  every goal has a scenario verifiable without reading source code;
  at least one scenario tests a failure or edge case;
  goals state observable behaviour ("duplicate email returns 409"), not implementation ("add unique index");
  and every scenario is executed.
- **Two recorded gates:**
  1. **What will be built (`spec:approved`):** draft PR carries the spec
     (plus a design when multiple approaches exist or structure/interfaces/dependencies change).
     A writer approves by adding `spec:approved`; no task list or implementation starts before then.
     A workflow fingerprints spec/design files on approval and strips `spec:approved` if they change;
     `spec:pending` marks awaiting approval.
  2. **What was built (archive gate):** mark PR ready once the last task is verified
     with the spec record still open; after review, archive the record on the branch before merge.
     A CI check blocks merge on ready PRs with unarchived changes.
     Automation never approves or archives itself (avoiding elevated write tokens and fork failures).
- **Done checklist** (recorded in `.agents/knowledge/spec-workflow.md`):
  - all spec scenarios ran and passed, quoted in the PR;
  - `just check` passes locally;
  - no `checkpoint:` commits remain;
  - affected harness docs updated in the same PR;
  - pre-authorised outward actions executed, others listed as pending decisions;
  - unverified areas stated with reasons.
- **Session handoff:** multi-session work leaves a git-ignored note in `.agents/handoff/`
  covering task, verified progress, active work, next step, and open decisions.
  Durable facts belong in specs or knowledge files.
