/*
 * The network map as an orbit: the box and every repeater as a circle with their devices on rings
 * around them, the internet above the box. A narrow map shows one circle at a time, chosen with tabs,
 * and lists its devices below. The geometry comes from map-orbit-layout.js; the zoom and the pointer
 * are in panel-map-methods.js.
 */

import { BANDS, BUSY_UTILIZATION, MAP_BUSES, busOf, escapeHtml, isBlocked, isWeak, signalBars, sparkPaths, uplinkStyle } from "./shared.js";
import { ic, iconPath } from "./icons.js";
import { deviceKind } from "./map-model.js";
import { UNASSIGNED, arrange, layoutHub, wrap } from "./map-orbit-layout.js";
import { nodeLabel as internetLabel, nodeRates } from "./panel-internet.js";
import { LINK_COLORS } from "./panel-map-layers.js";
import { deviceButton, nodeLabel, tipText } from "./panel-map-node.js";
import { fillCount } from "./texts.js";

// how high the map may get, except where the repeaters stand below the box
const STAGE_HEIGHT = 800;
const DEFAULT_WIDTH = 1000;
// narrower than this the circles would be too small side by side
const PHONE_BELOW = 680;

/** Whether the orbit is the one of a phone; before the width is measured it is not. */
export const isPhoneOrbit = (orbit) => orbit?.width > 0 && orbit.width < PHONE_BELOW;

/** Zoomed out further than this the names are too small to read: they go and the symbols grow. */
const FAR = 0.7;
const MAX_FIT = 1.2;
const ZOOM = { min: 0.35, max: 3 };
// so much of the map stays in sight when it is moved
const EDGE = 140;

// the type of the panel, for measuring; the small sizes stop at the same floor as in the style sheet
const FONT = 'Roboto, "Noto Sans", system-ui, sans-serif';
const MIN_PX = 10.5;
const FAR_LABEL = 20 / 12.5;

const TAU = Math.PI * 2;
const n1 = (n) => Number(n.toFixed(1));
const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
const arc = (r, a, b) => `M${point(r, a)} A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${point(r, b)}`;
const wedge = (r0, r1, a, b) => `${arc(r1, a, b)} L${point(r0, b)} A${r0} ${r0} 0 ${b - a > Math.PI ? 1 : 0} 0 ${point(r0, a)}Z`;
const glyph = (name, size) => `<g class="gl" transform="translate(${n1(-size / 2)} ${n1(-size / 2)}) scale(${(size / 24).toFixed(3)})">${iconPath(name)}</g>`;
const at = (x, y) => `transform="translate(${n1(x)} ${n1(y)})"`;
/** A key as part of an id that url(#…) can name. */
const slug = (key) => String(key).replace(/[^\w-]/g, "-");

let pen;
/** Widths of texts in the type of the panel, its scale included; without a canvas about right. */
function measureWith(scale) {
  pen ??= globalThis.document?.createElement?.("canvas")?.getContext?.("2d") ?? false;
  const px = (size) => (size < 12 ? Math.max(MIN_PX, size * scale) : size * scale);
  if (!pen?.measureText) return (text, size = 12) => text.length * px(size) * 0.56;
  return (text, size = 12, weight = 500) => {
    pen.font = `${weight} ${px(size)}px ${FONT}`;
    return pen.measureText(text).width;
  };
}

/** The view that shows everything, as {k, x, y}: the scale and where the box is. */
export function fitView({ bounds: [x0, y0, x1, y1], height }, width) {
  const k = Math.min(MAX_FIT, width / (x1 - x0), height / (y1 - y0));
  return { k, x: (width - (x0 + x1) * k) / 2, y: (height - (y0 + y1) * k) / 2 };
}

/** Whether the reader came closer than the view that shows everything: only then does a finger belong to the map alone. */
export const isZoomed = ({ view, layout, width }) => Boolean(view) && view.k > fitView(layout, width || DEFAULT_WIDTH).k * 1.01;

/** Keeps a view where some of the map is in sight. */
export function clampView({ k, x, y }, { bounds: [x0, y0, x1, y1], height }, width) {
  return {
    k,
    x: Math.min(width - EDGE - x0 * k, Math.max(EDGE - x1 * k, x)),
    y: Math.min(height - EDGE - y0 * k, Math.max(EDGE - y1 * k, y)),
  };
}

/** The view after zooming by a factor; the point cx/cy of the stage stays where it is. */
export function zoomView(view, factor, cx, cy, layout, width) {
  const k = Math.min(ZOOM.max, Math.max(Math.min(ZOOM.min, fitView(layout, width).k), view.k * factor));
  const by = k / view.k;
  return clampView({ k, x: cx - (cx - view.x) * by, y: cy - (cy - view.y) * by }, layout, width);
}

