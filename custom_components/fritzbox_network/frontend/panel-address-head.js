/* Around the map of the address page: the choice of the block, the network and its zones, the hints and the groups. */

import { ic } from "./icons.js";
import { blockPicker, displayName, elsewhere, matches, oldNames, poolText } from "./panel-addresses.js";
import { escapeHtml } from "./shared.js";
import { fill } from "./texts.js";

const FIXED_STATES = ["fix", "offfix", "box", "vpn", "offvpn"];
const HELD_STATES = ["res", "plan", "hold", "ext"];
const MAX_BLOCK_BUTTONS = 8;

const zoneCells = (m, zone) => m.cells.filter((c) => c.n >= zone.from && c.n <= zone.to && c.state !== "na");

/**
 * What stands in a zone: { used, entries, free, next }. `next` is the last octet of the first address
 * to give a new device, null where there is none; in the DHCP range it is the first one of the range,
 * and where that lies in another block the first one of this block.
 */
export function zoneStats(m, zone) {
  const list = zoneCells(m, zone);
  const first = (zone.id === "pool" && list.find((c) => c.n === m.firstFree)) || list.find((c) => c.state === "free" && !c.old);
  return {
    used: list.filter((c) => c.device).length,
    entries: list.filter((c) => HELD_STATES.includes(c.state)).length,
    free: list.filter((c) => c.state === "free").length,
    next: first?.n ?? null,
  };
}

/** The bar of a zone: fixed, dynamic online, dynamic offline and held back. */
function meter(list) {
  const size = list.length || 1;
  const parts = [["f", FIXED_STATES], ["d", ["dyn"]], ["o", ["off"]], ["e", HELD_STATES]]
    .map(([cls, states]) => [cls, list.filter((c) => states.includes(c.state)).length])
    .filter(([, n]) => n)
    .map(([cls, n]) => `<i class="${cls}" style="width:${((n / size) * 100).toFixed(2)}%"></i>`);
  return `<div class="nmeter" aria-hidden="true">${parts.join("")}</div>`;
}

const strong = (n) => `<strong>${n}</strong>`;

/** The choice of the /24 block of a larger network: buttons while they fit, else the list. */
export function blockBarHtml(m, t) {
  if (!m.wider) return "";
  if (m.blocks.length > MAX_BLOCK_BUTTONS) return blockPicker(m, t);
  const b = t.addr.block;
  const buttons = m.blocks
    .map((x) => {
      const what = [x.devices === 1 ? b.deviceOne : fill(b.devices, { n: x.devices }), x.box ? b.box : "", x.pool ? b.pool : ""].filter(Boolean).join(" · ");
      return `<button data-anet="${x.net}" data-k="nb-${x.net}" aria-pressed="${x.base === m.base}"><span class="mono">${x.net}</span><small>${escapeHtml(what)}</small><span class="nmeter" aria-hidden="true">${x.devices ? `<i class="d" style="width:${((x.devices / 254) * 100).toFixed(2)}%"></i>` : ""}</span></button>`;
    })
    .join("");
  return `<section class="card nblocks"><span class="label">${escapeHtml(b.label)}</span><div role="group" aria-label="${escapeHtml(b.label)}">${buttons}</div></section>`;
}

