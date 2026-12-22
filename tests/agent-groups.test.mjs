import assert from "node:assert/strict";
import test from "node:test";
import { allGroupsFolded, countGroupStatuses, effectiveHiddenMachines, exceedsDragThreshold, filterMachineAgents, groupAgents, groupBadgeColor, groupFrameColor, groupHeadingBackground, groupHeadingLayout, groupMoveApplied, hasNewAttention, machineChips, machineFilterSummary, machineSections, orderMachines, planGroupMove, rowPlacement, spacesWithMultipleAgents, splitName, toggleGroupFold, toggleHiddenMachine, toggleVisibleGroupFolds, trackAgentState } from "../mods/agent-groups/agentgroups.js";
import { orderMachines as orderSpaceMachines } from "../mods/space-groups/groups.js";

const space = (id, name, { machine = null, named = true } = {}) => ({ id, name, machine, named });
const agent = (address, s) => ({ address, space: s.id, space_name: s.name });
const index = (...spaces) => new Map(spaces.map((s) => [s.id, s]));
const addresses = (group) => group.members.map((a) => a.address);

test("Agents 将同一机器的同前缀空间合并，组和成员保持首次出现顺序", () => {
  const anki = space("s1", "学习·anki");
  const ops = space("s2", "运维·排障");
  const work = space("s3", " 学习 · 找工作");
  const study = space("s4", "学习·学习管理");
  const list = [
    agent("ops", ops), agent("anki", anki), agent("work", work),
    agent("ops2", ops), agent("study", study),
  ];
  const groups = groupAgents(list, index(anki, ops, work, study));
  assert.deepEqual(groups.map((g) => g.label), ["运维", "学习"]);
  assert.deepEqual(groups.map(addresses), [["ops", "ops2"], ["anki", "work", "study"]]);
});

test("Agents 为无前缀的同名空间分别分组，空间缺失时使用窗口标签", () => {
  const first = space("s1", "普通");
  const second = space("s2", "普通");
  const missing = space("s3", "缺失·窗口标签");
  const groups = groupAgents(
    [agent("one", first), agent("two", second), agent("three", missing), agent("four", first)],
    index(first, second),
  );
  assert.deepEqual(groups.map((g) => g.id), ["sp-s1", "sp-s2", "sp-s3"]);
  assert.deepEqual(groups.map((g) => g.label), ["普通", "普通", "缺失·窗口标签"]);
  assert.deepEqual(groups.map(addresses), [["one", "four"], ["two"], ["three"]]);
});

test("Agents 的自动命名空间即使含中点也单独成组", () => {
  const automatic = space("auto", "学习·anki", { named: false });
  const named = space("named", "学习·阅读");
  const groups = groupAgents([agent("auto", automatic), agent("named", named)], index(automatic, named));
  assert.deepEqual(groups.map((g) => g.label), ["学习·anki", "学习"]);
  assert.deepEqual(splitName(automatic), { group: null, label: "学习·anki" });
});

test("Agents 的同名前缀不跨机器合并", () => {
  const local = space("local", "学习·anki");
  const remote = space("remote/s1", "学习·anki", { machine: "remote" });
  const groups = groupAgents([agent("local", local), agent("remote/t1", remote)], index(local, remote));
  assert.deepEqual(groups.map((g) => g.id), ['prefix-[null,"学习"]', 'prefix-["remote","学习"]']);
  assert.deepEqual(groups.map(addresses), [["local"], ["remote/t1"]]);
});

test("Agents 短名只切掉第一段前缀，保留后续中点并去除外侧空格", () => {
  assert.deepEqual(splitName(space("id", "  学习  ·  外语·anki  ")), { group: "学习", label: "外语·anki" });
  const empty = space("empty", " · ");
  assert.deepEqual(splitName(empty), { group: "", label: "" });
  assert.equal(groupAgents([agent("t", empty)], index(empty))[0].label, "(empty group)");
});

