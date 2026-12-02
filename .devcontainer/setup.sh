#!/usr/bin/env bash
# Runs once after the dev container is created.
set -euo pipefail

# Node dependencies of the checks, exactly as the lockfile records them.
pnpm install --frozen-lockfile --ignore-scripts

# The commit hook and the environments of its hooks.
pre-commit install --install-hooks