/** What a view changes in the drawing: the transform of the world and the classes of the svg. */
export function viewLook(view, zoomed) {
  return {
    transform: `translate(${Number(view.x.toFixed(2))} ${Number(view.y.toFixed(2))}) scale(${Number(view.k.toFixed(4))})`,
    far: view.k < FAR,
    zoomed,
  };
}

/** Where each device, access point and the internet stand on the map, by id. */
export function placesOf({ pos, net }) {
  const places = new Map([["internet", [net.x, net.y]]]);
  for (const { hub, layout, x, y } of pos) {
    places.set(hub.id, [x, y]);
    for (const n of layout.nodes) places.set(n.id, [x + n.x, y + n.y]);
  }
  return places;
}

/** The place an arrow key leads to: the nearest in about that direction; null for none. */
export function nextPlace([x, y], places, key) {
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
  if (!way) return null;
  let best = null;
  let least = Infinity;
  for (const [id, [px, py]] of places) {
    const [dx, dy] = [px - x, py - y];
    const ahead = dx * way[0] + dy * way[1];
    const aside = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
    if (ahead <= 2 || aside > ahead * 1.6) continue;
    const cost = ahead + aside * 1.7;
    if (cost < least) {
      least = cost;
      best = id;
    }
  }
  return best;
}

const stop = (offset, color, opacity = 1) => `<stop offset="${offset}" style="stop-color:${color};stop-opacity:${opacity}"/>`;

function defsSvg(pos) {
  const radial = (id, stops, more = "") => `<radialGradient id="${id}"${more}>${stops.join("")}</radialGradient>`;
  const tints = pos.flatMap(({ hub, layout }) =>
    layout.sectors.map((s) => {
      const c = LINK_COLORS[s.key];
      return radial(`ob-${slug(hub.id)}-${s.key}`, [stop(0.5, c, 0), stop(0.86, c, "calc(var(--tint) * .42)"), stop(1, c, "var(--tint)")], ` gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n1(layout.R)}"`);
    }),
  );
  return `<defs>${radial("ob-disk", [stop(0, "var(--disk-1)"), stop(0.62, "var(--disk-1)"), stop(1, "var(--disk-2)")])}${radial("ob-shade", [stop(0.8, "var(--disk-shadow)", "var(--disk-shadow-o)"), stop(0.9, "var(--disk-shadow)", "calc(var(--disk-shadow-o) * .32)"), stop(1, "var(--disk-shadow)", 0)])}${radial("ob-core", [stop(0, "var(--core-1)"), stop(1, "var(--core-2)")], ' cx=".36" cy=".28" r=".85"')}${radial("ob-halo", [stop(0.3, "var(--accent)", "var(--halo-o)"), stop(1, "var(--accent)", 0)])}${tints.join("")}</defs>`;
}

/** The name of a sector along the rim, as long as it fits there. */
function sectorLabel(hub, sector, R, measure, t) {
  const [from, to] = sector.pieces.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
  const middle = (from + to) / 2;
  const half = Math.min(1.4, (to - from) / 2);
  // in the lower half the text runs the other way round, so that it is not upside down
  const low = Math.sin(middle) > 0;
  const r = n1(low ? R - 10 : R - 19);
  const width = (name) => measure(`${name}  ${sector.count}`, 12.5, 600);
  const name = [t.map.buses[sector.key], BANDS[sector.key]].find((s) => s && width(s) <= half * 2 * r);
  if (!name) return "";
  const id = `obt-${slug(hub.id)}-${sector.key}`;
  const d = low ? `M${point(r, middle + half)} A${r} ${r} 0 0 0 ${point(r, middle - half)}` : arc(r, middle - half, middle + half);
  return `<path id="${id}" class="rim" d="${d}"/><text class="sect${width(name) * FAR_LABEL > half * 2 * r ? " snug" : ""}"><textPath href="#${id}" startOffset="50%">${escapeHtml(name)}<tspan dx="6">${sector.count}</tspan></textPath></text>`;
}

/** The disk of one system: the sectors by kind of link, the rings and the names on the rim. */
/** Without `measure` the rim has no names: the list below a small circle has them. */
function diskSvg({ hub, layout }, measure, t) {
  const R = n1(layout.R);
  const id = slug(hub.id);
  const sectors = layout.sectors.filter((s) => s.pieces.length);
  return `<circle r="${n1(R * 1.17)}" cy="${n1(R * 0.045)}" fill="url(#ob-shade)"/><circle class="disk" r="${R}" fill="url(#ob-disk)"/>${sectors
    .flatMap((s) => s.pieces.map(([a, b]) => `<path d="${wedge(layout.core + 14, R, a, b)}" fill="url(#ob-${id}-${s.key})"/>`))
    .join("")}${layout.rings.map((r) => `<circle class="orb" r="${n1(r)}"/>`).join("")}<circle r="${n1(layout.core * 2.1)}" fill="url(#ob-halo)"/>${sectors
    .map((s) => `<g style="--c:${LINK_COLORS[s.key]}">${s.pieces.map(([a, b]) => `<path class="arc" d="${arc(R, a + 0.01, b - 0.01)}"/>`).join("")}${measure ? sectorLabel(hub, s, R, measure, t) : ""}</g>`)
    .join("")}`;
}