test("Agents 只为有多条顶层行的同一空间保留副标题", () => {
  const first = space("s1", "学习·anki");
  const sameName = space("s2", first.name);
  const remote = space("remote/s1", first.name, { machine: "remote" });
  const rows = [agent("a", first), agent("b", sameName), agent("remote/c", remote)];
  assert.deepEqual(spacesWithMultipleAgents(rows), new Set());
  assert.deepEqual(spacesWithMultipleAgents([...rows, agent("d", first), agent("e", first)]), new Set(["s1"]));
});

const member = (address, status) => ({ address, status });
const kid = (address, status, state = "live") => ({ t: { address, status, state } });

test("Agents 批量收起显示中的组（含 Pinned），保留既有及隐藏组的折叠时间", () => {
  const folded = new Map([["shown", 10], ["hidden", 20]]);
  const visible = ["shown", "new", "pinned"];
  assert.equal(allGroupsFolded(folded, visible), false);
  const next = toggleVisibleGroupFolds(folded, visible, 30);
  assert.deepEqual(next, new Map([["shown", 10], ["hidden", 20], ["new", 30], ["pinned", 30]]));
  assert.equal(allGroupsFolded(next, visible), true);
  assert.deepEqual(folded, new Map([["shown", 10], ["hidden", 20]]));
});

test("Agents 批量展开只清除显示中各组的折叠记录，空组列表不改任何记录", () => {
  const folded = new Map([["shown", 10], ["hidden", 20], ["pinned", 25]]);
  assert.equal(allGroupsFolded(folded, []), false);
  assert.deepEqual(toggleVisibleGroupFolds(folded, [], 30), folded);
  const next = toggleVisibleGroupFolds(folded, ["shown", "pinned"], 30);
  assert.deepEqual(next, new Map([["hidden", 20]]));
  assert.equal(allGroupsFolded(next, ["shown", "pinned"]), false);
});

test("Agents 机器选择条按顶层对话计数，分别报告工作中和需处理", () => {
  const local = space("a", "本机");
  const remote = space("mini/b", "远程", { machine: "mini" });
  const parent = { ...agent("mini/parent", remote), status: "idle" };
  const child = { ...agent("mini/child", remote), pinned: true, status: "working" };
  const home = { ...agent("local", local), status: "done" };
  const kids = new Map([
    [parent.address, [kid("mini/child", "idle"), kid("mini/error", "error"), kid("exited", "working", "exited")]],
    [home.address, [kid("local-exited", "working", "exited")]],
  ]);
  assert.deepEqual(machineChips([home, parent, child, parent], kids, new Map([[child.address, child.status]]),
    index(local, remote), []), [
    { machine: "mini", count: 1, working: true, blocked: true },
    { machine: null, count: 1, working: false, blocked: false },
  ]);
});

test("Agents 机器筛选排除隐藏机器上的普通和 Pinned 对话", () => {
  const local = space("a", "本机");
  const remote = space("mini/b", "远程", { machine: "mini" });
  const home = { ...agent("home", local), pinned: true };
  const main = agent("mini/main", remote);
  const child = { address: "mini/missing-space", space: "missing", pinned: true };
  const all = [home, main, child];
  assert.deepEqual(filterMachineAgents(all, index(local, remote), new Set([null])), [main, child]);
  assert.deepEqual(filterMachineAgents(all, index(local, remote), new Set(["mini"])), [home]);
});

test("Agents 最后一台在线可见机器不能隐藏，新机器默认显示", () => {
  const hidden = new Set([null]);
  assert.equal(toggleHiddenMachine(["mini", null], hidden, "mini"), null);
  assert.deepEqual(toggleHiddenMachine(["mini", null], hidden, null), new Set());
  assert.deepEqual(toggleHiddenMachine(["mini", null, "new"], hidden, "mini"), new Set([null, "mini"]));
  assert.deepEqual(hidden, new Set([null]));
  assert.equal(toggleHiddenMachine(["mini"], hidden, "offline"), null);
});

