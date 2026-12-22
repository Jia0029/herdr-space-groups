// SPDX-License-Identifier: Apache-2.0
// Adapted from the Herdr 0.1.16 built-in agents mod (github.com/herdrdev/herdr-app).
// Changes: per-machine space-prefix groups, short space labels, persistent
// group folds and an attention dot for new done/blocked states. See NOTICE.
//
// Agents in grouped or priority views; parents take their most urgent sub-agent's place.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout, notify } from "herdr";
import { allGroupsFolded, countGroupStatuses, effectiveHiddenMachines, exceedsDragThreshold, filterMachineAgents, groupAgents, groupBadgeColor, groupFrameColor, groupHeadingBackground, groupHeadingLayout, groupMoveApplied, hasNewAttention, kidStatus, machineChips, machineFilterSummary, machineSections, MACHINE_ORDER_KEY, planGroupMove, rowPlacement, spacesWithMultipleAgents, splitName, toggleGroupFold, toggleHiddenMachine, toggleVisibleGroupFolds, trackAgentState } from "./agentgroups.js";

const SORT_KEY = "agent-groups.sort";
const FOLDED_KEY = "agent-groups.folded";
const HIDDEN_MACHINES_KEY = "agent-groups.hidden-machines";
const MACHINE_MENU_UPDATE_KEY = "agent-groups.machine-menu-update";

function hiddenMachineSet(value) {
  return new Set(Array.isArray(value) ? value.filter(machine => machine === null ||
    (typeof machine === "string" && machine.length)) : []);
}

function machineSignals(el, t, { working, blocked }) {
  return el
    .when(working, (item) => item.child(svg("mods/workspace-chrome/spinner.svg")
      .size(10).flex_none().text_color(groupBadgeColor(t, "working")).spin(900)))
    .when(blocked, (item) => item.child(div().flex_none().font_bold().text_color(t.blocked).child("!")));
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const sidebarWidth = () => find(layout(), "sidebar")?.size?.px ?? Infinity;
const narrow = () => sidebarWidth() < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared(SORT_KEY)) ?? SORTS[0];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

const GROUP_BADGES = [
  { status: "working", label: "工作中", icon: "spinner" },
  { status: "done", label: "完成", icon: "check" },
];
const GROUP_RADIUS = 8;
const GROUP_GAP = 8;