/** The words under a name: what is wrong with the device, or that it is a guest. The layout has room for one line. */
function noteOf(client, state, t) {
  if (isBlocked(client)) return ["bad", t.map.orbit.blocked];
  if (isWeak(client, state.threshold)) return ["warn", `${client.signal_dbm} dBm`];
  return client.guest ? ["", t.map.guest] : null;
}

const colorOf = (client) => LINK_COLORS[busOf(client)];

/** A device: a square one hangs on the cable, a round one shows its signal as up to four pieces of its rim. */
function deviceSvg(place, client, r, dim, scale, state, t, now, still = false) {
  const lan = client.link_type === "lan";
  const weak = isWeak(client, state.threshold);
  const blocked = isBlocked(client);
  const cls = ["nd", "fade", lan ? "lan" : "", weak ? "weak" : "", blocked ? "blk" : "", dim ? "dim" : "", state.hl === client.id ? "hl" : ""].filter(Boolean).join(" ");
  const shape = (name, s) => (lan ? `<rect class="${name}" x="${n1(-s)}" y="${n1(-s)}" width="${n1(s * 2)}" height="${n1(s * 2)}" rx="${n1(s * 0.42)}"/>` : `<circle class="${name}" r="${n1(s)}"/>`);
  const bars = client.link_type === "wlan" ? signalBars(client.signal_dbm) : 0;
  const signal = Array.from({ length: bars }, (_, i) => `<path class="seg4" d="${arc(r - 1, -Math.PI / 2 + (i * TAU) / 4 + 0.16, -Math.PI / 2 + ((i + 1) * TAU) / 4 - 0.16)}"/>`).join("");
  const mark = blocked ? '<path d="M-3 -3 3 3"/>' : '<path d="M0 -3.500V.6M0 3.400v.01"/>';
  const badge = blocked || weak ? `<g class="mark" ${at(r * 0.76, -r * 0.76)}><circle r="${n1(Math.max(6.5, r * 0.36))}"/>${mark}</g>` : "";
  let name = "";
  if (place.label) {
    const top = r + 4 + 11 * scale;
    const note = noteOf(client, state, t);
    const line = (text, i, more = "") => `<tspan${more} x="0" y="${n1(top + i * 14 * scale)}">${escapeHtml(text)}</tspan>`;
    name = `<text class="lb">${place.label.lines.map((text, i) => line(text, i)).join("")}${note ? line(note[1], place.label.lines.length, ` class="ex${note[0] ? "" : " calm"}"`) : ""}</text>`;
  }
  const id = escapeHtml(client.id);
  const act = still ? "" : ` role="button" tabindex="${dim ? -1 : 0}" aria-label="${escapeHtml(nodeLabel(client, t, now, state.threshold, state.timeZone))}"`;
  return `<g class="${cls}" data-dev="${id}" data-key="${id}"${act} style="--c:${colorOf(client)};--dx:${Math.round(-place.x * 0.8)}px;--dy:${Math.round(-place.y * 0.8)}px;--d:${place.ring * 70}ms" ${at(place.x, place.y)}>${name}${shape("fr", r + 6)}<circle class="hit" r="${r + 4}"/><g class="body">${shape("disc", r - 1)}${shape("fill", r - 2)}${signal}${glyph(`k-${deviceKind(client)}`, r * 0.98)}${badge}</g></g>`;
}

/** The arcs around an access point show how busy its radios are: 5 GHz above, 2.4 GHz below, 6 GHz beside 5 GHz. */
function loadSvg(radios, r) {
  const known = (band) => typeof radios?.[band]?.utilization === "number";
  const upper = known("6ghz") ? { "5ghz": [Math.PI + 0.42, Math.PI * 1.5 - 0.1], "6ghz": [Math.PI * 1.5 + 0.1, TAU - 0.42] } : { "5ghz": [Math.PI + 0.42, TAU - 0.42] };
  return Object.entries({ ...upper, "2_4ghz": [0.42, Math.PI - 0.42] })
    .filter(([band]) => known(band))
    .map(([band, [a, b]]) => {
      const load = Math.min(100, Math.max(0, radios[band].utilization)) / 100;
      const value = load ? `<path class="g-val" style="--c:${radios[band].utilization >= BUSY_UTILIZATION ? "var(--warn)" : LINK_COLORS[band]}" d="${arc(r, a, a + (b - a) * Math.max(load, 0.015))}"/>` : "";
      return `<path class="g-track" d="${arc(r, a, b)}"/>${value}`;
    })
    .join("");
}