test("Agents 最后一台显示机器离线时临时显示一台，不改离线偏好", () => {
  const hidden = new Set(["offline", "mini", null]);
  assert.deepEqual(effectiveHiddenMachines(["mini", null], hidden), new Set(["offline", null]));
  assert.deepEqual(effectiveHiddenMachines([null], hidden), new Set(["offline", "mini"]));
  assert.deepEqual(effectiveHiddenMachines([], hidden), hidden);
  assert.equal(toggleHiddenMachine(["mini", null], hidden, "mini"), null);
  assert.deepEqual(toggleHiddenMachine(["mini", null], hidden, null), new Set(["offline"]));
  assert.deepEqual(hidden, new Set(["offline", "mini", null]));
});

test("Agents 标题筛选按钮概括可见机器，并保留隐藏机器的状态", () => {
  const chips = [{ machine: "mini", working: true }, { machine: "vps", blocked: true }, { machine: null }];
  assert.deepEqual(machineFilterSummary(chips, new Set(["offline"])),
    { label: "All", working: false, blocked: false });
  assert.deepEqual(machineFilterSummary(chips, new Set([null, "vps"])),
    { label: "mini", working: false, blocked: true });
  assert.deepEqual(machineFilterSummary(chips, new Set(["mini", "vps"])),
    { label: "This computer", working: true, blocked: true });
  assert.deepEqual(machineFilterSummary(chips, new Set(["mini"])),
    { label: "2/3", working: true, blocked: false });
});

test("Agents 标题统计顶层的工作中和未查看完成，忽略其他状态", () => {
  const members = [
    member("working", "working"), member("done", "done"), member("idle", "idle"),
    member("blocked", "blocked"), member("unknown", undefined), member("working", "working"),
  ];
  assert.deepEqual(countGroupStatuses(members, new Map(), new Map()), { working: 1, done: 1 });
  assert.deepEqual(countGroupStatuses(members.slice(2, 5), new Map(), new Map()), { working: 0, done: 0 });
  assert.deepEqual(countGroupStatuses([], new Map(), new Map()), { working: 0, done: 0 });
});

test("Agents 标题将工作中的父会话和三个工作中的后代只计一次", () => {
  const kids = new Map([["parent", [
    kid("child-a", "working"), kid("child-b", "working"), kid("grandchild", "working"),
  ]]]);
  assert.deepEqual(countGroupStatuses([member("parent", "working")], kids, new Map()), { working: 1, done: 0 });
});

test("Agents 存活后代工作时，顶层会话计入工作中并优先于父会话 Done", () => {
  const kids = new Map([["parent", [kid("child", "idle")]]]);
  const listed = new Map([["child", "working"]]);
  for (const status of ["idle", "done", "blocked"]) {
    assert.deepEqual(countGroupStatuses([member("parent", status)], kids, listed), { working: 1, done: 0 });
  }
});

test("Agents 只计顶层 Done，忽略已完成或退出的后代", () => {
  const kids = new Map([["parent", [
    kid("raw-done", "done"), kid("listed-done", "working"), kid("exited", "working", "exited"),
  ]]]);
  const listed = new Map([["listed-done", "done"], ["exited", "working"]]);
  assert.deepEqual(countGroupStatuses([member("parent", "done")], kids, listed), { working: 0, done: 1 });
  assert.deepEqual(countGroupStatuses([member("parent", "idle")], kids, listed), { working: 0, done: 0 });
});

test("Agents 两条顶层会话各计一次，忽略重复成员和重复出现的后代", () => {
  const parent = member("parent", "idle");
  const other = member("remote/parent", "idle");
  const child = member("child", "working");
  const grandchild = member("grandchild", "done");
  const kids = new Map([
    ["parent", [kid("child", "working"), kid("grandchild", "done"), kid("child", "working")]],
    ["child", [kid("grandchild", "done")]],
    ["remote/parent", [kid("remote/child", "working")]],
  ]);
  assert.deepEqual(countGroupStatuses([grandchild, child, parent, other, parent], kids, new Map()),
    { working: 2, done: 0 });
});

