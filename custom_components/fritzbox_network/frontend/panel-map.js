/* The network map of the panel: its head, the view with the box, the repeaters and the devices, and the legend. */

import { browseOrder, escapeHtml } from "./shared.js";
import { mapModel } from "./map-model.js";
import { LINK_COLORS, renderLayers } from "./panel-map-layers.js";

export { nodeLabel } from "./panel-map-node.js";

/** The devices in the order of the map: the order for paging when the device was opened there. */
export function mapOrder(data, shown) {
  const { islands, offline } = mapModel(data, shown);
  return [...browseOrder(islands), ...offline];
}

/** What the colours and lines mean; 6 GHz only where a device uses it. */
function legendHtml(data, t) {
  const m = t.map;
  const six = (data?.clients ?? []).some((c) => c.online && c.band === "6ghz");
  const link = (key, style, text = m.buses[key]) => `<span><i class="${style}" style="--c:${LINK_COLORS[key]}"></i>${escapeHtml(text)}</span>`;
  return `<div class="legend" role="group" aria-label="${escapeHtml(m.legend)}">
    ${link("lan", "")}${link("5ghz", "wl")}${six ? link("6ghz", "wl") : ""}${link("2_4ghz", "wl")}${link("none", "no", m.legendUnknown)}
    <span><i class="weak"></i>${escapeHtml(m.legendWeak)}</span><span><i class="blk"></i>${escapeHtml(m.legendBlocked)}</span></div>`;
}

/** The whole map: the head with its button, the view and the legend. The lines come from drawLinks. */
export function renderMap(state, t, now, shown) {
  const m = t.map;
  return `<div class="card mapcard" role="region" aria-label="${escapeHtml(m.title)}">
    <div class="maphead"><h2>${escapeHtml(m.title)}</h2>
      <button class="btn sm aslist" data-view="list" data-k="aslist">${escapeHtml(m.asList)}</button></div>
    <div class="mapbox"><div class="canvas" id="mapcanvas">${renderLayers(mapModel(state.data, shown), state, t, now)}
      ${legendHtml(state.data, t)}</div></div></div>`;
}
