# Git Workflow

Read when about to create a branch, commit, squash, or push,
and when a git command is refused.

Model: GitHub Flow. One line of development (`main`)
and short-lived issue branches. No git tags, no release branches, and no release workflow
(only `plugin.json` declares the plugin manifest version, propagated by `just gen`).

## Branches

| Branch | Meaning | Rule |
|---|---|---|
| `main` | every commit passed the required checks | no direct push; changes arrive by pull request, squash only |
| `<n>-<slug>` | one issue, as `gh issue develop -c <n>` names it | cut from `main`; one agent, one branch; deleted after the merge |

One agent writes to this repository at a time.
Never push to a branch another agent or person owns.

## Checkpoints are commits

- Commit after every verified task. Never use `git stash` as a checkpoint,
  and never rely on a session-only undo.
- A finished task is one commit, written to the convention below,
  made after `just check-fast` passes.
- Draft commits made inside a task are squashed into that task's commit
  when the task ends, non-interactively:
  `git reset --soft <task-start>`, then one commit.
  Squash per task, not per pull request.
- A task that turns out to hold two independent changes is split into two tasks.
  Do not carve commits out of a mixed diff by hunk.
- "No draft commit on the branch" is part of every task's completion.

## Pushing

- Draft commits never leave the machine.
  Push only after the task's commit exists, `just check` passes,
  and `just publish-check --commits <base>..HEAD` passes,
  where `<base>` is `@{u}` once the branch has an upstream
  and `origin/main` for its first push: the gate reads what this push adds.
  A finding in a commit that is already pushed cannot be fixed by rewriting it;
  tell the maintainer.
- Push one explicit ref: `git push origin HEAD`.
- Only unpushed history is rewritten.
  A pushed commit that is wrong is corrected by a new commit
  or by `git revert`.
- Never force-push, in any form.

## Commit messages

Conventional Commits: `<type>(<scope>)?: <subject>`.

- Subject: lowercase, imperative, no trailing period,
  at most 50 characters.
- Body, when present: a blank line after the subject,
  lines of at most 72 characters.
- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`,
  `perf`, `style`, `revert`.
- Scopes: an entry's name, or an area: `entry`, `site`, `harness`, `ci`.
- For a check script, `feat` or `fix` is a change that alters what it reports;
  a reworded message or comment is `docs` or `refactor`.
- No AI or tool attribution, in a trailer or anywhere else.

The pull request title follows the same form,
because it becomes the commit on `main`.
Write it within 50 characters like any subject;
`checks / pr` enforces the form and refuses a title over 72,
an outer bound for a title that cannot be shortened, not a target.

## Merge method

Squash only, by the maintainer.
Task-level commits exist on the branch for review;
`main` receives one commit per pull request,
whose message is the pull request's title and body.

## What the deny list refuses

`.claude/settings.json` refuses the commands below.
In a client without such a list, the same rules hold by this file.
A refusal is a decision (`.agents/knowledge/agent-authority.md`):
never reach the same effect with an equivalent command or a script.

| Refused | Do this instead |
|---|---|
| a force push (`--force`, `-f`) | add a new commit, or `git revert` the pushed one |
| a bulk push (`--all`, `--mirror`, `--tags`) | `git push origin HEAD` |
| `git reset --hard` | `git reset --soft <commit>` to squash; `git restore <path>` to drop the edits of one file you wrote |
| a forced `git clean` | delete the named files you created, one by one |
| `git branch -D` | `git branch -d`, which refuses an unmerged branch; an unmerged branch is the maintainer's to remove |
| `rm -rf` of the repository root or the home directory | remove the specific path you created |

Deleting work a person wrote is never a cleanup step:
it is a pending decision.
