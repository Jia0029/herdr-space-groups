// SPDX-License-Identifier: Apache-2.0

const SEP = "·";
const DRAG_THRESHOLD = 4;

// Keep the machine-order key and ordering rules identical in both mods.
export const MACHINE_ORDER_KEY = "space-groups.machine-order";

export function orderMachines(names, saved) {
  const available = new Set(names);
  const order = new Set();
  for (const key of Array.isArray(saved) ? saved : []) {
    if (typeof key !== "string") continue;
    const name = key === "" ? null : key;
    order.add(name);
  }
  if (available.has(null)) order.add(null);
  const missing = [...available].filter(name => name !== null && !order.has(name)).sort();
  const savedOrder = [...order];
  const localAt = savedOrder.indexOf(null);
  savedOrder.splice(localAt < 0 ? savedOrder.length : localAt, 0, ...missing);
  return savedOrder.filter(name => available.has(name));
}

export function agentMachine(agent, space) {
  if (space) return space.machine ?? null;
  const slash = agent.address.indexOf("/");
  return slash < 0 ? null : agent.address.slice(0, slash);
}

export function machineChips(agents, kids, listed, spaceById, savedOrder) {
  const machines = new Map();
  for (const agent of agents) {
    const machine = agentMachine(agent, spaceById.get(agent.space));
    if (!machines.has(machine)) machines.set(machine, new Map());
    machines.get(machine).set(agent.address, agent);
  }
  return orderMachines(machines.keys(), savedOrder).map(machine => {
    const members = machines.get(machine);
    const nested = new Set();
    let working = false, blocked = false;
    for (const agent of members.values()) {
      working ||= agent.status === "working";
      blocked ||= agent.status === "blocked";
      for (const { t: kid } of kids.get(agent.address) ?? []) {
        if (kid.state !== "live" || kid.address === agent.address) continue;
        if (agentMachine(kid, spaceById.get(kid.space)) !== machine) continue;
        nested.add(kid.address);
        const status = kidStatus(kid, listed);
        working ||= status === "working";
        blocked ||= status === "blocked";
      }
    }
    const count = [...members.keys()].filter(address => !nested.has(address)).length;
    return { machine, count, working, blocked };
  });
}

export function effectiveHiddenMachines(machines, hidden) {
  if (!machines.length || machines.some(machine => !hidden.has(machine))) return hidden;
  // Keep the list usable when the last visible machine disconnects.
  const effective = new Set(hidden);
  effective.delete(machines[0]);
  return effective;
}

export function machineFilterSummary(chips, hidden) {
  const visible = chips.filter(chip => !hidden.has(chip.machine));
  const label = visible.length === chips.length ? "All"
    : visible.length === 1 ? visible[0].machine ?? "This computer"
    : `${visible.length}/${chips.length}`;
  return {
    label,
    working: chips.some(chip => hidden.has(chip.machine) && chip.working),
    blocked: chips.some(chip => hidden.has(chip.machine) && chip.blocked),
  };
}

export function toggleHiddenMachine(machines, hidden, machine) {
  if (!machines.includes(machine)) return null;
  const next = new Set(effectiveHiddenMachines(machines, hidden));
  if (next.delete(machine)) return next;
  if (!machines.some(other => other !== machine && !next.has(other))) return null;
  next.add(machine);
  return next;
}

export function filterMachineAgents(agents, spaceById, hidden) {
  return agents.filter(agent => !hidden.has(agentMachine(agent, spaceById.get(agent.space))));
}

export function machineSections(groups, saved) {
  const buckets = new Map();
  for (const group of groups) {
    if (!buckets.has(group.machine)) buckets.set(group.machine, []);
    buckets.get(group.machine).push(group);
  }
  return orderMachines(buckets.keys(), saved).map(machine => ({
    machine, groups: buckets.get(machine),
    title: buckets.size > 1 ? machine ?? "This computer" : null,
  }));
}

// Keep this split consistent with space-groups/groups.js. Each mod installs independently.
export function splitName(space) {
  const name = space?.name ?? "";
  const at = space?.named ? name.indexOf(SEP) : -1;
  if (at < 0) return { group: null, label: name };
  return { group: name.slice(0, at).trim(), label: name.slice(at + SEP.length).trim() };
}

function spaceGroupId(space, spaceId, group = splitName(space).group) {
  return group === null ? `sp-${spaceId}` : `prefix-${JSON.stringify([space.machine ?? null, group])}`;
}

