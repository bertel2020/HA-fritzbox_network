/* The map of the address page: the 256 addresses of a /24 in rows of ten, the DHCP range outlined as one area. */

import { ic } from "./icons.js";
import { blockOf, displayName, matches, oldNames } from "./panel-addresses.js";
import { escapeHtml } from "./shared.js";
import { whenText } from "./panel-network.js";
import { vpnState } from "./panel-vpn.js";
import { fill } from "./texts.js";

const ENTRY_ICON = { plan: "clock", hold: "lock", ext: "eyeOff", vpn: "shield", offvpn: "shield" };

/**
 * The tile of an address: its number, the icon of an entry, and what is put in. The box has an icon in
 * place of its number; a tile that says who has it (`named`) is wide enough for both.
 */
export function tileHtml(cell, inner = "", named = false) {
  const box = cell.state === "box";
  const icon = box ? "router" : ENTRY_ICON[cell.state];
  const number = box && !named ? "" : `<b>${cell.n}</b>`;
  return `<span class="nb" data-s="${cell.state}">${number}${icon ? ic(icon) : ""}${inner}</span>`;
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

function legendHtml(m, a, preview) {
  const lg = a.legend;
  const mini = (state) => `<i class="nb mini" data-s="${state}">${ENTRY_ICON[state] ? ic(ENTRY_ICON[state]) : ""}</i>`;
  return [
    [mini("fix"), lg.online],
    [mini("offfix"), lg.offline],
    ['<i class="lp"></i>', preview ? lg.poolPreview : lg.pool],
    ...(m.cells.some((c) => c.device?.vpn) ? [[mini("vpn"), "WireGuard"]] : []),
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

/** What the tooltip says about one address; `own` are the entries and groups of the block shown. */
export function tooltipHtml(m, own, n, t, now) {
  const a = t.addr;
  const cell = m.cells[n];
  const ip = `${m.baseText}${n}`;
  const d = cell.device;
  const group = blockOf(own, n);
  const old = cell.old ? fill(a.oldAt, { name: oldNames(cell.old, own) }) : "";
  const what = d ? displayName(d, own) : cell.entry ? cell.entry.name || a.states[cell.state] : old && cell.state !== "na" ? old : a.states[cell.state];
  const sub = [
    d?.vpn ? "WireGuard" : d ? (d.kind === "box" ? "" : d.kind === "dyn" ? a.kindDynamicShort : a.kindFixedShort) : cell.entry?.name ? a.states[cell.state] : "",
    d?.vpn ? t.vpnPage.state[vpnState(d.vpn)] : d ? (d.online ? a.online : `${a.offline}, ${fill(a.lastSeen, { when: whenText(d.lastOnline, now, t) })}`) : "",
    d ? old : "",
    cell.pool ? a.tipPool : "",
    group ? fill(a.inBlock, { name: group.name }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const small = (text) => (text ? `<small>${escapeHtml(text)}</small>` : "");
  return `<span class="mono">${ip}</span><b>${escapeHtml(what)}</b>${small(sub)}${small(own.notes[ip])}`;
}

/**
 * The map and its legend. `cols` is 10 or 20; with `names` the tiles carry who has the address, and rows
 * with nothing but free addresses are folded into one line, unless ctx.addr.openRows has their start.
 * ctx.preview is { from, to } (last octets) of a DHCP range being tried out: it is outlined instead of the one in use.
 */
export function mapHtml(m, ctx, { cols, names }) {
  const { t, own, sel, preview } = ctx;
  const a = t.addr;
  const inRange = (n) => n >= 0 && n < 256 && (preview ? n >= preview.from && n <= preview.to : m.cells[n].pool);
  const warned = new Set(ctx.hints.filter((h) => h.n !== null && h.level !== "info" && !own.muted.includes(h.id)).map((h) => h.n));
  const folds = names && ctx.filter === "all" && !ctx.query.trim();
  const plain = (c) => c.state === "free" && !c.old && !own.notes[`${m.baseText}${c.n}`] && !warned.has(c.n) && c.n !== sel;
  const lines = [];
  for (let start = 0; start < 256; start += cols) {
    const cells = m.cells.slice(start, start + cols);
    const quiet = folds && !ctx.addr?.openRows?.includes(start) && cells.every((c) => plain(c) && inRange(c.n) === inRange(start));
    const last = lines[lines.length - 1];
    if (quiet && last?.quiet && inRange(last.start) === inRange(start)) last.cells.push(...cells);
    else lines.push({ start, quiet, cells });
  }
  // only one address is a stop of the Tab key, the arrow keys go on from there; it has to be one that is shown
  const shown = lines.filter((line) => !line.quiet).flatMap((line) => line.cells);
  const wanted = sel ?? m.gatewayOctet ?? 1;
  const stop = shown.some((c) => c.n === wanted) ? wanted : shown[0]?.n;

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
    return `<button class="${cls}" data-aip="${c.n}" data-k="a${c.n}" tabindex="${c.n === stop ? 0 : -1}" aria-label="${escapeHtml(label)}">${tileHtml(c, names && who ? `<span class="nm">${escapeHtml(who)}</span>` : "", names)}${marks}${line}</button>`;
  };

  const foldHtml = ({ start, cells }) => {
    const to = start + cells.length - 1;
    const inside = inRange(start);
    const range = inside ? ` in${inRange(start - 1) ? "" : " t"}${inRange(to + 1) ? "" : " b"}` : "";
    // the row beside the block may lie only partly in the range: the line runs under or over the rest of it
    const above = inside && inRange(start - 1) ? Array.from({ length: cols }, (_, i) => inRange(start - cols + i)).filter((x) => !x).length : 0;
    const below = inside && inRange(to + 1) ? Array.from({ length: cols }, (_, i) => inRange(to + 1 + i)).filter(Boolean).length : cols;
    const part = `${above ? " tp" : ""}${below < cols ? " bp" : ""}`;
    const style = part ? ` style="${[above ? `--t:${above}` : "", below < cols ? `--b:${below}` : ""].filter(Boolean).join(";")}"` : "";
    return `<button class="nfold${range}${part}"${style} data-aopen="${start}" data-ato="${to}" data-k="nfold-${start}">${ic("chev")}<span class="mono">.${start} – .${to}</span><span>${escapeHtml(fill(a.freeRun, { n: cells.length }))}</span></button>`;
  };
  const rows = lines
    .map((line) => {
      if (line.quiet) return foldHtml(line);
      const row = line.cells.map((c, col) => `${col === 10 ? gapHtml(c.n, cols, inRange, own) : ""}${cellHtml(c, col)}`);
      return `<div class="nr"><span class="rl" aria-hidden="true">.${line.start}</span>${row.join("")}</div>`;
    })
    .join("");
  const label = fill(a.gridLabel, { from: `${m.baseText}0`, to: `${m.baseText}255` });
  return `<div class="nmap${names ? " names" : ""}${preview ? " draft" : ""}" style="--c:${cols}" role="group" aria-label="${escapeHtml(label)}">${rows}</div>
    <div class="nlegend">${legendHtml(m, a, preview)}</div>`;
}
