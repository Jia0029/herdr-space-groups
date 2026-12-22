// SPDX-License-Identifier: Apache-2.0

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as herdr from "herdr";
import { PROVIDERS, providerReading, quotaColor, quotaDetails, quotaState, ringStep } from "./quota.js";

function sidebar(node) {
  if (node?.id === "sidebar") return node;
  for (const child of node?.children ?? []) {
    const found = sidebar(child);
    if (found) return found;
  }
  return null;
}

function quotaRing(t, provider, state, size) {
  const step = ringStep(state.percent);
  return div().relative().size(size).flex_none().flex().items_center().justify_center()
    .text_size(size <= 10 ? 6 : 8).font_semibold()
    .text_color(state.level === "dim" ? t.muted : t.foreground)
    .child(svg("mods/quota/rings/100.svg").absolute().top(0).left(0).size(size).text_color(t.dim))
    .when(step > 0, el => el.child(svg(`mods/quota/rings/${step}.svg`)
      .absolute().top(0).left(0).size(size).text_color(quotaColor(t, state.level))))
    .child(provider.initial)
    .when(state.showWeeklyDot, el => el.child(div().absolute().top(-1).right(-2)
      .size(5).rounded(3).bg(quotaColor(t, "critical"))));
}

export default class Quotas extends View {
  init(_props, cx) {
    const options = herdr.props();
    if (options?.details || !options?.collector || herdr.checking?.()) return;
    this.refresh(cx);
    cx.timer.every(45000, (ctx) => this.refresh(ctx));
  }

  refresh(cx) {
    if (this.refreshing) return;
    const { collector, on } = herdr.props();
    this.refreshing = true;
    cx.spawn(async (ctx) => {
      try {
        const result = await herdr.exec(collector, ["collect"], { on, timeout: 8000 });
        if (result.code !== 0) throw new Error("Quota collection failed");
        const data = JSON.parse(result.stdout);
        if (data.version !== 1) throw new Error("Unknown quota format");
        this.data = data;
        this.offline = false;
      } catch {
        this.offline = true;
      } finally {
        this.refreshing = false;
        ctx.notify();
      }
    });
  }

  control(t, id, icon, label, action) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center()
      .rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .tooltip(label).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action).child(svg(`mods/workspace-chrome/${icon}.svg`).size(15));
  }

  render() {
    const t = herdr.theme();
    const options = herdr.props() ?? {};
    if (Array.isArray(options.details)) {
      return v_flex().size_full().p(10).gap(4).bg(t.popover).text_color(t.foreground)
        .text_size(11).overflow_y_scrollbar()
        .children(options.details.map((line, i) => div().flex_none()
          .when(i === 0, el => el.font_semibold().text_size(13)).child(line)));
    }
    const width = sidebar(herdr.layout())?.size?.px ?? 268;
    const win = herdr.window();
    const rail = width < 160;
    const mac = win?.platform === "macos";
    const left = rail ? 6 : mac && !win?.fullscreen ? 76 : 14;
    const compact = width - left < 185;
    const size = rail ? mac ? 14 : 10 : compact ? 14 : 16;
    const now = Date.now() / 1000;
    const cells = h_flex().id("quota-summary").flex_none().gap(rail ? 3 : 5).items_center();
    for (const provider of PROVIDERS) {
      const state = quotaState(providerReading(this.data, provider.key),
        provider.maxAge, now, this.offline, provider.key === "antigravity");
      const lines = quotaDetails(provider, this.data, now, this.offline);
      cells.child(h_flex().id(`quota-${provider.key}`).h(20).flex_none()
        .items_center().justify_center().cursor_pointer()
        .tooltip(lines.join("\n")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => herdr.openOverlay({
          kind: "popup", mod: "quota", width: 220, height: 28 + lines.length * 18,
          props: { details: lines },
        }))
        .child(quotaRing(t, provider, state, size)));
    }
    const sidebarButton = () => this.control(t, "quota-sidebar", "sidebar", "Toggle sidebar", () => {
      if (!rail) herdr.setShared("sidebar.width", width);
      herdr.setShared("sidebar.collapsed", !rail);
      herdr.run("layout.resize", { id: "sidebar", px: rail ? (herdr.shared("sidebar.width") ?? 268) : mac ? 76 : 44 });
    });
    if (rail) {
      return v_flex().size_full().bg(t.chrome).items_center().justify_center()
        .when(mac, el => el.pt(22)).when(!mac, el => el.child(sidebarButton())).child(cells);
    }
    const search = () => this.control(t, "quota-search", "search", "Search", () => herdr.run("mod.open", { name: "picker" }));
    if (mac && !win?.fullscreen && width < 205) {
      return v_flex().size_full().bg(t.chrome).px(6)
        .child(h_flex().h(25).justify_end().items_center().child(search()).child(sidebarButton()))
        .child(h_flex().pl(8).gap(6).items_center()
          .child(div().font_semibold().text_color(t.foreground).text_size(12).child("Herdr")).child(cells));
    }
    return h_flex().size_full().bg(t.chrome).pl(left).pr(8).gap(3)
      .items_center().text_size(13.5)
      .child(h_flex().flex_none().gap(6).items_center()
        .child(image("frame/welcome/herdr.png").size(20).rounded(5))
        .when(!compact, el => el.child(div().font_semibold().text_color(t.foreground).child("Herdr"))))
      .child(cells)
      .child(div().flex_1().min_w(0))
      .child(search())
      .child(sidebarButton());
  }
}
