# Client Scope, Compatibility, and Adapter Generation

Read alongside [../SKILL.md](../SKILL.md) when deciding which coding-agent clients
the plugin supports and how to ship for them without drifting manifests or workspace pollution.
For release-archive threat modeling and review checks, also see [threat-model-and-review.md](threat-model-and-review.md).

## Choosing portable-only, single-client, subset, or multi-client scope

Settle the target client scope before building adapters or generators:

- **Portable-floor-only (zero generated adapters):**
  ship only portable root files (`plugin.json`, `skills/`, and optional portable `mcp.json`, `hooks.json`, or `assets/icon.*`)
  with zero generated client adapters (`.claude-plugin/`, `com.*`, `gen`)
  and optionally omit local proprietary client CLIs from the development container.
  Record this omission explicitly as a deferred premise to revisit if an unadapted target client fails to load the root package,
  and report local `clients-validate` explicitly as deferred/unverified while relying on strict schema and zip-level archive validation.
- **Multi-client (portable floor + adapters):**
  keep `plugin.json`, `skills/`, and `mcp.json` portable under Agent Plugins,
  generate client adapters where loaders diverge,
  and restrict client-specific files to `com.<vendor>.<client>/`.
- **Chosen subset of clients:**
  register only the chosen clients in the explicit client registry,
  omit generators and reverse-domain directories for unchosen clients,
  and still keep `plugin.json` and `skills/` portable so expanding later stays cheap.
- **Single-client specialized:**
  when the plugin targets one specific client natively (for example only Claude Code,
  only Codex, or only Antigravity), skip cross-client adapter generators (`gen`)
  and `com.<vendor>.<client>/` shims where that client loads the root layout directly,
  keeping only the checks and client validator for that client.

## Three-tier adaptation rule

Never maintain separate hand-written plugin copies per client.
Choose the lowest-complexity tier that works for each component:

1. **Portable specification native.**
   Use standard paths defined by Agent Plugins (`plugin.json`, `skills/`, `mcp.json`,
   and `hooks.json` / `assets/icon.*` when targeting v1.1.0).
   Clients that conform natively read them directly with zero adapter files.
2. **Mechanically generated adapter.**
   When a client expects a different manifest location, field name,
   or transport label that maps deterministically from portable sources,
   generate it with one idempotent task-runner command (such as `just gen`)
   and fail checks whenever the tree drifts (`gen --check`).
   Examples include generating `.claude-plugin/plugin.json` as a pointer manifest,
   generating `.agents/plugins/marketplace.json` for local Codex testing,
   translating `mcp.json` into `com.anthropic.claude-code/mcp.json`
   (rewriting `streamable-http` to `http` and `${PLUGIN_ROOT}` to `${CLAUDE_PLUGIN_ROOT}`,
   referenced from `.claude-plugin/plugin.json` via `"mcpServers": "./com.anthropic.claude-code/mcp.json"`
   instead of generating a root `.mcp.json` that would collide with workspace MCP loading during local plugin development),
   or generating transitional root adapters such as `mcp_config.json`.
   If a client cannot express a declared feature (for example `cwd`, `sse`, or `${PLUGIN_DATA}`),
   the generator **fails loudly** naming the server, feature, and client—never drop capabilities silently.
