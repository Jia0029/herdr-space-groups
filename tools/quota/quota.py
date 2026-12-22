#!/usr/bin/env python3
"""Collect subscription quotas without opening a session or exporting credentials."""

from contextlib import contextmanager
from datetime import datetime
import fcntl
import json
import math
import os
from pathlib import Path
import platform
import re
import signal
import subprocess
import sys
import tempfile
import time


AGY_INTERVAL = 3600
AGY_PENDING_TIMEOUT = 300
# Leave room for interpreter startup, result writes and Herdr's 8 s exec deadline.
COLLECT_QUERY_BUDGET = 6.0
AGY_QUERY_TIMEOUT = 5.0
AGY = Path.home() / ".local/bin/agy"
TAIL_BYTES = 512 * 1024
RECENT_FILES = 32
LABEL = re.compile(r"(?:5h|7d|Primary|Secondary|[1-9][0-9]{0,4} min|Group [1-9][0-9]? · (?:5h|7d|Limit [1-9][0-9]?))")
STATUSES = ("ok", "missing", "pending", "unavailable", "timeout", "rate_limited", "not_logged_in", "invalid_response")


def mapping(value):
    return value if isinstance(value, dict) else {}


def array(value):
    return value if isinstance(value, list) else []


def number(value):
    if type(value) not in (int, float):
        return None
    try:
        return value if math.isfinite(value) else None
    except OverflowError:
        return None


def timestamp(value):
    numeric = number(value)
    if numeric is not None:
        return numeric if 0 < numeric <= 253402300799 else None
    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return timestamp(dt.timestamp()) if dt.tzinfo else None
        except (ValueError, OverflowError, OSError):
            pass
    return None


def window(label, used, resets):
    used = number(used)
    if used is None or not 0 <= used <= 100:
        return None
    return {"label": label, "used_percent": round(used, 2), "resets_at": timestamp(resets)}


def snapshot(observed_at, windows, status="ok"):
    return {"observed_at": observed_at, "status": status, "windows": [item for item in windows if item]}


def parse_claude(payload, now):
    rates = mapping(mapping(payload).get("rate_limits"))
    windows = []
    for key, label in (("five_hour", "5h"), ("seven_day", "7d")):
        item = mapping(rates.get(key))
        windows.append(window(label, item.get("used_percentage"), item.get("resets_at")))
    return snapshot(now, windows) if any(windows) else None


def recent_files(root):
    found = []
    for path in root.glob("*/*/*/rollout-*.jsonl"):
        try:
            found.append((path.stat().st_mtime_ns, path))
        except OSError:
            continue
    return [path for _, path in sorted(found, reverse=True)[:RECENT_FILES]]


def tail(path):
    with path.open("rb") as stream:
        size = os.fstat(stream.fileno()).st_size
        offset = max(0, size - TAIL_BYTES)
        if offset:
            stream.seek(offset - 1)
            if stream.read(1) != b"\n":
                stream.readline()
        yield from stream.read(TAIL_BYTES).splitlines()


def codex_windows(rates):
    windows = []
    for key in ("primary", "secondary"):
        data = mapping(rates.get(key))
        minutes = number(data.get("window_minutes"))
        label = {300: "5h", 10080: "7d"}.get(minutes)
        if label is None:
            label = f"{int(minutes)} min" if minutes is not None and 1 <= minutes <= 99999 else key.title()
        windows.append(window(label, data.get("used_percent"), data.get("resets_at")))
    return [item for item in windows if item]


def latest_codex(paths):
    latest = snapshot(None, [], "missing")
    for path in paths:
        try:
            for raw in tail(path):
                if b'"token_count"' not in raw or b'"rate_limits"' not in raw:
                    continue
                try:
                    event = mapping(json.loads(raw))
                except (ValueError, UnicodeError):
                    continue
                payload = mapping(event.get("payload"))
                if event.get("type") != "event_msg" or payload.get("type") != "token_count":
                    continue
                rates = mapping(payload.get("rate_limits"))
                if rates.get("limit_id") not in (None, "codex"):
                    continue
                observed = timestamp(event.get("timestamp"))
                windows = codex_windows(rates)
                if observed and windows and observed > (latest["observed_at"] or 0):
                    latest = snapshot(observed, windows)
        except OSError:
            continue
    return latest


def parse_agy(payload, now):
    payload = mapping(payload)
    command = mapping(payload.get("command"))
    if str(payload.get("status", "success")).lower() not in ("success", "ok") or command.get("name", "usage") != "usage":
        return None
    groups = array(mapping(command.get("data", payload)).get("groups"))
    windows = []
    for group_index, group in enumerate(groups[:20], 1):
        for index, value in enumerate(array(mapping(group).get("buckets"))[:20], 1):
            item = mapping(value)
            if item.get("disabled"):
                continue
            fraction = number(item.get("remaining_fraction", item.get("remainingFraction")))
            if fraction is None or not 0 <= fraction <= 1:
                continue
            period = item.get("window")
            label = "5h" if period == "5h" else "7d" if period in ("weekly", "7d") else f"Limit {index}"
            resets = item.get("reset_time", item.get("resetTime"))
            windows.append(window(f"Group {group_index} · {label}", (1 - fraction) * 100, resets))
    return snapshot(now, windows) if windows else None


def agy_due(previous, now):
    attempted = timestamp(previous.get("attempted_at"))
    return attempted is None or now - attempted >= AGY_INTERVAL


