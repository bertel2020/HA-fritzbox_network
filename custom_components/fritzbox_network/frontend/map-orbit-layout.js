/*
 * The geometry of the network map as an orbit, without the DOM: a circle for the box and for every
 * repeater with their devices on rings around them, the internet above the box, and the trunks between.
 */

import { MAP_BUSES, busOf } from "./shared.js";

/** The id of the hub that holds the devices without a known access point; it is placed without a trunk. */
export const UNASSIGNED = "none";

const TAU = Math.PI * 2;
const UP = Math.PI * 1.5;

// a name at type scale 1: its widest line, how many lines, the height of one
const NAME = { width: 104, rows: 3, size: 12, line: 14 };

// the line under a name says what is wrong; it always has its room, so that a new state moves nothing
const NOTES = ["gesperrt", "schwach", "blocked", "weak", "-88 dBm"];
const NOTE = { size: 11.5, weight: 600 };

/*
 * A circle with names. nr: radius of a disc, core: of the middle, cw and strip: half the width that a
 * trunk keeps free on the rings and across, r0 and dr: the first ring and the step to the next,
 * step: how fine both are tried, pad: between two things, rim: outside of the outermost name.
 */
const WIDE = { label: true, nr: 21, core: 58, cw: 26, strip: 15, r0: 128, dr: 78, step: 8, pad: 5, rim: 30, corridors: [] };

// half the size of the internet capsule, and the space between two systems
const CAPSULE = { width: 118, height: 33, gap: 30, beside: 14 };
const BESIDE = 26;

// below this width of the map the repeaters may also stand under the box
const VERTICAL_BELOW = 1150;
const VERTICAL_HEIGHT = 1180;
const MIN_HEIGHT = 500;
const MAX_ZOOM = 1.2;

// zoomed out further than this, the internet is drawn larger
const FAR = 0.7;
const FAR_CAPSULE = 1.55;

const TRIES = 22;
const MAX_RINGS = 7;
const COARSE = 14;

// how wide this is tells one font from another: a font that loads late breaks the names anew
const PROBE = "Hamburgefonstiv 0123";

const layouts = new Map();
const arrangements = new Map();

/** Keeps the latest few results only. */
function keep(memo, key, value, limit) {
  memo.delete(key);
  memo.set(key, value);
  if (memo.size > limit) memo.delete(memo.keys().next().value);
}