test("Agents 徽章在正常深色、浅色主题中优先复用清晰的主题色", () => {
  const dark = { chrome: "#101114", working: "#e5c07b", accent: "#96b2d7", done: "#79dfa1" };
  assert.equal(groupBadgeColor(dark, "working"), dark.accent);
  assert.equal(groupBadgeColor(dark, "done", dark.accent), dark.done);
  const light = { chrome: "#ffffffFF", working: "#174b95", done: "#176038" };
  assert.equal(groupBadgeColor(light, "working"), light.working);
  assert.equal(groupBadgeColor(light, "done", light.working), light.done);
});

test("Agents 徽章在 chrome 缺失或格式无效时使用深色主题的备选色", () => {
  for (const chrome of [undefined, null, "", "transparent", "#abcd", "#xyz123", 123]) {
    const theme = { chrome, accent: "#96b2d7", done: "#79dfa1" };
    assert.equal(groupBadgeColor(theme, "working"), "#8cbcff");
    assert.equal(groupBadgeColor(theme, "done"), "#79dfa1");
  }
});

test("Agents 完成徽章在 Win98 等主题的 done 为蓝色时回退为绿色", () => {
  const win98 = { chrome: "#c0c0c0", accent: "#000080", done: "#0000ff" };
  assert.equal(groupBadgeColor(win98, "done"), "#176038");
  assert.equal(groupBadgeColor({ ...win98, chrome: "#101114" }, "done"), "#79dfa1");
});

test("Agents 组框优先使用可辨认的中性主题边框，按实际透明度比较", () => {
  assert.equal(groupFrameColor({ chrome: "#f0f0f0", input: "#00000033" }), "#00000033");
  assert.equal(groupFrameColor({ chrome: "#181a1d", input: "#ffffff05", border: "#ffffff33" }), "#ffffff33");
});

test("Agents 组框在淡色、过强和缺失主题边框时混合中性色", () => {
  assert.equal(groupFrameColor({ chrome: "#f0f0f0", input: "#0000000c" }), "#adadad");
  assert.equal(groupFrameColor({ chrome: "#101010", input: "#ffffff", border: "#303090" }), "#535353");
  assert.equal(groupFrameColor({ chrome: "transparent" }), "#595a5c");
});

test("Agents 普通和状态标题栏均有底色，悬停增强底色", () => {
  const light = { chrome: "#f0f0f0" };
  assert.deepEqual(groupHeadingBackground(light), { normal: "#e2e2e2", hover: "#d9d9d9" });
  assert.deepEqual(groupHeadingBackground({ chrome: "#101010", raised: "#252525" }),
    { normal: "#252525", hover: "#2e2e2e" });
  assert.deepEqual(groupHeadingBackground(light, "#174b95"), { normal: "#dae0e7", hover: "#cbd4e1" });
});

test("Agents 带框标题无论有无状态都保留 30 px 命中区域和统一内距", () => {
  const options = { width: 260, framed: true, foldedCount: null, hasNews: false, blocked: false };
  const neutral = groupHeadingLayout({ ...options, badges: [] });
  const active = groupHeadingLayout({ ...options, badges: [{ width: 24, labelWidth: 40 }] });
  assert.deepEqual(neutral, { height: 30, paddingX: 10, showLabel: true, stacked: false });
  assert.deepEqual(active, neutral);
  assert.equal(rowPlacement({ local_position: { y: 15 }, bounds: { height: active.height } }), "after");
});

test("Agents 组框的两条边和标题内距计入徽章预算", () => {
  const options = { width: 164, framed: true, foldedCount: null, hasNews: false, blocked: false,
    badges: [{ width: 24, labelWidth: 40 }] };
  assert.equal(groupHeadingLayout(options).showLabel, false);
  assert.equal(groupHeadingLayout({ ...options, width: 165 }).showLabel, true);
});

