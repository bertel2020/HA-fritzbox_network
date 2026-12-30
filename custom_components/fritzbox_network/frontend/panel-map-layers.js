/* The network map in layers: the internet, the box, the repeaters, and the devices as tiles on their line. */

import { BUSY_UTILIZATION, escapeHtml, formatDuration, isBlocked, isWeak, sparkPaths, uplinkStyle } from "./shared.js";
import { ic } from "./icons.js";
import { fill, fillCount } from "./texts.js";
import { deviceButton, tipText } from "./panel-map-node.js";
import { nodeLabel as internetLabel, nodeRates } from "./panel-internet.js";

// up to this width of the map the devices stand below each other and the lines run as a trunk on the left
export const NARROW_MAP = 640;

// a line with more devices than this shows only the first few on the phone (the CSS hides the rest there)
const FOLD_FROM = 7;
const FOLD_SHOW = 4;

// each kind of link has a lane of its own around the outside: how far left of the box (narrow, wide),
// where it leaves the box (narrow) and how far above the repeater it turns in (wide)
const LANES = { lan: { x: [16, 17], from: -3, above: 50 }, wlan: { x: [9, 10], from: 7, above: 44 }, unknown: { x: [22, 24], from: 17, above: 38 } };

const GRAPH = { width: 600, height: 46 };

/** The colour of each kind of link, the same for its devices, its line and the legend. */
export const LINK_COLORS = {
  lan: "var(--lan)",
  "5ghz": "var(--w5)",
  "6ghz": "var(--w6)",
  "2_4ghz": "var(--w24)",
  wlan: "var(--muted)",
  none: "var(--muted)",
};

/** The course of the last rates, drawn behind the strip of the internet. */
function graphHtml(samples) {
  const { width, height } = GRAPH;
  const paths = sparkPaths(samples, width, height);
  if (!paths) return "";
  return `<span class="graph" aria-hidden="true"><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><linearGradient id="map-load" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".26"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs><path d="${paths.area}" fill="url(#map-load)"/><path class="dn" d="${paths.down}"/><path class="up" d="${paths.up}"/></svg></span>`;
}

/** The internet at the top: a button to its page with the state and the rates, plain text where the box tells nothing. */
function internetHtml(state, t) {
  const internet = state.data?.internet;
  const name = (sub) =>
    `<span class="id"><span class="disc">${ic("globe")}</span><span><b>${escapeHtml(t.internetNode)}</b>${sub ? `<small>${escapeHtml(sub)}</small>` : ""}</span></span>`;
  if (!internet) return `<div class="inet">${name("")}</div>`;
  const down = internet.connected === false;
  const since = typeof internet.uptime === "number" ? fill(t.inet.since, { time: formatDuration(internet.uptime, t.inet.units).replaceAll(" ", "\u00a0") }) : t.inet.nodeUp;
  const rates = nodeRates(internet, state.language);
  return `<button class="inet${down ? " down" : ""}" data-act="internet" data-k="internet" aria-label="${escapeHtml(internetLabel(internet, t, state.language))}" title="${escapeHtml(t.inet.open)}">
    ${name(down ? t.inet.nodeDown : since)}${graphHtml(internet.samples)}
    ${rates ? `<span class="rates"><span><i></i>↓<em> ${escapeHtml(t.inet.down)}</em></span><span>${escapeHtml(rates.down)}</span><span><i class="up"></i>↑<em> ${escapeHtml(t.inet.up)}</em></span><span>${escapeHtml(rates.up)}</span></span>` : ""}</button>`;
}

/** Whether a search or a filter narrows the map: then every line is open and nothing is cut. */
const narrowed = (state) => Boolean(state.query?.trim()) || !["all", "online"].includes(state.filter ?? "all");

/** The devices a long line keeps on the phone: first the one pointed at, then the conspicuous ones. */
function firstFew(clients, state) {
  const odd = (c) => (c.id === state.hl ? 2 : Number(isWeak(c, state.threshold) || isBlocked(c)));
  return new Set([...clients].sort((a, b) => odd(b) - odd(a)).slice(0, FOLD_SHOW));
}