def expire_agy_attempt(previous, now):
    attempted = timestamp(previous.get("attempted_at"))
    if previous.get("status") != "pending" or (attempted is not None and now - attempted < AGY_PENDING_TIMEOUT):
        return previous
    return {**cached_snapshot(previous), "attempted_at": attempted, "status": "timeout",
            "error_summary": {"reason": "worker_missing_result"}}


def read_json(path):
    try:
        with path.open("rb") as stream:
            return mapping(json.loads(stream.read(128 * 1024)))
    except (OSError, ValueError):
        return {}


def write_json(path, value):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
        json.dump(value, temp, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        temp.write("\n")
    os.replace(temp.name, path)


def cached_snapshot(value):
    value = mapping(value)
    status = value.get("status")
    windows = []
    for element in array(value.get("windows")):
        item = mapping(element)
        label = item.get("label")
        if isinstance(label, str) and LABEL.fullmatch(label):
            windows.append(window(label, item.get("used_percent"), item.get("resets_at")))
    return snapshot(timestamp(value.get("observed_at")), windows, status if status in STATUSES else "missing")


def agy_failure(code, output, error, response_reason=None):
    # Persist only locally defined reasons and numeric process status.
    diagnostic = (error + b"\n" + output).lower()
    if re.search(rb"\b429\b|too many requests|rate[- ]limit", diagnostic):
        status, reason = "rate_limited", "agy_rate_limited"
    elif re.search(rb"\b401\b|not logged in|not authenticated|sign in|unauthenticated", diagnostic):
        status, reason = "not_logged_in", "agy_authentication_required"
    elif code == 0:
        status, reason = "invalid_response", response_reason or "no_usable_quota_buckets"
    else:
        status, reason = "unavailable", "agy_nonzero_exit"
    return status, {"reason": reason, "exit_code": code}


def query_agy(timeout):
    env = dict(os.environ, AGY_CLI_DISABLE_AUTO_UPDATE="true", BROWSER="/usr/bin/false")
    try:
        with subprocess.Popen([str(AGY), "usage", "--json"], cwd="/", env=env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True) as process:
            try:
                output, err = process.communicate(timeout=timeout)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()
                return None, "timeout", {"reason": "agy_deadline_exceeded", "timeout_seconds": timeout}
            response_reason = None
            if process.returncode == 0:
                try:
                    payload = json.loads(output)
                except (ValueError, RecursionError):
                    response_reason = "malformed_agy_json"
                else:
                    result = parse_agy(payload, int(time.time()))
                    if result:
                        return result, "ok", None
                    response_status = mapping(payload).get("status")
                    if response_status is not None and str(response_status).lower() not in ("success", "ok"):
                        response_reason = "agy_reported_failure"
            status, diagnostic = agy_failure(process.returncode, output, err, response_reason)
            return None, status, diagnostic
    except OSError:
        return None, "unavailable", {"reason": "agy_launch_failed"}


@contextmanager
def collect_lock(cache):
    with (cache / "collect.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def refresh_agy(cache, now, deadline):
    path = cache / "antigravity.json"
    with collect_lock(cache):
        previous = read_json(path)
        state = expire_agy_attempt(previous, now)
        if state is not previous:
            write_json(path, state)
        remaining = deadline - time.monotonic()
        if not agy_due(state, now) or remaining < AGY_QUERY_TIMEOUT:
            return
        write_json(path, {**cached_snapshot(state), "attempted_at": now, "status": "pending"})

    # Herdr cleans up descendants when exec returns, even from a new session.
    result, status, diagnostic = query_agy(AGY_QUERY_TIMEOUT)
    value = {**(result or cached_snapshot(state)), "status": status, "attempted_at": now}
    if diagnostic:
        value["error_summary"] = diagnostic
    with collect_lock(cache):
        current = read_json(path)
        if current.get("attempted_at") == now and current.get("status") == "pending":
            write_json(path, value)


def cache_dir():
    cache = Path.home() / ".cache/herdr-quota"
    cache.mkdir(parents=True, mode=0o700, exist_ok=True)
    return cache


def collect(cache, now):
    deadline = time.monotonic() + COLLECT_QUERY_BUDGET
    agy_file = cache / "antigravity.json"
    refresh_agy(cache, now, deadline)
    codex = {
        name: latest_codex(recent_files(Path.home() / home / "sessions"))
        for name, home in (("codex-cli", ".codex-cli"), ("codex", ".codex"))
    }
    with collect_lock(cache):
        payload = {
            "version": 1,
            "collected_at": now,
            "claude": cached_snapshot(read_json(cache / "claude.json")),
            "codex": codex,
            "antigravity": cached_snapshot(read_json(agy_file)),
        }
        write_json(cache / "quota.json", payload)
        return payload


def claude_status(cache, stream, now):
    try:
        value = parse_claude(json.load(stream), now)
        if value:
            write_json(cache / "claude.json", value)
    except (OSError, ValueError, UnicodeError):
        pass


def main(argv):
    action = argv[1] if len(argv) >= 2 else None
    now = int(time.time())
    if action == "claude":
        try:
            cache = Path(argv[3]) if len(argv) == 4 and argv[2] == "--cache-dir" else cache_dir()
            claude_status(cache, sys.stdin, now)
        except OSError:
            pass
        finally:
            label = platform.node().split(".", 1)[0]
            print(f"🖥 {label}".rstrip(), end="")
    elif action == "collect":
        print(json.dumps(collect(cache_dir(), now), ensure_ascii=False))
    else:
        raise SystemExit("Usage: quota.py collect | claude")


if __name__ == "__main__":
    main(sys.argv)