test("Agents 折叠指标占用空间时堆叠窄栏徽章，标题高度不变", () => {
  const badges = [{ width: 24, labelWidth: 40 }, { width: 24, labelWidth: 28 }];
  const folded = { framed: true, foldedCount: 3, hasNews: true, blocked: true, badges };
  assert.deepEqual(groupHeadingLayout({ ...folded, width: 160 }),
    { height: 30, paddingX: 10, showLabel: false, stacked: true });
  assert.deepEqual(groupHeadingLayout({ ...folded, width: 210 }),
    { height: 30, paddingX: 10, showLabel: false, stacked: false });
  assert.deepEqual(groupHeadingLayout({ ...folded, width: 260, foldedCount: null, hasNews: false, blocked: false }),
    { height: 30, paddingX: 10, showLabel: true, stacked: false });
});

test("折叠后变 done 或 blocked 时显示小点，子 Agent 也纳入判断", () => {
  const idle = trackAgentState(undefined, "idle", 10);
  const changed = {
    parent: trackAgentState(idle, "done", 30),
    child: trackAgentState(idle, "blocked", 35),
  };
  assert.equal(changed.parent.at, 10);
  assert.equal(changed.parent.statusAt, 30);
  assert.equal(hasNewAttention(["parent"], changed, 20), true);
  assert.equal(hasNewAttention(["child"], changed, 20), true);
  assert.equal(hasNewAttention(["other"], changed, 20), false);
});

test("折叠前和折叠时已有的状态、重复观测及 working 均不显示小点", () => {
  const done = trackAgentState(undefined, "done", 20);
  assert.equal(trackAgentState(done, "done", 100), done);
  assert.equal(hasNewAttention(["a"], { a: done }, 20), false);
  assert.equal(hasNewAttention(["a"], { a: done }, 25), false);
  const working = trackAgentState(done, "working", 30);
  assert.equal(hasNewAttention(["a"], { a: working }, 25), false);
  const idle = trackAgentState(done, "idle", 30);
  assert.equal(idle.at, 20);
  assert.equal(hasNewAttention(["a"], { a: idle }, 25), false);
});

test("打开会清除折叠时间，重折叠重新计时，JSON 读回保留新状态判断", () => {
  const key = "学习";
  const original = new Map();
  const folded = toggleGroupFold(original, key, 10);
  assert.equal(original.size, 0);
  const restored = new Map(JSON.parse(JSON.stringify([...folded])));
  const changed = { a: trackAgentState(undefined, "blocked", 15) };
  assert.equal(hasNewAttention(["a"], changed, restored.get(key)), true);
  const open = toggleGroupFold(restored, key, 20);
  assert.equal(open.has(key), false);
  assert.equal(hasNewAttention(["a"], changed, open.get(key)), false);
  const refold = toggleGroupFold(open, key, 25);
  assert.equal(refold.get(key), 25);
  assert.equal(hasNewAttention(["a"], changed, refold.get(key)), false);
});

const prefix = (label, machine = null) => `prefix-${JSON.stringify([machine, label])}`;

function replayGroupMove(spaces, plan, expectedIds) {
  const result = [...spaces];
  for (const args of plan.commands) {
    assert.deepEqual(Object.keys(args).sort(), ["id", "index"]);
    assert.ok(args.index >= 1 && args.index <= result.length);
    const from = result.findIndex((s) => s.id === args.id);
    assert.notEqual(from, -1);
    result.splice(args.index - 1, 0, result.splice(from, 1)[0]);
  }
  assert.deepEqual(result.map((s) => s.id), expectedIds);
  assert.equal(groupMoveApplied(result, plan.expected), true);
  assert.deepEqual(new Map(result.map((s) => [s.id, s.name])), new Map(spaces.map((s) => [s.id, s.name])));
  return result;
}

test("Agents 前缀组移到首组之前，同时移动没有 Agent 的同前缀空间", () => {
  const spaces = [space("b", "B·b"), space("a1", "A·active"), space("gap", "间隔"), space("a2", "A·no-agent")];
  const listed = [agent("b", spaces[0]), agent("a", spaces[1])];
  const [first, source] = groupAgents(listed, index(...spaces));
  const plan = planGroupMove(spaces, source.id, first.id, "before");
  assert.deepEqual(plan.commands, [{ id: "a1", index: 1 }, { id: "a2", index: 2 }]);
  const order = replayGroupMove(spaces, plan, ["a1", "a2", "b", "gap"]);
  const bySpace = new Map(listed.map((a) => [a.space, a]));
  const readback = groupAgents(order.map((s) => bySpace.get(s.id)).filter(Boolean), index(...order));
  assert.deepEqual(readback.map((g) => g.label), ["A", "B"]);
});

