/* The flat list of the network tab as a table: sortable, with sparklines and pages. */

import { formerIp,
  BANDS,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  escapeHtml,
  historySeries,
  isWeak,
  pageSlice,
  rateText,
  TABLE_DAYS,
  formatBytes,
  signalBars,
  sparkLine,
  trafficByDevice,
} from "./shared.js";
import { ic } from "./icons.js";
import { defaultColumns } from "./panel-columns.js";
import { fill } from "./texts.js";
import { blockMark } from "./panel-block.js";
import { profileMark } from "./panel-profile-time.js";
import { emptyList, knownButton, whenAt } from "./panel-network.js";

export { DEFAULT_PAGE_SIZE, PAGE_SIZES };

/** A sparkline of the last day of a device; empty without a history. */
export function sparkHtml(client, history, t) {
  const series = historySeries(client, history);
  const path = series && sparkLine(series.values, 96, 26, series.kind === "online" ? { min: 0, max: 1 } : {});
  if (!path) return `<span class="muted">–</span>`;
  const label = escapeHtml(t.sparkLabels[series.kind]);
  return `<svg class="spark ${series.kind === "online" ? "off" : ""}" viewBox="0 0 96 26" role="img" aria-label="${label}"><title>${label}</title><path class="area" d="${path.area}"/><path d="${path.line}"/></svg>`;
}

function connectionText(client, nodes, t) {
  if (!client.link_type) return "–";
  const ap = nodes.find((n) => n.mac === client.ap_mac)?.name;
  const how =
    client.link_type === "lan"
      ? client.port ? `LAN ${client.port}` : "LAN"
      : `WLAN${client.band ? ` ${t.bandGroups[client.band] ?? BANDS[client.band] ?? client.band}` : ""}`;
  return [ap, how].filter(Boolean).join(" · ");
}

function volumeText(client, volumes, language) {
  const volume = volumes[client.mac];
  return volume ? `<span class="vl"><i class="vdn">↓</i> ${formatBytes(volume[0], language)}</span><span class="vl"><i class="vup">↑</i> ${formatBytes(volume[1], language)}</span>` : "–";
}

// every column apart from the name; wide ones give way on narrow screens as long as there is no own choice
const COLUMNS = {
  ip: { sort: "ip", wide: true, cell: ({ client }) => escapeHtml(client.ip ?? "–") },
  link: { sort: "link", wide: true, cell: ({ client, state, t }) => {
    const text = escapeHtml(connectionText(client, state.data?.nodes ?? [], t));
    return `<span class="conn" title="${text}">${text}</span>`;
  } },
  rate: { sort: "rate", num: true, cell: ({ client, chips }) => `${escapeHtml(client.online ? rateText(client) : "–")}${signalHtml(client)}<span class="chips2">${chips}</span>` },
  history: { only: "hist", cell: ({ client, state, t }) => sparkHtml(client, state.history, t) },
  traffic: { sort: "traffic", wide: true, num: true, extra: "vol", cell: ({ client, state, volumes }) => volumeText(client, volumes, state.language) },
  last: { sort: "last", wide: true, num: true, cell: ({ client, state, t, now }) => escapeHtml(client.online ? t.nowText : whenAt(client.last_online, now, t, state.language)) },
  mac: { cell: ({ client }) => escapeHtml(client.mac || "–") },
  vendor: { cell: ({ client }) => escapeHtml(client.vendor || "–") },
};

/** The columns after the name: the chosen ones, or the usual ones without a choice. */
const shownColumns = (chosen) => (chosen ?? defaultColumns()).filter((c) => c.on).map((c) => ({ id: c.id, ...COLUMNS[c.id] }));

/** Classes of a head or body cell; a chosen table hides nothing, so it has neither `wide` nor `hist`. */
const cellClass = (column, custom, extra) => [!custom && column.wide ? "wide" : "", !custom ? column.only : "", column.num ? "num" : "", extra].filter(Boolean).join(" ");

function signalHtml(client) {
  if (client.link_type !== "wlan" || !client.online) return "";
  const level = client.signal_dbm > -65 ? "" : client.signal_dbm > -75 ? "mid" : "low";
  const bars = signalBars(client.signal_dbm);
  return `<span class="bars ${level}" title="${escapeHtml(client.signal_dbm ?? "")} dBm">${[1, 2, 3, 4]
    .map((i) => `<i class="${i <= bars ? "on" : ""}" style="height:${3 + i * 3}px"></i>`)
    .join("")}</span>`;
}