3. **Hand-written reverse-domain extension (`com.<vendor>.<client>/`).**
   Create a reverse-domain directory only when a client ships a component
   outside the portable floor (for example client-specific subagents under `com.anthropic.claude-code/agents/`).
   If a client's plugin loader cannot package a given component cleanly,
   omit that component for that client and record the limitation
   instead of faking support via workspace config files
   (for example, a single-client native plugin may use that client's root directories such as root `agents/`,
   whereas a multi-client root-as-plugin repository omits components loaded only from unnamespaced root paths so other clients' default scans are not polluted).

## Explicit client registry

Declare supported clients explicitly in code (for example a `SUPPORTED_CLIENTS`
table in `scripts/lib/clients.ts`) rather than inferring support from directories on disk.
Each registry entry states:

- the client identifier and reverse-domain namespace (if any);
- which components the client loads from portable paths vs. generated adapters vs. hand-written files;
- whether the client supports optional catalogs such as packaged agents.

Expose a footprint inspection command (such as `client-footprint <id>`)
so contributors can see every file owned by a single client,
and reject `agents/` or extension directories under unsupported client namespaces.

## Illustrative client loading matrix

Each project records its own verified loading facts, client versions,
and verification dates in its `client-matrix` knowledge file,
and embeds the normative Agent Plugins / Agent Skills specification URLs
alongside each targeted client's official plugin documentation URL
(stating what each source is authoritative for) so agents working inside the built harness consult live specs rather than relying on memory.
The table below illustrates the typical differences across Claude Code, Codex, and Antigravity
that motivate the three-tier adaptation pattern:

| Surface | Portable baseline | Typical client differences to track |
| --- | --- | --- |
| Manifest | Root `plugin.json` | Some clients read root `plugin.json` natively; others require a generated pointer manifest (`.claude-plugin/plugin.json`) or read vendor blocks inside `extensions.com.*`. |
| Skills | Root `skills/<name>/SKILL.md` | All major clients scan `skills/`, though user-only skills differ: some read `disable-model-invocation: true` in frontmatter, while others require a sibling `agents/openai.yaml` policy. |
| MCP servers | Root `mcp.json` | Transport names, placeholder expansion (`${PLUGIN_ROOT}` vs. relative paths), and config filenames (`mcp.json` vs. transitional `mcp_config.json`) can differ until clients converge on the spec. |
| Packaged agents | Outside v1.0.0 portable floor | Only ship agent files to clients whose plugin system supports packaged agents in an isolated namespace; avoid polluting root directories reserved for portable assets. |
| Local & marketplace load | Repository root | Track exact local load commands (`claude --plugin-dir .`, Codex local marketplace add, `agy plugin install .`) and whether dot-directories are skipped on install. |

Track the Agent Plugins v1.1.0 Working Draft (`hooks.json` / `hooks/` and `assets/icon.*`)
explicitly in the matrix: adopt portable paths once target clients implement them,
and keep transitional client hook folders inside `com.<vendor>.<client>/` until then.

## Isolating the plugin root from the project harness

Because the repository root is installed directly by users and plugin CLIs,
prevent the repository's own agent harness from leaking into the distributed plugin:

- **Zero skill name collisions.**
  Never give an internal project skill (for example under `.agents/skills/`) the same `name` as a shipped skill under `skills/`.
- **Hide internal skills from installers.**
  Every `SKILL.md` outside `skills/` carries `metadata.internal: "true"`
  (and is checked by validation) so external skill installers list only shipped skills.
- **Keep project-only wiring out of portable directories.**
  Place project knowledge and internal skills under `.agents/`
  (with `.claude/skills/` symlinks only for internal skills)
  and avoid creating a root `CLAUDE.md` alongside `AGENTS.md`
  when targeted clients already load `AGENTS.md` natively.
- **Verify dot-directory handling.**
  Confirm how each targeted client installer handles internal dot-directories (such as `.agents/` and `.claude/`)
  during local installation and archive packaging (`dist`).

### Release archive boundary (`dist`)

Because the repository root mixes distributable plugin files with internal development harness files,
the archive builder (for example `just dist`) builds `dist/<name>-<version>.zip` from an explicit package boundary rather than archiving the whole repository:

- **Included:** `plugin.json`, `skills/`, optional `mcp.json` and `mcp/`,
  optional v1.1.0 `hooks.json`, `hooks/`, and `assets/`,
  generated client adapters for the chosen clients (such as `.claude-plugin/` and `mcp_config.json`),
  supported `com.<vendor>.<client>/` directories, and user-facing root files (`README.md`, localized mirrors such as `README.zh-CN.md`, `LICENSE`, `CHANGELOG.md`).
- **Excluded:** internal project harness and hosting directories (`.agents/`, `.claude/`, `.codex/`,
  any hosting-platform or CI directory, container specs, optional spec directories such as `openspec/` or `specs/`,
  internal `scripts/`, `AGENTS.md`, task-runner files, linter/hook configs),
  non-runtime test files, and local build outputs (`dist/`).
- **Direct zip-entry inspection & symlink containment:** parse built zip entries directly against both the explicit allowlist and forbidden-prefix list,
  rejecting symbolic links, leading `/`, backslashes `\`, and `..` segments in both source payloads and the zip archive without needing to unpack untrusted paths onto disk (per Agent Plugins §4.1),
  so dereferenced symlinks never smuggle internal `.agents/` or host files into `dist/<name>-<version>.zip`.
- **Packaged `README*` relative-link check:** validate every relative Markdown link and HTML `href`/`src` inside packaged `README*` files against the archive entry set,
  so release archives never ship broken links to excluded internal files (`AGENTS.md`, `openspec/`, `scripts/`).
- **Optional standalone and incremental per-skill archives (`dist/skills/`):**
  for plugins whose users also install individual skills outside plugin-native clients,
  optionally build standalone per-skill zip packages (`dist/skills/<skill>.zip` containing only that skill's own directory, validated with the same zip-entry and symlink containment checks),
  supporting incremental builds against the previous published release tag (for example `--changed-since-prev-tag`) and updating packaged README download links to matching release assets when those links are maintained.

## Plugin release mechanism

Separate routine pull requests from versioned release publishing through human-triggered releases and least-privilege stages
(omit archive publishing stages when distributing solely via git or marketplaces).
Ordinary changes leave `plugin.json#version` untouched.

### Choosing a release trigger pattern

Give one default and clear selection criteria rather than leaving teams to mix triggers inconsistently:

- **Default (recommended when merging to the protected default branch is the human release decision): version-bump auto-release on the default branch.**
  Trigger the release workflow on pushes to the protected default branch that modify `plugin.json`
  (plus a manual dispatch fallback from the default branch).
  Run a deterministic release-plan check (for example `release_plan`) supporting two explicit modes:
  - **Push mode (for example `--before <sha>`):** compare `plugin.json#version` at `HEAD` against the prior commit (skipping that comparison on initial commits or when `plugin.json` is newly added), and exit cleanly (`should_release=false`) when `version` is unchanged—such as metadata-only `plugin.json` edits;
  - **Manual dispatch mode (for example `--dispatch`):** skip the `--before` check and compare `HEAD`'s `plugin.json#version` directly against existing `v<semver>` tags, emitting `should_release=false` only when `v<version>` already exists so maintainers can retry failed publishes or release after fix commits without touching `plugin.json`.
  In both modes, require `HEAD`'s `plugin.json#version` to be strictly greater under **SemVer 2.0.0 precedence** (numerical major/minor/patch and pre-release precedence such as `1.2.0-rc.1 < 1.2.0`, never lexicographical string sorting) than every existing `v<semver>` tag and the prior commit's version—failing loudly on downgrades or out-of-order versions, detecting pre-release suffixes automatically, and emitting release metadata (such as target `tag` `v<version>`, `prerelease` flag, and target `sha`).
  Serialize release runs with **non-cancelling** concurrency (for example `cancel-in-progress: false` in GitHub Actions or `resource_group` in GitLab CI) so back-to-back merges queue rather than dropping an earlier release, and re-verify SemVer tag order right before creating the tag and publishing.
  Because only an authorised human maintainer can merge a version bump into the protected default branch,
  release authority stays human-only without manual tag drift.
- **Alternative (when the team separates merge timing from release timing): explicit `v<version>` tag push.**
  A human bumps `plugin.json#version` (strictly greater under SemVer 2.0.0 precedence than the default branch and existing tags),
  updates release notes (for example `CHANGELOG.md`), merges to the default branch,
  and pushes a `v<version>` tag when ready to publish.

### Pre-publish gates, checksums, and two-stage pipeline

- **Pre-publish verification gates:** verify before building release artifacts that:
  1) under version-bump auto-release, the release-plan check confirms the version is untagged and strictly greater under SemVer 2.0.0 precedence than prior commits/tags on the default branch (or cleanly exits to skip packaging and publishing when `should_release=false`);
     under explicit tag push, the tagged commit is an ancestor of the default branch (for example `git merge-base --is-ancestor HEAD origin/main`), `v<version>` equals `plugin.json#version` exactly, and the version satisfies SemVer 2.0.0 precedence against prior tags;
  2) the full verification suite (lint, types, tests, plugin/spec checks, harness self-check, and git-history secret scan) passes cleanly.