/** The network and its zones; a DHCP range that lies in another block has a column of its own. */
export function headHtml(m, ctx) {
  const { t, addr } = ctx;
  const h = t.addr.head;
  const netLine = `${escapeHtml(fill(h.netLine, { gateway: m.gateway ?? "–", mask: m.mask }))} · ${fill(m.wider ? h.usedBlock : h.used, { used: strong(m.used), total: m.usable })}`;
  const net = `<div class="ihead"><span class="ico">${ic("router")}</span>
    <span class="who"><b><span class="sr">${escapeHtml(h.net)} </span>${m.netText}/${m.prefix}</b><small>${netLine}</small></span>
    <span class="chip ${m.dhcp ? "ok" : "warn"}"><i class="dot ${m.dhcp ? "on" : "warn"}" aria-hidden="true"></i>${escapeHtml(m.dhcp ? h.dhcpOn : h.dhcpOff)}</span></div>`;
  const edit = ctx.canWrite && m.dhcp ? `<button class="nlink" data-apool="toggle" data-k="pool-toggle" aria-expanded="${Boolean(addr.poolOpen)}">${ic("pencil")}${escapeHtml(h.change)}</button>` : "";
  const percent = m.poolSize ? Math.round((m.poolUsed / m.poolSize) * 100) : 0;
  const zones = m.zones
    .map((z) => {
      const s = zoneStats(m, z);
      const pool = z.id === "pool";
      const counts = [
        fill(h.zoneUsed, { n: strong(s.used) }),
        s.entries ? fill(h.zoneHeld, { n: s.entries }) : "",
        fill(h.zoneFree, { n: strong(s.free) }),
      ].filter(Boolean).join(" · ");
      const full = pool && !m.wider ? `<span class="full">${escapeHtml(fill(h.full, { percent }))}</span>` : "";
      const whole = pool && m.wider ? `<small>${escapeHtml(fill(h.wholeRange, { range: poolText(m), percent }))}</small>` : "";
      const next = s.next !== null
        ? `<button class="nfree" data-aip="${s.next}" data-k="next-${z.id}">${escapeHtml(h.next)} <span class="mono">.${s.next}</span>${ic("right")}</button>`
        : `<small>${escapeHtml(h.noFree)}</small>`;
      return `<div class="nz z-${z.id}" data-hl="${z.from}-${z.to}"><span class="label">${pool ? '<i class="sw"></i>' : ""}${escapeHtml(t.addr.zones[z.id])}${pool || !m.pool ? edit : ""}</span><b>.${z.from} – .${z.to}</b>${meter(zoneCells(m, z))}
        <small>${counts}${full}</small>${whole}
        ${next}
        <small class="why">${escapeHtml(h.why[z.id])}</small></div>`;
    })
    .join("");
  const away = m.pool && !m.hasPool
    ? `<div class="nz"><span class="label"><i class="sw"></i>${escapeHtml(t.addr.areaPool)}${edit}</span><b class="long">${escapeHtml(poolText(m))}</b><small>${fill(h.used, { used: strong(m.poolUsed), total: m.poolSize })}</small></div>`
    : "";
  return `<section class="card nhead" style="--z:${m.zones.length + (away ? 1 : 0)}">${net}<div class="nzones">${zones}${away}</div></section>`;
}

// how full the range is stands in the head: a hint only once it gets tight
const inHead = (h) => h.key === "poolUsage" && h.level === "info";

// several hints of these kinds are told once, with their addresses as buttons
const BUNDLED = ["poolFixed", "reserved", "entryConflict"];

/** The hints as they are shown: [{ key, level, list }] in the order given, without the muted ones. */
export function hintGroups(hints, muted) {
  const groups = [];
  for (const h of hints) {
    if (muted.includes(h.id) || inHead(h)) continue;
    const group = BUNDLED.includes(h.key) && groups.find((g) => g.key === h.key);
    if (group) group.list.push(h);
    else groups.push({ key: h.key, level: h.level, list: [h] });
  }
  return groups;
}

/** The buttons of a hint: the addresses it is about. */
function jumps(m, own, group) {
  const [first] = group.list;
  const button = (n, id, name) => `<button class="njump" data-aip="${n}" data-k="nj-${escapeHtml(id)}"><span class="mono">.${n}</span>${name ? `<span class="nn">${escapeHtml(name)}</span>` : ""}</button>`;
  if (first.jump) return `<button class="njump" data-ablock="${escapeHtml(first.jump.net)}" data-an="${first.jump.n}" data-k="nj-${escapeHtml(first.id)}"><span class="mono">${escapeHtml(first.values.ip)}</span></button>`;
  if (first.key.startsWith("offlineFixed")) {
    return [...m.devices.values()].filter((d) => d.kind === "fix" && !d.online).sort((x, y) => x.n - y.n).map((d) => button(d.n, `${first.id}:${d.n}`, displayName(d, own))).join("");
  }
  return group.list
    .filter((h) => h.n !== null)
    .sort((x, y) => x.n - y.n)
    .map((h) => button(h.n, h.id, h.key !== "dup" && m.devices.has(h.n) ? displayName(m.devices.get(h.n), own) : ""))
    .join("");
}

/** What stands out; in a narrow panel the list folds away behind its heading. */
export function hintsHtml(m, ctx) {
  const { t, own, hints, addr, wide } = ctx;
  const a = t.addr;
  const groups = hintGroups(hints, own.muted);
  const muted = own.muted.filter((id) => hints.some((h) => h.id === id && !inHead(h)));
  const rows = groups
    .map((g) => {
      const [first] = g.list;
      const values = Object.fromEntries(Object.entries(first.values).map(([k, v]) => [k, escapeHtml(String(v))]));
      const text = g.list.length > 1 ? fill(a.hintsMany[g.key], { n: g.list.length }) : fill(a.hints[g.key], values);
      const buttons = jumps(m, own, g);
      return `<li class="nh ${g.level}">${ic(g.level === "info" ? "info" : "alert")}<div><p>${text}</p>${buttons ? `<div class="njumps">${buttons}</div>` : ""}</div>
        <button class="nx" data-amute="${escapeHtml(g.list.map((h) => h.id).join("|"))}" title="${escapeHtml(a.hintHideTitle)}" aria-label="${escapeHtml(a.hintHideTitle)}">${ic("eyeOff")}</button></li>`;
    })
    .join("");
  const open = wide || Boolean(addr.hintsOpen);
  const title = `<span class="cnt ${groups[0]?.level ?? ""}">${groups.length}</span><h2>${escapeHtml(a.hintsTitle)}</h2>`;
  const heading = wide ? `<div class="nhh">${title}</div>` : `<button class="nhh" data-ahints="toggle" data-k="n-hints" aria-expanded="${open}">${title}${ic("chev")}</button>`;
  const again = muted.length ? `<p class="muted-row">${escapeHtml(fill(a.hintMuted, { n: muted.length }))} · <button data-aunmute>${escapeHtml(a.hintShowAgain)}</button></p>` : "";
  return `<section class="card nhints${open ? " open" : ""}">${heading}
    <div class="nhb">${rows ? `<ul>${rows}</ul>` : `<p class="muted">${escapeHtml(a.hintNone)}</p>`}${again}</div></section>`;
}

