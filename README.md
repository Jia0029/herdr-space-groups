# space-groups

A replacement for Herdr's Spaces sidebar that groups named spaces by prefix.
Each machine gets its own groups. A folded group shows its member count, its
highest-priority agent status, and a highlight if it contains the selected
space. Fold state is kept locally by Herdr for this mod copy.

![Spaces sidebar with one expanded group and one folded group](preview.png)

The three components are [Spaces grouping](#naming), [Agents grouping](#agent-groups), and [quota display](#quota-display).

## Status

This is a personal project with no maintenance guarantee, and issues are welcome.

## Naming

Name a space `Study·anki` to display `anki` under `Study`. The first middle dot
(`·`, U+00B7) splits the name and surrounding whitespace is trimmed on each side.
For example, ` Study · Languages·Anki ` appears as `Languages·Anki` under
`Study`. Names without a middle dot and automatic space names stay standalone.
An empty prefix appears as `(empty group)` and an empty suffix gives a blank
row label.

Groups appear where their first member occurs. Members keep their order,
with the usual exception that linked worktrees sit under their first main
checkout when both share a group. For example, use `Work·repo` and
`Work·feature-a` for a repo and its worktree.

## Drag and drop

Drag within one machine in the expanded sidebar. Hover over a space row's
upper half to insert before it, or its lower half to insert after it. The
insertion line shows where the space or group will move.

- Drop a space on a group heading, including a folded one, to move it to
  the end of that group. Drop it on a member to insert it before or after
  that member. Moving between groups replaces the old name prefix. Moving
  between members of the same group keeps the name.
- Drop a grouped space on a standalone space to remove its first prefix.
  An empty display name keeps the existing name. If the remaining name
  contains another middle dot, that dot still defines a group.
- An automatic name becomes an explicit name when dropped into a group.
  The new name uses the group's prefix and the space's current display name.
- Drag a group heading to move all of its members in their original order.
  Their names stay the same. Drop on another heading to place the group
  before its first member or after its last member. Press and release on
  the same heading to fold it, or on the same space to select it.
- While dragging, **Move to end** appears below the source machine's
  spaces. If the sidebar shows machine headings, drop on the source
  machine's heading to move to the top. A grouped space dropped at either
  target loses its first prefix if its display name is nonempty.
  An automatic name stays automatic. A whole group keeps its names and
  member order. This works even when every space has a prefix.

The order is changed in Herdr. Worktree nesting still affects the visible
order. Herdr shows an error if the planned name or order cannot be confirmed
within about two seconds.

## Machine order and group menus

Remote machines appear in name order ahead of **This computer** by default.
Drag a machine heading in Spaces to the upper or lower half of another
heading. Spaces and grouped Agents share the saved order on this client.
New remote machines enter in name order ahead of the local entry.

Right-click a Spaces group heading to rename the group, ungroup its
members, or create a space at its end. A rename into an existing prefix
merges the groups on that machine. Ungroup keeps a member's existing name
if its short name is empty. Right-click a machine heading for **New group**,
which creates its first space on that machine. Group names accept letters
and other text after trimming. The name must be nonempty and cannot
contain `·`. Press Enter to confirm or Esc to cancel a name prompt.
The mod reports an error if it cannot confirm creation or the resulting
names and order. If creation is ambiguous, the created space can remain
under its original name.

## Install

1. Locate the app home. The defaults are `~/.config/herdr-app` on macOS and
   `%USERPROFILE%\.config\herdr-app` on Windows. On Windows, if Herdr is
   missing from `PATH`, use the full path to `herdr-app.exe` in your Herdr
   installation directory.
2. Copy this project's `mods/space-groups` directory into the app home's
   `mods` directory. If you have a Git checkout, copy that same subdirectory
   from the checkout. The result should be `<app home>/mods/space-groups/main.js`.
3. With Herdr Desktop open on the client, clone the built-in layout.

   ```sh
   herdr-app do layout.clone '{"name":"main","as":"main-groups"}'
   ```

   In Windows shells where quoting JSON is awkward, the app also accepts
   `herdr-app do layout.clone --name main --as main-groups`.
4. In `<app home>/layouts/main-groups.json`, change the Spaces block from
   `"mod": "spaces"` to `"mod": "space-groups"` and save. The clone command
   switches to `main-groups`. You can also select it from Herdr's layout picker.

## Uninstall

Switch the window back to the `main` layout. Remove the
`<app home>/mods/space-groups` directory and, if you no longer use the cloned
layout, `<app home>/layouts/main-groups.json`.

## Compatibility and known limits

Requires Herdr 0.1.16 or later. Both mods are based on the built-in panels
from that release. The 0.4.0 build is checked with the macOS 0.1.16 mod
checker. Desktop validation of this build is pending.

- The narrow rail uses the original numbered cells and per-space status
  glyphs. Group drops are available in the expanded sidebar. Machine
  folding applies in both modes.
- The expanded sidebar nests linked worktrees within their own prefix group.
  A workspace whose main checkout has a different prefix, or has no prefix,
  appears in its own group or as a standalone row according to its name.
  Nesting within a prefix group affects the sidebar presentation. Ungrouped
  worktrees retain the built-in automatic ordering.
- This is a copy of the Spaces mod shipped with Herdr 0.1.16. Herdr upgrades
  require a manual merge of upstream fixes. The mod uses the shipped
  `menu` and `machine-add` overlays and `workspace-chrome` icons.
- The current space scrolls into view when the selection or its row changes.
  A folded prefix group scrolls to its heading when it contains the selection.

## Development

Run `herdr-app check ./mods/space-groups` to load and render the mod once.
Use `herdr-app check ./mods/agent-groups` for the Agents mod.
Herdr may generate `gpui-kit.d.ts` in the mod directory when checking or
loading it. The generated declaration is ignored by Git. The pure grouping
tests use Node.js 22+ and require no dependencies.

```sh
node --test tests/
```

Licensed under Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Quota display

The optional `quota` mod adds labeled rings for Claude, Codex, and
Antigravity beside the Herdr logo. Each ring shows five-hour usage. If
Antigravity has no current five-hour window, the ring shows its shortest
known window. Hover or click for two Chinese usage lines covering the
five-hour and weekly windows.
An empty gray ring marks stale or unavailable data, and a red dot beside
a low ring means the weekly quota is exhausted.

Copy `tools/quota/quota.py` to `~/.local/share/herdr-quota/` on the
machine that runs the provider clients. Use its `claude` mode as the
Claude Code `statusLine.command` to capture its quota fields. This mode
prints a computer icon and the local hostname. The `collect`
mode reads Claude and both Codex homes locally and sends a quota-only
report. It runs the official Antigravity CLI at most once per hour in a
bounded subprocess, with no scheduler installation.

Install `mods/quota` in the Herdr app home. In your own
`main-groups.json`, change only the `brand` block's content to use
`"mod": "quota"` with props `"collector": "/path/to/quota.py"` and
`"on": "source-machine"` (use the actual Herdr machine name, or omit `on`
to use the local machine). Make the script
executable and use the absolute path on the source machine. Herdr runs its
`collect` mode every 45 seconds and keeps the last snapshot on a connection
failure.

## Agent Groups

`agent-groups` is an optional replacement for Herdr's Agents panel. Select
**Grouped by space** in the sort menu. On each machine, agents from
`Study·anki` and `Study·reading` share a **Study** heading, with **anki**
and **reading** on the agent rows. These rows show details when a space has
multiple top-level agent rows in the group. Automatic and unprefixed space names
keep one group per space. Priority, pinned agents, sub-agent trees,
remote machine labels and the compact rail work as in the built-in panel.

When agents span multiple machines, the wide panel has a filter button next
to **Agents** in both sort modes. It shows **All**, the one visible machine's
name, or a fraction such as **2/3**. The dropdown shows a checkmark for
visible machines and each machine's top-level conversation count. It stays
open while you change the selection. At least one available machine stays
visible. The button and menu show a blue spinner or a red marker for hidden
machines that are working or need you. The filter also applies to Pinned and
the compact rail. It is saved separately on each client, and new machines
appear by default.

In the wide **Grouped by space** view, drag a group heading to another
heading on the same machine. The upper half inserts before the target
group and the lower half inserts after it. The insertion line appears just
outside the target frame. This moves all spaces in the
source group, including those without agents, and preserves their names.
The new order also appears in Spaces. Pinned and Priority groups and the
compact rail keep their existing controls.

In the wide grouped list, each group, including Pinned, has its own rounded
frame and a bold full-width title bar. An open group shows a divider below
its title and indents agent rows, including their selection and hover
backgrounds. The indent shrinks below 220 px. A folded group's frame wraps
its title alone. When the list spans multiple machines, machine labels sit
above their groups in the order saved by Spaces. Use the machine headings
in Spaces to reorder machines.

The wide Agents toolbar has a **Show/hide Spaces** button when the layout
contains a `spaces` block. Herdr remembers that block's visibility.
For keyboard access, add `"cmd-shift-s": "layout.toggle:spaces"` on macOS
or `"ctrl-shift-s": "layout.toggle:spaces"` on Windows to the `global`
section of `keys.json`.

In **Grouped by space**, each unpinned group heading shows a blue **工作中**
(working) badge and a green **完成** (unread completion) badge for nonzero
counts, both open and folded. The heading name, background tint and left
stripe use the same status color, with working taking precedence. The name
and indicators are vertically centered in the 30 px title bar. The bar has
a neutral background when idle, and hovering deepens the header background.
Individual agent and sub-agent
spinners use the working badge's blue, including in Priority and the compact
rail. Each top-level conversation counts once by address. It counts as
working if it or any live descendant is working. Otherwise, it counts as
complete only if the top-level agent itself is Done. When space is tight
from 160 px up, the badges retain their icons and
counts and show the full text in tooltips.

Use the paired-chevron button in the **Grouped by space** toolbar to collapse
all visible groups, including Pinned. When all visible groups are folded,
the button expands them. Fold choices for filtered-out groups are preserved.

Fold a group to see its top-level member count and any existing blocked
marker. A separate accent dot
appears if an agent or a visible member's known descendant becomes
**Done** or **Blocked** after the fold and still has that status.
Opening the group clears the dot. The current client stores the folds and
observed status times locally. Changes that occur while the panel is
closed can only be detected when the panel next sees a different status.

To install, copy `mods/agent-groups` to the app home's `mods` directory,
then change `"mod": "agents"` to `"mod": "agent-groups"` in your cloned
layout. This mod can be installed independently of `space-groups`.
To uninstall, restore `"mod": "agents"` in your layout or switch back to
`main`, then remove the `mods/agent-groups` folder. The mod is adapted
from the Agents mod in Herdr 0.1.16. Upstream fixes require a manual update.

## 中文简述

将空间命名为「学习·anki」，宽栏会在对应机器的「学习」组下显示「anki」。
点击组标题可以折叠，标题会显示空间数、组内最紧急的状态和当前选中高亮。
折叠仅保存在当前客户端。窄栏继续使用数字入口。安装时复制 mod 并使用克隆布局。
宽栏可在同一机器内拖动。拖入其他组会换前缀，拖到未分组空间上会去掉首个前缀，
指针在目标空间行的上半区时插到该行之前，下半区时插到该行之后。
自动命名的空间拖入组后会变为手动命名。拖动组标题可移动全组。拖动时仅来源机器显示置底区。
列表有机器标题时可拖到来源机器标题置顶。单个空间放到首尾会去掉首个前缀（空显示名除外），
整组放到首尾保留名称和成员顺序。窄栏不显示放置区。

默认远程机器按名称排列，本机在最后。拖动 Spaces 的机器标题可调整顺序，两个面板在
当前客户端共用该顺序。右键组标题可重命名、取消分组或在组内新建空间，右键机器标题
可新建组及其第一个空间。组名去掉首尾空格后不能为空，也不能含 `·`。输入框支持
Enter 确认、Esc 取消。

Windows 的 Herdr 主目录默认为 `%USERPROFILE%\.config\herdr-app`。如果命令不在
`PATH` 中，可以使用 Herdr 安装目录下 `herdr-app.exe` 的完整路径。
两个 mod 均改写自 Herdr 0.1.16 自带面板，最低需要 Herdr 0.1.16。
0.4.0 使用 macOS 0.1.16 检查器验收，桌面交互待验证。选中空间会自动滚进视野，
若它位于折叠的前缀组，则滚到该组标题。
这是个人项目，欢迎反馈问题，维护无保证。

可选的 `agent-groups` 替换下方 Agents 面板。选择 **Grouped by space** 后，
同一台机器上「学习·anki」和「学习·阅读」里的 Agent 归入「学习」组，行内显示短名。
同一空间在组内有多条顶层 Agent 行时，保留副标题以便区分。
有多台机器的对话时，宽栏两种排序模式均在 **Agents** 旁显示筛选按钮。按钮显示
**All**、唯一可见机器名或 **2/3** 之类的比例。菜单勾选可见机器并显示顶层对话数，
切换后保持打开，至少保留一台可见。隐藏机器的工作中和待处理标记在按钮及菜单里仍可见。
筛选也适用于 Pinned 和窄轨道，每台客户端独立保存，新机器默认显示。
宽栏内可拖动组标题到同机器另一组标题的上半区或下半区，调整整组空间的顺序。没有 Agent
的同组空间也会随组移动，空间名称不变。Pinned、Priority 和窄栏没有这个拖动操作。
宽栏 Grouped 视图中，每个组（含 Pinned）各用一个圆角框，标题栏贴着框顶。展开时
标题下有分隔线，对话行连同选中和悬停底色一起缩进，低于 220 px 时缩进减半。
折叠时框内只留标题栏。多机视图中机器名称显示在组框上方，机器顺序与 Spaces 一致。
布局有 `spaces` 块时，宽栏 Agents 标题旁的按钮可以显示或隐藏 Spaces，Herdr 会记住
显示状态。也可以在 `keys.json` 的 `global` 中绑定 `layout.toggle:spaces`，
推荐 macOS 用 `Cmd+Shift+S`，Windows 用 `Ctrl+Shift+S`。
**Grouped by space** 的普通组在展开和折叠时都显示蓝色「工作中」和绿色「完成」徽章。
组名、标题底色和左竖条优先显示蓝色。粗体组名和状态指标在标题栏内垂直居中。
无活动徽章时标题栏用中性底色，悬停略加深并提示点击展开或收起。标题行高度不变。
单个 Agent 和子 Agent 的工作中转圈也使用同样的蓝色，涵盖 Priority
和窄轨道。徽章按顶层对话计数，同一组内按地址去重。顶层或任一存活后代在工作时，
该对话计一次「工作中」。否则仅顶层自身为 Done 时计一次「完成」。
空间不够时徽章显示图标和数字，悬停显示完整文字。
**Grouped by space** 工具栏的双箭头可一键收起或展开可见组（含 Pinned）。
机器筛选隐藏的组保留原折叠状态。
折叠时保留成员数和 Blocked 的「!」。若有 Agent 或已知子 Agent 新进入 Done 或
Blocked，标题会多一个小点，展开后清除。
折叠和状态记录仅保存在当前客户端。安装时复制 `mods/agent-groups`，在克隆布局里把
`"mod": "agents"` 改为 `"mod": "agent-groups"`。卸载时恢复原引用或切回 `main`，
再移除该 mod 文件夹。此 mod 改写自 Herdr 自带 Agents，上游修复需手动合入。