- **Checksums, pre-release flags, and release notes:** emit SHA-256 checksums (`<name>-<version>.zip.sha256` and, when shipping per-skill archives, `skills-sha256sums.txt`),
  mark SemVer pre-release versions (`X.Y.Z-<prerelease>`) as pre-releases automatically,
  and generate release notes either from the hosting platform's release-notes config or by extracting the matching `## [<version>]` section from `CHANGELOG.md`.
- **Two-stage least-privilege release pipeline:** split automated release workflows into two **non-cancelling** serialized stages so write tokens never run untrusted build code:
  1) `verify-and-build` (read-only repository permissions): runs the release-plan check (or ancestry/tag parity) and—only when `should_release` is true, skipping archive build and publish cleanly when `should_release=false`—runs all verification gates, builds and validates archives plus SHA-256 checksums, and uploads the verified release bundle artifact;
  2) `publish` (release-write permissions only after `verify-and-build` succeeds **and** `should_release` is true): re-verifies SemVer 2.0.0 tag order, downloads the verified bundle, and creates the tag (for auto-release) and release without running repository build scripts.
  Pin all external CI steps/actions and downloaded release tools by immutable revision (commit SHA) or SHA-256 checksum.

## The compatibility watch register

Every workaround (generated adapter, omitted component, or client-specific flag)
must be tracked in the `compatibility-watch` knowledge file so temporary hacks do not ossify.
Each row records six fields:

1. **ID**: stable short key (for example `W1`).
2. **Target & version**: client or spec version where the limitation was observed.
3. **Limitation & workaround**: what fails and what adapter or omission compensates for it.
4. **Re-check command**: deterministic command or test to check whether the upstream limitation persists.
5. **Resolved when**: concrete condition proving the workaround is no longer needed.
6. **Retirement action**: exact edits to remove the adapter, regenerate manifests, and delete the watch row.

Pair this register with a version-reporting command (such as `versions`) that prints installed runtime, spec CLI,
and client CLI versions so periodic reclamation updates facts systematically.

## Local real-client and archive validation

CI environments rarely include proprietary client CLIs or user logins,
so separate automated CI checks from local real-client validation (`clients-validate`):

- Run each supported client's built-in validator against the working tree;
- Exercise local install/list/uninstall round-trips where safe (for example client-provided local marketplace or directory install/remove commands);
- Build the release archive (`dist`) and re-run client validators against the unpacked archive
  to catch files accidentally excluded or included by packaging rules.

Document non-strict vs. strict CLI flags clearly
(for instance when a repository's development files trigger a strict warning
that does not affect the built archive), and never report `clients-validate` as passing from CI alone.
