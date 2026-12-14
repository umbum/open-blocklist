import json
from pathlib import Path
import tempfile
import unittest

from scripts.aggregate import (
    TOP_SLICE_LIMIT,
    aggregate_platform,
    write_or_check_outputs,
)


PLATFORM_CFG = {
    "display_name": "Instagram",
    "profile_url_template": "https://www.instagram.com/{handle}/",
    "case_sensitive_handle": False,
    "handle_prefix": "@",
    "recommended_policy": {
        "max_per_session": 20,
        "delay_seconds": [3, 6],
    },
    "contributors_dir": "platforms/instagram/contributors",
    "dist_dir": "platforms/instagram/dist",
}


class TestAggregatePlatform(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.contributors_dir = self.root / PLATFORM_CFG["contributors_dir"]
        self.dist_dir = self.root / PLATFORM_CFG["dist_dir"]
        self.contributors_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def write_contributor(self, filename: str, payload: dict) -> None:
        (self.contributors_dir / filename).write_text(
            json.dumps(payload, ensure_ascii=False),
            encoding="utf-8",
        )

    def test_empty_contributors(self) -> None:
        outputs = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-14T00:00:00Z")
        self.assertEqual(outputs["summary.json"]["total_participants"], 0)
        self.assertEqual(outputs["summary.json"]["total_accounts"], 0)
        self.assertEqual(outputs["full.json"]["accounts"], [])
        self.assertEqual(outputs["top-50.json"]["accounts"], [])

    def test_dedup_latest_handle_and_optional_tags(self) -> None:
        self.write_contributor(
            "p1.json",
            {
                "schema_version": 1,
                "platform": "instagram",
                "participant_hash": "hash_1",
                "updated_at": "2026-12-01T00:00:00Z",
                "blocked": [
                    {"platform_id": "1001", "handle": "@Old_Spam", "tags": ["Spam", "ad", "spam"]},
                    {"platform_id": "1001", "handle": "old_spam", "tags": ["scam"]},  # duplicate in same file
                    {"handle": "@OnlyHandle"},
                ],
            },
        )
        self.write_contributor(
            "p2.json",
            {
                "schema_version": 1,
                "platform": "instagram",
                "participant_hash": "hash_2",
                "updated_at": "2026-12-10T00:00:00Z",
                "blocked": [
                    {"platform_id": "1001", "handle": "@New_Spam", "tags": ["spam"]},
                    {"handle": "onlyhandle"},
                ],
            },
        )

        outputs = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-14T00:00:00Z")
        full = outputs["full.json"]
        self.assertEqual(full["total_participants"], 2)
        self.assertEqual(len(full["accounts"]), 2)

        by_key = {acc["key"]: acc for acc in full["accounts"]}
        spam = by_key["1001"]
        self.assertEqual(spam["handle"], "new_spam")
        self.assertEqual(spam["profile_url"], "https://www.instagram.com/new_spam/")
        self.assertEqual(spam["block_count"], 2)
        self.assertEqual(spam["ratio"], 1.0)
        # "spam" appeared in both participants (2), "ad" in 1; duplicate item in p1 ignored.
        self.assertEqual(spam["tags"], ["spam", "ad"])

        only_handle = by_key["onlyhandle"]
        self.assertEqual(only_handle["block_count"], 2)
        self.assertNotIn("tags", only_handle)

    def test_ignores_invalid_and_mismatched_platform_files(self) -> None:
        (self.contributors_dir / "broken.json").write_text("{not-json", encoding="utf-8")
        self.write_contributor(
            "other_platform.json",
            {
                "platform": "x",
                "participant_hash": "x_user",
                "blocked": [{"handle": "someone"}],
            },
        )
        self.write_contributor(
            "valid.json",
            {
                "platform": "instagram",
                "participant_hash": "ig_user",
                "blocked": [{"handle": "target_user"}],
            },
        )

        outputs = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-14T00:00:00Z")
        self.assertEqual(outputs["summary.json"]["total_participants"], 1)
        self.assertEqual(outputs["summary.json"]["total_accounts"], 1)

    def test_top_50_slice_and_check_mode(self) -> None:
        blocked = [{"handle": f"spam_{i:03d}"} for i in range(65)]
        self.write_contributor(
            "p1.json",
            {
                "platform": "instagram",
                "participant_hash": "hash_1",
                "updated_at": "2026-12-14T00:00:00Z",
                "blocked": blocked,
            },
        )

        outputs_t1 = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-14T00:00:00Z")
        self.assertEqual(len(outputs_t1["full.json"]["accounts"]), 65)
        self.assertEqual(len(outputs_t1["top-50.json"]["accounts"]), TOP_SLICE_LIMIT)

        self.assertTrue(write_or_check_outputs(self.dist_dir, outputs_t1, check=False))

        # Timestamp-only difference should still pass --check
        outputs_t2 = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-15T00:00:00Z")
        self.assertTrue(write_or_check_outputs(self.dist_dir, outputs_t2, check=True))

        # Adding a new contributor should fail --check until regenerated
        self.write_contributor(
            "p2.json",
            {
                "platform": "instagram",
                "participant_hash": "hash_2",
                "updated_at": "2026-12-15T00:00:00Z",
                "blocked": [{"handle": "spam_000"}],
            },
        )
        outputs_t3 = aggregate_platform("instagram", PLATFORM_CFG, self.root, now_iso="2026-12-15T00:00:00Z")
        self.assertFalse(write_or_check_outputs(self.dist_dir, outputs_t3, check=True))


if __name__ == "__main__":
    unittest.main()