/** The middle of a system: the box, a repeater, or the devices no access point is known for. Not a click target. */
function coreSvg({ hub, layout }, vertical, measure, scale, t, small = false) {
  const { node } = hub;
  const c = n1(layout.core);
  const larger = Math.max(1, scale);
  const lines = small ? [] : wrap(node?.name ?? t.unassigned, 104 * larger, 2, measure, 12.5, 600);
  const count = fillCount(t.map.orbit, "devices", hub.devices.length);
  const icon = node?.role === "master" ? "router" : node ? "ap" : "help";
  const say = node ? ` tabindex="0" role="group" data-k="${escapeHtml(`hub-${hub.id}`)}" aria-label="${escapeHtml([...tipText(null, node, t), count].join(", "))}"` : "";
  const text = (cls, i, words) => `<text class="${cls}" y="${n1((8 + i * 15) * larger)}">${escapeHtml(words)}</text>`;
  const words = small ? `<text class="cm" y="${n1(17 * larger)}">${hub.devices.length}</text>` : `${lines.map((line, i) => text("cn", i, line)).join("")}${text("cs", lines.length, count)}`;
  return `<g class="hb fade"${say}><g class="in"${node ? ' aria-hidden="true"' : ""}><circle class="fr" r="${c + 14}"/><g transform="rotate(${vertical ? 90 : 0})">${loadSvg(node?.radios, c + 8)}</g><circle class="core" r="${c}" fill="url(#ob-core)"/><g ${at(0, (small ? -8 : -23) * larger)}>${glyph(icon, (small ? 22 : 28) * larger)}</g>${words}</g></g>`;
}

/** The internet above the box: a way to its page with the state, the rates and their course; only its name where the box tells nothing. */
function internetSvg(net, scale, state, t) {
  const internet = state.data?.internet;
  const down = internet?.connected === false;
  const rates = internet && !down ? nodeRates(internet, state.language) : null;
  const paths = rates ? sparkPaths(internet.samples, 62, 26) : null;
  const rows = rates
    ? `<text class="ti" x="-50" y="-11">${escapeHtml(t.internetNode)}</text><text class="ra" x="-50" y="6"><tspan>↓</tspan> ${escapeHtml(rates.down)}</text><text class="ra" x="-50" y="21"><tspan>↑</tspan> ${escapeHtml(rates.up)}</text>`
    : internet
      ? `<text class="ti" x="-50" y="-3">${escapeHtml(t.internetNode)}</text><text class="ra${down ? " bad" : ""}" x="-50" y="15">${escapeHtml(down ? t.inet.nodeDown : t.inet.nodeUp)}</text>`
      : `<text class="ti" x="-50" y="5">${escapeHtml(t.internetNode)}</text>`;
  const spark = paths ? `<g transform="translate(36 -13)"><path class="sa" d="${paths.area}"/><path class="sl" d="${paths.down}"/></g>` : "";
  const act = internet ? ` data-act="internet" data-k="internet" role="button" tabindex="0" aria-label="${escapeHtml(internetLabel(internet, t, state.language))}"` : "";
  // the scale of the capsule has a larger type in it already
  return `<g class="net fade" data-key="internet"${act} style="--scale:${Math.min(1, scale)}" transform="translate(${n1(net.x)} ${n1(net.y)}) scale(${n1(net.scale * 100) / 100})"><rect class="fr" x="-124" y="-39" width="248" height="78" rx="39"/><rect class="capsule" x="-118" y="-33" width="236" height="66" rx="33"/><circle cx="-85" r="24" fill="url(#ob-core)"/><g transform="translate(-85 0)">${glyph("globe", 26)}</g>${internet ? `<circle class="st${down ? " bad" : ""}" cx="-67" cy="17" r="5"/>` : ""}${rows}${spark}</g>`;
}

/** How a repeater is linked, as [style, colour]. */
function uplinkOf(node) {
  const style = uplinkStyle(node);
  return [style, style === "lan" ? LINK_COLORS.lan : style === "wlan" ? (LINK_COLORS[node.uplink.band] ?? LINK_COLORS.wlan) : LINK_COLORS.none];
}

/** The line between the internet and the box, as [style, colour]: red and without movement while it is down. */
const internetLine = (state) => (state.data?.internet?.connected === false ? ["lan cut", "var(--bad)"] : ["lan", LINK_COLORS.lan]);

