// SPDX-License-Identifier: Apache-2.0

export const PROVIDERS = [
  { key: "claude", initial: "C", name: "Claude", maxAge: 1800 },
  { key: "codex", initial: "X", name: "Codex", maxAge: 1800 },
  { key: "antigravity", initial: "A", name: "Antigravity", maxAge: 7200 },
];

const FIVE_HOURS = 300;
const SEVEN_DAYS = 10080;

export function windowMinutes(window) {
  const label = (window.label ?? "").split(" · ").at(-1);
  if (label === "5h") return FIVE_HOURS;
  if (label === "7d") return SEVEN_DAYS;
  const minutes = /^(\d+) min$/.exec(label);
  return minutes && Number(minutes[1]) > 0 ? Number(minutes[1]) : null;
}

function active(window, now) {
  return Number.isFinite(window.used_percent) && window.used_percent >= 0 &&
    (!Number.isFinite(window.resets_at) || window.resets_at > now);
}

export function ringWindow(windows, now, shortestFallback = false) {
  let selected = null;
  let rank = Infinity;
  for (const window of windows ?? []) {
    const minutes = windowMinutes(window);
    if (minutes === null || (!shortestFallback && minutes !== FIVE_HOURS) || !active(window, now)) continue;
    const preference = minutes === FIVE_HOURS ? 0 : minutes;
    if (preference < rank || (preference === rank && window.used_percent > selected.used_percent)) {
      selected = window;
      rank = preference;
    }
  }
  return selected;
}

function isFresh(reading, maxAge, now, offline) {
  const observed = reading?.observed_at;
  return !offline && Number.isFinite(observed) && now - observed <= maxAge &&
    ["ok", "pending"].includes(reading?.status);
}

export function quotaState(reading, maxAge, now, offline = false, shortestFallback = false) {
  const window = ringWindow(reading?.windows, now, shortestFallback);
  const fresh = isFresh(reading, maxAge, now, offline);
  const percent = fresh ? window?.used_percent ?? null : null;
  const weeklyExhausted = fresh && (reading.windows ?? []).some(item =>
    windowMinutes(item) === SEVEN_DAYS && item.used_percent >= 100 && active(item, now));
  const level = percent === null ? "dim" : percent >= 95 ? "critical" : percent >= 80 ? "warning" : "normal";
  return { level, percent, window, weeklyExhausted, showWeeklyDot: weeklyExhausted && percent !== null && percent <= 25 };
}

export function ringStep(percent) {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  if (percent >= 100) return 100;
  return Math.max(5, Math.min(95, Math.round(percent / 5) * 5));
}

export function newestCodex(sources) {
  const names = ["codex-cli", "codex"];
  return names.reduce((latest, name) => {
    const observed = sources?.[name]?.observed_at;
    if (!Number.isFinite(observed)) return latest;
    return latest === null || observed > sources[latest].observed_at ? name : latest;
  }, null);
}

export function providerReading(data, key) {
  return key === "codex" ? data?.codex?.[newestCodex(data?.codex)] : data?.[key];
}

function weeklyWindow(windows, now, longestFallback) {
  let selected = null;
  let rank = -1;
  for (const window of windows ?? []) {
    const minutes = windowMinutes(window);
    if (minutes === null || (!longestFallback && minutes !== SEVEN_DAYS) || !active(window, now)) continue;
    const preference = minutes === SEVEN_DAYS ? Infinity : minutes;
    if (preference > rank || (preference === rank && window.used_percent > selected.used_percent)) {
      selected = window;
      rank = preference;
    }
  }
  return selected;
}

export function quotaDetails(provider, data, now, offline = false) {
  const reading = providerReading(data, provider.key);
  const title = [provider.name];
  if (!isFresh(reading, provider.maxAge, now, offline)) return [...title, "暂无数据"];
  const fallback = provider.key === "antigravity";
  const short = ringWindow(reading.windows, now, fallback);
  const week = weeklyWindow(reading.windows, now, fallback);
  if (!short && !week) return [...title, "暂无数据"];
  const usage = window => window ? `已用 ${window.used_percent}%` : "暂无";
  return [
    ...title,
    `5小时额度 ${usage(short)}`,
    `周额度 ${usage(week)}${week?.used_percent >= 100 ? "（已用完）" : ""}`,
  ];
}

export function quotaColor(t, level) {
  const chrome = /^#[0-9a-f]{6}/i.test(t.chrome) ? t.chrome : "#15171a";
  const [r, g, b] = [1, 3, 5].map(i => parseInt(chrome.slice(i, i + 2), 16));
  const light = (r * 299 + g * 587 + b * 114) / 1000 > 140;
  if (level === "critical") return light ? "#a81f2b" : "#ff747b";
  if (level === "warning") return light ? "#924006" : "#ffad62";
  return level === "dim" ? t.dim : t.accent;
}
