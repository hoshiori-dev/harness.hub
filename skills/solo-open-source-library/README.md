---
tags:
  - open-source
  - library
  - solo-maintainer
  - public-api
  - outside-contributions
  - long-lived
  - github
---

# Solo Open-Source Library

A medium-weight harness for a public open-source library maintained by one person
who accepts pull requests from outside contributors.

## When this fits

Choose this design when other projects depend on your public API,
strangers' agents submit issues and pull requests to a public GitHub or GitLab repository,
and every bit of process has to pay for itself out of one maintainer's spare time.

## What it guards

The harness spends ceremony only where regressions are expensive:

- **Contributor independence:** a contributor's agent can set up the project,
  verify changes locally, and know what CI checks without asking the maintainer.
- **Prompt-injection and trust boundaries:** public issues, comments, and fork code
  are treated as untrusted input and run without maintainer credentials.
- **Public API and release safety:** changes to exported surfaces require a committed API snapshot,
  a short proposal, semantic versioning, and a changelog entry;
  release credentials live only in protected CI publishing steps.
- **Low ceremony elsewhere:** internal refactoring, tests, and documentation
  skip heavy spec workflows so small fixes stay fast to merge.

## Full design

Read [SKILL.md](SKILL.md) for the complete reference design and open questions
to settle before adapting it to your package ecosystem.
