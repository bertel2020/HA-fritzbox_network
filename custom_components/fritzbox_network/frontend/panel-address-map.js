/* The map of the address page: the 256 addresses of a /24 in rows of ten, the DHCP range outlined as one area. */

import { ic } from "./icons.js";
import { blockOf, displayName, matches, oldNames } from "./panel-addresses.js";
import { escapeHtml } from "./shared.js";
import { fill } from "./texts.js";

const ENTRY_ICON = { plan: "clock", hold: "lock", ext: "eyeOff" };

/** The tile of an address: its number (the box has an icon), the icon of an entry, and what is put in. */
export function tileHtml(cell, inner = "") {
  const icon = ENTRY_ICON[cell.state];
  return `<span class="nb" data-s="${cell.state}">${cell.state === "box" ? ic("router") : `<b>${cell.n}</b>`}${icon ? ic(icon) : ""}${inner}</span>`;
}

/** The classes of an address inside the range: which of its sides are the edge of the area. */
function edges(n, cols, inRange) {
  if (!inRange(n)) return "";
  const col = n % cols;
  const sides = [
    ["t", !inRange(n - cols)],
    ["b", !inRange(n + cols)],
    ["l", col === 0 || !inRange(n - 1)],
    ["r", col === cols - 1 || !inRange(n + 1)],
  ];
  return ` in${sides.filter(([, on]) => on).map(([side]) => ` ${side}`).join("")}`;
}

/** The space between the two tens of a wide row: the range and a group run on through it. */
function gapHtml(n, cols, inRange, own) {
  // the space belongs to the range only where the addresses on both sides of it do, in the rows above and below too
  const inside = (right) => inRange(right) && inRange(right - 1);
  const cls = inside(n) ? ` in${inside(n - cols) ? "" : " t"}${inside(n + cols) ? "" : " b"}` : "";
  const group = blockOf(own, n);
  const line = group && group === blockOf(own, n - 1) ? `<i class="gl" style="--bc:var(${group.color})"></i>` : "";
  return `<span class="gap${cls}">${line}</span>`;
}

function legendHtml(a, preview) {
  const lg = a.legend;
  const mini = (state) => `<i class="nb mini" data-s="${state}">${ENTRY_ICON[state] ? ic(ENTRY_ICON[state]) : ""}</i>`;
  return [
    [mini("fix"), lg.online],
    [mini("offfix"), lg.offline],
    ['<i class="lp"></i>', preview ? lg.poolPreview : lg.pool],
    [mini("plan"), a.badges.plan],
    [mini("hold"), a.badges.hold],
    [mini("ext"), a.badges.ext],
    ['<i class="mw">!</i>', lg.alert],
    ['<i class="mo"></i>', lg.old],
    ['<i class="mn"></i>', lg.note],
    ['<i class="lg"></i>', lg.block],
  ]
    .map(([sample, text]) => `<span>${sample}${escapeHtml(text)}</span>`)
    .join("");
}

/**
 * The map and its legend. `cols` is 10 or 20; with `names` the tiles carry who has the address.
 * ctx.preview is { from, to } (last octets) of a DHCP range being tried out: it is outlined instead of the one in use.
 */
export function mapHtml(m, ctx, { cols, names }) {
  const { t, own, sel, preview } = ctx;
  const a = t.addr;
  const inRange = (n) => n >= 0 && n < 256 && (preview ? n >= preview.from && n <= preview.to : m.cells[n].pool);
  const warned = new Set(ctx.hints.filter((h) => h.n !== null && h.level !== "info" && !own.muted.includes(h.id)).map((h) => h.n));
  // only one address is a stop of the Tab key, the arrow keys go on from there
  const stop = sel ?? m.gatewayOctet ?? 1;

  const cellHtml = (c, col) => {
    const ip = `${m.baseText}${c.n}`;
    const group = blockOf(own, c.n);
    const name = c.device ? displayName(c.device, own) : (c.entry?.name ?? "");
    const old = c.old ? fill(a.oldAt, { name: oldNames(c.old, own) }) : "";
    const cls = `nc${edges(c.n, cols, inRange)}${matches(m, c, ctx) ? "" : " dim"}${sel === c.n ? " sel" : ""}`;
    const label = [ip, name, old, a.states[c.state], group ? fill(a.inBlock, { name: group.name }) : ""].filter(Boolean).join(", ");
    const who = name || old || (c.entry ? a.states[c.state] : "");
    const marks = `${warned.has(c.n) ? '<i class="mw">!</i>' : ""}${c.old ? '<i class="mo"></i>' : ""}${own.notes[ip] ? '<i class="mn"></i>' : ""}`;
    const line = group ? `<i class="gl${c.n === group.from || col === 0 ? " s" : ""}${c.n === group.to || col === cols - 1 ? " e" : ""}" style="--bc:var(${group.color})"></i>` : "";
    return `<button class="${cls}" data-aip="${c.n}" data-k="a${c.n}" tabindex="${c.n === stop ? 0 : -1}" aria-label="${escapeHtml(label)}">${tileHtml(c, names && who ? `<span class="nm">${escapeHtml(who)}</span>` : "")}${marks}${line}</button>`;
  };

  let rows = "";
  for (let start = 0; start < 256; start += cols) {
    const row = m.cells.slice(start, start + cols).map((c, col) => `${col === 10 ? gapHtml(c.n, cols, inRange, own) : ""}${cellHtml(c, col)}`);
    rows += `<div class="nr"><span class="rl" aria-hidden="true">.${start}</span>${row.join("")}</div>`;
  }
  const label = fill(a.gridLabel, { from: `${m.baseText}0`, to: `${m.baseText}255` });
  return `<div class="nmap${names ? " names" : ""}${preview ? " draft" : ""}" style="--c:${cols}" role="group" aria-label="${escapeHtml(label)}">${rows}</div>
    <div class="nlegend">${legendHtml(a, preview)}</div>`;
}