/** The devices of one kind of link: a plate with the channel and its load, then the tiles on the line. */
function groupHtml(island, bus, state, t, now) {
  const m = t.map;
  const title = m.buses[bus.key];
  const key = `${island.key}:${bus.key}`;
  const filtering = narrowed(state);
  const closed = !filtering && Boolean(state.mapClosed?.has(key));
  const radio = bus.type === "wlan" ? island.node?.radios?.[bus.key] : null;
  const load = typeof radio?.utilization === "number" ? radio.utilization : null;
  const odd = closed ? bus.clients.filter((c) => isWeak(c, state.threshold) || isBlocked(c)).length : 0;
  const info = closed
    ? odd ? fill(m.foldedOdd, { n: odd }) : m.folded
    : radio
      ? [typeof radio.channel === "number" ? fill(t.channel, { n: radio.channel }) : "", load === null ? "" : `${load} %`].filter(Boolean).join(", ")
      : (m.busInfo[bus.key] ?? "");
  const style = bus.type === "wlan" ? " wl" : bus.type === "none" ? " no" : "";
  const icon = bus.type === "wlan" ? "wifi" : bus.type === "none" ? "help" : "lan";
  const label = fillCount(m, "bus", bus.clients.length, { name: title });
  // while the map is narrowed there is nothing to fold, so the plate is no button then
  const tag = filtering ? "div" : "button";
  const act = filtering ? "" : ` type="button" data-mapbus="${escapeHtml(key)}" data-k="${escapeHtml(`bus-${key}`)}" aria-expanded="${!closed}" aria-label="${escapeHtml([label, info].filter(Boolean).join(", "))}"`;
  const plate = `<${tag} class="plate${load !== null && load >= BUSY_UTILIZATION ? " busy" : ""}"${act}>${ic(icon)}<span class="pt"><b>${escapeHtml(title)}</b>${info ? `<small>${escapeHtml(info)}</small>` : ""}</span><span class="n">${bus.clients.length}</span>${filtering ? "" : `<span class="chev">${ic("chev")}</span>`}${load === null ? "" : `<span class="load"><i style="width:${Math.min(100, Math.max(0, load))}%"></i></span>`}</${tag}>`;
  const cut = !filtering && !closed && bus.clients.length >= FOLD_FROM && !state.mapMore?.has(key);
  const keep = cut ? firstFew(bus.clients, state) : null;
  const tiles = closed ? "" : bus.clients.map((client) => deviceButton(client, state, t, now, keep && !keep.has(client) ? "surplus" : "")).join("");
  const more = cut
    ? `<button type="button" class="showmore" data-mapmore="${escapeHtml(key)}" data-k="${escapeHtml(`more-${key}`)}">${escapeHtml(fill(m.more, { n: bus.clients.length - FOLD_SHOW }))}</button>`
    : "";
  return `<div class="grp${style}" data-key="${escapeHtml(`${island.key}-${bus.key}`)}" role="group" aria-label="${escapeHtml(label)}" style="--c:${LINK_COLORS[bus.key]}">
      ${plate}
      ${tiles}${more}</div>`;
}

/** How a repeater is linked, as [colour, html of the words]. */
function uplinkText(node, t) {
  const m = t.map;
  const style = uplinkStyle(node);
  if (style === "unknown") return [LINK_COLORS.none, escapeHtml(m.legendUnknown)];
  const key = style === "lan" ? "lan" : (node.uplink.band ?? "wlan");
  const signal = typeof node.uplink.signal_dbm === "number" ? `, ${node.uplink.signal_dbm} dBm` : "";
  return [LINK_COLORS[key] ?? LINK_COLORS.wlan, fill(escapeHtml(m.upVia), { link: `<b>${escapeHtml(m.buses[key] ?? m.buses.wlan)}</b>` }) + signal];
}