/** Random numbers that are the same for the same hub, so that it always looks the same. */
function randomFor(text) {
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

/** Breaks a name at its joints into as few and as even lines as fit; what does not fit in `rows` lines ends in "…". */
export function wrap(name, max, rows, measure, size = NAME.size, weight = 500) {
  const width = (s) => measure(s.trim(), size, weight);
  const pieces = (part) => {
    const out = [];
    let chars = Array.from(part);
    while (chars.length > 1 && width(chars.join("")) > max) {
      let n = chars.length - 1;
      while (n > 1 && width(chars.slice(0, n).join("")) > max) n--;
      out.push(chars.slice(0, n).join(""));
      chars = chars.slice(n);
    }
    return [...out, chars.join("")];
  };
  const text = String(name ?? "");
  const parts = (text.match(/[^\s\-_.]+[\s\-_.]*|[\s\-_.]+/g) ?? [text]).flatMap(pieces);

  let best = null;
  const split = (from, lines) => {
    if (from === parts.length) {
      const cost = lines.length * 40 + Math.max(...lines.map(width));
      if (!best || cost < best.cost) best = { cost, lines };
      return;
    }
    if (lines.length === rows) return;
    let line = "";
    for (let i = from; i < parts.length; i++) {
      line += parts[i];
      if (i > from && width(line) > max) break;
      split(i + 1, [...lines, line]);
    }
  };
  split(0, []);
  if (best) return best.lines.map((s) => s.trim());

  const lines = [""];
  for (const part of parts) {
    if (width(lines.at(-1) + part) <= max) lines[lines.length - 1] += part;
    else if (lines.length < rows) lines.push(part);
    else {
      let chars = Array.from(lines.at(-1).trim());
      while (chars.length && width(`${chars.join("")}…`) > max) chars = chars.slice(0, -1);
      lines[rows - 1] = `${chars.join("")}…`;
      break;
    }
  }
  return lines.map((s) => s.trim());
}

/** The rings to try, the smallest first: from the first radius on, with too little room for all left out. */
function* ringSets(count, o) {
  const room = o.nr * 2 + o.pad + (o.label ? 34 : 0);
  const sets = [];
  for (let n = 1; n <= MAX_RINGS; n++)
    for (let r0 = o.r0; r0 <= o.r0 + 110; r0 += o.step)
      for (let dr = o.dr; dr <= o.dr + 44; dr += o.step) {
        if (n === 1 && dr > o.dr) continue;
        const rings = Array.from({ length: n }, (_, i) => r0 + i * dr);
        if (rings.reduce((sum, r) => sum + (TAU * r) / room, 0) >= count) sets.push(rings);
      }
  yield* sets.sort((a, b) => a.at(-1) - b.at(-1) || a.length - b.length);
  // a crowded access point: one ring more each time, and all of them wider, until everything has its place
  const wide = o.dr + 44;
  for (let n = MAX_RINGS; ; n++) {
    const grow = 1 + (n - MAX_RINGS) * 0.03;
    const rings = Array.from({ length: n }, (_, i) => (o.r0 + 24 + i * wide) * grow);
    if (rings.reduce((sum, r) => sum + (TAU * r) / room, 0) >= count) yield rings;
  }
}

/** How many devices of a sector go on each ring: by the length of the ring, with a little chance from the second try on. */
function share(count, rings, attempt, random) {
  if (count <= 2 && rings.length > 1) return rings.map((_, i) => (i === attempt % rings.length ? count : 0));
  const total = rings.reduce((a, b) => a + b, 0);
  const want = rings.map((r) => (r / total) * count);
  const out = want.map(Math.floor);
  want
    .map((v, i) => [v - out[i] + (attempt ? random() * 0.8 : 0), i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, count - out.reduce((a, b) => a + b, 0))
    .forEach(([, i]) => out[i]++);
  return out;
}

/** The devices by kind of link in the order of the layers view, the strongest signal first, each with its part of the circle. */
function sectorsOf(devices) {
  const sectors = MAP_BUSES.map((key) => ({
    key,
    devices: devices
      .filter((d) => busOf(d) === key)
      .sort((a, b) => (b.signal_dbm ?? 0) - (a.signal_dbm ?? 0) || (a.id < b.id ? -1 : 1)),
  })).filter((s) => s.devices.length);
  const weight = (s) => Math.max(s.devices.length, devices.length * 0.12, 1);
  const total = sectors.reduce((sum, s) => sum + weight(s), 0);
  let at = 0;
  for (const s of sectors) {
    s.from = at;
    at += weight(s) / total;
    s.to = at;
  }
  return sectors;
}

/** The parts of a ring that the trunks leave free, as [from, to] in radians. */
function freeArcs(r, { corridors, cw }) {
  if (!corridors.length) return [[-Math.PI / 2, UP]];
  const half = Math.asin(Math.min(0.95, cw / r));
  return corridors.map((c, i) => [c + half, (corridors[i + 1] ?? corridors[0] + TAU) - half]);
}

const lengthOf = (arcs) => arcs.reduce((sum, [from, to]) => sum + to - from, 0);

/** The angle at a fraction of the free parts of a ring. */
function angleAt(fraction, arcs) {
  let rest = fraction * lengthOf(arcs);
  for (const [from, to] of arcs) {
    if (rest <= to - from) return from + rest;
    rest -= to - from;
  }
  return arcs.at(-1)[1];
}

/** The arcs that a sector covers on the rim, cut by the corridors. */
function piecesOf(sector, R, o) {
  const arcs = freeArcs(R, o);
  const length = lengthOf(arcs);
  const gap = 3 / R;
  const out = [];
  let before = 0;
  for (const [from, to] of arcs) {
    const a = Math.max(sector.from * length, before);
    const b = Math.min(sector.to * length, before + to - from);
    if (b - a > 0.06) out.push([from + a - before + gap, from + b - before - gap]);
    before += to - from;
  }
  return out;
}

/** The name of a device in lines, with the size it takes including the line for a state. */
function labelOf(name, noteWidth, { measure, scale }) {
  const lines = wrap(name, NAME.width * scale, NAME.rows, measure);
  const width = Math.max(...lines.map((line) => measure(line, NAME.size, 500)), noteWidth);
  return { lines, w: width + 4, h: (lines.length + 1) * NAME.line * scale + 2 };
}

/** Puts the sectors around the middle: the smallest rings on which nothing touches anything else. */
function place(hub, sectors, o) {
  const { nr, pad } = o;
  const random = randomFor(String(hub.id));
  const noteWidth = o.label ? Math.max(...NOTES.map((s) => o.measure(s, NOTE.size, NOTE.weight))) : 0;
  const labels = new Map(hub.devices.map((d) => [d, o.label ? labelOf(d.name, noteWidth, o) : null]));
  const boxesOf = (label, x, y) => {
    const disc = [x - nr - 2, y - nr - 2, x + nr + 2, y + nr + 2];
    return label ? [disc, [x - label.w / 2, y + nr + 4, x + label.w / 2, y + nr + 4 + label.h]] : [disc];
  };
  const hit = (a, b) => a[0] < b[2] + pad && b[0] < a[2] + pad && a[1] < b[3] + pad && b[1] < a[3] + pad;
  const inCore = (b) => Math.hypot(Math.max(b[0], 0, -b[2]), Math.max(b[1], 0, -b[3])) < o.core + 12;
  const strips = o.corridors.map((c) => {
    const [x, y] = [Math.round(Math.cos(c)), Math.round(Math.sin(c))];
    return x
      ? [Math.min(0, x * 1e5), -o.strip, Math.max(0, x * 1e5), o.strip]
      : [-o.strip, Math.min(0, y * 1e5), o.strip, Math.max(0, y * 1e5)];
  });

  const once = (rings, attempt) => {
    const nodes = [];
    const taken = [];
    const arcs = rings.map((r) => freeArcs(r, o));
    for (const sector of sectors) {
      const counts = share(sector.devices.length, rings, attempt, random);
      let from = 0;
      for (let k = 0; k < rings.length; k++) {
        const shift = attempt ? (random() - 0.5) * 0.6 : 0;
        const row = sector.devices.slice(from, (from += counts[k])).sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
        for (let i = 0; i < row.length; i++) {
          const a = angleAt(sector.from + ((sector.to - sector.from) * (i + 0.5 + shift)) / row.length, arcs[k]);
          const [x, y] = [Math.cos(a) * rings[k], Math.sin(a) * rings[k]];
          const label = labels.get(row[i]);
          const mine = boxesOf(label, x, y);
          if (mine.some((b) => inCore(b) || strips.some((s) => hit(b, s)) || taken.some((s) => hit(b, s)))) return null;
          taken.push(...mine);
          nodes.push({ id: row[i].id, x, y, a, ring: k, label });
        }
      }
    }
    const reach = taken.map((b) => Math.hypot(Math.max(-b[0], b[2]), Math.max(-b[1], b[3])));
    return { rings, nodes, reach: Math.max(o.core + 30, ...reach) };
  };
  const attempt = (rings) => {
    for (let i = 0; i < TRIES; i++) {
      const found = once(rings, i);
      if (found) return found;
    }
    return null;
  };

  // in coarse steps up to the first rings that work, then the smaller ones in between
  let skipped = [];
  let index = 0;
  for (const rings of ringSets(hub.devices.length, o)) {
    if (index++ % COARSE) {
      skipped.push(rings);
      continue;
    }
    const found = attempt(rings);
    if (found) {
      for (const smaller of skipped) {
        const better = attempt(smaller);
        if (better) return better;
      }
      return found;
    }
    skipped = [];
  }
}

/**
 * One system: `hub` is {id, devices}, and `options` are those of WIDE with `measure` and `scale`.
 * Sectors by kind of link, rings by signal. The rings, nodes and sectors are relative to the middle.
 * The same devices keep their places; with `fresh` they move when one has changed its kind of link.
 */
export function layoutHub(hub, options) {
  const { fresh = false, ...rest } = options;
  const o = { ...WIDE, scale: 1, ...rest };
  const devices = [...hub.devices].sort((a, b) => (a.id < b.id ? -1 : 1));
  const key = JSON.stringify([hub.id, o, o.label ? probe(o.measure) : 0, devices.map((d) => [d.id, d.name])]);
  const buses = devices.map(busOf).join();
  const known = layouts.get(key);
  if (known && (!fresh || known.buses === buses)) return known.layout;

  const sectors = sectorsOf(devices);
  const { rings, nodes, reach } = place({ id: hub.id, devices }, sectors, o);
  const R = reach + o.rim;
  const layout = {
    R,
    core: o.core,
    nr: o.nr,
    rings,
    nodes,
    sectors: sectors.map((s) => ({ key: s.key, count: s.devices.length, pieces: piecesOf(s, R, o) })),
  };
  keep(layouts, key, { buses, layout }, 60);
  return layout;
}

/** What the arrangement depends on: the devices of each access point, the width and the scale of the type, never a signal. */
export function layoutKey(hubs, width, scale = 1) {
  return JSON.stringify([width, scale, hubs.map((h) => [h.id, h.devices.map((d) => d.id).sort()])]);
}

/** The width of a few letters, for what is remembered about names. */
const probe = (measure) => measure(PROBE, NAME.size, 500);

/** The systems and the internet for one choice: how many repeaters stand left, and where the circle without a trunk goes. */
function constellation(box, repeaters, lost, o, { vertical, left, below }) {
  const turn = (a) => (a + (vertical ? Math.PI / 2 : 0)) % TAU;
  const hubLayout = (hub, corridors) =>
    layoutHub(hub, { measure: o.measure, scale: o.scale, core: o.core, r0: o.r0, corridors, fresh: true });
  // the box keeps the way up to the internet free as well
  const ways = [...new Set([...(repeaters.length > left ? [turn(0)] : []), ...(left ? [turn(Math.PI)] : []), UP])];
  const boxLayout = hubLayout(box, box.id === UNASSIGNED ? [] : ways.sort((a, b) => a - b));

  // u runs from the box to the repeaters, v across
  const point = (u, v) => (vertical ? [0 - v, u] : [u, v]);
  const path = (u, v) => point(u, v).map((n) => n.toFixed(1)).join(" ");
  const pos = [{ hub: box, layout: boxLayout, x: 0, y: 0, trunk: null }];
  const gap = repeaters.length > 1 ? 92 : 74;
  const sides = [[1, repeaters.filter((_, i) => i % 2 === 0 || i >= left * 2)], [-1, repeaters.filter((_, i) => i % 2 && i < left * 2)]];
  for (const [side, hubs] of sides) {
    const list = hubs.map((hub) => ({ hub, layout: hubLayout(hub, [turn(side > 0 ? Math.PI : 0)]) }));
    // a trunk that bends does so beside the internet, not through it
    const rim = !vertical && list.length > 1 ? Math.max(boxLayout.R, CAPSULE.width * o.capsule + CAPSULE.beside) : boxLayout.R;
    let at = -(list.reduce((sum, s) => sum + s.layout.R * 2, 0) + (list.length - 1) * BESIDE) / 2;
    for (const { hub, layout } of list) {
      // a single one stands exactly beside the box
      const v = list.length === 1 ? 0 : at + layout.R;
      at += layout.R * 2 + BESIDE;
      const u = side * (rim + gap + layout.R);
      const [from, to] = [side * rim, u - side * layout.R];
      const bend = side * Math.max(gap * 0.55, Math.min(150, Math.abs(v) * 0.35));
      const trunk = `M${path(side * o.core, 0)} L${path(from, 0)} C${path(from + bend, 0)} ${path(to - bend, v)} ${path(to, v)} L${path(u - side * o.core, v)}`;
      const [x, y] = point(u, v);
      pos.push({ hub, layout, x, y, trunk });
    }
  }

  const [w, h] = [CAPSULE.width * 2 * o.capsule, CAPSULE.height * 2 * o.capsule];
  const y = -(boxLayout.R + CAPSULE.gap + h / 2);
  const trunk = box.id === UNASSIGNED ? null : `M0 ${(y + h / 2).toFixed(1)} L0 ${(-o.core).toFixed(1)}`;
  const net = { x: 0, y, w, h, scale: o.capsule, trunk };

  const edges = () => [
    Math.min(-w / 2, ...pos.map((p) => p.x - p.layout.R)),
    Math.min(y - h / 2, ...pos.map((p) => p.y - p.layout.R)),
    Math.max(w / 2, ...pos.map((p) => p.x + p.layout.R)),
    Math.max(...pos.map((p) => p.y + p.layout.R)),
  ];
  if (lost) {
    const layout = hubLayout(lost, []);
    const [, , right, bottom] = edges();
    const at = below ? { x: 0, y: bottom + BESIDE + layout.R } : { x: right + BESIDE + layout.R, y: 0 };
    pos.push({ hub: lost, layout, ...at, trunk: null });
  }
  const [x0, y0, x1, y1] = edges();
  const bounds = [x0 - 16, y0 - 16, x1 + 16, y1 + 20];
  const maxHeight = vertical ? Math.max(o.height, VERTICAL_HEIGHT) : o.height;
  const zoom = Math.min(MAX_ZOOM, o.width / (bounds[2] - bounds[0]), maxHeight / (bounds[3] - bounds[1]));
  const height = Math.max(MIN_HEIGHT, Math.min(maxHeight, (bounds[3] - bounds[1]) * zoom));
  return { pos, net, bounds, vertical, height, zoom };
}

/** Of all choices the one that is shown largest; a later one has to be clearly better. */
function bestOf(box, repeaters, lost, o) {
  let best = null;
  for (const vertical of o.width < VERTICAL_BELOW && repeaters.length ? [false, true] : [false])
    for (let left = 0; left <= (vertical ? 0 : repeaters.length >> 1); left++)
      for (const below of lost ? [false, true] : [false]) {
        const next = constellation(box, repeaters, lost, o, { vertical, left, below });
        if (!best || next.zoom > best.zoom * 1.06) best = next;
      }
  return best;
}

/**
 * Where everything stands. `hubs` are {id, devices}, the box first; the box is at 0/0 with the internet
 * above it. `measure(text, size, weight)` gives a width that has the `scale` of the type in it already.
 * `trunk` is the path from the box (or the internet) to the hub, null without one, and `height` how
 * high the map wants to be. The same devices and width give the same places, with the hubs of this call.
 */
export function arrange(hubs, { width, height, measure, scale = 1 }) {
  if (!hubs.length) return { pos: [], net: { x: 0, y: 0, w: CAPSULE.width * 2, h: CAPSULE.height * 2, scale: 1, trunk: null }, bounds: [-134, -49, 134, 53], vertical: false, height: MIN_HEIGHT };
  const key = layoutKey(hubs, width, scale);
  // a new name or font needs new lines, a new height another choice
  const detail = JSON.stringify([height, probe(measure), hubs.map((h) => h.devices.map((d) => [d.id, d.name]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))]);
  let entry = arrangements.get(key);
  if (entry?.detail !== detail) {
    const [box, ...others] = hubs;
    const lost = others.find((h) => h.id === UNASSIGNED);
    const repeaters = others.filter((h) => h !== lost).sort((a, b) => b.devices.length - a.devices.length || (a.id < b.id ? -1 : 1));
    // larger type needs a larger middle and capsule for the words in them
    const larger = Math.max(1, scale);
    const o = { width, height, measure, scale, core: WIDE.core * larger, r0: WIDE.r0 + WIDE.core * (larger - 1), capsule: larger };
    let result = bestOf(box, repeaters, lost, o);
    if (result.zoom < FAR) result = bestOf(box, repeaters, lost, { ...o, capsule: larger * FAR_CAPSULE });
    entry = { detail, result };
    keep(arrangements, key, entry, 12);
  }
  const { pos, net, bounds, vertical, height: wanted } = entry.result;
  const now = new Map(hubs.map((h) => [h.id, h]));
  return { pos: pos.map((p) => ({ ...p, hub: now.get(p.hub.id) })), net, bounds, vertical, height: wanted };
}
