#!/usr/bin/env python3
"""
scripts/aggregate.py
Aggregates contributor blocklists across all platforms registered in
platforms/registry.json and writes agent-friendly static slices into dist/.
Uses Python standard library only.
"""

from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any

SCHEMA_VERSION = 1
TOP_SLICE_LIMIT = 50


def normalize_handle(raw: str, prefix: str, case_sensitive: bool) -> str:
    handle = raw.strip()
    if prefix and handle.startswith(prefix):
        handle = handle[len(prefix):]
    return handle if case_sensitive else handle.lower()


def normalize_tags(raw_tags: Any) -> list[str]:
    if not isinstance(raw_tags, list):
        return []
    result: list[str] = []
    for tag in raw_tags:
        if isinstance(tag, str):
            cleaned = tag.strip().lower()
            if cleaned:
                result.append(cleaned)
    return result


def parse_timestamp(raw: Any) -> datetime:
    if isinstance(raw, str) and raw.strip():
        try:
            dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
            if dt.tzinfo is None:
                return dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except ValueError:
            pass
    return datetime.min.replace(tzinfo=timezone.utc)


def aggregate_platform(
    platform_id: str,
    platform_cfg: dict[str, Any],
    repo_root: Path,
    now_iso: str | None = None,
) -> dict[str, dict[str, Any]]:
    """Aggregate one platform's contributor files into summary, top-50, and full payloads."""
    updated_at = now_iso or datetime.now(timezone.utc).isoformat()
    contributors_dir = repo_root / platform_cfg["contributors_dir"]
    handle_prefix = platform_cfg.get("handle_prefix", "@")
    case_sensitive = bool(platform_cfg.get("case_sensitive_handle", False))
    url_template = platform_cfg["profile_url_template"]
    recommended_policy = platform_cfg.get("recommended_policy", {})

    accounts_map: dict[str, dict[str, Any]] = {}
    valid_participants: set[str] = set()

    contributor_files = sorted(contributors_dir.glob("*.json")) if contributors_dir.exists() else []

    for file_path in contributor_files:
        try:
            data = json.loads(file_path.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"Warning: Failed to parse {file_path}: {exc}", file=sys.stderr)
            continue

        if not isinstance(data, dict):
            continue

        file_platform = data.get("platform")
        if file_platform and file_platform != platform_id:
            print(
                f"Warning: Skipping {file_path} (platform mismatch: {file_platform} != {platform_id})",
                file=sys.stderr,
            )
            continue

        blocked_list = data.get("blocked")
        if not isinstance(blocked_list, list):
            print(f"Warning: Skipping {file_path} (missing 'blocked' list)", file=sys.stderr)
            continue

        participant_hash = str(data.get("participant_hash") or file_path.stem).strip()
        if not participant_hash:
            continue

        valid_participants.add(participant_hash)
        file_ts = parse_timestamp(data.get("updated_at"))

        for item in blocked_list:
            if isinstance(item, str):
                raw_handle = item
                raw_platform_id = ""
                raw_tags: Any = []
            elif isinstance(item, dict):
                raw_handle = str(item.get("handle") or "")
                raw_platform_id = str(item.get("platform_id") or "").strip()
                raw_tags = item.get("tags", [])
            else:
                continue

            handle = normalize_handle(raw_handle, handle_prefix, case_sensitive)
            key = raw_platform_id or handle
            if not key or not handle:
                continue

            if key not in accounts_map:
                accounts_map[key] = {
                    "key": key,
                    "handle": handle,
                    "handle_updated_at": file_ts,
                    "contributors": set(),
                    "tag_counts": Counter(),
                }

            entry = accounts_map[key]
            # Prefer the most recently reported handle when a platform_id stays the same.
            if file_ts > entry["handle_updated_at"]:
                entry["handle"] = handle
                entry["handle_updated_at"] = file_ts

            if participant_hash not in entry["contributors"]:
                entry["contributors"].add(participant_hash)
                for tag in set(normalize_tags(raw_tags)):
                    entry["tag_counts"][tag] += 1

    total_participants = len(valid_participants)
    accounts: list[dict[str, Any]] = []

    for entry in accounts_map.values():
        count = len(entry["contributors"])
        ratio = round(count / total_participants, 4) if total_participants > 0 else 0.0
        sorted_tags = [
            tag for tag, _ in sorted(entry["tag_counts"].items(), key=lambda kv: (-kv[1], kv[0]))
        ]
        account_obj: dict[str, Any] = {
            "key": entry["key"],
            "handle": entry["handle"],
            "profile_url": url_template.format(handle=entry["handle"]),
            "block_count": count,
            "ratio": ratio,
        }
        if sorted_tags:
            account_obj["tags"] = sorted_tags
        accounts.append(account_obj)

    accounts.sort(key=lambda acc: (-acc["block_count"], acc["handle"]))

    full_payload = {
        "schema_version": SCHEMA_VERSION,
        "platform": platform_id,
        "total_participants": total_participants,
        "total_accounts": len(accounts),
        "updated_at": updated_at,
        "recommended_policy": recommended_policy,
        "accounts": accounts,
    }

    top_50_payload = {
        "schema_version": SCHEMA_VERSION,
        "platform": platform_id,
        "slice": f"top-{TOP_SLICE_LIMIT}",
        "total_participants": total_participants,
        "total_accounts": len(accounts),
        "updated_at": updated_at,
        "recommended_policy": recommended_policy,
        "accounts": accounts[:TOP_SLICE_LIMIT],
    }

    summary_payload = {
        "schema_version": SCHEMA_VERSION,
        "platform": platform_id,
        "display_name": platform_cfg.get("display_name", platform_id),
        "total_participants": total_participants,
        "total_accounts": len(accounts),
        "updated_at": updated_at,
        "recommended_policy": recommended_policy,
        "threshold_counts": {
            "ratio_ge_0_10": sum(1 for a in accounts if a["ratio"] >= 0.10),
            "ratio_ge_0_05": sum(1 for a in accounts if a["ratio"] >= 0.05),
            "count_ge_5": sum(1 for a in accounts if a["block_count"] >= 5),
            "count_ge_2": sum(1 for a in accounts if a["block_count"] >= 2),
        },
        "files": {
            "top_50": "top-50.json",
            "full": "full.json",
        },
    }

    return {
        "summary.json": summary_payload,
        "top-50.json": top_50_payload,
        "full.json": full_payload,
    }


