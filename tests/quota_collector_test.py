import importlib.util
import io
import json
from contextlib import nullcontext
from pathlib import Path
import time
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("quota", Path(__file__).parents[1] / "tools/quota/quota.py")
quota = importlib.util.module_from_spec(spec)
spec.loader.exec_module(quota)


class QuotaTests(unittest.TestCase):
    def test_claude_stdin_whitelist_and_missing_windows(self):
        body = {"email": "ignored", "rate_limits": {
            "five_hour": {"used_percentage": 32, "resets_at": 200, "extra": "ignored"},
            "seven_day": {"used_percentage": 87, "resets_at": 400},
        }}
        with patch.object(quota, "write_json") as write:
            quota.claude_status(Path("/unused"), io.StringIO(json.dumps(body)), 100)
            write.assert_called_once_with(Path("/unused/claude.json"), {
                "status": "ok", "observed_at": 100,
                "windows": [{"label": "5h", "used_percent": 32, "resets_at": 200},
                            {"label": "7d", "used_percent": 87, "resets_at": 400}],
            })
        self.assertIsNone(quota.parse_claude({"rate_limits": {}}, 100))

    def test_codex_uses_event_time_and_skips_partial_lines_and_other_buckets(self):
        def line(t, percent, bucket="codex"):
            return json.dumps({"timestamp": t, "type": "event_msg", "payload": {
                "type": "token_count", "rate_limits": {"limit_id": bucket, "primary": {
                    "used_percent": percent, "window_minutes": 300, "resets_at": 700,
                }},
            }}).encode()
        records = {
            "new-filename": [line("2026-12-15T00:00:02.200Z", 20), b'{"type":"token_count","rate_limits":'],
            "old-filename": [line("2026-12-15T00:00:02.700Z", 75), line("2026-12-15T00:00:03Z", 99, "other")],
        }
        with patch.object(quota, "tail", side_effect=lambda path: records[path]):
            chosen = quota.latest_codex(records)
        self.assertEqual(chosen["windows"][0]["used_percent"], 75)
        self.assertEqual(chosen["windows"][0]["label"], "5h")

    def test_agy_percent_conversion_and_attempt_throttle(self):
        result = quota.parse_agy({"status": "SUCCESS", "command": {"name": "usage", "data": {"groups": [
            {"name": "ignored", "buckets": [
                {"window": "5h", "remaining_fraction": 0.2, "reset_time": "2026-12-15T04:00:00Z"},
                {"window": "weekly", "remainingFraction": 0.05},
                {"remaining_fraction": 1, "disabled": True},
            ]},
        ]}}}, 100)
        self.assertEqual([w["used_percent"] for w in result["windows"]], [80, 95])
        self.assertIsNotNone(result["windows"][0]["resets_at"])
        self.assertIsNone(quota.parse_agy({"status": "error"}, 100))
        for status in ("ok", "rate_limited", "not_logged_in", "pending"):
            self.assertFalse(quota.agy_due({"attempted_at": 100, "status": status}, 3699))
            self.assertTrue(quota.agy_due({"attempted_at": 100, "status": status}, 3700))

    def test_agy_parses_synthetic_cli_response(self):
        body = {"status": "SUCCESS", "duration_seconds": 0, "command": {
            "name": "usage", "data": {"groups": [
                {"buckets": [
                    {"window": "weekly", "remaining_fraction": 0.75,
                     "reset_time": "2030-01-08T00:00:00Z"},
                    {"window": "5h", "remaining_fraction": 0.5,
                     "reset_time": "2030-01-01T00:00:00Z"},
                ]},
                {"buckets": [
                    {"window": "weekly", "remaining_fraction": 1}, {"window": "5h", "remaining_fraction": 1},
                ]},
            ]},
        }}
        result = quota.parse_agy(body, 1893452400)
        self.assertEqual(result, {"status": "ok", "observed_at": 1893452400, "windows": [
            {"label": "Group 1 · 7d", "used_percent": 25, "resets_at": 1894060800},
            {"label": "Group 1 · 5h", "used_percent": 50, "resets_at": 1893456000},
            {"label": "Group 2 · 7d", "used_percent": 0, "resets_at": None},
            {"label": "Group 2 · 5h", "used_percent": 0, "resets_at": None},
        ]})

    def test_pending_expiration_preserves_data_and_throttle(self):
        previous = {**quota.snapshot(50, [quota.window("5h", 13, None)], "pending"), "attempted_at": 100}
        self.assertIs(quota.expire_agy_attempt(previous, 399), previous)
        expired = quota.expire_agy_attempt(previous, 400)
        self.assertEqual(expired, {**previous, "status": "timeout",
                                   "error_summary": {"reason": "worker_missing_result"}})
        self.assertFalse(quota.agy_due(expired, 3699))
        self.assertTrue(quota.agy_due(expired, 3700))

    def test_collector_does_not_launch_during_expired_attempt_backoff(self):
        cache = Path("/unused")
        previous = {**quota.snapshot(None, [], "pending"), "attempted_at": 100}
        with patch.object(quota, "collect_lock", return_value=nullcontext()), \
                patch.object(quota, "read_json", side_effect=[previous, {}, quota.expire_agy_attempt(previous, 400)]), \
                patch.object(quota, "recent_files", return_value=[]), \
                patch.object(quota, "write_json") as write, patch.object(quota.subprocess, "Popen") as launch:
            result = quota.collect(cache, 400)
        launch.assert_not_called()
        self.assertEqual(result["antigravity"], quota.snapshot(None, [], "timeout"))
        self.assertEqual(write.call_args_list[0].args[1]["attempted_at"], 100)

    def test_error_summary_uses_only_fixed_reason_and_exit_code(self):
        unrelated = b"example-user@example.invalid example-sensitive-value"
        self.assertEqual(quota.agy_failure(1, unrelated, b"HTTP 429: " + unrelated),
                         ("rate_limited", {"reason": "agy_rate_limited", "exit_code": 1}))
        self.assertEqual(quota.agy_failure(1, unrelated, b"not logged in: " + unrelated),
                         ("not_logged_in", {"reason": "agy_authentication_required", "exit_code": 1}))
        self.assertEqual(quota.agy_failure(0, unrelated, b"", "malformed_agy_json"),
                         ("invalid_response", {"reason": "malformed_agy_json", "exit_code": 0}))

    def test_query_preserves_newer_attempt_and_honors_existing_reservation(self):
        pending = {**quota.snapshot(None, [], "pending"), "attempted_at": 200}
        deadline = time.monotonic() + quota.COLLECT_QUERY_BUDGET
        with patch.object(quota, "collect_lock", return_value=nullcontext()), \
                patch.object(quota, "read_json", return_value=pending), \
                patch.object(quota, "query_agy") as query:
            quota.refresh_agy(Path("/unused"), 201, deadline)
        query.assert_not_called()
        with patch.object(quota, "collect_lock", return_value=nullcontext()), \
                patch.object(quota, "read_json", side_effect=[{}, pending]), \
                patch.object(quota, "query_agy", return_value=(quota.snapshot(123, []), "ok", None)), \
                patch.object(quota, "write_json") as write:
            quota.refresh_agy(Path("/unused"), 100, deadline)
        write.assert_called_once_with(Path("/unused/antigravity.json"),
                                      {**quota.snapshot(None, [], "pending"), "attempted_at": 100})

    def test_due_query_returns_data_in_the_same_collect_and_throttles_next_run(self):
        cache = Path("/unused")
        previous = {**quota.snapshot(None, [], "timeout"), "attempted_at": 100}
        observed = quota.snapshot(3702, [quota.window("Group 1 · 5h", 35, None)])
        files = {cache / "antigravity.json": previous}
        with patch.object(quota, "collect_lock", side_effect=lambda _: nullcontext()), \
                patch.object(quota, "read_json", side_effect=lambda path: files.get(path, {})), \
                patch.object(quota, "recent_files", return_value=[]), \
                patch.object(quota, "write_json", side_effect=files.__setitem__), \
                patch.object(quota, "query_agy", return_value=(observed, "ok", None)) as query:
            result = quota.collect(cache, 3700)
            later = quota.collect(cache, 3745)
        query.assert_called_once_with(5.0)
        self.assertEqual(files[cache / "antigravity.json"], {**observed, "attempted_at": 3700})
        self.assertEqual(result["antigravity"], observed)
        self.assertEqual(later["antigravity"], observed)
        self.assertEqual(files[cache / "quota.json"]["antigravity"], observed)


if __name__ == "__main__":
    unittest.main()