export function groupAgents(agents, spaceById) {
  const groups = new Map();
  for (const agent of agents) {
    const space = spaceById.get(agent.space);
    const { group } = splitName(space);
    const id = spaceGroupId(space, agent.space, group);
    if (!groups.has(id)) {
      const label = group === null ? agent.space_name || space?.name || "" : group || "(empty group)";
      groups.set(id, { id, label, status: null, machine: agentMachine(agent, space), members: [] });
    }
    groups.get(id).members.push(agent);
  }
  return [...groups.values()];
}

// A sub-agent without a pane uses its raw status. Sub-agents never report a separate Done.
export function kidStatus(k, listed) {
  const status = listed.get(k.address) ?? k.status;
  return status === "error" ? "blocked" : status === "done" ? "idle" : status;
}

export function countGroupStatuses(members, kids, listed) {
  const memberStatus = new Map();
  // Each tree list already includes live descendants at every depth.
  const descendants = new Set();
  const workingParents = new Set();
  for (const { address, status } of members) {
    if (memberStatus.has(address)) continue;
    memberStatus.set(address, status);
    for (const { t: kid } of kids.get(address) ?? []) {
      if (kid.state !== "live" || kid.address === address) continue;
      descendants.add(kid.address);
      if (kidStatus(kid, listed) === "working") workingParents.add(address);
    }
  }
  const counts = { working: 0, done: 0 };
  for (const [address, status] of memberStatus) {
    if (descendants.has(address)) continue;
    if (status === "working" || workingParents.has(address)) counts.working++;
    else if (status === "done") counts.done++;
  }
  return counts;
}

function rgb(hex) {
  if (typeof hex !== "string" || !/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(hex)) return null;
  return hex.slice(1, 7).match(/../g).map((part) => parseInt(part, 16));
}

const luminance = (channels) => channels.reduce((sum, channel, i) => {
  const c = channel / 255;
  return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
}, 0);

const mix = (base, color, alpha) => base.map((channel, i) => channel * (1 - alpha) + color[i] * alpha);
const hexColor = (channels) => "#" + channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
const contrast = (a, b) => {
  const first = luminance(a) + 0.05;
  const second = luminance(b) + 0.05;
  return Math.max(first, second) / Math.min(first, second);
};

function overChrome(token, chrome) {
  const color = rgb(token);
  if (!color) return null;
  const alpha = token.length === 9 ? parseInt(token.slice(7), 16) / 255 : 1;
  return mix(chrome, color, alpha);
}

export function groupFrameColor(t) {
  const chrome = rgb(t.chrome) ?? [24, 26, 29];
  for (const token of [t.input, t.border]) {
    const color = overChrome(token, chrome);
    if (!color) continue;
    const ratio = contrast(chrome, color);
    if (ratio >= 1.55 && ratio <= 2.8 && Math.max(...color) - Math.min(...color) <= 32) return token;
  }
  const neutral = luminance(chrome) < 0.18 ? 255 : 0;
  return hexColor(mix(chrome, [neutral, neutral, neutral], 0.28));
}

export function groupHeadingBackground(t, statusColor) {
  const chrome = rgb(t.chrome) ?? [24, 26, 29];
  const status = rgb(statusColor);
  if (status) return {
    normal: hexColor(mix(chrome, status, 0.10)),
    hover: hexColor(mix(chrome, status, 0.17)),
  };
  const neutral = luminance(chrome) < 0.18 ? 255 : 0;
  const ink = [neutral, neutral, neutral];
  const raised = overChrome(t.raised, chrome);
  const ratio = raised ? contrast(chrome, raised) : 0;
  const background = ratio >= 1.08 && ratio <= 1.4 ? raised : mix(chrome, ink, 0.06);
  return { normal: hexColor(background), hover: hexColor(mix(background, ink, 0.04)) };
}

export function groupBadgeColor(t, status, rowColor) {
  const working = status === "working";
  const chrome = rgb(t.chrome);
  const dark = !chrome || luminance(chrome) < 0.19;
  const fallback = working ? (dark ? "#8cbcff" : "#174b95") : (dark ? "#79dfa1" : "#176038");
  if (!chrome) return fallback;

  for (const token of working ? [t.working, t.accent] : [t.done]) {
    const color = rgb(token);
    if (!color || token.length !== 7) continue;
    const [r, g, b] = color;
    const rightHue = working ? b > g + 16 && g >= r : g > Math.max(r, b) + 16;
    if (!rightHue) continue;
    const row = rgb(rowColor) ?? color;
    // Contrast against the two tints composited on the sidebar.
    const fill = mix(mix(chrome, row, 0.10), color, 0.14);
    if (contrast(color, fill) >= 4.5) return token;
  }
  return fallback;
}

