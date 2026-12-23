/* The head of the address page: the choice of the block, the network and what is free in each of its zones. */

import { ic } from "./icons.js";
import { blockPicker, poolText } from "./panel-addresses.js";
import { escapeHtml } from "./shared.js";
import { fill } from "./texts.js";

const FIXED_STATES = ["fix", "offfix", "box"];
const HELD_STATES = ["res", "plan", "hold", "ext"];
const MAX_BLOCK_BUTTONS = 8;

const zoneCells = (m, zone) => m.cells.filter((c) => c.n >= zone.from && c.n <= zone.to && c.state !== "na");

/**
 * What stands in a zone: { used, entries, free, next }. `next` is the last octet of the first address
 * to give a new device, null where there is none; in the DHCP range it is the first one of the range.
 */
export function zoneStats(m, zone) {
  const list = zoneCells(m, zone);
  const first = zone.id === "pool" ? list.find((c) => c.n === m.firstFree) : list.find((c) => c.state === "free" && !c.old);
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
  const net = `<div class="nz nnet"><span class="label">${escapeHtml(h.net)}</span><b>${m.netText}/${m.prefix}</b>
    <small>${ic("router")}${escapeHtml(fill(h.netLine, { gateway: m.gateway ?? "–", mask: m.mask }))}</small>
    <small><i class="dot ${m.dhcp ? "on" : "warn"}"></i>${escapeHtml(m.dhcp ? h.dhcpOn : h.dhcpOff)}</small>
    <small class="sum">${fill(m.wider ? h.usedBlock : h.used, { used: strong(m.used), total: m.usable })}</small></div>`;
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
      // in a larger network the first free address of the range may be in another block: then there is no button
      const next = s.next !== null
        ? `<button class="nfree" data-aip="${s.next}" data-k="next-${z.id}">${escapeHtml(h.next)} <span class="mono">.${s.next}</span>${ic("right")}</button>`
        : s.free ? "" : `<small>${escapeHtml(h.noFree)}</small>`;
      return `<div class="nz z-${z.id}" data-hl="${z.from}-${z.to}"><span class="label">${pool ? '<i class="sw"></i>' : ""}${escapeHtml(t.addr.zones[z.id])}${pool ? edit : ""}</span><b>.${z.from} – .${z.to}</b>${meter(zoneCells(m, z))}
        <small>${counts}${full}</small>${whole}
        ${next}
        <small class="why">${escapeHtml(h.why[z.id])}</small></div>`;
    })
    .join("");
  const away = m.pool && !m.hasPool
    ? `<div class="nz"><span class="label"><i class="sw"></i>${escapeHtml(t.addr.areaPool)}${edit}</span><b class="long">${escapeHtml(poolText(m))}</b><small>${fill(h.used, { used: strong(m.poolUsed), total: m.poolSize })}</small></div>`
    : "";
  return `<section class="card nhead" style="--z:${m.zones.length + (away ? 1 : 0)}">${net}${zones}${away}</section>`;
}