/** The line of a spoke from the middle of a system to a device. */
const spokeSvg = (layout, n, client, dim) =>
  `<line class="spoke fade${dim ? " dim" : ""}" data-key="${escapeHtml(n.id)}" data-sp="${escapeHtml(n.id)}" style="--c:${colorOf(client)}" x1="${n1(Math.cos(n.a) * (layout.core + 14))}" y1="${n1(Math.sin(n.a) * (layout.core + 14))}" x2="${n1(n.x)}" y2="${n1(n.y)}"/>`;

const trunkSvg = (to, d, [style, color]) =>
  `<g class="tk fade ${style}" data-key="${escapeHtml(to)}" data-tk="${escapeHtml(to)}" style="--c:${color}"><path class="under" d="${d}"/><path class="line" d="${d}"/><path class="pulse" d="${d}"/></g>`;

/** The circle of one access point, without names; its devices are symbols the list below repeats. */
function circleSvg(hub, matching, scale, measure, state, t, now) {
  const nr = hub.devices.length > 34 ? 14.5 : 17;
  const layout = layoutHub(hub, { label: false, nr, core: 34, cw: nr + 10, strip: 7, r0: 34 + nr + 14, dr: nr * 2 + 5, step: 3, pad: 3.5, rim: 7, corridors: [Math.PI * 1.5], measure });
  const R = n1(layout.R + 4);
  const clients = new Map(hub.devices.map((c) => [c.id, c]));
  const p = { hub, layout };
  const trunk = hub.node ? trunkSvg(hub.id, `M0 ${n1(-layout.R)} V-34`, hub.node.role === "master" ? internetLine(state) : uplinkOf(hub.node)) : "";
  const spokes = layout.nodes.map((n) => spokeSvg(layout, n, clients.get(n.id), !matching.has(n.id))).join("");
  const dots = layout.nodes.map((n) => deviceSvg(n, clients.get(n.id), layout.nr, !matching.has(n.id), scale, state, t, now, true)).join("");
  return `<svg id="pmap" data-key="pmap-${escapeHtml(hub.id)}" viewBox="${-R} ${-R} ${n1(R * 2)} ${n1(R * 2)}" style="max-width:${Math.round(Math.min(430, R * 2.3))}px">${defsSvg([p])}<g aria-hidden="true">${diskSvg(p, null, t)}${spokes}${trunk}</g><g data-node="${escapeHtml(hub.id)}">${coreSvg(p, true, measure, scale, t, true)}</g><g aria-hidden="true">${dots}</g></svg>`;
}

/**
 * The devices below the circle by kind of link. With a filter: what it leaves, of every access point;
 * nothing where all of that is offline, for the drawer below has those.
 */
function listHtml(hubs, chosen, matching, filtered, offline, state, t, now) {
  const found = hubs.flatMap((hub) => hub.devices.map((client) => [client, hub])).filter(([client, hub]) => (filtered ? matching.has(client.id) : hub === chosen));
  if (!found.length && filtered && offline.some((client) => matching.has(client.id))) return "";
  if (!found.length) return `<p class="none">${escapeHtml(filtered ? t.map.orbit.noMatch : t.map.orbit.none)}</p>`;
  return MAP_BUSES.map((key) => {
    const list = found.filter(([client]) => busOf(client) === key).sort(([a], [b]) => String(a.name).localeCompare(String(b.name)));
    if (!list.length) return "";
    const tiles = list.map(([client, hub]) => deviceButton(client, state, t, now, "", filtered ? (hub.node?.name ?? t.unassigned) : ""));
    return `<h3 data-key="${key}-head" style="--c:${LINK_COLORS[key]}">${escapeHtml(t.map.buses[key])} <span>${list.length}</span></h3><div class="offs" data-key="${key}" style="--c:${LINK_COLORS[key]}">${tiles.join("")}</div>`;
  }).join("");
}