function groupBadge(id, badge, showLabel, stacked) {
  const label = `${badge.count} ${badge.label}`;
  return h_flex().id(`${id}-badge-${badge.status}`).tooltip(label)
    .flex_none().w(badge.width + (showLabel ? badge.labelWidth : 0)).h(stacked ? 12 : 17)
    .when(stacked, (el) => el.line_height("12px"))
    .gap(2).items_center().justify_center().rounded(5)
    .bg(badge.color + "24").text_color(badge.color).text_size(10.5)
    .child(svg(`mods/workspace-chrome/${badge.icon}.svg`).size(10).flex_none()
      .text_color(badge.color).when(badge.status === "working", (el) => el.spin(900)))
    .child(showLabel ? label : String(badge.count));
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Agents extends View {
  init(_props, cx) {
    const options = props();
    if (options?.sortMenu) return;
    if (options?.machineMenu) {
      this.hiddenMachines = hiddenMachineSet(options.hiddenMachines);
      return;
    }
    this.folded = new Set();
    this.machineMenuOwner = `${Date.now()}-${Math.random()}`;
    this.hiddenMachines = new Set();
    try {
      this.hiddenMachines = hiddenMachineSet(JSON.parse(localStorage.getItem(HIDDEN_MACHINES_KEY) ?? "[]"));
    } catch { /* Keep the default when local storage is unavailable or invalid. */ }
    try { this.foldedAt = new Map(JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]")); } catch { this.foldedAt = new Map(); }
    this.drag = null;
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    cx.timer.every(30000, (cx) => cx.notify());
  }

  track(observed, now) {
    let dirty = false;
    for (const [address, status] of observed) {
      const previous = this.changed[address];
      const next = trackAgentState(previous, status, now);
      if (next === previous) continue;
      this.changed[address] = next;
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    for (const [k, c] of Object.entries(this.changed)) if (!observed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  foldGroup(id) {
    this.saveGroupFolds(toggleGroupFold(this.foldedAt, id, Date.now()));
  }

  saveGroupFolds(folded) {
    this.foldedAt = folded;
    localStorage.setItem(FOLDED_KEY, JSON.stringify([...this.foldedAt]));
  }

  foldAllButton(t, ids) {
    const expand = allGroupsFolded(this.foldedAt, ids);
    const up = "mods/agent-groups/chevron-up.svg";
    const down = "mods/workspace-chrome/chevron-down.svg";
    return v_flex().id("ag-toggle-all-groups").w(14).h(18).flex_none()
      .items_center().justify_center().text_color(t.dim).cursor_pointer()
      .hover(s => s.text_color(t.foreground))
      .tooltip(expand ? "Expand all groups" : "Collapse all groups")
      .on_click((_e, cx) => {
        this.saveGroupFolds(toggleVisibleGroupFolds(this.foldedAt, ids, Date.now()));
        cx.notify();
      })
      .child(svg(expand ? up : down).size(9).flex_none())
      .child(svg(expand ? down : up).size(9).flex_none().mt(-2));
  }

  trackGroupDrag(el, id) {
    return el
      .on_mouse_down("left", (e) => {
        this.drag = { id, start: e.position, moved: false, over: null };
      })
      .on_mouse_move((e, cx) => {
        if (!this.drag) return;
        cx.stop_propagation();
        this.moveGroupDrag(e, cx, id);
      })
      .on_mouse_up("left", (e, cx) => this.finishGroupDrag(e, cx, id));
  }

  moveGroupDrag(e, cx, id) {
    const drag = this.drag;
    if (!drag) return;
    const wasMoving = drag.moved;
    drag.moved ||= exceedsDragThreshold(drag.start, e.position);
    if (!drag.moved) return;
    const placement = id ? rowPlacement(e) : undefined;
    if (drag.over?.id === id && drag.over?.placement === placement) return;
    const plan = placement && planGroupMove(spaces(), drag.id, id, placement);
    if (wasMoving && !drag.over && !plan) return;
    drag.over = plan ? { id, placement } : null;
    cx.notify();
  }

  finishGroupDrag(e, cx, id) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    cx.stop_propagation();
    cx.notify();
    const moved = drag.moved || exceedsDragThreshold(drag.start, e.position);
    if (!moved) {
      if (drag.id === id) this.foldGroup(id);
      return;
    }
    const placement = drag.over?.id === id ? drag.over.placement : rowPlacement(e);
    const plan = planGroupMove(spaces(), drag.id, id, placement);
    if (!plan?.commands.length) return;
    for (const args of plan.commands) run("space.move", args);
    this.verifyGroupMove(plan.expected, Date.now() + 2000, cx);
  }

  cancelGroupDrag(cx) {
    if (!this.drag) return;
    this.drag = null;
    cx.notify();
  }

  verifyGroupMove(expected, deadline, cx) {
    if (groupMoveApplied(spaces(), expected)) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      notify({ title: "Group move failed", body: "The new space order was not confirmed.", level: "error" });
      return;
    }
    cx.timer.after(Math.min(100, remaining), (cx) => this.verifyGroupMove(expected, deadline, cx));
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared(SORT_KEY, s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  machineFilterButton(t, chips, hidden) {
    const summary = machineFilterSummary(chips, hidden);
    const activity = [summary.working ? "Hidden machine working" : "", summary.blocked ? "Hidden machine needs you" : ""].filter(Boolean);
    const button = h_flex().id("ag-machine-filter").h(20).min_w(0).max_w(126)
      .px(5).gap(3).items_center().rounded(5).bg(t.raised).text_color(t.foreground)
      .text_size(10.5).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip([`Filter machines · ${summary.label}`, ...activity].join(" · "))
      .on_click(() => openOverlay({
        mod: "agent-groups", kind: "popup", width: 240, height: Math.min(290, 34 + chips.length * 30),
        props: { machineMenu: true, owner: this.machineMenuOwner, hiddenMachines: [...this.hiddenMachines] },
      }))
      .child(div().min_w(0).truncate().child(summary.label));
    return machineSignals(button, t, summary)
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(9).flex_none().text_color(t.muted));
  }

  machineMenu(t, chips, machines, hidden) {
    const visibleCount = machines.filter(machine => !hidden.has(machine)).length;
    return v_flex().id("ag-machine-menu").size_full().p(5).bg(t.popover).text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.muted).child("Filter machines"))
      .child(v_flex().id("ag-machine-menu-rows").flex_1().min_h(0).overflow_y_scrollbar()
      .children(chips.map(({ machine, count, working, blocked }) => {
        const label = machine ?? "This computer";
        const shown = !hidden.has(machine);
        const locked = shown && visibleCount === 1;
        const action = locked ? "At least one machine must remain visible" : shown ? "Click to hide" : "Click to show";
        const signals = !shown ? [working ? "Working" : "", blocked ? "Needs you" : ""].filter(Boolean) : [];
        const row = h_flex().id(`ag-machine-option-${JSON.stringify(machine)}`)
          .h(30).flex_none().px(8).gap(7).items_center().rounded(6)
          .text_color(locked ? t.dim : shown ? t.foreground : t.muted)
          .tooltip([`${label} · ${count}`, ...signals, action].join(" · "))
          .when(!locked, (el) => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => {
            const next = toggleHiddenMachine(machines, this.hiddenMachines, machine);
            if (!next) return;
            this.hiddenMachines = next;
            setShared(MACHINE_MENU_UPDATE_KEY, { owner: props().owner, hidden: [...next] });
            cx.notify();
          }))
          .child(div().size(14).flex_none().when(shown, (el) => el.child(
            svg("mods/workspace-chrome/check.svg").size(14).text_color(locked ? t.dim : t.accent))))
          .child(div().flex_1().min_w(0).truncate().child(label))
          .child(div().flex_none().font_semibold().child(String(count)));
        return shown ? row : machineSignals(row, t, { working, blocked });
      })));
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  subRow(t, s, shown, compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .gap(0)
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address)))
      .children(s.lines.map(l => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), el => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(this.status(t, { status: st }, compact));
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false, workingColor = null) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(workingColor ?? groupBadgeColor(t, "working")).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    // Idle: a ring; done: a dot.
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render(cx) {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    const machineMenu = Boolean(props()?.machineMenu);
    if (!machineMenu) {
      // Popups have their own storage scope. The owning panel persists the
      // one-shot update under its original localStorage key.
      const update = shared(MACHINE_MENU_UPDATE_KEY);
      if (update && update.owner === this.machineMenuOwner) {
        this.hiddenMachines = hiddenMachineSet(update.hidden);
        try { localStorage.setItem(HIDDEN_MACHINES_KEY, JSON.stringify([...this.hiddenMachines])); }
        catch { /* Retain the selection in memory when the write fails. */ }
        setShared(MACHINE_MENU_UPDATE_KEY, null);
      }
    }
    const width = sidebarWidth();
    const collapsed = width < 160;
    const spacesBlock = collapsed ? null : find(layout(), "spaces");
    const spacesHidden = spacesBlock?.hidden;
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    const spaceList = spaces();
    const spaceById = new Map(spaceList.map((s) => [s.id, s]));
    const machineOrder = shared(MACHINE_ORDER_KEY);
    let kids = new Map(list.map((a) => [a.address, this.tree(all, a.address)]));
    const chips = machineChips(list, kids, this.listed, spaceById, machineOrder);
    const machines = chips.map(chip => chip.machine);
    const hidden = effectiveHiddenMachines(machines, this.hiddenMachines);
    if (machineMenu) return this.machineMenu(t, chips, machines, hidden);
    this.migratePins(all);
    const shown = focused()?.agent;
    const now = Date.now();
    const observed = new Map(this.listed);
    for (const subs of kids.values()) {
      for (const { t: child } of subs) {
        const status = child.status === "error" ? "blocked" : child.status;
        if (status && !observed.has(child.address)) observed.set(child.address, status);
      }
    }
    this.track(observed, now);
    if (hidden.size) {
      list = filterMachineAgents(list, spaceById, hidden);
      const visibleTerminals = filterMachineAgents(all, spaceById, hidden);
      kids = new Map(list.map((a) => [a.address, this.tree(visibleTerminals, a.address)]));
    }
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const nested = new Set(collapsed ? [] : list.flatMap((a) => kids.get(a.address).map((s) => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === "priority";
    const urgency = new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...kids.get(a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0))]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];

    const withKids = (a, i) => {
      const subs = collapsed ? [] : kids.get(a.address);
      const r = row(a, i, subs);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => this.subRow(t, s, shown, byPriority))];
    };

    // The fold chevron; folded, the count too, colored by the most urgent one.
    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open ? this.folded.add(a.address) : this.folded.delete(a.address);
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, (el) => el.child(String(subs.length)));
    };

    // A row reads "space \u00b7 detail": the detail is a tab someone named or the
    // agent's own title, never an automatic tab number unless two rows would
    // otherwise read the same.
    // Read the pane snapshot once: every host read copies the whole list into JS.
    const leads = leadPanes(panes());
    const grouped = !byPriority && !collapsed;
    const sections = grouped ? machineSections(groupAgents(rest, spaceById), machineOrder) : [];
    const repeatedSpaces = grouped ? spacesWithMultipleAgents(rest) : new Set();
    const tabs = new Map(spaceList.flatMap(s => s.tabs).map(tab => [tab.id, tab]));
    const labels = new Map(list.map(a => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const label = (a) => labels.get(a.address);
    const detail = new Map(list.map(a => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
    const seen = {};
    for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
    }

    const row = (a, i, subs = []) => {
      const pic = icon(a.program, 16, t.foreground);
      const more = detail.get(a.address);
      // An agent on another machine (`vps/t7`) says which.
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .px(8)
          .flex_none()
          .items_center()
          .gap(4)
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      // A prefix group still needs to distinguish its member spaces.
      const spaceName = splitName(spaceById.get(a.space));
      const prefixRow = !byPriority && !isPinned && spaceName.group !== null;
      const full = byPriority || isPinned || prefixRow;
      const agentName = more ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
      const name = prefixRow ? spaceName.label : full ? a.space_name || label(a) : agentName;
      const secondary = prefixRow ? (repeatedSpaces.has(a.space) ? agentName : null) : more;
      const showMachine = Boolean(machine) && (isPinned || sections.length <= 1);
      return h_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .h(30)
        .flex_none()
        .rounded(8)
        .items_center()
        .gap(9)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .when(Boolean(pic), el => el.child(div().id(`agent-fold-${a.address}`)
          .when(subs.length > 0, el => el.on_click((_e, cx) => {
            cx.stop_propagation();
            this.folded.has(a.address) ? this.folded.delete(a.address) : this.folded.add(a.address);
            cx.notify();
          })).child(pic)))
        .child(h_flex().flex_1().min_w(0).gap(5).items_center()
          .child(div().min_w(0).max_w(full && secondary ? 120 : 200).truncate().text_color(idle ? t.muted : t.foreground).child(name))
          .when(full && Boolean(secondary), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(name ? `\u00b7 ${secondary}` : secondary))))
        .when(showMachine, el => el.child(div().text_size(10).text_color(t.dim).child(machine)))
        .when(subs.length > 0, el => el.child(fold(a, subs)))
        .when(this.hovered === a.address, el => el.child(pin))
        .when(this.hovered !== a.address && Boolean(when), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - when))))
        .child(this.status(t, a, byPriority && !isPinned));
    };

    // A prefix group stays at its first agent even if its spaces are interleaved.
    const pinnedGroup = pinned.length ? { id: "pinned", label: "Pinned", status: null, members: pinned } : null;
    const groups = pinnedGroup ? [pinnedGroup] : [];
    if (byPriority) {
      for (const a of rest) {
        const r = rankOf(a) || RANK.idle;
        const id = `sec-${r}`;
        if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
        else groups.push({ id, label: SECTION[r], status: SECTION_STATUS[r], members: [a] });
      }
    } else {
      for (const section of sections) groups.push(...section.groups);
    }
    setAgentOrder((collapsed ? list : groups.flatMap((g) => g.members)).map((a) => a.address));
    const foldableIds = grouped ? groups.map(g => g.id) : [];
    const compactToolbar = foldableIds.length > 0 && width < 200;

    const frameColor = grouped ? groupFrameColor(t) : null;
    // Heading badges summarize the whole group, even when its rows are folded.
    const header = (g, open) => {
      const draggable = grouped && g.id !== "pinned";
      const hasNews = !open && hasNewAttention(
        g.members.flatMap((a) => [a.address, ...kids.get(a.address).map(({ t }) => t.address)]),
        this.changed, this.foldedAt.get(g.id),
      );
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      const foldedStatus = !open && !byPriority && (draggable ? top === "blocked" : top !== "idle") ? top : null;
      const counts = draggable ? countGroupStatuses(g.members, kids, this.listed) : null;
      const activeBadges = GROUP_BADGES.filter(({ status }) => counts?.[status]);
      const rowColor = activeBadges.length ? groupBadgeColor(t, activeBadges[0].status) : null;
      const badges = activeBadges.map((badge, i) => ({
        ...badge,
        count: counts[badge.status],
        color: i === 0 ? rowColor : groupBadgeColor(t, badge.status, rowColor),
        width: 16 + String(counts[badge.status]).length * 8,
        labelWidth: 4 + badge.label.length * 12,
      }));
      const { height, paddingX, showLabel, stacked } = groupHeadingLayout({
        width, framed: grouped, foldedCount: open ? null : g.members.length,
        hasNews, blocked: foldedStatus === "blocked", badges,
      });
      const colors = grouped ? groupHeadingBackground(t, rowColor) : null;
      return h_flex()
        .id(g.id).relative().h(height).flex_none().items_center()
        .px(paddingX).gap(grouped ? 4 : 6).text_size(11).font_semibold().cursor_pointer()
        .when(grouped, (el) => el.w_full().bg(colors.normal).font_bold().rounded_t(GROUP_RADIUS - 1)
          .tooltip(open ? "点击收起" : "点击展开")
          .when(!open, (heading) => heading.rounded_b(GROUP_RADIUS - 1))
          .when(open, (heading) => heading.child(div().absolute().left(0).right(0).bottom(0).h(1).bg(frameColor)))
          .when(Boolean(rowColor), (heading) => heading.child(div().absolute().left(2).top(4).bottom(4).w(3).rounded(2).bg(rowColor))))
        .when(!grouped, (el) => el.pt(8))
        .when(!this.drag?.moved, (el) => el.hover((s) => grouped ? s.bg(colors.hover) : s.text_color(t.foreground)))
        .when(!draggable, (el) => el.on_click((_e, cx) => {
          this.foldGroup(g.id);
          cx.notify();
        }))
        .when(draggable, (el) => this.trackGroupDrag(el, g.id))
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim))
        .child(div().flex_1().min_w(0).truncate().text_color(rowColor ?? (grouped ? t.muted : t[g.status] ?? t.dim)).child(g.label))
        .when(badges.length > 0, (el) => el.child((stacked ? v_flex() : h_flex())
          .flex_none().items_end().gap(stacked ? 1 : 3)
          .children(badges.map((badge) => groupBadge(g.id, badge, showLabel, stacked)))))
        .when(byPriority || !open, (el) => el.child(div().flex_none().text_color(t.dim).child(String(g.members.length))))
        .when(hasNews, (el) => el.child(div().size(6).flex_none().rounded(3).bg(t.accent)))
        .when(Boolean(foldedStatus), (el) => el.child(this.status(t, { status: foldedStatus }, true, t.working)));
    };
    const priorityRows = (g, i) => {
      const open = !this.foldedAt.has(g.id);
      const items = [];
      if (i > 0) items.push(div().h(1).flex_none().mt(5).mx(8).bg(t.border));
      items.push(header(g, open));
      if (open) items.push(...g.members.flatMap(withKids));
      return items;
    };
    const groupFrame = (g) => {
      const open = !this.foldedAt.has(g.id);
      const placement = this.drag?.over?.id === g.id ? this.drag.over.placement : null;
      // Draw the drop cue as a sibling of the clipped frame, on the outside edge.
      return v_flex().id(`agent-frame-${g.id}`).relative().w_full().flex_none()
        .child(v_flex().w_full().flex_none().border(1).border_color(frameColor).rounded(GROUP_RADIUS).overflow_hidden()
          .when(this.drag?.moved && this.drag.id === g.id, (el) => el.opacity(0.5))
          .child(header(g, open))
          .when(open, (el) => el.child(v_flex().w_full().flex_none().pl(width < 220 ? 6 : 12).pr(2).pt(2).pb(4)
            .children(g.members.flatMap(withKids)))))
        .when(Boolean(placement), (el) => el.child(div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(placement === "before", (line) => line.top(-2))
          .when(placement === "after", (line) => line.bottom(-2))));
    };
    const machineSection = (section) => v_flex()
      .id(`agent-machine-${JSON.stringify(section.machine)}`)
      .w_full().flex_none().gap(GROUP_GAP)
      .child(div().h(16).flex_none().px(2).truncate().text_size(10.5).text_color(t.muted).child(section.title))
      .children(section.groups.map(groupFrame));

    let rows;
    if (collapsed) {
      rows = list.flatMap(withKids);
    } else if (byPriority) {
      rows = groups.flatMap(priorityRows);
    } else if (sections.length > 1) {
      rows = [...(pinnedGroup ? [groupFrame(pinnedGroup)] : []), ...sections.map(machineSection)];
    } else {
      rows = groups.map(groupFrame);
    }

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(compactToolbar ? 8 : 16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(h_flex().min_w(0).gap(6).items_center()
              .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
              .when(chips.length >= 2, (el) => el.child(this.machineFilterButton(t, chips, hidden))))
            .child(h_flex().flex_none().items_center().gap(compactToolbar ? 5 : 10)
              .when(Boolean(spacesBlock), el => el.child(div()
                .id("ag-toggle-spaces")
                .text_color(spacesHidden === true ? t.dim : t.muted)
                .cursor_pointer()
                .hover(s => s.text_color(t.foreground))
                .tooltip(spacesHidden === true ? "Show Spaces" : spacesHidden === false ? "Hide Spaces" : "Show/hide Spaces")
                .on_click(() => run("layout.toggle", { id: "spaces" }))
                .child(svg(spacesHidden === true
                  ? "mods/workspace-chrome/chevron-down.svg"
                  : "mods/agent-groups/chevron-up.svg").size(14))))
              .when(foldableIds.length > 0, (el) => el.child(this.foldAllButton(t, foldableIds)))
              .child(div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "agent-groups", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
                .tooltip(`Sort agents: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14))),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always")
        .when(grouped, (el) => el.gap(GROUP_GAP).py(2))
        .on_mouse_move((e, cx) => this.moveGroupDrag(e, cx, null))
        .on_mouse_up("left", (_e, cx) => this.cancelGroupDrag(cx))
        .on_mouse_down_out((_e, cx) => this.cancelGroupDrag(cx))
        .on_hover((inside, cx) => { if (!inside) this.cancelGroupDrag(cx); })
        .children(rows))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
