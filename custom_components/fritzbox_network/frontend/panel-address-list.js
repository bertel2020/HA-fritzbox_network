/* The list of the address page: a row per address, free ones in a row as one range. On a phone a row is two lines. */

import { tileHtml } from "./panel-address-map.js";
import { SORT_KEYS, blockOf, displayName, freeRuns, linkText, matches, oldNames, sortCells } from "./panel-addresses.js";
import { ic } from "./icons.js";
import { whenText } from "./panel-network.js";
import { vpnState } from "./panel-vpn.js";
import { escapeHtml } from "./shared.js";
import { fill } from "./texts.js";

function statusCell(d, a, t, now) {
  if (!d) return "–";
  if (d.vpn) return `<span class="st${d.online ? " on" : ""}"><i class="dot${d.online ? " on" : ""}"></i>${escapeHtml(t.vpnPage.state[vpnState(d.vpn)])}</span>`;
  if (d.online) return `<span class="st on"><i class="dot on"></i>${escapeHtml(a.online)}</span>`;
  return `<span class="st"><i class="dot"></i>${escapeHtml(a.offline)}<small>${escapeHtml(fill(a.lastSeen, { when: whenText(d.lastOnline, now, t) }))}</small></span>`;
}

/** A mark on the name for what stands out at the address; the whole text is in its title. */
function flagHtml(hints, a) {
  if (!hints.length) return "";
  // the tags of the text go before the names come in; the result is escaped as one, for the attribute
  const text = escapeHtml(hints.map((h) => fill(a.hints[h.key].replace(/<[^>]*>/g, ""), h.values)).join("\n"));
  return `<span class="nflag ${hints[0].level}" role="img" title="${text}" aria-label="${text}">${ic("alert")}</span>`;
}