/** The orbit of a narrow map: the internet, the access points as tabs, the circle of the chosen one and the list. */
function renderPhone(hubs, offline, matching, scale, measure, state, t, now) {
  const m = t.map.orbit;
  const chosen = hubs.find((hub) => hub.id === state.mapHub) ?? hubs[0];
  const filtered = hubs.some((hub) => hub.devices.some((c) => !matching.has(c.id)));
  const internet = state.data?.internet;
  const down = internet?.connected === false;
  const rates = internet && !down ? nodeRates(internet, state.language) : null;
  const words = rates
    ? `<span><i>↓</i> ${escapeHtml(rates.down)}</span><span><i>↑</i> ${escapeHtml(rates.up)}</span>`
    : internet
      ? `<span class="${down ? "bad" : ""}">${escapeHtml(down ? t.inet.nodeDown : t.inet.nodeUp)}</span>`
      : "";
  const tag = internet ? "button" : "div";
  const act = internet ? ` type="button" data-act="internet" data-k="internet" aria-label="${escapeHtml(internetLabel(internet, t, state.language))}"` : "";
  const top = `<${tag} class="pnet" data-key="internet"${act}>${ic("globe")}<b>${escapeHtml(t.internetNode)}</b>${words}</${tag}>`;
  const box = hubs.some((hub) => hub.node?.role === "master");
  const tabId = (hub) => `maptab-${slug(hub.id)}`;
  // with a filter the list is not the one of the chosen access point
  const named = chosen && !filtered ? `aria-labelledby="${tabId(chosen)}"` : `aria-label="${escapeHtml(t.tabs.netDevices)}"`;
  const tab = (hub) => {
    const { node } = hub;
    // how the line to this tab looks: from the internet to the box, from the box to a repeater
    const [line, color] = !box || !node ? ["", ""] : node.role === "master" ? internetLine(state) : uplinkOf(node);
    const on = hub === chosen;
    const id = escapeHtml(hub.id);
    return `<button type="button" role="tab" id="${tabId(hub)}" aria-controls="maplist" data-maphub="${id}" data-key="${id}" data-k="maphub-${id}" tabindex="${on ? 0 : -1}" aria-selected="${on}"${line ? ` data-line="${line}" style="--c:${color}"` : ""}><i>${ic(node?.role === "master" ? "router" : node ? "ap" : "help")}</i><span>${escapeHtml(node?.name ?? t.unassigned)}</span></button>`;
  };
  return `<div class="ophone" data-key="ophone"><div class="sky" data-key="sky"><svg class="plines" data-key="lines" data-drawn aria-hidden="true"></svg>${top}<div class="otabs" data-key="tabs" role="tablist" aria-label="${escapeHtml(m.tabs)}">${hubs.map(tab).join("")}</div>${chosen ? circleSvg(chosen, matching, scale, measure, state, t, now) : ""}<p class="cap" data-key="cap">${escapeHtml(m.cap)}</p></div><div class="olist" id="maplist" data-key="list" role="tabpanel" ${named}>${listHtml(hubs, chosen, matching, filtered, offline, state, t, now)}</div></div>`;
}

const scrolledFor = new WeakMap();
// what was drawn last: a reading that changes nothing leaves the lines and their movement alone
const drawnLines = new WeakMap();

/** The lines of the phone: from the internet to the box, over the tabs to the repeaters, down to the circle. */
export function drawPhoneLines(root) {
  const lines = root.querySelector("#mapcanvas .plines");
  const bar = root.querySelector("#mapcanvas .otabs");
  const tabs = bar ? [...bar.querySelectorAll("[data-maphub]")] : [];
  const chosen = tabs.find((tab) => tab.getAttribute("aria-selected") === "true");
  if (!lines || !chosen) return;
  bar.onscroll = () => drawPhoneLines(root);
  // a newly chosen tab comes into the row; the page does not move
  if (scrolledFor.get(bar) !== chosen.dataset.maphub) {
    scrolledFor.set(bar, chosen.dataset.maphub);
    if (bar.scrollWidth > bar.clientWidth) bar.scrollLeft = chosen.offsetLeft - (bar.clientWidth - chosen.offsetWidth) / 2;
  }
  const origin = lines.getBoundingClientRect();
  if (!origin.width) return;
  const place = (el) => {
    const r = el.getBoundingClientRect();
    return { x: n1(r.left - origin.left + r.width / 2), top: n1(r.top - origin.top), bottom: n1(r.bottom - origin.top) };
  };
  const net = place(root.querySelector("#mapcanvas .pnet"));
  const ends = tabs.map((tab) => ({ tab, ...place(tab.querySelector("i")) }));
  const [box, ...rest] = ends;
  const paths = [];
  if (box.tab.dataset.line) {
    paths.push([`M${box.x} ${net.bottom} V${box.top}`, box.tab]);
    rest.filter((end) => end.tab.dataset.line).forEach((end, i) => {
      const up = n1(box.top - 22 - i * 2);
      paths.push([`M${box.x} ${box.top} C${n1(box.x + 16)} ${up} ${n1(end.x - 16)} ${up} ${end.x} ${end.top}`, end.tab]);
    });
  }
  const circle = root.querySelector("#mapcanvas #pmap");
  if (circle && chosen.dataset.line) {
    const [from, to] = [place(chosen), place(circle)];
    paths.push([`M${from.x} ${from.bottom} C${from.x} ${n1(from.bottom + 22)} ${to.x} ${n1(to.top - 18)} ${to.x} ${n1(to.top + 4)}`, chosen]);
  }
  const html = paths.map(([d, tab]) => `<g class="tk ${tab.dataset.line}" style="--c:${tab.style.getPropertyValue("--c")}"><path class="line" d="${d}"/><path class="pulse" d="${d}"/></g>`).join("");
  if (drawnLines.get(lines) === html) return;
  drawnLines.set(lines, html);
  lines.innerHTML = html;
}

