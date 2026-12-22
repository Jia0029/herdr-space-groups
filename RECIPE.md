# Space Groups

The left sidebar shows spaces under each machine. Names like `Study·anki`
share a clickable `Study` heading, with `anki` indented beneath it.
A closed heading still shows how many spaces it holds and whether one needs
attention.

![Space Groups](preview.png)

The optional Agents panel below it groups agents from the same named-space
prefix on a machine. Its rows show the short space name and agent detail.

## What you see

- In a custom layout, the optional `quota` mod occupies the sidebar's
  existing brand block. It keeps the logo, search and sidebar controls
  and inserts three quota cells between the logo and controls. Hover or
  click a cell for two Chinese usage lines under the product name.
  Use labeled vector rings for the five-hour windows with a shortest-known
  fallback for Antigravity. Use orange at 80%, red at 95%, and an empty
  gray ring for unavailable or stale data. Add a red dot when weekly
  usage has reached 100% and the ring is at or below 25%.
- A theme-colored sidebar starts with the existing 31 px Spaces toolbar and
  its new-space button. The list beneath scrolls vertically.
- When another machine is known, 26 px machine headings separate this
  computer and the remote machines. They retain their connection colors,
  add controls and connection guidance. Remote machines default to name
  order, followed by this computer.
- Each 26 px prefix heading shows an 11 px arrow, an 11.5 px semibold name
  and a member count. It uses the theme's muted text and its hover and
  selection backgrounds.
- Space rows are 30 px high, with 28 px worktree rows. Group members have
  14 px of extra left padding. Worktrees have another 22 px and a branch
  icon. Other rows have the built-in 18 px colored avatar. Git details appear
  to the right when relevant.
- During a drag in the expanded sidebar, the source machine gets an 18 px
  dashed **Move to end** zone below its spaces. A machine heading or the
  end zone uses the theme's accent when it is a valid drop target.
- Below 160 logical px, the sidebar shows the built-in 32 px wide numbered
  rail cells with machine icons and per-space status glyphs.
- The optional Agents panel keeps the shipped 41 px toolbar and 30 px agent
  rows. Grouped by space headings show rounded blue **工作中** and green
  **完成** badges for nonzero counts, with a rotating spinner or check mark.
  Each Grouped by space group, including Pinned, has a 1 px neutral border
  with 8 px corner radii and an 8 px gap between frames. The 30 px title bar
  hugs the top of the frame with a neutral tint, a bold 11 px title and a
  chevron. Center all title content vertically. The name, tint and 3 px
  stripe follow the working badge when both badges appear. Hover deepens
  the title bar color and shows the fold action. An open group has a 1 px
  divider below the title and 4 px under its last row. Indent all agent
  rows by 12 px, or 6 px below 220 px, with sub-agent rows keeping their
  extra indentation. A folded group frames only its title and can show a
  separate 6 px accent dot. Machine labels sit above their groups.
  Individual working spinners share the working badge color, including in
  Priority and the compact rail.

## How it behaves

- Click a group heading to fold or unfold it. The arrow points right when
  folded and down when open. A folded group containing the selected space
  has the theme's selected background. An open group shows its selected
  member in the usual way.
- A folded group's status follows the priority blocked, done, working,
  idle. Blocked and done use a filled dot in the corresponding theme color.
  Working and idle use a middle dot in their theme colors. Hover the glyph
  for the status name. A group with no reported status has no glyph.
- Click a space to select it or right-click for its menu. Drag a space to
  a heading to append it to that group, even if folded. Hover over a space
  row's upper or lower half to put the insertion line before or after it.
  Release to insert at the displayed line. The name gains or replaces its
  prefix on entry into a group. Automatic names become explicit names. A drop on a
  standalone row removes the first prefix when the display name is nonempty.
- Drag a heading to move its entire group before or after the target
  without changing names. The dragged row or heading becomes translucent.
  Target headings get an accent outline and row targets get an accent
  insertion line. Drops onto another item leave the fold state as it was.
  Pressing and releasing on the same item counts as a click, even if the
  pointer moved away in between. The drag starts after the pointer moves
  more than 4 logical pixels along either axis.
- Drag and drop works within one machine. Dropping a group on its own
  members does nothing. Herdr shows an error if the resulting name or order
  cannot be confirmed in about two seconds.
- Drop on the end zone to move to the last position of the source
  machine's space list. Where present, the source machine's heading
  acts as a top drop target.
  At these targets a space loses its first prefix if the display name is
  nonempty, and automatic names stay automatic. Groups keep their names
  and member order. The zones disappear when the drag ends.