/** The box, a repeater, or the devices no access point is known for. */
function hubHtml(island, online, state, t, now) {
  const m = t.map;
  const node = island.node;
  const root = node?.role === "master";
  const name = node?.name ?? t.unassigned;
  const count = (type) => online.filter((c) => c.link_type === type).length;
  const [lan, wlan] = [count("lan"), count("wlan")];
  const links = [lan ? fill(t.summaryLan, { n: lan }) : "", wlan ? fill(t.summaryWlan, { n: wlan }) : ""].filter(Boolean).join(", ");
  const sub = node ? [node.model === node.name ? "" : node.model, node.firmware ? `FRITZ!OS ${node.firmware}` : ""].filter(Boolean).join(", ") : m.lostHint;
  const [color, via] = node && !root ? uplinkText(node, t) : [];
  // as many columns as make neighbours about equally high
  const cells = Math.max(1, island.shown + island.buses.length);
  const columns = cells <= 7 ? 1 : cells <= 14 ? 2 : cells <= 30 ? 3 : 4;
  const note = island.hidden ? fill(m.hidden, { n: island.hidden }) : island.shown ? "" : m.empty;
  return `<section class="hub${root ? " root" : node ? "" : " lost"}" data-key="${escapeHtml(island.key)}" data-node="${escapeHtml(island.key)}" data-up="${node && !root ? uplinkStyle(node) : ""}" style="--n:${cells};--w:${Math.max(300, columns * 222 + 18)}px${color ? `;--c:${color}` : ""}" aria-label="${escapeHtml(fillCount(m, "island", island.shown, { name }))}">
    <div class="hh"${node ? ` tabindex="0" role="group" data-k="${escapeHtml(`hub-${island.key}`)}" aria-label="${escapeHtml(tipText(null, node, t).join(", "))}"` : ""}><span class="disc">${ic(root ? "router" : node ? "ap" : "help")}</span><div class="ht"><h3>${escapeHtml(name)}</h3>${sub ? `<small>${escapeHtml(sub)}</small>` : ""}${via ? `<span class="via">${via}</span>` : ""}</div>
      <div class="sum"><b>${online.length}</b>${escapeHtml(links || m.online)}</div></div>
    ${island.buses.length ? `<div class="run">${island.buses.map((bus) => groupHtml(island, bus, state, t, now)).join("")}</div>` : ""}
    ${note ? `<p class="hubnote">${escapeHtml(note)}</p>` : ""}</section>`;
}

/** The view: the internet, the box and below it the repeaters. The lines between them come from drawLinks. */
export function renderLayers(model, state, t, now) {
  const online = (state.data?.clients ?? []).filter((c) => c.online);
  const known = new Set(model.islands.map((island) => island.node?.mac));
  const hub = (island) =>
    hubHtml(island, online.filter((c) => (island.node ? c.ap_mac === island.node.mac : !known.has(c.ap_mac))), state, t, now);
  const isRoot = (island) => island.node?.role === "master";
  const others = model.islands.filter((island) => !isRoot(island));
  return `<svg class="links" id="links" data-drawn aria-hidden="true"></svg>${internetHtml(state, t)}
    ${model.islands.filter(isRoot).map(hub).join("")}${others.length ? `<div class="reps">${others.map(hub).join("")}</div>` : ""}`;
}

// what was drawn last into each svg: its own HTML also holds the highlight
const drawnLines = new WeakMap();

function setLines(svg, html) {
  if (drawnLines.get(svg) === html) return;
  drawnLines.set(svg, html);
  svg.innerHTML = html;
}

/**
 * The lines between the internet, the box and the repeaters, measured from the laid-out map. A
 * repeater that does not stand right below the box gets its line around the outside.
 */