/** Whether the box is there, on which the lines hang. */
const hasBox = (layout) => layout.pos[0]?.hub.node?.role === "master";

/**
 * The map as an svg with its zoom buttons. It has every online device; the ones not in `matching` are
 * only dimmed, so nothing moves with a filter. `state.orbit` is {width, scale, view}: `view` as the
 * reader left it, or null for everything; the places drawn are put into `state.orbit.layout`.
 * A narrow map gets the view of the phone instead, which has no places to zoom to.
 */
export function renderOrbit(model, matching, state, t, now) {
  const m = t.map.orbit;
  const orbit = (state.orbit ??= { width: 0, view: null });
  const scale = orbit.scale ?? 1;
  const width = orbit.width || DEFAULT_WIDTH;
  const measure = state.measure ?? measureWith(scale);
  const isRoot = (hub) => hub.node?.role === "master";
  const hubs = model.islands
    .map((island) => ({ id: island.key, node: island.node, devices: island.buses.flatMap((bus) => bus.clients) }))
    .sort((a, b) => Number(isRoot(b)) - Number(isRoot(a)) || Number(a.id === UNASSIGNED) - Number(b.id === UNASSIGNED));
  if (isPhoneOrbit(orbit)) {
    orbit.layout = null;
    return renderPhone(hubs, model.offline, matching, scale, measure, state, t, now);
  }
  const layout = (orbit.layout = arrange(hubs, { width, height: STAGE_HEIGHT, measure, scale }));
  const { pos, net, vertical } = layout;
  const look = viewLook(orbit.view ?? fitView(layout, width), isZoomed(orbit));

  const system = (p, inner, more = "") => `<g data-key="${escapeHtml(p.hub.id)}"${more} ${at(p.x, p.y)}>${inner}</g>`;
  const withClients = pos.map((p) => {
    const clients = new Map(p.hub.devices.map((c) => [c.id, c]));
    return [p, p.layout.nodes.map((n) => [n, clients.get(n.id)])];
  });
  const trunks = hasBox(layout)
    ? [trunkSvg("internet", net.trunk, internetLine(state)), ...pos.filter((p) => p.trunk).map((p) => trunkSvg(p.hub.id, p.trunk, uplinkOf(p.hub.node)))].join("")
    : "";
  const world = `<g class="disks" aria-hidden="true">${pos.map((p) => system(p, diskSvg(p, measure, t))).join("")}</g><g aria-hidden="true">${withClients.map(([p, list]) => system(p, list.map(([n, c]) => spokeSvg(p.layout, n, c, !matching.has(n.id))).join(""))).join("")}</g><g aria-hidden="true">${trunks}</g><g class="live" id="orbitlive" data-drawn aria-hidden="true"></g><g>${internetSvg(net, scale, state, t)}</g><g>${pos.map((p) => system(p, coreSvg(p, vertical, measure, scale, t), ` data-node="${escapeHtml(p.hub.id)}"`)).join("")}</g><g>${withClients
    .map(([p, list]) => system(p, list.map(([n, c]) => deviceSvg(n, c, p.layout.nr, !matching.has(n.id), scale, state, t, now)).join(""), ` data-hub="${escapeHtml(p.hub.id)}" role="group" aria-label="${escapeHtml(p.hub.node?.name ?? t.unassigned)}"`))
    .join("")}</g>`;
  const button = (key, icon) => `<button type="button" data-zoom="${key}" data-k="zoom-${key}" aria-label="${escapeHtml(m[key])}" title="${escapeHtml(m[key])}">${ic(icon)}</button>`;
  return `<div class="stage" data-key="orbit" style="height:${Math.round(layout.height)}px"><svg id="orbit" class="${[look.far ? "far" : "", look.zoomed ? "zoomed" : ""].filter(Boolean).join(" ")}" role="group" aria-label="${escapeHtml(m.label)}">${defsSvg(pos)}<g id="world" transform="${look.transform}">${world}</g></svg><div class="zoom" role="group" aria-label="${escapeHtml(m.zoom)}">${button("in", "plus")}${button("out", "minus")}${button("fit", "fit")}</div><div class="zhint" id="orbithint" data-drawn aria-hidden="true"></div></div>`;
}