- Drag a Spaces machine heading across the 4 px threshold, then drop on
  the upper or lower half of another heading to reorder the machines.
  A click on a heading still folds it. Right-click a machine heading to
  create a group and its first space. Right-click a group heading to
  rename it, ungroup its members, or add a space at the end. Enter saves
  a valid name and Esc cancels. An existing name merges same-machine groups.
- The rail gives every space a numbered selection cell, including members
  hidden by prefix folds in the wider sidebar. Machine headings still
  fold their entire machine in both widths. Widening the sidebar restores
  the previous prefix folds. Group drops are available in the expanded
  sidebar. Existing Herdr shortcuts still work.
- Switching spaces scrolls the selected row into view. If a prefix group
  hides the row, scroll to its highlighted heading. Automatic scrolling
  pauses during a drag.
- In Agents, the sort menu switches between Priority and Grouped by space.
  The latter merges named-space prefixes within each machine. Pinned
  agents and sub-agent trees retain their behavior. The local accent dot
  appears when a folded group has a new, still-current Done or Blocked
  state. Click the header to open the group and clear its fold time.
- In Grouped by space, the paired chevrons collapse all visible groups,
  including Pinned. When every visible group is folded, the chevrons
  reverse and the button expands them. Keep fold state for filtered-out
  groups and keep the original timestamp of any group already folded.
- With agents on two or more machines, put a dropdown button beside
  **Agents** in the wide toolbar in either sort mode. Show **All**, the
  sole visible machine's name, or the visible/available ratio. The menu
  has one row per machine with a checkmark and top-level conversation count.
  Keep the menu open for successive toggles and disable the last visible
  machine. The button and hidden rows show working and needs-attention
  indicators. Save the choice locally and apply it to Pinned, grouped
  badges, Priority, and the compact rail.
- Drag an Agents group heading in the wide Grouped by space view. Another
  heading on the same machine shows a line outside the top or bottom of its frame
  according to the pointer's position. All the source group's spaces
  move together with their names intact. Dropping on itself leaves the
  group as it was. Pinned and Priority headings and the rail keep their
  existing behavior.
- Grouped Agents follows the Spaces machine order. Its machine headings
  are labels and its group drops stay within the same machine.

## Built from

- Pass the quota brand block the collector path and source machine in its
  layout props. Run the collector every 45 seconds. Claude provides a
  passive status-line snapshot. The collector reads both Codex log homes
  and chooses the newer observation for the badge. Antigravity uses a
  separate, bounded CLI refresh with an hour between attempts.
- Clone the `main` layout and keep its node tree. Under
  `sidebar → sidebar-lists → spaces`, point the spaces block at
  `space-groups`. The mod has `place: "none"` and takes no props.
- Build from the Spaces mod in Herdr 0.1.16. Reuse the `menu` overlay with
  `{ tab: "space", target: { id } }` and the supplied `workspace-chrome`
  SVGs for chevrons, the branch, machine icons and plus buttons. The
  shipped `machine-add` overlay explains the disconnect warning. There
  is no custom artwork.
- Read `spaces()`, `panes()`, `machines()`, `theme()`, `layout()`,
  and `window()`. Keep the upstream `space.colors` shared state,
  `watchFolder()` ref watches, `openOverlay()`, and `run()` for space
  selection, movement, creation and machine settings. Keep upstream Git
  ref queries through `exec()` and machine listing/reconnection through
  `hc()`. Prefix grouping itself uses no external programs.
- Use the first `SEP` (`·`, U+00B7) in a named space's name. Trim both
  parts. Use the pair of machine name and prefix as the group identity.
  Keep the folded keys as a JSON array in this mod copy's `localStorage`
  at `space-groups.folded`.
- Plan drops from the current `spaces()` order. Use `run("space.rename", {id, name})`
  for a membership change and `run("space.move", {id, index})` for each move.
  Simulate each move before computing the next 1-based index. Use
  `cx.timer.after()` with a short deadline to verify the live name and order,
  and `notify()` for an unconfirmed drop.
- Route the end zone and the machine heading through the same
  `planEdgeDrop()` logic, with `edge: "top"` for the heading. Confirm
  placement at the actual edge of the machine's live space order.
- Attach a `ScrollHandle` and scroll by the selected list child's
  zero-based index. Count group and machine headings, guidance and zones.
  Use the 0.1.16 bounded Git refresh and cancellable `watchFolder()` calls.