/** The address groups of the block with how full each is, and the way to the dialog. */
export function groupsHtml(m, ctx) {
  const { t, own } = ctx;
  const g = t.addr.groups;
  const list = [...own.blocks].sort((x, y) => x.from - y.from);
  const rows = list
    .map((b) => {
      const inside = m.cells.filter((c) => c.n >= b.from && c.n <= b.to);
      const used = inside.filter((c) => c.device).length;
      const held = inside.filter((c) => c.entry && !c.device).length;
      const size = b.to - b.from + 1;
      const share = (n) => ((n / size) * 100).toFixed(2);
      return `<li data-hl="${b.from}-${b.to}" style="--bc:var(${b.color})"><i></i><span class="gn"><b>${escapeHtml(b.name)}</b><small class="mono">.${b.from}${size > 1 ? ` – .${b.to}` : ""}</small></span>
        <span class="gm" title="${escapeHtml(fill(size === 1 ? g.cardStatsOne : g.cardStats, { used, held, size }))}"><small>${used}${held ? ` + ${held}` : ""} / ${size}</small><span class="nmeter" aria-hidden="true"><i style="width:${share(used)}%"></i><i class="held" style="width:${share(held)}%"></i></span></span></li>`;
    })
    .join("");
  return `<section class="card ngroups"><div class="nch"><h2>${escapeHtml(g.title)}</h2><button class="nlink" data-agroups="open" data-k="groups-open" aria-haspopup="dialog">${ic(list.length ? "pencil" : "tag")}${escapeHtml(list.length ? g.cardEdit : g.cardNew)}</button></div>
    ${rows ? `<ul>${rows}</ul>` : `<p class="muted">${escapeHtml(g.cardNone)}</p>`}</section>`;
}

const SHOWN_HITS = 8;

/**
 * What the search finds, as buttons under the filters: every address of the block shown that the map marks
 * (those somebody has or has noted first), then the hits of the other blocks of a larger network. Empty
 * while nothing is searched.
 */
export function hitsHtml(m, ctx, all) {
  const { t, own, query } = ctx;
  if (!String(query ?? "").trim()) return "";
  const a = t.addr;
  const x = a.hits;
  const noteOf = (c) => own.notes?.[`${m.baseText}${c.n}`];
  const bare = (c) => Number(["free", "na"].includes(c.state) && !c.old && !noteOf(c));
  const here = m.cells.filter((c) => matches(m, c, ctx)).sort((x, y) => bare(x) - bare(y) || x.n - y.n);
  const there = elsewhere(m, all, query);
  const button = (attr, k, ip, name) => `<button class="njump" ${attr} data-k="${k}"><span class="mono">${ip}</span><span class="nn">${escapeHtml(name)}</span></button>`;
  const more = (list) => (list.length > SHOWN_HITS ? `<span>${escapeHtml(fill(x.more, { n: list.length - SHOWN_HITS }))}</span>` : "");
  const nameOf = (c) => (c.device ? displayName(c.device, own) : c.entry ? c.entry.name || a.states[c.entry.kind] : c.old ? oldNames(c.old, own) : noteOf(c) || a.states[c.state]);
  const found = here.slice(0, SHOWN_HITS).map((c) => button(`data-aip="${c.n}"`, `hit-${c.n}`, `.${c.n}`, nameOf(c))).join("");
  const away = there.slice(0, SHOWN_HITS).map((r) => button(`data-ablock="${escapeHtml(r.net)}" data-an="${r.n}"`, `else-${escapeHtml(r.ip)}`, escapeHtml(r.ip), r.name || a.nobody)).join("");
  return `<div class="nhits"><span>${escapeHtml(here.length === 1 ? x.one : fill(x.many, { n: here.length }))}</span>${found}${more(here)}${away ? `<span class="br">${escapeHtml(fill(x.elsewhere, { n: there.length }))}</span>${away}${more(there)}` : ""}</div>`;
}
