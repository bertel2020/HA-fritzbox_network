/* The network map of the panel: its head, the view with the box, the repeaters and the devices, and the legend. */

import { browseOrder, escapeHtml } from "./shared.js";
import { fillCount } from "./texts.js";
import { ic } from "./icons.js";
import { mapModel } from "./map-model.js";
import { LINK_COLORS, renderLayers } from "./panel-map-layers.js";
import { deviceButton } from "./panel-map-node.js";
import { isPhoneOrbit, orbitLegend, renderOrbit } from "./panel-map-orbit.js";
import { calendarDaysSince } from "./panel-network.js";

export { nodeLabel, tipHtml, tipText } from "./panel-map-node.js";

/** The devices in the order of the map: the order for paging when the device was opened there. */
export function mapOrder(data, shown) {
  const { islands, offline } = mapModel(data, shown);
  return [...browseOrder(islands), ...offline];
}

/** The view of the map: the one chosen, but without a mesh there is nothing to put into an orbit. */
export function mapKindFor(state) {
  return state.mapKind === "orbit" && state.data?.nodes?.length ? "orbit" : "layers";
}

/** Whether the offline devices are on show: as the reader left it, else open for the filter or a search. */
export function offlineOpen(state) {
  return state.mapOffline ?? (state.filter === "offline" || Boolean(state.query?.trim()));
}

/** Opens what hides a device: the offline drawer, or its line, folded or cut on the phone. */
export function revealInMap(state, client) {
  if (!client) return;
  if (!client.online) {
    state.mapOffline = true;
    return;
  }
  const island = mapModel(state.data, [client]).islands.find((i) => i.shown);
  // the tab of the orbit on a phone
  state.mapHub = island.key;
  const key = `${island.key}:${island.buses[0].key}`;
  state.mapClosed.delete(key);
  state.mapMore.add(key);
}

/** The shown offline devices by when they were last there; one never seen counts as long ago. */
function byAge(list, now) {
  const today = [], week = [], older = [];
  for (const client of list) {
    const days = calendarDaysSince(client.last_online, now);
    (days === 0 ? today : days !== null && days < 7 ? week : older).push(client);
  }
  return { today, week, older };
}

/** The drawer below the map with every offline device; "" when there is none. */
function offlineHtml(state, offline, t, now) {
  const m = t.map;
  const total = (state.data?.clients ?? []).filter((c) => !c.online).length;
  if (!total) return "";
  const groups = byAge(offline, now);
  const line =
    offline.length === total
      ? [["offToday", groups.today], ["offWeek", groups.week], ["offOlder", groups.older]]
          .filter(([, list]) => list.length)
          .map(([key, list]) => fillCount(m, key, list.length))
          .join(", ")
      : offline.length
        ? fillCount(m, "hits", offline.length)
        : m.noHits;
  const open = offline.length > 0 && offlineOpen(state);
  const group = ([key, list]) =>
    list.length
      ? `<h3 data-key="${key}-head">${escapeHtml(m.ages[key])} <span>${list.length}</span></h3><div class="offs" data-key="${key}">${list.map((client) => deviceButton(client, state, t, now)).join("")}</div>`
      : "";
  return `<section class="drawer" data-key="offline" aria-label="${escapeHtml(m.offlineSection)}">
    <button type="button" class="dhead" data-act="map-offline" data-k="map-offline" aria-expanded="${open}"${offline.length ? "" : " disabled"}><span class="disc">${ic("unplug")}</span><span class="dt"><b>${escapeHtml(fillCount(m, "offTitle", total))}</b><small>${escapeHtml(line)}</small></span>${ic("chev")}</button>
    ${open ? `<div class="in">${Object.entries(groups).map(group).join("")}</div>` : ""}</section>`;
}

/** The switch between layers and orbit. */
function kindSwitch(state, t) {
  const m = t.map;
  const kind = mapKindFor(state);
  const button = (id, text, why = "") =>
    `<button type="button" data-mapkind="${id}" data-k="kind-${id}" aria-pressed="${kind === id}"${why ? ` disabled title="${escapeHtml(why)}"` : ""}>${escapeHtml(text)}</button>`;
  return `<div class="seg" role="group" aria-label="${escapeHtml(m.kind)}">${button("layers", m.kindLayers)}${button("orbit", m.kindOrbit, state.data?.nodes?.length ? "" : m.noMesh)}</div>`;
}

/** The switch between the tiles with their signal and one line per device. */
function denseSwitch(state, t) {
  const m = t.map;
  const dense = Boolean(state.mapDense);
  const button = (on, text) =>
    `<button type="button" data-act="map-dense" data-dense="${on ? 1 : 0}" data-k="dense-${on ? 1 : 0}" aria-pressed="${dense === on}">${escapeHtml(text)}</button>`;
  return `<div class="seg" role="group" aria-label="${escapeHtml(m.density)}">${button(false, m.cards)}${button(true, m.compact)}</div>`;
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

/** The whole map: the head with its switches, the view, the offline devices and the legend. The lines come from drawLinks. */
export function renderMap(state, t, now, shown) {
  const m = t.map;
  const model = mapModel(state.data, shown);
  const orbit = mapKindFor(state) === "orbit";
  // the orbit has every device and only dims what the filter leaves out
  const view = orbit
    ? renderOrbit(mapModel(state.data, state.data?.clients ?? []), new Set(shown.map((c) => c.id)), state, t, now)
    : renderLayers(model, state, t, now);
  return `<div class="card mapcard" role="region" aria-label="${escapeHtml(m.title)}">
    <div class="maphead"><h2>${escapeHtml(m.title)}</h2>
      ${kindSwitch(state, t)}
      ${orbit ? "" : denseSwitch(state, t)}
      <button class="btn sm aslist" data-view="list" data-k="aslist">${escapeHtml(m.asList)}</button></div>
    <div class="mapbox"><div class="canvas${orbit ? " orbit" : state.mapDense ? " dense" : ""}" id="mapcanvas">${view}
      ${offlineHtml(state, model.offline, t, now)}
      ${!orbit ? legendHtml(state.data, t) : isPhoneOrbit(state.orbit) ? "" : orbitLegend(state.data, t)}</div></div></div>`;
}