export function listHtml(m, ctx) {
  const { t, own, now } = ctx;
  const a = t.addr;
  // the free addresses stand as ranges, which only the order by address can show
  const onlyFree = ctx.filter === "free";
  const sort = !onlyFree && SORT_KEYS.includes(ctx.sort?.key) ? ctx.sort : { key: "ip", dir: 1 };
  const columns = [
    ["ip", "ad", a.columns.ip],
    ["name", "name", a.columns.name],
    ["vendor", "vend", a.columns.vendor],
    ...(own.blocks.length ? [[null, "grp", a.columns.group]] : []),
    ["kind", "kd", a.columns.kind],
    ["status", "stt", a.columns.status],
  ];
  const zoneDividers = sort.key === "ip" && sort.dir === 1 && m.zones.length > 1;
  const shown = m.cells.filter((c) => (onlyFree || c.device || c.state === "res" || c.entry || c.old) && matches(m, c, ctx));
  const runs = onlyFree ? freeRuns(m, shown, own) : [];
  const inRun = (n) => runs.some((r) => n > r.from && n <= r.to);
  const badge = (cls, text) => `<span class="badge ${cls}">${escapeHtml(text)}</span>`;
  const row = (c, cls, inner) =>
    `<tr class="nrow${cls}" data-aip="${c.n}" data-k="a${c.n}" tabindex="0"${ctx.sel === c.n ? ' aria-current="true"' : ""}>${inner}</tr>`;
  const address = (c, text) => `<td class="ad">${tileHtml(c)}<span class="mono ipt">${text}</span></td>`;
  let zone = null;

  const rows = sortCells(shown.filter((c) => !inRun(c.n)), sort, own)
    .map((c) => {
      let divider = "";
      if (zoneDividers) {
        const z = m.zones.find((x) => c.n >= x.from && c.n <= x.to);
        if (z && z.id !== zone) {
          zone = z.id;
          divider = `<tr class="nzr ${z.id}"><td colspan="${columns.length}"><b>${escapeHtml(a.zones[z.id])}</b> .${z.from} – .${z.to}</td></tr>`;
        }
      }
      const ip = `${m.baseText}${c.n}`;
      const run = runs.find((r) => r.from === c.n);
      if (run) {
        const size = run.to - run.from + 1;
        const range = size === 1 ? ip : `.${run.from} – .${run.to}`;
        const count = size === 1 ? a.freeRunOne : fill(a.freeRun, { n: size });
        return `${divider}${row(c, "", `${address(c, range)}<td class="name" colspan="${columns.length - 1}"><b>${escapeHtml(count)}</b><small>${escapeHtml(run.pool ? a.freeRunPool : a.freeRunOutside)}</small><small class="only-n">${range}</small></td>`)}`;
      }
      const d = c.device;
      const blk = blockOf(own, c.n);
      const flag = flagHtml(ctx.hints.filter((h) => h.n === c.n && h.level !== "info" && !own.muted.includes(h.id)), a);
      const name = d ? displayName(d, own) : c.entry ? c.entry.name || a.nobody : c.old ? fill(a.oldAt, { name: oldNames(c.old, own) }) : a.nobody;
      const note = own.notes[ip] ? `<span class="nnote">${ic("pencil")}${escapeHtml(own.notes[ip])}</span>` : "";
      const sub = note || escapeHtml(d ? linkText(d, t) : (c.entry?.note ?? ""));
      const fixed = d && d.kind !== "dyn";
      const kind = d
        ? badge(fixed ? "fix" : "dyn", fixed ? a.kindFixedShort : a.kindDynamicShort)
        : c.entry
          ? badge("", a.states[c.state])
          : c.state === "res"
            ? badge("warn", a.badges.res)
            : c.old
              ? badge("warn", a.oldBadge)
              : badge("", a.states.free);
      // the columns a phone leaves out, as one line under the name
      const narrow = [
        d ? (fixed ? a.kindFixedShort : a.kindDynamicShort) : c.state === "free" && c.old ? a.oldBadge : a.states[c.state],
        d?.vendor,
        blk?.name,
      ]
        .filter(Boolean)
        .map(escapeHtml)
        .join(" · ");
      const group = columns.some(([, cls]) => cls === "grp")
        ? `<td class="grp">${blk ? `<span class="ng"><i style="background:var(${blk.color})"></i><span>${escapeHtml(blk.name)}</span></span>` : ""}</td>`
        : "";
      const vendor = escapeHtml(d?.vendor || "–");
      // what a column says, for where the list has no room for that column
      const moved = [["ov", d?.vendor], ["og", blk?.name]].filter(([, text]) => text).map(([cls, text]) => `<span class="${cls}">${escapeHtml(text)}</span>`).join("");
      return `${divider}${row(
        c,
        d && !d.online ? " off" : "",
        `${address(c, ip)}<td class="name"><span class="nline"><b title="${escapeHtml(name)}">${escapeHtml(name)}</b>${flag}</span><small>${sub}</small>${moved ? `<small class="only-m">${moved}</small>` : ""}<small class="only-n">${narrow}</small></td><td class="vend" title="${vendor}">${vendor}</td>${group}<td class="kd">${kind}</td><td class="stt">${statusCell(d, a, t, now)}</td>`
      )}`;
    })
    .join("");

  const head = columns
    .map(([key, cls, label]) => {
      const on = sort.key === key;
      const order = on ? (sort.dir === 1 ? "ascending" : "descending") : "none";
      if (onlyFree || !key) return `<th class="${cls}" scope="col"${on ? ` aria-sort="${order}"` : ""}>${escapeHtml(label)}</th>`;
      const arrow = on ? `<i aria-hidden="true">${sort.dir === 1 ? "↑" : "↓"}</i>` : "";
      return `<th class="${cls}" scope="col" aria-sort="${order}"><button class="sortb" data-asort="${key}" data-k="as-${key}" title="${escapeHtml(fill(a.sortBy, { column: label }))}">${escapeHtml(label)}${arrow}</button></th>`;
    })
    .join("");
  // without a head row a phone chooses the order here
  const options = columns
    .filter(([key]) => key)
    .map(([key, , label]) => `<option value="${key}"${sort.key === key ? " selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");
  const choice = onlyFree ? "" : `<label class="nsort"><span>${escapeHtml(t.sort)}</span><select id="n-sort" data-k="n-sort">${options}</select></label>`;
  return `<div class="nlistbox">${choice}<table class="nlist"><thead><tr>${head}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns.length}" class="muted">${escapeHtml(a.nothingFound)}</td></tr>`}</tbody></table></div>`;
}