export function groupHeadingLayout({ width, framed, foldedCount, hasNews, blocked, badges }) {
  const height = 30;
  const paddingX = framed ? 10 : 8;
  // List padding, scrollbar and two frame edges, followed by heading padding and controls.
  const listInsets = 16 + 8 + (framed ? 2 : 0);
  const headingWidth = 2 * paddingX + 11 + 36 + 8;
  const foldedWidth = (foldedCount === null ? 0 : 4 + String(foldedCount).length * 8)
    + (hasNews ? 4 + 6 : 0) + (blocked ? 4 + 14 : 0);
  const badgeRoom = width - listInsets - headingWidth - foldedWidth;
  const double = badges.length === 2;
  const compactWidth = badges.reduce((sum, badge) => sum + badge.width, 0) + (double ? 3 : 0);
  const fullWidth = badges.reduce((sum, badge) => sum + badge.labelWidth, compactWidth);
  return {
    height, paddingX,
    showLabel: fullWidth <= badgeRoom,
    stacked: double && compactWidth > badgeRoom,
  };
}

export function spacesWithMultipleAgents(agents) {
  const seen = new Set();
  const repeated = new Set();
  for (const { space } of agents) {
    if (seen.has(space)) repeated.add(space);
    seen.add(space);
  }
  return repeated;
}

// Keep the threshold, row halves and simulated move indexes consistent with
// space-groups/groups.js. These moves preserve names and use group headers.
export function exceedsDragThreshold(start, position) {
  return Math.max(Math.abs(position.x - start.x), Math.abs(position.y - start.y)) > DRAG_THRESHOLD;
}

export function rowPlacement({ local_position, bounds }) {
  const y = local_position?.y;
  const height = bounds?.height;
  if (!Number.isFinite(y) || !Number.isFinite(height) || height <= 0) return undefined;
  return y < height / 2 ? "before" : "after";
}

export function groupMoveApplied(spaces, { machine, ids, anchor, after }) {
  const order = spaces.filter((s) => (s.machine ?? null) === machine).map((s) => s.id);
  const at = order.indexOf(anchor);
  const start = after ? at + 1 : at - ids.length;
  return at >= 0 && start >= 0 && ids.every((id, i) => order[start + i] === id);
}

export function planGroupMove(spaces, sourceId, targetId, placement) {
  if (sourceId === targetId || (placement !== "before" && placement !== "after")) return null;
  const source = [], target = [];
  for (const s of spaces) {
    const id = spaceGroupId(s, s.id);
    if (id === sourceId) source.push(s);
    else if (id === targetId) target.push(s);
  }
  if (!source.length || !target.length) return null;
  const machine = source[0].machine ?? null;
  if (machine !== (target[0].machine ?? null)) return null;
  const after = placement === "after";
  const anchor = (after ? target[target.length - 1] : target[0]).id;
  const ids = source.map((s) => s.id);
  const expected = { machine, ids, anchor, after };
  const commands = [];
  if (!groupMoveApplied(spaces, expected)) {
    const order = spaces.map((s) => s.id);
    for (const id of after ? [...ids].reverse() : ids) {
      const from = order.indexOf(id);
      order.splice(from, 1);
      const to = order.indexOf(anchor) + (after ? 1 : 0);
      order.splice(to, 0, id);
      if (from !== to) commands.push({ id, index: to + 1 });
    }
  }
  return { commands, expected };
}

// Keep done and idle together for the shipped elapsed time, and track the
// actual transition separately for the folded group's attention indicator.
export function trackAgentState(previous, status, now) {
  if (previous && previous.status === status) return previous;
  const s = status === "done" ? "idle" : status;
  return { s, at: previous?.s === s ? previous.at : now, status, statusAt: now };
}

export function toggleGroupFold(folded, id, now) {
  const next = new Map(folded);
  if (!next.delete(id)) next.set(id, now);
  return next;
}

export function allGroupsFolded(folded, ids) {
  return ids.length > 0 && ids.every(id => folded.has(id));
}

export function toggleVisibleGroupFolds(folded, ids, now) {
  const expand = allGroupsFolded(folded, ids);
  const next = new Map(folded);
  for (const id of ids) {
    if (expand) next.delete(id);
    else if (!next.has(id)) next.set(id, now);
  }
  return next;
}

export function hasNewAttention(addresses, changed, foldedAt) {
  if (foldedAt === undefined) return false;
  return addresses.some((address) => {
    const entry = changed[address];
    return (entry?.status === "done" || entry?.status === "blocked") && entry.statusAt > foldedAt;
  });
}
