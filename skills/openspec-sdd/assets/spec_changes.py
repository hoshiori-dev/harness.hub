#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# ///
"""OpenSpec SDD helper for validation, guarded archiving, and Tier 2 labels.

Adapt this reference script to `scripts/spec_changes.py` in the target project
(or port its behaviour to the project's management-script language).

Commands:
  status    inspect related OpenSpec changes, capabilities, and task counts
  check     run strict validation and evaluate the archive gate (combined/split)
  archive   refuse open tasks or dirty trees, archive safely, validate, commit
  snapshot  collect GitHub PR OpenSpec state via REST API without PR checkout
  labels    compute Tier 2 spec:* label transitions and approval record updates
  approval  inspect Tier 2 approval state locally without mutating remote state
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path

PENDING = "spec:pending"
APPROVED = "spec:approved"
ARCHIVED = "spec:archived"
SKIPPED = "spec:skipped"
STATE_LABELS = (PENDING, APPROVED, ARCHIVED, SKIPPED)
WRITE_PERMISSIONS = ("admin", "maintain", "write")

RECORD_MARKER = "<!-- spec-approval-record -->"
DEFAULT_RECORD_AUTHOR = "github-actions[bot]"
SNAPSHOT_SCHEMA = "spec-snapshot/2"
OUTPUT_LIMIT = 10_000

FENCE_RE = re.compile(r"^[ ]{0,3}(`{3,}|~{3,})")
DONE_TASK_RE = re.compile(r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]*\[[ \t]*[xX][ \t]*\]")
OPEN_TASK_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]*\[(?![ \t]*[xX][ \t]*\])[^\]]*\][ \t]*(.*)$"
)
SKIP_SPECS_RE = re.compile(r"^[ \t]*skip_specs[ \t]*:[ \t]*true[ \t]*$", re.MULTILINE)
ARCHIVE_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}-")
SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
SAFE_REPO_RE = re.compile(r"^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$")
COMMIT_RE = re.compile(r"^[0-9a-f]{40}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
LOGIN_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._-]|\[bot\]){0,254}$")
EVENT_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")
BASE_REF_RE = re.compile(r"^[^\x00-\x1f\x7f]{1,256}$")
FENCED_JSON_RE = re.compile(r"```json\r?\n(.*?)\r?\n```", re.DOTALL)

REGULAR_MODES = ("100644", "100755")
TEXT_DOCS = ("tasks.md", ".openspec.yaml")
MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_CALLS = 3000, 1_000_000, 8_000_000, 250


class Usage(Exception):
    """Bad CLI arguments or missing local ref (exit 2)."""


class Failure(Exception):
    """Operational error, security guardrail, or validation failure."""


def run_git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True
    )
    if result.returncode != 0:
        raise Failure(
            f"`git {' '.join(args)}` exited {result.returncode}: {result.stderr.strip()}"
        )
    return result.stdout


def clean_rel_dir(value: str, flag: str) -> str:
    cleaned = value.strip().strip("/")
    if not cleaned or ".." in Path(cleaned).parts or cleaned.startswith("-"):
        raise Usage(f"{flag} {value!r} must be a safe relative directory path.")
    return cleaned


def is_bot_actor(login: str) -> bool:
    return login.endswith("[bot]")


def check_fs_ancestors(root: Path, rel_dir: str) -> None:
    """Reject symlinks along every path segment from root to rel_dir."""
    cur = root
    for part in Path(rel_dir).parts:
        cur = cur / part
        if cur.is_symlink():
            raise Failure(f"{cur}: symbolic links are forbidden in OpenSpec paths.")


def check_fs_tree(root: Path, rel_dir: str) -> None:
    """Reject symlinks along rel_dir ancestors and anywhere beneath rel_dir."""
    check_fs_ancestors(root, rel_dir)
    base = root / rel_dir
    if base.is_dir():
        for sub in base.rglob("*"):
            if sub.is_symlink():
                raise Failure(f"{sub}: symbolic links are forbidden in OpenSpec paths.")


def check_working_tree(root: Path, changes_dir: str, specs_dir: str) -> None:
    """Gitlinks look like ordinary directories, even with a clean working tree."""
    roots = list(dict.fromkeys(Path(d).parts[0] for d in (changes_dir, specs_dir)))
    entries = run_git(root, "--literal-pathspecs", "ls-files", "--stage", "-z", "--", *roots)
    for entry in entries.split("\0"):
        if entry.startswith("160000 "):
            path = entry.partition("\t")[2]
            raise Failure(f"{path!r}: submodules are forbidden in OpenSpec paths.")
    for rel in roots:
        check_fs_tree(root, rel)


# --- sources -------------------------------------------------------------


class GitSource:
    """Base and head read strictly from git plumbing; working tree is untouched."""

    request = None

    def __init__(
        self,
        root: Path,
        base: str,
        head: str,
        changes_dir: str,
        specs_dir: str,
        base_ref: str | None = None,
    ) -> None:
        self.root = root
        self.changes_dir = changes_dir
        self.specs_dir = specs_dir
        self.base_ref = base_ref
        self.base_sha = self._resolve(base, "--base")
        self.head_sha = self._resolve(head, "--head")
        self.merge_base_sha = run_git(
            self.root, "merge-base", self.base_sha, self.head_sha
        ).strip()

    def _resolve(self, ref: str, flag: str) -> str:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(self.root),
                "rev-parse",
                "--verify",
                "--quiet",
                "--end-of-options",
                f"{ref}^{{commit}}",
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise Usage(
                f"{flag} {ref!r} is not a reachable commit in {self.root}; fetch it first."
            )
        return result.stdout.strip()

    def _assert_safe_ancestors(self, sha: str, rel_path: str) -> None:
        parts = [p for p in rel_path.split("/") if p]
        for idx in range(1, len(parts) + 1):
            prefix = "/".join(parts[:idx])
            out = run_git(self.root, "ls-tree", "-z", sha, "--", prefix)
            records = [r for r in out.split("\0") if r]
            if not records:
                return
            meta, name = records[0].split("\t", 1)
            mode, kind, _ = meta.split()
            if kind != "tree":
                raise Failure(
                    f"{name}: non-directory entry (mode={mode}, type={kind}) is forbidden in OpenSpec paths."
                )

    def _ls(
        self, sha: str, path: str, recursive: bool = False
    ) -> list[tuple[str, str, str, str]]:
        out = run_git(
            self.root,
            "ls-tree",
            "-z",
            *(["-r"] if recursive else []),
            sha,
            "--",
            f"{path}/",
        )
        rows: list[tuple[str, str, str, str]] = []
        for record in filter(None, out.split("\0")):
            meta, name = record.split("\t", 1)
            mode, kind, obj = meta.split()
            rows.append((mode, kind, obj, name))
        return rows

    def check_head_tree(self) -> None:
        """Inspect the requested commit even when the checkout holds the base."""
        for top in dict.fromkeys(Path(d).parts[0] for d in (self.changes_dir, self.specs_dir)):
            self._assert_safe_ancestors(self.head_sha, top)
            for mode, kind, _, path in self._ls(self.head_sha, top, recursive=True):
                if kind != "blob" or mode not in REGULAR_MODES:
                    raise Failure(f"{path}: unsafe OpenSpec entry (mode={mode}, type={kind}).")

    def changed_paths(self) -> list[str]:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(self.root),
                "diff",
                "-z",
                "--name-only",
                "--no-renames",
                f"{self.base_sha}...{self.head_sha}",
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise Failure(
                f"`git diff base...head` failed: {result.stderr.strip()}. "
                "Ensure full history is fetched (fetch-depth: 0)."
            )
        return [p for p in result.stdout.split("\0") if p]

    def dir_shas(self, side: str) -> dict[str, str]:
        sha = self.base_sha if side == "base" else self.head_sha
        self._assert_safe_ancestors(sha, self.changes_dir)
        found: dict[str, str] = {}
        archive = f"{self.changes_dir}/archive"
        for mode, kind, obj, name in self._ls(sha, self.changes_dir):
            if kind != "tree":
                if mode == "120000" or kind == "commit":
                    raise Failure(
                        f"{name}: symbolic link or submodule inside {self.changes_dir} is rejected."
                    )
                continue
            found[name] = obj
        if archive in found:
            for mode, kind, obj, name in self._ls(sha, archive):
                if kind != "tree":
                    if mode == "120000" or kind == "commit":
                        raise Failure(
                            f"{name}: symbolic link or submodule inside {archive} is rejected."
                        )
                    continue
                found[name] = obj
        return found

    def blobs(self, side: str, path: str) -> dict[str, str]:
        sha = self.base_sha if side == "base" else self.head_sha
        out: dict[str, str] = {}
        for mode, kind, obj, name in self._ls(sha, path, recursive=True):
            if kind != "blob" or mode not in REGULAR_MODES:
                raise Failure(
                    f"{name}: non-regular entry (mode={mode}, type={kind}) is forbidden inside OpenSpec records."
                )
            out[name] = obj
        return out

    def spec_blob(self, side: str, cap_path: str) -> str:
        sha = self.base_sha if side == "base" else self.head_sha
        cap_dir = f"{self.specs_dir}/{cap_path}".rstrip("/")
        self._assert_safe_ancestors(sha, cap_dir)
        spec_path = f"{cap_dir}/spec.md"
        out = run_git(self.root, "ls-tree", "-z", sha, "--", spec_path)
        records = [r for r in out.split("\0") if r]
        if not records:
            return "ABSENT"
        meta, name = records[0].split("\t", 1)
        mode, kind, obj = meta.split()
        if kind != "blob" or mode not in REGULAR_MODES:
            raise Failure(
                f"{name}: non-regular entry (mode={mode}, type={kind}) is forbidden in {self.specs_dir}."
            )
        return obj

    def text(self, path: str) -> str | None:
        parent = path.rsplit("/", 1)[0]
        obj = self.blobs("head", parent).get(path)
        if obj is None:
            return None
        raw = subprocess.run(
            ["git", "-C", str(self.root), "cat-file", "blob", obj], capture_output=True
        ).stdout
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise Failure(f"{path} is not valid UTF-8 text ({exc}).") from exc


class SnapshotSource:
    """Base and head loaded from a REST snapshot JSON; PR code is never executed."""

    REQUIRED_KEYS = {
        ("changed_paths",): list,
        ("base", "sha"): str,
        ("base", "ref"): str,
        ("base", "merge_base"): str,
        ("base", "dir_shas"): dict,
        ("head", "sha"): str,
        ("head", "dir_shas"): dict,
        ("head", "blobs"): dict,
        ("head", "files"): dict,
        ("head", "spec_blobs"): dict,
        ("request", "labels"): list,
        ("request", "records"): list,
        ("request", "events"): list,
    }

    def __init__(self, path: Path, changes_dir: str, specs_dir: str) -> None:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise Failure(f"cannot read snapshot {path}: {exc}") from exc
        if not isinstance(doc, dict) or doc.get("schema") != SNAPSHOT_SCHEMA:
            raise Failure(
                f"{path} is not a {SNAPSHOT_SCHEMA} snapshot; rebuild it with `snapshot`."
            )
        if (
            doc.get("changes_dir") != changes_dir
            or doc.get("specs_dir") != specs_dir
        ):
            raise Failure(
                f"{path} directory mismatch (got {doc.get('changes_dir')!r}/{doc.get('specs_dir')!r})."
            )
        for keys, kind in self.REQUIRED_KEYS.items():
            val = doc
            for k in keys:
                val = val.get(k) if isinstance(val, dict) else None
            if not isinstance(val, kind):
                raise Failure(
                    f"{path}: `{'.'.join(keys)}` missing or wrong type; rebuild snapshot."
                )
        if doc.get("unsafe_entries"):
            raise Failure(
                f"unsafe non-regular entries in OpenSpec tree: {', '.join(doc['unsafe_entries'])}"
            )
        for idx, rec in enumerate(doc["request"]["records"]):
            if not isinstance(rec, dict) or valid_record(rec) is None:
                raise Failure(f"{path}: invalid record entry at request.records[{idx}].")
        for idx, ev in enumerate(doc["request"]["events"]):
            if (
                not isinstance(ev, dict)
                or ev.get("event") not in ("labeled", "unlabeled")
                or ev.get("label") not in (APPROVED, PENDING)
                or not isinstance(ev.get("actor"), str)
            ):
                raise Failure(f"{path}: invalid event entry at request.events[{idx}].")
        self.doc = doc
        self.base_sha = doc["base"]["sha"]
        self.base_ref = doc["base"]["ref"]
        self.merge_base_sha = doc["base"]["merge_base"]
        if not BASE_REF_RE.match(self.base_ref) or not COMMIT_RE.match(
            self.merge_base_sha
        ):
            raise Failure(
                f"{path}: invalid `base.ref` or `base.merge_base`; rebuild snapshot."
            )
        self.head_sha = doc["head"]["sha"]
        self.request = doc["request"]

    def changed_paths(self) -> list[str]:
        return list(self.doc["changed_paths"])

    def dir_shas(self, side: str) -> dict[str, str]:
        return dict(self.doc[side]["dir_shas"])

    def blobs(self, side: str, path: str) -> dict[str, str]:
        return {
            p: s
            for p, s in self.doc[side]["blobs"].items()
            if p.startswith(f"{path}/")
        }

    def spec_blob(self, side: str, cap_path: str) -> str:
        if side != "head":
            raise Failure("SnapshotSource only captures head spec_blobs.")
        return self.doc["head"]["spec_blobs"].get(cap_path, "ABSENT")

    def text(self, path: str) -> str | None:
        return self.doc["head"]["files"].get(path)


# --- change analysis & checkbox parsing ----------------------------------


def change_names(paths: list[str], changes_dir: str) -> list[str]:
    names: set[str] = set()
    prefix = f"{changes_dir}/"
    for path in paths:
        if not path.startswith(prefix):
            continue
        parts = path[len(prefix) :].split("/")
        if parts[0] == "archive" and len(parts) >= 3:
            names.add(ARCHIVE_DATE_RE.sub("", parts[1]))
        elif parts[0] != "archive" and len(parts) >= 2:
            names.add(parts[0])
    return sorted(names)


def locate(
    dirs: dict[str, str], changes_dir: str, name: str
) -> tuple[str, str | None, str | None]:
    active_path = f"{changes_dir}/{name}"
    if active_path in dirs:
        return "active", active_path, dirs[active_path]
    prefix = f"{changes_dir}/archive/"
    archived = [
        d
        for d in dirs
        if d.startswith(prefix) and ARCHIVE_DATE_RE.sub("", d[len(prefix) :]) == name
    ]
    if archived:
        chosen = max(archived)
        return "archived", chosen, dirs[chosen]
    return "removed", None, None


def task_counts(text: str | None) -> dict:
    """Count OpenSpec checkboxes outside fenced code blocks."""
    if text is None:
        return {"present": False, "done": 0, "open": 0, "open_tasks": []}
    done = 0
    open_tasks: list[str] = []
    fence: str | None = None
    for line in text.splitlines():
        stripped = line.lstrip(" ")
        indent = len(line) - len(stripped)
        marker_match = FENCE_RE.match(line)
        if marker_match:
            marker = marker_match.group(1)
            if fence is None and indent <= 3:
                fence = marker
                continue
            if fence is not None and marker[0] == fence[0] and len(marker) >= len(fence):
                fence = None
                continue
        if fence is not None:
            continue
        if DONE_TASK_RE.match(line):
            done += 1
        else:
            open_match = OPEN_TASK_RE.match(line)
            if open_match:
                open_tasks.append(open_match.group(1).strip() or "(untitled task)")
    return {"present": True, "done": done, "open": len(open_tasks), "open_tasks": open_tasks}


def extract_capabilities(blobs: dict[str, str], change_path: str) -> list[str]:
    prefix = f"{change_path}/specs/"
    caps: list[str] = []
    for full in sorted(blobs):
        if full.startswith(prefix) and full.endswith("/spec.md"):
            cap = full[len(prefix) : -len("/spec.md")].strip("/")
            if cap:
                caps.append(cap)
    return caps


def related_changes(source, changes_dir: str) -> list[dict]:
    head_dirs, base_dirs = source.dir_shas("head"), source.dir_shas("base")
    changes: list[dict] = []
    for name in change_names(source.changed_paths(), changes_dir):
        if not SAFE_NAME_RE.match(name):
            raise Failure(f"{changes_dir}/{name!r} is not a safe change name.")
        h_state, h_path, h_sha = locate(head_dirs, changes_dir, name)
        b_state, b_path, b_sha = locate(base_dirs, changes_dir, name)
        own = (h_state, h_path, h_sha) != (b_state, b_path, b_sha)
        blobs = source.blobs("head", h_path) if h_path else {}
        marker = source.text(f"{h_path}/.openspec.yaml") if h_path else None
        tasks_text = source.text(f"{h_path}/tasks.md") if h_path else None
        changes.append(
            {
                "name": name,
                "state": h_state,
                "at_base": b_state,
                "own": own,
                "path": h_path,
                "skip_specs": bool(marker and SKIP_SPECS_RE.search(marker)),
                "capabilities": extract_capabilities(blobs, h_path) if h_path else [],
                "documents": sorted(blobs),
                "tasks": task_counts(tasks_text),
            }
        )
    return changes


# --- three-tier hashing & approval record --------------------------------


def compute_hashes(
    source, changes: list[dict], lock_design: bool
) -> tuple[str, str]:
    """Return (package_hash, change_hash) for own changes.

    change_hash covers blobs inside each own change folder (relative to change
    name so archiving preserves identity), excluding tasks.md and—unless
    lock_design is True—design.md.
    package_hash adds target living spec blobs at head for active changes.
    """
    excluded = {"tasks.md"} if lock_design else {"tasks.md", "design.md"}
    change_lines: list[str] = []
    living_lines: list[str] = []
    seen_caps: set[str] = set()

    for c in sorted(changes, key=lambda x: x["name"]):
        if not c["own"] or not c["path"]:
            continue
        prefix = f"{c['path']}/"
        for full, sha in sorted(source.blobs("head", c["path"]).items()):
            rel = full[len(prefix) :]
            if rel in excluded:
                continue
            change_lines.append(f"{c['name']}/{rel} {sha}")
        if c["state"] == "active":
            for cap in c["capabilities"]:
                if cap not in seen_caps:
                    seen_caps.add(cap)
                    living_lines.append(f"SPEC:{cap} {source.spec_blob('head', cap)}")

    change_lines.sort()
    living_lines.sort()
    change_hash = hashlib.sha256("\n".join(change_lines).encode("utf-8")).hexdigest()
    package_hash = hashlib.sha256(
        "\n".join(change_lines + living_lines).encode("utf-8")
    ).hexdigest()
    return package_hash, change_hash


def valid_record(data: object) -> dict | None:
    if not isinstance(data, dict) or data.get("status") not in (
        "approved",
        "withdrawn",
    ):
        return None
    checks = (
        (COMMIT_RE, "commit"),
        (LOGIN_RE, "by"),
        (HASH_RE, "hash"),
        (HASH_RE, "change_hash"),
    )
    if not all(isinstance(data.get(k), str) and rx.match(data[k]) for rx, k in checks):
        return None
    if not isinstance(data.get("lock_design"), bool):
        return None
    event = data.get("event")
    if event is not None and not (isinstance(event, str) and EVENT_RE.match(event)):
        return None
    base_ref = data.get("base_ref")
    if base_ref is not None and not (
        isinstance(base_ref, str) and BASE_REF_RE.match(base_ref)
    ):
        return None
    merge_base = data.get("merge_base")
    if merge_base is not None and not (
        isinstance(merge_base, str) and COMMIT_RE.match(merge_base)
    ):
        return None
    consumed = data.get("consumed_events")
    if consumed is not None:
        if (
            not isinstance(consumed, list)
            or len(consumed) > 500
            or not all(isinstance(x, str) and EVENT_RE.match(x) for x in consumed)
        ):
            return None
    out = {
        k: data.get(k)
        for k in (
            "status",
            "commit",
            "by",
            "hash",
            "change_hash",
            "lock_design",
            "event",
        )
    }
    if base_ref is not None:
        out["base_ref"] = base_ref
    if merge_base is not None:
        out["merge_base"] = merge_base
    if consumed is not None:
        out["consumed_events"] = list(dict.fromkeys(consumed))
    return out


def parse_record(body: str) -> dict | None:
    if not body.startswith(RECORD_MARKER):
        return None
    match = FENCED_JSON_RE.search(body)
    if not match:
        return None
    try:
        return valid_record(json.loads(match.group(1)))
    except ValueError:
        return None


def record_body(record: dict) -> str:
    fields = {
        k: record[k]
        for k in (
            "status",
            "commit",
            "by",
            "hash",
            "change_hash",
            "lock_design",
            "event",
        )
    }
    for opt in ("base_ref", "merge_base", "consumed_events"):
        if record.get(opt) is not None:
            fields[opt] = record[opt]
    if record["status"] == "approved":
        scope = (
            "proposal, delta specs, design.md, and target living specs"
            if record["lock_design"]
            else "proposal, delta specs, and target living specs (excluding design.md and tasks.md)"
        )
        note = (
            f"Approved by {record['by']} at {record['commit']}. "
            f"`{APPROVED}` stays valid while {scope} match this hash."
        )
    else:
        note = (
            f"Withdrawn: {record.get('note', 'approval no longer holds')}. "
            f"Re-add `{APPROVED}` to approve the current package."
        )
    return f"{RECORD_MARKER}\n{note}\n\n```json\n{json.dumps(fields, sort_keys=True)}\n```\n"


def human_withdrawn_after(
    events: list[dict],
    record_author: str,
    anchor_event_id: str | None,
    anchor_actor: str | None = None,
) -> bool:
    """True if a human withdrew approval after the anchored approval event.

    An unprivileged user later re-adding `spec:approved` cannot shift the anchor
    because the anchor is pinned to the standing record's event ID or, when event
    IDs come from a workflow run_id, to `anchor_actor` (the verified approver).
    """
    if anchor_event_id is None:
        return False
    anchor_idx = -1
    for idx, ev in enumerate(events):
        if (
            ev.get("event") == "labeled"
            and ev.get("label") == APPROVED
            and str(ev.get("id")) == str(anchor_event_id)
        ):
            anchor_idx = idx
    if anchor_idx == -1:
        if not anchor_actor:
            return False
        last_approver_idx = -1
        for idx, ev in enumerate(events):
            if (
                ev.get("event") == "labeled"
                and ev.get("label") == APPROVED
                and ev.get("actor") == anchor_actor
            ):
                last_approver_idx = idx
        if last_approver_idx == -1:
            return False
        tail = events[last_approver_idx + 1 :]
    else:
        tail = events[anchor_idx + 1 :]

    for ev in tail:
        actor = ev.get("actor") or ""
        if actor == record_author or (actor and is_bot_actor(actor)):
            continue
        if (ev.get("event") == "unlabeled" and ev.get("label") == APPROVED) or (
            ev.get("event") == "labeled" and ev.get("label") == PENDING
        ):
            return True
    return False


def decide_labels(
    source,
    changes_dir: str,
    current: list[str],
    records: list[dict],
    events: list[dict],
    new_event: dict | None,
    *,
    lock_design: bool = False,
    include_skipped: bool = False,
    record_author: str = DEFAULT_RECORD_AUTHOR,
) -> dict:
    changes = related_changes(source, changes_dir)
    own_changes = [c for c in changes if c["own"]]
    own_active = [c for c in own_changes if c["state"] == "active"]
    own_archived = [c for c in own_changes if c["state"] == "archived"]

    live_records = [r for r in records if r.get("status") == "approved"]
    seen_list: list[str] = []
    for r in records:
        for ev_id in r.get("consumed_events") or ():
            if ev_id not in seen_list:
                seen_list.append(ev_id)
        if r.get("event") and r["event"] not in seen_list:
            seen_list.append(r["event"])
    seen_event_ids = set(seen_list)
    latest_record = records[-1] if records else None
    pkg_hash: str | None = None
    chg_hash: str | None = None
    record_updates: list[dict] = []

    def withdraw_all_live(note: str) -> None:
        for live in live_records:
            spent = {**live, "status": "withdrawn", "note": note}
            record_updates.append(
                {
                    "id": live.get("id"),
                    "body": record_body(spent),
                    **spent,
                }
            )

    if not own_active and not own_archived:
        state = SKIPPED if include_skipped else None
        reason = "no own OpenSpec change modified by this request"
        withdraw_all_live(reason)
    else:
        pkg_hash, chg_hash = compute_hashes(source, own_changes, lock_design)
        standing = live_records[0] if len(live_records) == 1 else None

        # Never replay an event ID already consumed by any historical record.
        is_new_approval = (
            bool(new_event)
            and len(live_records) <= 1
            and bool(new_event.get("id"))
            and new_event["id"] not in seen_event_ids
        )

        if not own_active and own_archived:
            names = ", ".join(c["name"] for c in own_archived)
            problem = None
            if len(live_records) > 1:
                problem = "multiple live approval records exist (fail closed)"
            elif PENDING in current:
                problem = f"`{PENDING}` is on the request"
            elif not standing:
                problem = "no standing approval record preceded the archive"
            elif human_withdrawn_after(
                events, record_author, standing.get("event"), standing.get("by")
            ):
                problem = "a human withdrew approval after the latest approval event"
            elif standing.get("merge_base") != source.merge_base_sha:
                problem = (
                    f"target merge-base changed since {standing['commit']} (possible retarget)"
                )
            elif (
                getattr(source, "base_ref", None) is not None
                and standing.get("base_ref") != source.base_ref
            ):
                problem = (
                    f"target branch changed to {source.base_ref} since {standing['commit']}"
                )
            elif standing["lock_design"] != lock_design:
                problem = "approval design-lock policy changed since approval"
            elif standing["change_hash"] != chg_hash:
                problem = (
                    f"archived change differs from approved package at {standing['commit']}"
                )
            if problem is None:
                state = ARCHIVED
                reason = (
                    f"{names}: archived delta matches approval at {standing['commit']}"
                )
            else:
                state = PENDING
                reason = f"{names}: {problem}"
                withdraw_all_live(problem)
        else:
            names = ", ".join(c["name"] for c in own_active)
            problem = None
            if len(live_records) > 1:
                problem = "multiple live approval records exist (fail closed)"
            elif APPROVED not in current:
                problem = f"`{APPROVED}` is not on the request"
            elif is_new_approval:
                if human_withdrawn_after(
                    events, record_author, new_event.get("id"), new_event.get("by")
                ):
                    problem = "a human withdrew approval after the approval event"
                elif new_event.get("permission") not in WRITE_PERMISSIONS:
                    problem = f"{new_event.get('by')} lacks write permission"
                elif not new_event.get("commit"):
                    problem = "approval event lacks commit SHA (fail closed)"
                elif new_event["commit"] != source.head_sha:
                    problem = f"head moved past approved commit {new_event['commit']}"
            elif not standing:
                problem = "no standing approval record"
            elif human_withdrawn_after(
                events, record_author, standing.get("event"), standing.get("by")
            ):
                problem = "a human withdrew approval after the latest approval event"
            elif standing.get("merge_base") != source.merge_base_sha:
                problem = (
                    f"target merge-base changed since {standing['commit']} (possible retarget)"
                )
            elif (
                getattr(source, "base_ref", None) is not None
                and standing.get("base_ref") != source.base_ref
            ):
                problem = (
                    f"target branch changed to {source.base_ref} since {standing['commit']}"
                )
            elif standing["lock_design"] != lock_design:
                problem = "approval design-lock policy changed since approval"
            elif standing["hash"] != pkg_hash:
                problem = f"approved contract changed since {standing['commit']}"

            if problem is None and is_new_approval:
                state = APPROVED
                reason = f"{names}: approved by {new_event['by']} at {source.head_sha}"
                consumed = (seen_list + [new_event["id"]])[-500:]
                fresh = {
                    "status": "approved",
                    "commit": source.head_sha,
                    "by": new_event["by"],
                    "hash": pkg_hash,
                    "change_hash": chg_hash,
                    "lock_design": lock_design,
                    "event": new_event.get("id"),
                    "merge_base": source.merge_base_sha,
                    "consumed_events": consumed,
                }
                if getattr(source, "base_ref", None) is not None:
                    fresh["base_ref"] = source.base_ref
                reuse_id = (
                    standing.get("id")
                    if standing is not None
                    else (latest_record or {}).get("id")
                )
                record_updates.append(
                    {
                        "id": reuse_id,
                        "body": record_body(fresh),
                        **fresh,
                    }
                )
            elif problem is None:
                state = APPROVED
                reason = (
                    f"{names}: approval at {standing['commit']} by {standing['by']} holds"
                )
            else:
                state = PENDING
                reason = f"{names}: {problem}"
                withdraw_all_live(problem)

    allowed_states = STATE_LABELS if include_skipped else (PENDING, APPROVED, ARCHIVED)
    return {
        "changes": [c["name"] for c in own_changes],
        "state": state,
        "reason": reason,
        "lock_design": lock_design,
        "package_hash": pkg_hash,
        "change_hash": chg_hash,
        "record": record_updates[0] if len(record_updates) == 1 else None,
        "record_updates": record_updates,
        "add": [state] if state and state not in current else [],
        "remove": [lbl for lbl in allowed_states if lbl in current and lbl != state],
    }


# --- github rest api (snapshot) ------------------------------------------


class Api:
    def __init__(self, repo: str, api_url: str, token: str, max_calls: int) -> None:
        self.repo = repo
        self.api_url = api_url.rstrip("/")
        self.token = token
        self.max_calls = max_calls
        self.calls = 0

    def fetch(self, endpoint: str) -> bytes:
        import http.client
        import urllib.error
        import urllib.request

        request = urllib.request.Request(
            f"{self.api_url}/{endpoint}",
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {self.token}",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "openspec-sdd-spec-changes",
            },
        )
        for attempt in range(1, 4):
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return response.read()
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    raise LookupError(endpoint) from exc
                if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                    detail = exc.read().decode("utf-8", "replace")[:200]
                    raise Failure(
                        f"GET {endpoint} returned HTTP {exc.code}: {detail}"
                    ) from exc
            except (urllib.error.URLError, http.client.HTTPException) as exc:
                if attempt == 3:
                    raise Failure(f"GET {endpoint} failed: {exc}") from exc
            time.sleep(2**attempt)
        raise Failure(f"GET {endpoint} failed after retries")

    def get(self, endpoint: str, kind: type):
        if self.calls >= self.max_calls:
            raise Failure(f"reached --max-calls cap ({self.max_calls}) at {endpoint}.")
        self.calls += 1
        try:
            data = json.loads(self.fetch(endpoint))
        except ValueError as exc:
            raise Failure(f"GET {endpoint} returned invalid JSON: {exc}") from exc
        if not isinstance(data, kind):
            raise Failure(
                f"GET {endpoint} returned {type(data).__name__}, expected {kind.__name__}."
            )
        return data

    def pages(self, endpoint: str, cap: int) -> list:
        items: list = []
        page = 1
        while True:
            sep = "&" if "?" in endpoint else "?"
            batch = self.get(f"{endpoint}{sep}per_page=100&page={page}", list)
            items += batch
            if len(items) > cap:
                raise Failure(f"{endpoint} exceeded page item cap ({cap}).")
            if len(batch) < 100:
                return items
            page += 1

    def tree(self, sha: str, label: str, recursive: bool = False) -> list[dict]:
        quoted = urllib.parse.quote(sha, safe="")
        suffix = "?recursive=1" if recursive else ""
        data = self.get(f"repos/{self.repo}/git/trees/{quoted}{suffix}", dict)
        if data.get("truncated") is not False or not isinstance(data.get("tree"), list):
            raise Failure(f"tree for {label} came back truncated or malformed.")
        return data["tree"]


def snapshot_tree_dir(
    api: Api, commit: str, rel_dir: str, unsafe: list[str]
) -> dict[str, str]:
    entries = api.tree(commit, f"commit {commit}")
    walked: list[str] = []
    for segment in rel_dir.split("/"):
        walked.append(segment)
        match = next(
            (e for e in entries if e.get("path") == segment),
            None,
        )
        if match is None:
            return {}
        if match.get("type") != "tree":
            unsafe.append("/".join(walked))
            return {}
        entries = api.tree(match["sha"], "/".join(walked))

    found: dict[str, str] = {}
    for entry in entries:
        full = f"{rel_dir}/{entry.get('path', '')}"
        if entry.get("type") == "tree":
            found[full] = entry["sha"]
        elif entry.get("mode") == "120000" or entry.get("type") == "commit":
            unsafe.append(full)

    archive = f"{rel_dir}/archive"
    if archive in found:
        for entry in api.tree(found[archive], archive):
            full = f"{archive}/{entry.get('path', '')}"
            if entry.get("type") == "tree":
                found[full] = entry["sha"]
            elif entry.get("mode") == "120000" or entry.get("type") == "commit":
                unsafe.append(full)
    return found


def snapshot_spec_blob(
    api: Api, commit: str, specs_dir: str, cap_path: str, unsafe: list[str]
) -> str:
    entries = api.tree(commit, f"commit {commit}")
    segments = specs_dir.split("/") + [s for s in cap_path.split("/") if s] + ["spec.md"]
    walked: list[str] = []
    for idx, seg in enumerate(segments):
        walked.append(seg)
        is_last = idx == len(segments) - 1
        match = next((e for e in entries if e.get("path") == seg), None)
        if match is None:
            return "ABSENT"
        if is_last:
            if match.get("type") != "blob" or match.get("mode") not in REGULAR_MODES:
                unsafe.append("/".join(walked))
                return "ABSENT"
            return match["sha"]
        if match.get("type") != "tree":
            unsafe.append("/".join(walked))
            return "ABSENT"
        entries = api.tree(match["sha"], "/".join(walked))
    return "ABSENT"


def build_snapshot(
    api: Api,
    number: int,
    changes_dir: str,
    specs_dir: str,
    approver: str | None,
    record_author: str,
    caps: dict,
) -> dict:
    try:
        pull = api.get(f"repos/{api.repo}/pulls/{number}", dict)
    except LookupError as exc:
        raise Failure(f"pull request #{number} was not found in {api.repo}.") from exc
    try:
        base_sha = pull["base"]["sha"]
        base_ref = pull["base"]["ref"]
        head_sha = pull["head"]["sha"]
        changed_count = int(pull["changed_files"])
        labels = [lbl["name"] for lbl in pull["labels"]]
    except (KeyError, TypeError, ValueError) as exc:
        raise Failure(f"PR #{number} missing {exc}.") from exc
    if base_sha == head_sha:
        merge_base_sha = base_sha
    else:
        compare_data = api.get(
            f"repos/{api.repo}/compare/{urllib.parse.quote(base_sha, safe='')}...{urllib.parse.quote(head_sha, safe='')}",
            dict,
        )
        merge_base_sha = (compare_data.get("merge_base_commit") or {}).get("sha") or ""
        if not COMMIT_RE.match(merge_base_sha):
            raise Failure(
                f"PR #{number} compare payload missing valid merge_base_commit SHA."
            )

    files = api.pages(f"repos/{api.repo}/pulls/{number}/files", caps["max_files"])
    changed: list[str] = []
    for item in files:
        changed.append(item["filename"])
        if item.get("previous_filename"):
            changed.append(item["previous_filename"])
    if len(files) < changed_count:
        raise Failure(
            f"PR #{number} lists {len(files)} of {changed_count} changed files; refusing partial snapshot."
        )

    unsafe: list[str] = []
    base_dirs = snapshot_tree_dir(api, base_sha, changes_dir, unsafe)
    head_dirs = snapshot_tree_dir(api, head_sha, changes_dir, unsafe)
    head_blobs: dict[str, str] = {}
    base_blobs: dict[str, str] = {}
    texts: dict[str, str] = {}
    spec_blobs: dict[str, str] = {}
    total_bytes = 0

    for name in change_names(changed, changes_dir):
        if not SAFE_NAME_RE.match(name):
            raise Failure(f"{changes_dir}/{name!r} is not a safe change name.")
        b_state, b_path, _ = locate(base_dirs, changes_dir, name)
        if b_path:
            for entry in api.tree(base_dirs[b_path], b_path, recursive=True):
                full = f"{b_path}/{entry['path']}"
                if entry.get("type") == "tree":
                    continue
                if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                    unsafe.append(full)
                    continue
                base_blobs[full] = entry["sha"]

        h_state, h_path, _ = locate(head_dirs, changes_dir, name)
        if not h_path:
            continue
        for entry in api.tree(head_dirs[h_path], h_path, recursive=True):
            full = f"{h_path}/{entry['path']}"
            if entry.get("type") == "tree":
                continue
            if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                unsafe.append(full)
                continue
            head_blobs[full] = entry["sha"]
            if entry["path"].startswith("specs/") and entry["path"].endswith("/spec.md"):
                cap = entry["path"][len("specs/") : -len("/spec.md")].strip("/")
                if cap and h_state == "active" and cap not in spec_blobs:
                    spec_blobs[cap] = snapshot_spec_blob(
                        api, head_sha, specs_dir, cap, unsafe
                    )
            if entry["path"] not in TEXT_DOCS:
                continue
            size = int(entry.get("size", 0))
            if size > caps["max_file_bytes"] or total_bytes + size > caps["max_total_bytes"]:
                raise Failure(f"{full} ({size} bytes) exceeds size cap.")
            blob_data = api.get(
                f"repos/{api.repo}/git/blobs/{urllib.parse.quote(entry['sha'], safe='')}",
                dict,
            )
            try:
                texts[full] = base64.b64decode(blob_data["content"]).decode("utf-8")
            except (KeyError, binascii.Error, UnicodeDecodeError) as exc:
                raise Failure(f"{full} failed UTF-8 decoding: {exc}") from exc
            total_bytes += size

    records: list[dict] = []
    for comment in api.pages(f"repos/{api.repo}/issues/{number}/comments", 1000):
        author = (comment.get("user") or {}).get("login")
        if author != record_author:
            continue
        body = comment.get("body") or ""
        if not body.startswith(RECORD_MARKER):
            continue
        parsed = parse_record(body)
        if parsed is None:
            raise Failure(
                f"malformed approval record comment {comment.get('id')} from {record_author}."
            )
        records.append({"id": comment["id"], **parsed})
    records.sort(key=lambda r: r["id"])

    events: list[dict] = []
    for raw_ev in api.pages(f"repos/{api.repo}/issues/{number}/events", 1000):
        ev_name = raw_ev.get("event")
        if ev_name not in ("labeled", "unlabeled"):
            continue
        lbl = (raw_ev.get("label") or {}).get("name")
        if lbl not in (APPROVED, PENDING):
            continue
        events.append(
            {
                "id": raw_ev.get("id"),
                "event": ev_name,
                "label": lbl,
                "actor": (raw_ev.get("actor") or {}).get("login") or "",
            }
        )

    approver_doc = None
    if approver:
        try:
            perm_data = api.get(
                f"repos/{api.repo}/collaborators/{urllib.parse.quote(approver, safe='')}/permission",
                dict,
            )
            permission = perm_data.get("permission", "none")
        except LookupError:
            permission = "none"
        approver_doc = {"login": approver, "permission": permission}

    return {
        "schema": SNAPSHOT_SCHEMA,
        "repo": api.repo,
        "pull_request": number,
        "changes_dir": changes_dir,
        "specs_dir": specs_dir,
        "changed_paths": sorted(set(changed)),
        "unsafe_entries": sorted(set(unsafe)),
        "base": {
            "sha": base_sha,
            "ref": base_ref,
            "merge_base": merge_base_sha,
            "dir_shas": base_dirs,
            "blobs": base_blobs,
        },
        "head": {
            "sha": head_sha,
            "dir_shas": head_dirs,
            "blobs": head_blobs,
            "files": texts,
            "spec_blobs": spec_blobs,
        },
        "request": {
            "labels": labels,
            "records": records,
            "events": events,
            "approver": approver_doc,
        },
    }


# --- CLI helpers & commands ----------------------------------------------


def emit(data: dict, args: argparse.Namespace, summary_fn) -> None:
    text = json.dumps(data, indent=2, sort_keys=True)
    if getattr(args, "output", None):
        Path(args.output).write_text(text + "\n", encoding="utf-8")
        print(
            json.dumps(
                {"output": args.output, **summary_fn(data)}, indent=2, sort_keys=True
            )
        )
    elif getattr(args, "full", False) or len(text) <= OUTPUT_LIMIT:
        print(text)
    else:
        note = (
            f"output is {len(text)} characters; pass --full to print all "
            "or --output FILE to write it"
        )
        print(json.dumps({"summary": note, **summary_fn(data)}, indent=2, sort_keys=True))


def status_summary(data: dict) -> dict:
    brief = [
        {
            "name": c["name"],
            "state": c["state"],
            "own": c["own"],
            "done": c["tasks"]["done"],
            "open": c["tasks"]["open"],
        }
        for c in data["changes"]
    ]
    return {"base": data["base"], "head": data["head"], "changes": brief}


def snapshot_summary(doc: dict) -> dict:
    return {
        "documents": len(doc["head"]["blobs"]),
        "texts": len(doc["head"]["files"]),
        "records": len(doc["request"]["records"]),
        "head": doc["head"]["sha"],
    }


def plain_summary(data: dict) -> dict:
    return {
        k: (v if not isinstance(v, (list, dict)) else f"{len(v)} item(s) omitted")
        for k, v in data.items()
    }


def source_from(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
):
    if args.snapshot and (args.base or args.head):
        raise Usage("--snapshot replaces --base/--head; pass one source.")
    if args.snapshot and getattr(args, "base_ref", None):
        raise Usage("--base-ref cannot be combined with --snapshot.")
    if args.snapshot:
        return SnapshotSource(Path(args.snapshot), changes_dir, specs_dir)
    if not (args.base and args.head):
        raise Usage(f"{args.command} needs --base with --head, or --snapshot.")
    return GitSource(
        root,
        args.base,
        args.head,
        changes_dir,
        specs_dir,
        base_ref=getattr(args, "base_ref", None),
    )


def run_validator(root: Path, executable: str) -> bool:
    try:
        result = subprocess.run(
            [executable, "validate", "--all", "--strict", "--no-interactive"],
            cwd=root,
            env={
                **os.environ,
                "OPENSPEC_NO_UPDATE_CHECK": "1",
                "OPENSPEC_TELEMETRY": "0",
                "DO_NOT_TRACK": "1",
            },
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
    except FileNotFoundError as exc:
        raise Failure(f"OpenSpec CLI `{executable}` not found on PATH.") from exc
    sys.stderr.write(result.stdout)
    return result.returncode == 0


def read_utf8_file(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise Failure(f"{path} could not be read as UTF-8 text: {exc}") from exc


def cmd_snapshot(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if not token:
        raise Failure("snapshot requires GH_TOKEN or GITHUB_TOKEN.")
    api = Api(args.repo, args.api_url, token, args.max_calls)
    caps = {
        "max_files": args.max_files,
        "max_file_bytes": args.max_file_bytes,
        "max_total_bytes": args.max_total_bytes,
    }
    doc = build_snapshot(
        api, args.pr, changes_dir, specs_dir, args.approver, args.record_author, caps
    )
    if doc.get("unsafe_entries"):
        raise Failure(
            f"unsafe non-regular entries detected: {', '.join(doc['unsafe_entries'])}"
        )
    emit(doc, args, snapshot_summary)
    return 0


def cmd_status(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    source = source_from(args, root, changes_dir, specs_dir)
    data = {
        "base": source.base_sha,
        "head": source.head_sha,
        "changes": related_changes(source, changes_dir),
    }
    emit(data, args, status_summary)
    return 0


def cmd_check(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    if args.all and (args.base or args.head):
        raise Usage("check --all reads the working tree; omit --base/--head.")
    if not args.all and not (args.base and args.head):
        raise Usage("check needs --base with --head, or --all.")
    if args.all and args.draft:
        raise Usage("--draft applies only with --base/--head.")

    source = (
        None
        if args.all
        else GitSource(root, args.base, args.head, changes_dir, specs_dir)
    )
    warnings: list[str] = []
    blocking: list[str] = []
    allowed_active: list[str] = []

    if source is None:
        check_working_tree(root, changes_dir, specs_dir)
        live = root / changes_dir
        if live.is_dir():
            for p in sorted(live.iterdir(), key=lambda x: x.name):
                if p.name == "archive" or not p.is_dir():
                    continue
                tasks_file = p / "tasks.md"
                counts = task_counts(
                    read_utf8_file(tasks_file) if tasks_file.is_file() else None
                )
                if args.shape == "split" and counts["done"] == 0:
                    allowed_active.append(p.name)
                else:
                    blocking.append(p.name)
        validated = args.no_validate or run_validator(root, args.openspec)
        data = {"base": None, "head": "working tree"}
    else:
        source.check_head_tree()
        if not args.no_validate:
            check_working_tree(root, changes_dir, specs_dir)
        validated = args.no_validate or run_validator(root, args.openspec)
        changes = related_changes(source, changes_dir)
        paths = source.changed_paths()
        spec_only = args.shape == "split" and all(
            path.startswith(f"{changes_dir}/") for path in paths
        )
        archived_specs = {
            f"{specs_dir}/{cap}/spec.md"
            for change in changes
            if change["own"] and change["state"] == "archived" and not change["skip_specs"]
            for cap in change["capabilities"]
        }
        for path in paths:
            if path.startswith(f"{specs_dir}/") and path.endswith("/spec.md"):
                if path not in archived_specs:
                    raise Failure(f"{path} has no corresponding archived delta")
        for c in changes:
            if c["state"] == "active" and c["own"]:
                if spec_only and c["tasks"]["done"] == 0:
                    allowed_active.append(c["name"])
                else:
                    blocking.append(c["name"])
            elif c["state"] == "archived" and c["tasks"]["open"]:
                raise Failure(f"archived change {c['name']} still has open tasks")
            elif c["state"] == "removed" and c["at_base"] == "active":
                raise Failure(f"active change {c['name']} was removed without an archive")
        data = {"base": source.base_sha, "head": source.head_sha}

    if not validated:
        verdict = "invalid"
    elif args.draft:
        verdict = "draft-withheld"
        for name in blocking:
            warnings.append(
                f"unarchived change {name} on draft: archive before merging"
            )
    elif blocking:
        verdict = "awaiting-archive"
        for name in blocking:
            warnings.append(
                f"unarchived change {name}: archive on branch before merging"
            )
    else:
        verdict = "pass"

    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)
    data.update(
        shape=args.shape,
        verdict=verdict,
        draft=args.draft,
        unarchived=blocking,
        split_allowed_active=allowed_active,
        warnings=warnings,
        validated=validated,
    )
    emit(data, args, plain_summary)
    if verdict == "invalid":
        return 2
    return 0 if verdict == "pass" else 1


def _archive_cli_supports_skip_specs(executable: str) -> bool:
    try:
        res = subprocess.run(
            [executable, "archive", "--help"],
            capture_output=True,
            text=True,
            env={**os.environ, "OPENSPEC_NO_UPDATE_CHECK": "1", "PAGER": "cat"},
        )
    except FileNotFoundError as exc:
        raise Failure(f"OpenSpec CLI `{executable}` not found on PATH.") from exc
    return "--skip-specs" in (res.stdout + res.stderr)


def _restore_trees(backups: list[tuple[Path, Path]], root: Path, rel_paths: list[str]) -> None:
    for backup_path, target_path in backups:
        if target_path.exists() or target_path.is_symlink():
            if target_path.is_symlink() or target_path.is_file():
                target_path.unlink()
            else:
                shutil.rmtree(target_path)
        if backup_path.exists():
            shutil.copytree(backup_path, target_path, symlinks=True)
    subprocess.run(
        ["git", "-C", str(root), "reset", "-q", "HEAD", "--", *rel_paths],
        capture_output=True,
        text=True,
    )


def cmd_archive(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    if args.change and (args.base or args.head):
        raise Usage("use either --change or --base/--head, not both.")
    if not args.change and not args.base:
        raise Usage("archive needs --base (with optional --head) or --change.")

    changes_top = Path(changes_dir).parts[0]
    specs_top = Path(specs_dir).parts[0]
    protected_rels = list(dict.fromkeys([changes_top, specs_top]))

    dirty = run_git(
        root,
        "status",
        "--porcelain",
        "--untracked-files=all",
        "--",
        *protected_rels,
    ).strip()
    if dirty:
        raise Failure(
            f"OpenSpec paths ({', '.join(protected_rels)}) have uncommitted changes; "
            f"commit or clean before archiving:\n{dirty}"
        )

    check_working_tree(root, changes_dir, specs_dir)

    targets: list[dict] = []
    if args.change:
        for name in args.change:
            if not SAFE_NAME_RE.match(name):
                raise Usage(f"{name!r} is not a safe change name.")
            c_dir = root / changes_dir / name
            if not c_dir.is_dir():
                continue
            tasks_file = c_dir / "tasks.md"
            counts = task_counts(
                read_utf8_file(tasks_file) if tasks_file.is_file() else None
            )
            marker_file = c_dir / ".openspec.yaml"
            marker = read_utf8_file(marker_file) if marker_file.is_file() else ""
            targets.append(
                {
                    "name": name,
                    "skip_specs": bool(SKIP_SPECS_RE.search(marker)),
                    "tasks": counts,
                }
            )
    else:
        head_ref = args.head or "HEAD"
        source = GitSource(root, args.base, head_ref, changes_dir, specs_dir)
        if source.head_sha != source._resolve("HEAD", "working tree HEAD"):
            raise Usage("archive --head must identify the checked-out commit.")
        for c in related_changes(source, changes_dir):
            if c["state"] == "active" and c["own"]:
                targets.append(c)

    if not targets:
        emit(
            {"archived": [], "committed": False, "note": "nothing to archive"},
            args,
            plain_summary,
        )
        return 0

    for c in targets:
        if c["tasks"]["open"]:
            open_list = "; ".join(c["tasks"]["open_tasks"][:5])
            raise Failure(
                f"refusing to archive {c['name']}: {c['tasks']['open']} open task(s) remain ({open_list})."
            )

    supports_skip = _archive_cli_supports_skip_specs(args.openspec)
    if any(c["skip_specs"] for c in targets) and not supports_skip:
        raise Failure(
            "a target change sets `skip_specs: true`, but `openspec archive --help` does not support `--skip-specs`."
        )

    archived_names: list[str] = []
    with tempfile.TemporaryDirectory() as tmpdir:
        backups: list[tuple[Path, Path]] = []
        for rel in protected_rels:
            src_path = root / rel
            bak_path = Path(tmpdir) / rel
            if src_path.exists():
                shutil.copytree(src_path, bak_path, symlinks=True)
            backups.append((bak_path, src_path))
        try:
            for c in targets:
                cmd = [args.openspec, "archive", c["name"], "--yes"]
                if c["skip_specs"]:
                    cmd.append("--skip-specs")
                res = subprocess.run(
                    cmd,
                    cwd=root,
                    env={
                        **os.environ,
                        "OPENSPEC_NO_UPDATE_CHECK": "1",
                        "OPENSPEC_TELEMETRY": "0",
                        "DO_NOT_TRACK": "1",
                    },
                    capture_output=True,
                    text=True,
                )
                if res.returncode != 0:
                    raise Failure(
                        f"`{' '.join(cmd)}` exited {res.returncode}:\n{res.stdout}\n{res.stderr}".strip()
                    )
                archived_names.append(c["name"])

            if not run_validator(root, args.openspec):
                raise Failure("strict OpenSpec validation failed after archive.")

            committed = False
            if args.message and not args.no_commit:
                run_git(root, "add", "-A", "--", *protected_rels)
                run_git(root, "commit", "--only", "-m", args.message, "--", *protected_rels)
                committed = True
        except Exception as exc:
            _restore_trees(backups, root, protected_rels)
            if isinstance(exc, (Failure, Usage)):
                raise
            raise Failure(
                f"archive aborted and restored {', '.join(protected_rels)}: {exc}"
            ) from exc

    emit(
        {"archived": archived_names, "committed": committed, "validated": True},
        args,
        plain_summary,
    )
    return 0


def _labels_from_args(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> dict:
    source = source_from(args, root, changes_dir, specs_dir)
    if source.request is not None:
        if args.current is not None or args.records or args.events or args.permission:
            raise Usage(
                "--snapshot already carries labels, records, events, and permissions."
            )
        current = source.request["labels"]
        records = source.request["records"]
        events = source.request["events"]
        approver = source.request.get("approver") or {}
        permission = (
            approver.get("permission", "none")
            if approver.get("login") == args.approved_by
            else "none"
        )
    else:
        current = [lbl.strip() for lbl in (args.current or "").split(",") if lbl.strip()]
        records = []
        if args.records:
            try:
                raw_list = json.loads(Path(args.records).read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise Failure(f"cannot read {args.records}: {exc}") from exc
            if isinstance(raw_list, dict):
                raw_list = [raw_list]
            if not isinstance(raw_list, list):
                raise Failure(f"{args.records} must be a JSON record or list of records.")
            for item in raw_list:
                if item is None:
                    continue
                fields = valid_record(item)
                if fields is None:
                    raise Failure(f"invalid record entry inside {args.records}.")
                records.append({"id": item.get("id"), **fields})
        events = []
        if args.events:
            try:
                raw_events = json.loads(Path(args.events).read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise Failure(f"cannot read {args.events}: {exc}") from exc
            if not isinstance(raw_events, list):
                raise Failure(f"{args.events} must be a JSON list of events.")
            for item in raw_events:
                if not isinstance(item, dict):
                    raise Failure(f"invalid event entry inside {args.events}.")
            events = raw_events
        permission = args.permission or "none"

    new_event = None
    if args.approved_by:
        new_event = {
            "by": args.approved_by,
            "commit": args.approved_at,
            "id": args.approval_id,
            "permission": permission,
        }
    return decide_labels(
        source,
        changes_dir,
        current,
        records,
        events,
        new_event,
        lock_design=args.lock_design,
        include_skipped=args.include_skipped,
        record_author=args.record_author,
    )


def cmd_labels(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    plan = _labels_from_args(args, root, changes_dir, specs_dir)
    emit(plan, args, plain_summary)
    return 0


def cmd_approval(
    args: argparse.Namespace, root: Path, changes_dir: str, specs_dir: str
) -> int:
    if args.snapshot:
        source = SnapshotSource(Path(args.snapshot), changes_dir, specs_dir)
    else:
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if not token:
            raise Failure("approval without --snapshot requires GH_TOKEN or GITHUB_TOKEN.")
        api = Api(args.repo, args.api_url, token, MAX_CALLS)
        doc = build_snapshot(
            api,
            args.pr,
            changes_dir,
            specs_dir,
            None,
            args.record_author,
            {
                "max_files": MAX_FILES,
                "max_file_bytes": MAX_FILE_BYTES,
                "max_total_bytes": MAX_TOTAL_BYTES,
            },
        )
        if doc.get("unsafe_entries"):
            raise Failure(
                f"unsafe non-regular entries detected: {', '.join(doc['unsafe_entries'])}"
            )
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".json") as tf:
            json.dump(doc, tf)
            tf.flush()
            source = SnapshotSource(Path(tf.name), changes_dir, specs_dir)
    plan = decide_labels(
        source,
        changes_dir,
        source.request["labels"],
        source.request["records"],
        source.request["events"],
        None,
        lock_design=args.lock_design,
        include_skipped=args.include_skipped,
        record_author=args.record_author,
    )
    emit(plan, args, plain_summary)
    return 0 if plan["state"] == APPROVED else 1


# --- parser & entrypoint -------------------------------------------------


def checked(pattern: re.Pattern, what: str):
    def parse(value: str) -> str:
        if not pattern.match(value):
            raise argparse.ArgumentTypeError(f"{value!r} is not {what}")
        return value

    return parse


def positive(value: str) -> int:
    if not value.isdigit() or int(value) <= 0:
        raise argparse.ArgumentTypeError(f"{value!r} is not a positive integer")
    return int(value)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="spec_changes.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description=(
            "Inspect, validate, safely archive, and plan Tier 2 labels for OpenSpec changes."
        ),
        epilog=(
            "examples:\n"
            "  python3 scripts/spec_changes.py status --base origin/main --head HEAD\n"
            "  python3 scripts/spec_changes.py check --base origin/main --head HEAD --shape combined\n"
            "  python3 scripts/spec_changes.py archive --base origin/main --head HEAD --message 'docs: archive change'"
        ),
    )
    parser.add_argument("--root", default=".", help="repository root (default: .)")
    parser.add_argument(
        "--changes-dir",
        default="openspec/changes",
        help="relative changes directory (default: openspec/changes)",
    )
    parser.add_argument(
        "--specs-dir",
        default="openspec/specs",
        help="relative living specs directory (default: openspec/specs)",
    )
    sub = parser.add_subparsers(dest="command", metavar="<command>")

    def add_output(p: argparse.ArgumentParser) -> None:
        p.add_argument("--full", action="store_true", help="print full JSON output")
        p.add_argument("--output", metavar="FILE", help="write full JSON to FILE")

    def add_source(p: argparse.ArgumentParser) -> None:
        p.add_argument("--base", help="base ref for git plumbing (with --head)")
        p.add_argument("--head", help="head ref for git plumbing (with --base)")
        p.add_argument(
            "--base-ref",
            type=checked(BASE_REF_RE, "target branch name"),
            help="target branch name bound to approval records (with --base/--head)",
        )
        p.add_argument("--snapshot", metavar="FILE", help="REST snapshot JSON file")

    p_status = sub.add_parser("status", help="inspect related changes and task progress")
    add_source(p_status)
    add_output(p_status)
    p_status.set_defaults(func=cmd_status)

    p_check = sub.add_parser("check", help="strict OpenSpec validation + archive gate")
    p_check.add_argument("--base", help="base ref (with --head)")
    p_check.add_argument("--head", help="head ref (with --base)")
    p_check.add_argument("--all", action="store_true", help="check working tree")
    p_check.add_argument(
        "--shape",
        choices=("combined", "split"),
        default="combined",
        help="PR workflow shape (default: combined)",
    )
    p_check.add_argument(
        "--draft",
        action="store_true",
        help="withhold pass verdict on draft PRs",
    )
    p_check.add_argument(
        "--no-validate",
        action="store_true",
        help="skip running the OpenSpec CLI validator",
    )
    p_check.add_argument("--openspec", default="openspec", help="OpenSpec executable")
    add_output(p_check)
    p_check.set_defaults(func=cmd_check)

    p_arch = sub.add_parser(
        "archive", help="refuse open tasks, archive safely, validate, and commit"
    )
    p_arch.add_argument("--base", help="base ref to resolve related active changes")
    p_arch.add_argument("--head", help="head ref (default: HEAD)")
    p_arch.add_argument("--change", nargs="+", help="explicit change name(s) to archive")
    p_arch.add_argument("--message", help="commit archived changes with this message")
    p_arch.add_argument(
        "--no-commit", action="store_true", help="skip git commit after archiving"
    )
    p_arch.add_argument("--openspec", default="openspec", help="OpenSpec executable")
    add_output(p_arch)
    p_arch.set_defaults(func=cmd_archive)

    p_snap = sub.add_parser(
        "snapshot", help="collect GitHub PR state via REST without checking out PR code"
    )
    p_snap.add_argument(
        "--repo", required=True, type=checked(SAFE_REPO_RE, "OWNER/NAME")
    )
    p_snap.add_argument("--pr", required=True, type=positive)
    p_snap.add_argument("--approver", type=checked(LOGIN_RE, "GitHub login"))
    p_snap.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_snap.add_argument(
        "--api-url", default=os.environ.get("GITHUB_API_URL", "https://api.github.com")
    )
    p_snap.add_argument("--max-files", type=positive, default=MAX_FILES)
    p_snap.add_argument("--max-file-bytes", type=positive, default=MAX_FILE_BYTES)
    p_snap.add_argument("--max-total-bytes", type=positive, default=MAX_TOTAL_BYTES)
    p_snap.add_argument("--max-calls", type=positive, default=MAX_CALLS)
    add_output(p_snap)
    p_snap.set_defaults(func=cmd_snapshot)

    p_lbl = sub.add_parser(
        "labels", help="plan Tier 2 spec:* label updates and approval record comment"
    )
    add_source(p_lbl)
    p_lbl.add_argument("--current", help="comma-separated current labels (git source)")
    p_lbl.add_argument("--records", metavar="FILE", help="JSON list of bot records")
    p_lbl.add_argument("--events", metavar="FILE", help="JSON list of label events")
    p_lbl.add_argument("--permission", help="approver permission level (git source)")
    p_lbl.add_argument("--approved-by", type=checked(LOGIN_RE, "account login"))
    p_lbl.add_argument("--approved-at", type=checked(COMMIT_RE, "40-char commit sha"))
    p_lbl.add_argument("--approval-id", type=checked(EVENT_RE, "label event id"))
    p_lbl.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_lbl.add_argument(
        "--lock-design",
        action="store_true",
        help="include design.md in the approval hash (excluded by default)",
    )
    p_lbl.add_argument(
        "--include-skipped",
        action="store_true",
        help="emit spec:skipped when no OpenSpec change is modified",
    )
    add_output(p_lbl)
    p_lbl.set_defaults(func=cmd_labels)

    p_app = sub.add_parser(
        "approval", help="read-only check of Tier 2 approval standing for a PR"
    )
    p_app.add_argument("--snapshot", metavar="FILE", help="existing snapshot JSON")
    p_app.add_argument("--repo", type=checked(SAFE_REPO_RE, "OWNER/NAME"))
    p_app.add_argument("--pr", type=positive)
    p_app.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_app.add_argument(
        "--api-url", default=os.environ.get("GITHUB_API_URL", "https://api.github.com")
    )
    p_app.add_argument("--lock-design", action="store_true")
    p_app.add_argument("--include-skipped", action="store_true")
    add_output(p_app)
    p_app.set_defaults(func=cmd_approval)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command is None:
        parser.print_help(sys.stderr)
        return 2
    if args.command == "approval" and not args.snapshot and not (args.repo and args.pr):
        raise SystemExit("error: approval needs --snapshot or (--repo and --pr).")
    try:
        root = Path(args.root).resolve()
        changes_dir = clean_rel_dir(args.changes_dir, "--changes-dir")
        specs_dir = clean_rel_dir(args.specs_dir, "--specs-dir")
        return args.func(args, root, changes_dir, specs_dir)
    except Usage as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except Failure as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1 if args.command != "check" else 2


if __name__ == "__main__":
    sys.exit(main())
