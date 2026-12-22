# Changelog

## 0.9.4

- Fetch Antigravity quota within the same collection request when due.
  Bound the CLI call to five seconds so Herdr can receive the result before
  its exec deadline.

## 0.9.3

- Expire abandoned Antigravity attempts, record sanitized failure summaries,
  and preserve the one-hour interval between attempts.

## 0.9.2

- Keep quota details to two Chinese usage lines under the provider name.
  Show the latest Codex reading and mark exhausted weekly usage.

## 0.9.1

- Replace text quotas with three labeled rings for the five-hour windows.
  Add a weekly exhaustion dot when the short window ring is low.

## 0.9.0

- Add an optional quota display beside the Herdr logo for Claude, Codex, and
  Antigravity. Show the tightest current window and open details from each cell.
- Collect quotas from Claude Code status-line data, local Codex sessions, and
  the official Antigravity CLI, with at least an hour between Antigravity attempts.

## 0.8.2

- Add a toolbar button to collapse or expand all visible groups, including
  Pinned, in Grouped by space.

## 0.8.1

- Move the machine filter into the Agents toolbar and keep its menu open
  for multiple selections. Show hidden-machine activity on the toolbar button.

## 0.8.0

- Add per-client machine filters with top-level conversation counts in Agents.
  Hidden machines keep working and needs-attention indicators on their chips.

## 0.7.1

- Count each top-level conversation once in group badges. Working descendants
  make their parent conversation count as working, even when the parent is Done.

## 0.7.0

- Frame each Grouped by space group, including Pinned, with a rounded border
  and a full-width title bar. Folded groups retain only the title bar.
- Indent agent rows below the bold title and its divider. Use a smaller
  indent below 220 px, and keep machine headings as labels above the groups.
- Show the group drag insertion line outside the target frame.

## 0.6.1

- Center the name, chevron and status indicators vertically in highlighted
  Agents headings. Match the name to the badge color and keep the 30 px drag
  and click area.
- Use the working badge's blue for individual agent and sub-agent spinners
  in the sidebar, including Priority and the compact rail.

## 0.6.0

- Show blue working and green unread completion badges on open and folded
  Grouped by space headings. Count live descendants by address and retain the
  folded count, attention dot and blocked marker.
- Keep room for the group name at narrow widths by shortening the badges to
  icons and counts with tooltips.

## 0.5.3

- Use short space names in Grouped prefix rows, with details when a space
  has multiple top-level agent rows. Let each machine frame identify its
  machine for the rows inside.

## 0.5.2

- Frame each machine's groups and heading in the wide Grouped Agents view
  when agents are listed on multiple machines.

## 0.5.1

- Add a Spaces toggle to the wide Agents toolbar. Its chevron points up to
  hide Spaces and down to show it when visibility is available. Document
  keyboard shortcuts for macOS and Windows.

## 0.5.0

- Default to remote machines first and keep draggable machine order per client.
- Show matching machine sections in the grouped Agents view.
- Add Spaces header menus for renaming, ungrouping and creating groups or spaces.

## 0.4.0

- Rebase both mods on the built-in panels in Herdr 0.1.16, the new
  minimum supported release.
- Scroll the active space or its folded group heading into view.
  Improve Git refresh limits, stale watch cleanup, and small-width labels.
- Preserve meaningful brackets and quotes in Agents titles and recover
  from invalid stored panel state.

## 0.3.1

- Show only the source machine's end drop zone in Spaces. A machine
  heading still accepts drops at the top.
- Drag a group heading in the grouped Agents view to reorder its spaces
  on the same machine while keeping their names.

## 0.3.0

- Add the optional `agent-groups` mod for the Agents sidebar. Grouped by
  space combines agents from spaces with the same prefix on a machine.
- Keep Agents group folds on the current client and show an accent dot
  when an agent becomes done or blocked after the group was folded.

## 0.2.2

- Use the pointer's position within a space row to insert above or below it.

## 0.2.1

- Show top and end drop zones in expanded machine sections while dragging.
- Drop on a machine heading to move to the top. Dropping a space at either
  edge removes its prefix when its display name is nonempty, even when all
  spaces are grouped. A group keeps its names and member order.

## 0.2.0

- Drag spaces into a group, onto another group's member or out to an ungrouped row. Membership changes rename the space.
- Drag group headings to move an entire group within the same machine. Folded groups accept drops.
- Show a drop cue and check the resulting name and order, with an error notification if Herdr cannot confirm them.

## 0.1.0

- Add collapsible space groups based on the first `·` in each named space.
- Show the member count, highest-priority agent status and active selection on folded groups.
- Store folds locally, keep worktrees nested inside their groups and retain the numbered rail.