def strip_volatile_fields(payload: dict[str, Any]) -> dict[str, Any]:
    copied = dict(payload)
    copied.pop("updated_at", None)
    return copied


def write_or_check_outputs(
    dist_dir: Path,
    outputs: dict[str, dict[str, Any]],
    check: bool,
) -> bool:
    """Write dist files or verify they are up to date (ignoring updated_at). Returns True on success."""
    if check:
        ok = True
        for filename, expected in outputs.items():
            target = dist_dir / filename
            if not target.exists():
                print(f"Error: Missing output file {target}", file=sys.stderr)
                ok = False
                continue
            try:
                current = json.loads(target.read_text(encoding="utf-8"))
            except Exception as exc:
                print(f"Error: Failed to parse {target}: {exc}", file=sys.stderr)
                ok = False
                continue
            if strip_volatile_fields(current) != strip_volatile_fields(expected):
                print(f"Error: Out-of-date output file {target}", file=sys.stderr)
                ok = False
        return ok

    dist_dir.mkdir(parents=True, exist_ok=True)
    for filename, payload in outputs.items():
        target = dist_dir / filename
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Aggregate open-blocklist datasets for all platforms.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="Repository root directory",
    )
    parser.add_argument(
        "--registry",
        type=Path,
        default=Path("platforms/registry.json"),
        help="Path to platform registry relative to repo root",
    )
    parser.add_argument(
        "--platform",
        type=str,
        default=None,
        help="Aggregate only a specific platform ID",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify dist/ outputs match current contributors without modifying files",
    )
    args = parser.parse_args()

    repo_root = args.repo_root.resolve()
    registry_path = repo_root / args.registry
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    platforms: dict[str, Any] = registry.get("platforms", {})

    if args.platform:
        if args.platform not in platforms:
            print(f"Error: Unknown platform '{args.platform}'", file=sys.stderr)
            sys.exit(1)
        target_platforms = {args.platform: platforms[args.platform]}
    else:
        target_platforms = platforms

    now_iso = datetime.now(timezone.utc).isoformat()
    all_ok = True

    for platform_id, platform_cfg in target_platforms.items():
        outputs = aggregate_platform(platform_id, platform_cfg, repo_root, now_iso=now_iso)
        dist_dir = repo_root / platform_cfg["dist_dir"]
        ok = write_or_check_outputs(dist_dir, outputs, check=args.check)
        if not ok:
            all_ok = False
        elif not args.check:
            summary = outputs["summary.json"]
            print(
                f"[{platform_id}] Aggregated {summary['total_participants']} contributors "
                f"-> {summary['total_accounts']} accounts in {dist_dir}"
            )

    if args.check:
        if not all_ok:
            sys.exit(1)
        print("All platform dist/ outputs are up to date.")


if __name__ == "__main__":
    main()