- Store machine order on the current client under
  `shared("space-groups.machine-order")`, encoding this computer as an empty
  string. Use identical pure ordering rules in both mods. Use a
  `space-groups` popup for the context menu and `InputState` for names.
  Group actions verify `space.rename` and `space.move` with `spaces()`.
  After `space.new`, confirm a unique newly focused, unnamed space on the
  requested machine before naming it. Report an unconfirmed result.
- Optionally point `sidebar → sidebar-lists → agents` at `agent-groups`,
  a standalone copy of the Herdr 0.1.16 Agents mod. Its sort popup uses
  the same mod with `{sortMenu: true}` and writes `agent-groups.sort`.
  Group by the machine and parsed prefix from `spaces()`; use `agents()`
  and the live sub-agent tree from `terminals()` to observe changes.
  Group fold times are stored at `agent-groups.folded` in local storage.
- For an Agents group move, use `spaces()` to resolve every member of
  the source and target groups. Simulate the resulting 1-based
  `space.move` indexes and read back the resulting space order.
  `agents()` follows space order, so the panel uses the resulting order.

## Watch out

- Automatic names bypass the split. Subsequent middle dots are part of the
  displayed suffix. Empty prefixes get the label `(empty group)`.
- A worktree with a different prefix from its main checkout follows its own
  name. Grouped worktree nesting is a display rule so it need not shuffle
  other groups. Keep the shipped ordering behavior for ungrouped worktrees.
- Use the underlying space index for drag destinations and rail numbering.
  A drag target must be visible. A folded heading still represents all of
  its hidden members when computing the insertion point. Worktree nesting
  can affect the visible order. A remaining middle dot after prefix
  removal is still interpreted as a group separator.
- Machine folding and prefix folding are separate. Never put prefix fold
  state in shared space data. The client needs a Herdr version with the
  shipped menu and icon paths and cancellable folder watches available
  from the 0.1.16 baseline.
- Keep the Agents panel's elapsed-time behavior for Done and Idle.
  Track the actual status separately for the dot, using only the most
  recent observed transition. A transition while the panel is away is
  visible only if the panel next observes a different status. Sorting
  and folds belong to this mod's client.
- Count top-level conversations in Grouped by space headings once per
  address. A working top-level agent or any working live descendant counts
  as one working conversation, using the sub-agent row's status mapping.
  Otherwise only a top-level Done counts as complete. At 160 px
  and up, omit badge text when space is tight and show it on hover. At the
  narrowest widths, stack the compact badges if both need to share the
  heading with folded indicators. Keep the folded member count and existing
  blocked marker visible.

## Done when

- `herdr-app check` passes for the mod folder and the pure grouping tests pass.
- Two machines with a common prefix show separate headings, and an
  unprefixed or automatically named space stays outside the headings.
- Folding a group leaves the count, highest-priority status, and selected
  highlight visible. Closing and reopening the same layout retains the fold.
- Selecting and opening a context menu work. A space can enter a folded
  group, enter another group at a visible member, reorder within a group
  or leave at a standalone row. A heading can move the whole group.
- A same-group worktree nests beneath its repo and displays its Git details.
- Narrowing the sidebar reveals the rail entries even for folded groups.
  Widening it restores the folds.
- A fully grouped machine can accept a space at its end zone or machine
  heading. A group can move intact to the same targets. The end zone
  appears only under the source machine's spaces in the expanded sidebar.
- Agents in two same-prefix spaces appear under one heading with distinct
  short labels, and a same-prefix space on another machine stays separate.
  A folded Agents group shows a dot for a new Done or Blocked state, clears
  on open, and keeps its fold when the client is reopened.
- Working and unread completion badges remain visible when folding Grouped
  by space headings. Check a 160 px sidebar with both badges, the folded
  count, an attention dot and a blocked marker. The name retains room and
  the full badge text is available on hover.
- Each Grouped by space frame contains one title and its visible rows. A
  folded frame contains just its title. The neutral frame stays visible in
  light and dark themes, and selection and hover fills start at the row indent.
- Reordering a grouped Agents heading updates Spaces in the same order.
  The move includes spaces without agents and keeps all space names.
- Selecting a space below the viewport reveals the right row or folded
  group heading, even with machine and group headings above it.
- Reordering machines in Spaces changes the machine sections in Agents.
  Header menus rename, merge, ungroup and create on the selected machine.