/** What shapes, colours and arcs of the orbit mean; 6 GHz only where a device uses it. */
export function orbitLegend(data, t) {
  const m = t.map;
  const six = (data?.clients ?? []).some((c) => c.online && c.band === "6ghz");
  const ring = '<circle r="6.500"/>';
  const item = (body, color, text) => `<span><svg viewBox="-9 -9 18 18" aria-hidden="true" style="stroke:${color}">${body}</svg>${escapeHtml(text)}</span>`;
  return `<div class="legend" data-key="legend" role="group" aria-label="${escapeHtml(m.legend)}">${[
    item('<rect x="-6.500" y="-6.500" width="13" height="13" rx="4"/>', LINK_COLORS.lan, m.orbit.lan),
    item(ring, LINK_COLORS["5ghz"], m.buses["5ghz"]),
    six ? item(ring, LINK_COLORS["6ghz"], m.buses["6ghz"]) : "",
    item(ring, LINK_COLORS["2_4ghz"], m.buses["2_4ghz"]),
    item(ring, LINK_COLORS.none, m.legendUnknown),
    item(`<circle r="6.500" opacity=".28"/><path d="${arc(6.5, -1.4, 1.4)}"/>`, "var(--muted)", m.orbit.signal),
    item(`${ring}<path d="M0-2.500V.5M0 3v.01"/>`, "var(--warn)", m.legendWeak),
    item(`${ring}<path d="M-3-3 3 3"/>`, "var(--bad)", m.legendBlocked),
    item('<path d="M-7 5A15 15 0 0 1 7 5"/>', "var(--accent)", m.orbit.load),
  ].join("")}</div>`;
}

/**
 * The way from the internet to a device or an access point: which parts are on it, by id, and the
 * lines that run along it as svg.
 */
export function orbitWay(state, id) {
  const layout = state.orbit?.layout;
  const p = layout?.pos.find((q) => q.hub.id === id || q.layout.nodes.some((n) => n.id === id));
  if (!p) return null;
  const root = layout.pos[0];
  const linked = hasBox(layout) && (p === root || Boolean(p.trunk));
  const way = {
    devices: new Set(p.hub.id === id ? p.layout.nodes.map((n) => n.id) : [id]),
    hubs: new Set([p.hub.id, ...(linked ? [root.hub.id] : [])]),
    trunks: new Set(linked ? ["internet", p.hub.id] : []),
    live: "",
  };
  if (p.hub.id === id) return way;
  const n = p.layout.nodes.find((node) => node.id === id);
  const client = p.hub.devices.find((c) => c.id === id);
  const color = isBlocked(client) ? "var(--bad)" : isWeak(client, state.threshold) ? "var(--warn)" : colorOf(client);
  const on = (r) => `${n1(p.x + Math.cos(n.a) * r)} ${n1(p.y + Math.sin(n.a) * r)}`;
  const spoke = `M${on(p.layout.core + 2)} L${on(Math.hypot(n.x, n.y) - p.layout.nr - 2)}`;
  const [cut, inet] = internetLine(state);
  const lines = [...(linked ? [[layout.net.trunk, inet, cut !== "lan"]] : []), ...(linked && p.trunk ? [[p.trunk, uplinkOf(p.hub.node)[1]]] : []), [spoke, color]];
  way.live = lines.map(([d, c, still]) => `<path style="--c:${c}" d="${d}"/>${still ? "" : `<path class="flow" d="${d}"/>`}`).join("");
  return way;
}

// what was drawn last along the way, per element: a redraw does not start the movement anew
const drawnWay = new WeakMap();

/** Highlights the way to what is pointed at, kept in data-lit as in the layers view; without one it takes it away. */
export function traceOrbit(root, el, state) {
  const canvas = root.querySelector("#mapcanvas");
  const live = canvas?.querySelector("#orbitlive");
  if (!live) return;
  const inside = el?.closest(".stage") ? el : null;
  const way = inside ? orbitWay(state, inside.dataset.dev ?? inside.closest("[data-node]")?.dataset.node) : null;
  const lit = new Set();
  if (way) {
    for (const part of canvas.querySelectorAll(".stage .fade")) {
      const { dev, sp, tk, act } = part.dataset;
      const on = dev ? way.devices.has(dev) : sp ? way.devices.has(sp) : tk ? way.trunks.has(tk) : act || part.classList.contains("net") ? way.trunks.has("internet") : way.hubs.has(part.closest("[data-node]")?.dataset.node);
      if (on) lit.add(part);
    }
  }
  canvas.toggleAttribute("data-lit", Boolean(way));
  for (const old of canvas.querySelectorAll("[data-lit]")) if (!lit.has(old)) old.removeAttribute("data-lit");
  for (const part of lit) if (!part.hasAttribute("data-lit")) part.setAttribute("data-lit", "");
  const html = way?.live ?? "";
  if ((drawnWay.get(live) ?? "") !== html) {
    drawnWay.set(live, html);
    live.innerHTML = html;
  }
}