test("Agents 前缀组移到末组之后，以末组无 Agent 的成员作为锚点", () => {
  const host = "local-mac";
  const spaces = [
    space("local", "本机"), space("a1", "A·one", { machine: host }),
    space("b1", "B·with-agent", { machine: host }), space("a2", "A·two", { machine: host }),
    space("b2", "B·no-agent", { machine: host }), space("remote", "其他机器", { machine: "windows" }),
  ];
  const plan = planGroupMove(spaces, prefix("A", host), prefix("B", host), "after");
  assert.deepEqual(plan.commands, [{ id: "a2", index: 5 }, { id: "a1", index: 4 }]);
  assert.equal(plan.expected.anchor, "b2");
  const result = replayGroupMove(spaces, plan, ["local", "b1", "b2", "a1", "a2", "remote"]);
  assert.deepEqual(planGroupMove(result, prefix("A", host), prefix("B", host), "after").commands, []);
});

test("Agents 的无前缀单空间组可移动，自动名称和前缀组都保持原状", () => {
  const spots = [space("p", "A·auto", { named: false }), space("a1", "A·1"), space("a2", "A·2")];
  const plan = planGroupMove(spots, "sp-p", prefix("A"), "after");
  assert.deepEqual(plan.commands, [{ id: "p", index: 3 }]);
  const result = replayGroupMove(spots, plan, ["a1", "a2", "p"]);
  assert.equal(result[2].named, false);
});

test("Agents 跨机器、拖到自身或不可拖动的分区均没有移动计划", () => {
  const spots = [space("a", "A·a"), space("b", "A·b", { machine: "remote" })];
  assert.equal(planGroupMove(spots, prefix("A"), prefix("A", "remote"), "after"), null);
  assert.equal(planGroupMove(spots, prefix("A"), prefix("A"), "before"), null);
  assert.equal(planGroupMove(spots, "pinned", prefix("A"), "after"), null);
  assert.equal(planGroupMove(spots, prefix("A"), "sec-4", "before"), null);
});

test("Agents 拖动阈值和半区与 Spaces 一致", () => {
  const start = { x: 0, y: 0 };
  assert.equal(exceedsDragThreshold(start, { x: -4, y: 4 }), false);
  assert.equal(exceedsDragThreshold(start, { x: 0, y: 5 }), true);
  assert.equal(rowPlacement({ local_position: { y: 14 }, bounds: { height: 30 } }), "before");
  assert.equal(rowPlacement({ local_position: { y: 15 }, bounds: { height: 30 } }), "after");
  assert.equal(rowPlacement({}), undefined);
});

test("Agents 多机按 Spaces 的共享机器顺序分块，单机省略标题", () => {
  const local = space("s1","学习·本机");
  const remote = space("remote/s2","学习·远程",{machine:"remote"});
  const other = space("other/s3","普通");
  const groups = groupAgents([agent("local",local),agent("remote/t",remote),agent("other/t",other)], index(local,remote));
  const defaults = machineSections(groups);
  assert.deepEqual(defaults.map(s => s.title), ["other","remote","This computer"]);
  assert.deepEqual(machineSections(groups, ["remote","","other"]).map(s => s.machine), ["remote",null,"other"]);
  assert.deepEqual(machineSections(groups.slice(1), ["","remote"]).map(s => s.machine), ["other","remote"]);
  assert.equal(machineSections([groups[1]])[0].title,null);
  assert.equal(planGroupMove([local,remote],groups[0].id,groups[1].id,"after"),null);
  assert.deepEqual(orderMachines([null,"remote","other"], ["other",""]), orderSpaceMachines([null,"remote","other"], ["other",""]));
});