export function drawLinks(root) {
  const canvas = root.querySelector("#mapcanvas");
  const svg = root.querySelector("#links");
  const inet = canvas?.querySelector(".inet");
  const box = canvas?.querySelector(".hub.root");
  if (!svg) return;
  if (!inet || !box) return setLines(svg, "");
  const w = canvas.getBoundingClientRect();
  if (!w.width) return;
  const narrow = w.width <= NARROW_MAP;
  const R = 9; // the radius of a bend
  const at = (el) => {
    const r = el.getBoundingClientRect();
    const d = el.querySelector(".disc").getBoundingClientRect();
    return { left: r.left - w.left, top: r.top - w.top, bottom: r.bottom - w.top, x: d.left - w.left + d.width / 2, y: d.top - w.top + d.height / 2 };
  };
  const line = (to, style, color, d, [x1, y1], [x2, y2]) =>
    `<g class="lk ${style}" data-to="${escapeHtml(to)}" style="--c:${color}"><path d="${d}"></path><path class="flow" d="${d}"></path><circle cx="${x1}" cy="${y1}" r="4"></circle><circle cx="${x2}" cy="${y2}" r="4"></circle></g>`;
  const i = at(inet);
  const b = at(box);
  const down = inet.classList.contains("down");
  const lines = [line(box.dataset.node, down ? "lan cut" : "lan", down ? "var(--bad)" : LINK_COLORS.lan, `M${i.x} ${i.bottom}V${b.top}`, [i.x, i.bottom], [i.x, b.top])];
  let first = null;
  for (const el of canvas.querySelectorAll(".reps > .hub:not(.lost)")) {
    const e = at(el);
    const style = el.dataset.up;
    const color = el.style.getPropertyValue("--c");
    const lane = LANES[style];
    first ??= e.top;
    if (narrow) {
      const x = b.left - lane.x[0];
      const y = b.y + lane.from;
      lines.push(line(el.dataset.node, style, color, `M${b.left} ${y}H${x + R}Q${x} ${y} ${x} ${y + R}V${e.y - R}Q${x} ${e.y} ${x + R} ${e.y}H${e.left}`, [b.left, y], [e.left, e.y]));
    } else if (Math.abs(e.top - first) < 2) {
      lines.push(line(el.dataset.node, style, color, `M${e.x} ${b.bottom}V${e.top}`, [e.x, b.bottom], [e.x, e.top]));
    } else {
      const x = b.left - lane.x[1];
      const y = e.top - lane.above;
      lines.push(line(el.dataset.node, style, color, `M${b.left} ${b.y}H${x + R}Q${x} ${b.y} ${x} ${b.y + R}V${y - R}Q${x} ${y} ${x + R} ${y}H${e.x - R}Q${e.x} ${y} ${e.x} ${y + R}V${e.top}`, [b.left, b.y], [e.x, e.top]));
    }
  }
  setLines(svg, lines.join(""));
}

/**
 * Highlights the way from the internet to what is pointed at: a device, or the head of the box or a
 * repeater; without one it takes the highlight away. It is kept in data-lit, which a redraw leaves alone.
 */
export function traceWay(root, el) {
  const canvas = root.querySelector("#mapcanvas");
  if (!canvas) return;
  const lit = new Map();
  const node = el?.closest(".hub")?.dataset.node;
  const box = canvas.querySelector(".hub.root")?.dataset.node;
  for (const line of node === undefined ? [] : canvas.querySelectorAll(".lk")) {
    if (line.dataset.to === node || (line.dataset.to === box && canvas.querySelector(`.lk[data-to="${CSS.escape(node)}"]`))) lit.set(line, "");
  }
  if (lit.size) canvas.setAttribute("data-lit", "");
  else canvas.removeAttribute("data-lit");
  // along the band of its line up to the device, which is the end
  if (el?.closest(".grp")) {
    lit.set(el, "end");
    for (let at = el.previousElementSibling; at; at = at.previousElementSibling) lit.set(at, "");
  }
  for (const old of canvas.querySelectorAll("[data-lit]")) if (!lit.has(old)) old.removeAttribute("data-lit");
  for (const [part, value] of lit) if (part.getAttribute("data-lit") !== value) part.setAttribute("data-lit", value);
}