function row(client, state, t, now, volumes, columns) {
  const custom = Boolean(state.columns);
  const weak = isWeak(client, state.threshold);
  const former = formerIp(client, state.query);
  // the vendor is not said twice when it has its own column
  const vendor = columns.some((c) => c.id === "vendor") ? "" : client.vendor ?? "";
  const sub = former ? fill(t.formerly, { ip: former }) : client.online ? vendor : fill(t.lastOnline, { when: whenAt(client.last_online, now, t, state.language) });
  const link = client.link_type === "lan" ? "lan" : client.link_type === "wlan" ? "wifi" : "help";
  // compact, there is no line under the name; what a row cannot do without stays beside it
  const line = state.dense ? (former ? sub : "") : sub;
  // box and repeaters say which they are where others have their vendor
  const kind = client.node ? `<span class="chip info">${escapeHtml(t.nodeKinds[client.node])}</span>` : "";
  const chips = `${profileMark(client, t, now, state.timeZone)}${blockMark(client, t, now, state.timeZone)}${client.guest ? `<span class="chip info">${escapeHtml(t.guestChip)}</span>` : ""}${weak ? `<span class="chip warn" title="${escapeHtml(fill(t.weakTitle, { dbm: client.signal_dbm }))}">${escapeHtml(t.weakShort)}</span>` : ""}`;
  // without the rate column the marks have no other place than under the name
  const keep = custom && !columns.some((c) => c.id === "rate") ? " keep" : "";
  // box and repeaters have no device page: their row does not open anything
  const open = client.node ? "" : ` data-dev="${escapeHtml(client.id)}"`;
  const name = client.node
    ? `<b>${escapeHtml(client.name)}</b>`
    : `<button class="tlink" data-dev="${escapeHtml(client.id)}">${escapeHtml(client.name)}</button>`;
  const context = { client, state, t, now, volumes, chips };
  const text = kind ? `${kind}${line && (state.dense || !client.online) ? ` ${escapeHtml(line)}` : ""}` : escapeHtml(line);
  const under = state.dense && !text ? "" : `<small>${text}</small>`;
  return `<tr data-key="${escapeHtml(client.id)}"${open} class="${client.online ? "" : "off"}"${state.sel === client.id ? ' aria-current="true"' : ""}>
    <td><span class="who2"><span class="dot ${client.online ? "on" : ""}"></span><span class="link">${ic(client.node === "box" ? "router" : link)}</span>
      <span class="who">${name}${under}<span class="chips1${keep}">${chips}</span>${state.filter === "new" && client.new ? knownButton(client, t) : ""}</span></span></td>${columns
      .map((c) => {
        const cls = cellClass(c, custom, c.extra);
        return `
    <td class="${cls}">${c.cell(context)}</td>`;
      })
      .join("")}</tr>`;
}

function head(column, custom, state, t) {
  const label = escapeHtml(t.columns[column.id]);
  const cls = cellClass(column, custom);
  if (!column.sort) return `<th class="${cls}" scope="col">${label}</th>`;
  const sorted = state.sort === column.sort;
  const order = sorted ? (state.sortDesc ? "descending" : "ascending") : "none";
  return `<th class="${cls}" scope="col" aria-sort="${order}"><button data-sort="${column.sort}">${label}<span class="arrow ${sorted ? (state.sortDesc ? "down" : "up") : ""}" aria-hidden="true"></span></button></th>`;
}

export function renderTable(state, t, now, clients) {
  if (!clients.length) return emptyList(state, t);
  const volumes = trafficByDevice(state.traffic, TABLE_DAYS);
  const page = pageSlice(clients, state.page ?? 0, state.pageSize ?? DEFAULT_PAGE_SIZE);
  state.page = page.page;
  const pager = `<div class="tpager"><label>${escapeHtml(t.rowsPerPage)}
      <select id="pagesize">${PAGE_SIZES.map((n) => `<option value="${n}" ${n === (state.pageSize ?? DEFAULT_PAGE_SIZE) ? "selected" : ""}>${n || escapeHtml(t.allRows)}</option>`).join("")}</select></label>
    <span aria-live="polite">${escapeHtml(fill(t.pageRange, { from: page.from, to: page.to, total: page.total }))}</span>
    ${page.pages > 1 ? `<button class="btn" data-act="page-prev" aria-label="${escapeHtml(t.pagePrev)}" ${page.page > 0 ? "" : "disabled"}>${ic("left")}</button>
    <button class="btn" data-act="page-next" aria-label="${escapeHtml(t.pageNext)}" ${page.page < page.pages - 1 ? "" : "disabled"}>${ic("right")}</button>` : ""}</div>`;
  const custom = Boolean(state.columns);
  const columns = shownColumns(state.columns);
  return `<section class="card tablecard"><div class="tablewrap"><table class="devtable${custom ? " custom" : ""}${state.dense ? " dense" : ""}">
    <thead><tr>${[{ id: "name", sort: "name" }, ...columns].map((c) => head(c, custom, state, t)).join("")}</tr></thead>
    <tbody>${page.items.map((c) => row(c, state, t, now, volumes, columns)).join("")}</tbody></table></div>${pager}</section>`;
}
