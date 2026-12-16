# Environment

Read when a tool is missing or behaves differently than expected,
when about to touch a file listed under "Control-plane files",
and when asking what an agent can reach from here.

## The boundary

Work in the dev container defined in `.devcontainer/`.
People and agents use the same definition.
The container and the scope of the `gh` login decide what an agent *can* do;
`.agents/knowledge/agent-authority.md` decides what it *may* do,
and that is the narrower of the two.

- No host credential is mounted into the container.
- The container has no host privilege.
- The network is open: nothing here limits where a command can connect.
  The protection is that the maintainer inspects the work after every task.
- Each client keeps its own default sandbox and writes its session logs
  where it normally does; session logs never enter the repository.

As of 2026-12-01 this container definition has not been built once.
It pins Node (`"26"`) and tracks the `:1` feature defaults for `pre-commit`, `rust-just`, and `betterleaks`
(note `betterleaks` is pinned to `1.10.1` in `.github/actions/setup-tools/action.yml` matching the container,
with automatic config loading disabled by default),
so a container build can hold newer patch releases than CI for the other feature tools.
Rebuilding the container is done by a person.
Report a tool that is missing after a rebuild; do not install it by hand.

## Tools and their reach

| Tool | Used for | Reach |
|---|---|---|
| `node` | runs the checks under `scripts/` directly from TypeScript | local files |
| `pnpm` | installs the development dependencies from the lockfile | the npm registry |
| `just` | every documented command is a recipe in the `justfile` | whatever the recipe runs |
| `pre-commit` | runs the hooks at commit time (`.pre-commit-config.yaml`) | staged files; downloads its hooks once |
| `betterleaks` | secret scan of files and commits (default rules) | local files and git history |
| `gh` | issues, pull requests, comments, readback of settings | everything the logged-in person may write on GitHub |
| client CLIs (Claude Code, Codex, Antigravity) | run an agent in this checkout | their own login and network access |

Python is present only because `pre-commit` and `just` are installed with it.
Management code is TypeScript on Node; write no Python here.

The `justfile` exports `CI`, `PAGER`, `GIT_PAGER`, and `GIT_TERMINAL_PROMPT`,
so a recipe never waits on a pager or a prompt.
A command run outside `just` gets no such default:
pass its non-interactive flags yourself.

## Credentials

- `gh` uses the person's own login.
  That token can write to the repository,
  so every outward action follows `.agents/knowledge/agent-authority.md`.
- There is no deploy credential, and no secret or variable is required
  by a workflow.
- Never store a credential in the repository,
  and never print one into a log, an issue, or a pull request.

## Control-plane files

These files decide what is checked and what is permitted.
Nothing technical stops an edit; the rule holds by convention.

**Hard read-only.**
Edit one only when that edit is the task the maintainer gave,
in a pull request of its own, never as a side effect of another task.
Adding, renaming, or removing a recipe or a CI job is such a task,
and it includes the workflow edit (`.agents/knowledge/checks.md`):

- `.claude/settings.json`
- `.pre-commit-config.yaml`
- `.github/workflows/`
- `.devcontainer/`
- `.agents/environment.json`

**Soft read-only.**
Edit one when the task needs it, and say so in the pull request body;
never to make a failing change pass:

- `biome.json`
- `tsconfig.json`
- `justfile`
- `scripts/check_*.ts`

A change that makes a check, hook, workflow, or permission weaker
is never part of another change:
propose it in its own pull request and leave the decision to the maintainer.

## Deliberately absent

- No `CLAUDE.md`: Claude Code reads `AGENTS.md` when there is none.
- No `.codex/` directory: Codex runs with its defaults.
- No MCP server.
- No deploy credential, no release workflow, and no git release tags or release branches:
  only `plugin.json` carries a plugin manifest version (`0.1.0`),
  which `just gen` propagates to client manifests.
- No restricted instance or network allowlist.
- No hook that runs on an agent's turn, and no check at session start:
  no agent here runs unattended.
- No specification tool: rules are `README.md` plus the checks.
