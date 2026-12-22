import assert from "node:assert/strict";
import test from "node:test";
import { PROVIDERS, quotaDetails, ringWindow, newestCodex, quotaColor, quotaState, ringStep } from "../mods/quota/quota.js";
import { existsSync } from "node:fs";

const now = 10000;
const reading = (percent, observed_at = now) => ({
  observed_at, status: "ok", windows: [{ label: "5h", used_percent: percent, resets_at: now + 10 }],
});

test("Quota selects the current 5h window regardless of weekly usage", () => {
  const expected = { label: "5h", used_percent: 23, resets_at: now + 10 };
  assert.equal(ringWindow([{ label: "7d", used_percent: 100 }, { label: "5h", used_percent: 100, resets_at: now },
    expected, { label: "5h", used_percent: "99" }], now), expected);
  assert.equal(ringWindow([{ label: "7d", used_percent: 90 }], now), null);
});

test("Antigravity falls back to the shortest known window and prefers any valid 5h bucket", () => {
  const week = { label: "Group 1 · 7d", used_percent: 99 };
  const selected = { label: "Group 2 · 5h", used_percent: 21 };
  const short = { label: "60 min", used_percent: 40 };
  assert.equal(ringWindow([week, short, selected], now, true), selected);
  assert.equal(ringWindow([week, short, { label: "Group 3 · Limit 1", used_percent: 100 }], now, true), short);
  assert.equal(ringWindow([week], now, true), week);
});

test("Quota thresholds are inclusive and independent from display rounding", () => {
  for (const [percent, level] of [[0, "normal"], [79.99, "normal"], [80, "warning"],
    [94.99, "warning"], [95, "critical"], [100, "critical"]]) {
    const state = quotaState(reading(percent), 1800, now);
    assert.equal(state.percent, percent);
    assert.equal(state.level, level);
  }
  assert.notEqual(quotaColor({ chrome: "#ffffff" }, "critical"), quotaColor({ chrome: "#101010" }, "critical"));
});

test("Quota uses a gray empty ring for stale readings and unreachable machines", () => {
  const stale = quotaState(reading(90, now - 1801), 1800, now);
  assert.equal(stale.percent, null);
  assert.equal(stale.level, "dim");
  assert.equal(quotaState(reading(90, now - 7200), 7200, now).level, "warning");
  assert.equal(quotaState(reading(90, now - 7201), 7200, now).level, "dim");
  assert.equal(quotaState(reading(90), 1800, now, true).level, "dim");
  assert.equal(quotaState(undefined, 1800, now).percent, null);
});

test("A fresh exhausted week adds a red dot only beside a low short-window ring", () => {
  const sample = reading(12);
  sample.windows.push({ label: "7d", used_percent: 100, resets_at: now + 30 });
  assert.equal(quotaState(sample, 1800, now).showWeeklyDot, true);
  assert.equal(quotaState(sample, 1800, now, true).showWeeklyDot, false);
  sample.windows[0].used_percent = 26;
  assert.equal(quotaState(sample, 1800, now).showWeeklyDot, false);
  assert.equal(quotaState(sample, 1800, now).weeklyExhausted, true);
  assert.equal(quotaState(sample, 1800, now + 31).weeklyExhausted, false);
});

test("Quota draws nonzero percentages with available vector assets in five-point steps", () => {
  assert.equal(ringStep(null), 0);
  assert.equal(ringStep(0), 0);
  assert.equal(ringStep(1), 5);
  assert.equal(ringStep(34), 35);
  assert.equal(ringStep(99), 95);
  assert.equal(ringStep(100), 100);
  for (let percent = 1; percent <= 100; percent++) {
    assert.ok(existsSync(new URL(`../mods/quota/rings/${ringStep(percent)}.svg`, import.meta.url)));
  }
});

test("Codex chooses the newer home without merging their windows", () => {
  assert.equal(newestCodex({ "codex-cli": reading(20, now - 10), codex: reading(90) }), "codex");
  assert.equal(newestCodex({ "codex-cli": reading(20), codex: { observed_at: null } }), "codex-cli");
  assert.equal(newestCodex({}), null);
});

test("Quota details show Chinese usage lines, a missing window, or unavailable data", () => {
  const [claude] = PROVIDERS;
  const sample = reading(24);
  assert.deepEqual(quotaDetails(claude, { claude: sample }, now),
    ["Claude", "5小时额度 已用 24%", "周额度 暂无"]);
  sample.windows.push({ label: "7d", used_percent: 72, resets_at: now + 30 });
  assert.deepEqual(quotaDetails(claude, { claude: sample }, now),
    ["Claude", "5小时额度 已用 24%", "周额度 已用 72%"]);
  assert.deepEqual(quotaDetails(claude, {}, now), ["Claude", "暂无数据"]);
  assert.deepEqual(quotaDetails(claude, { claude: sample }, now + 1801), ["Claude", "暂无数据"]);
  assert.deepEqual(quotaDetails(claude, { claude: sample }, now, true), ["Claude", "暂无数据"]);
});

test("Codex details show only the latest observation and mark exhausted weekly usage", () => {
  const [, codex] = PROVIDERS;
  const latest = reading(7);
  latest.windows.push({ label: "7d", used_percent: 100 });
  const earlier = reading(70, now - 1);
  earlier.windows.push({ label: "7d", used_percent: 50 });
  assert.deepEqual(quotaDetails(codex, { codex: { "codex-cli": earlier, codex: latest } }, now),
    ["Codex", "5小时额度 已用 7%", "周额度 已用 100%（已用完）"]);
});

test("Antigravity details fall back to the shortest and longest active windows", () => {
  const [, , antigravity] = PROVIDERS;
  const sample = { observed_at: now, status: "ok", windows: [
    { label: "60 min", used_percent: 6 },
    { label: "Group 1 · 5h", used_percent: 44, resets_at: now },
    { label: "1440 min", used_percent: 91 },
    { label: "4320 min", used_percent: 75 },
    { label: "Group 2 · Limit 1", used_percent: 99 },
  ] };
  assert.deepEqual(quotaDetails(antigravity, { antigravity: sample }, now),
    ["Antigravity", "5小时额度 已用 6%", "周额度 已用 75%"]);
  sample.windows.push({ label: "Group 2 · 5h", used_percent: 28 }, { label: "Group 1 · 7d", used_percent: 52 });
  assert.deepEqual(quotaDetails(antigravity, { antigravity: sample }, now),
    ["Antigravity", "5小时额度 已用 28%", "周额度 已用 52%"]);
});
