/* The flat list of the network tab as a table: sortable, with sparklines and pages. */

import { formerIp,
  BANDS,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  escapeHtml,
  historySeries,
  isBlocked,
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
import { fill } from "./texts.js";
import { emptyList, knownButton, whenAt } from "./panel-network.js";

export { DEFAULT_PAGE_SIZE, PAGE_SIZES };

const COLUMNS = [
  { id: "name", sort: "name" },
  { id: "ip", sort: "ip", wide: true },
  { id: "link", sort: "link", wide: true },
  { id: "rate", sort: "rate" },
  { id: "history" },
  { id: "traffic", sort: "traffic", wide: true },
  { id: "last", sort: "last", wide: true },
];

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
      : `WLAN${client.band ? ` ${BANDS[client.band] ?? client.band}` : ""}`;
  return [ap, how].filter(Boolean).join(" · ");
}

function volumeText(client, volumes, language) {
  const volume = volumes[client.mac];
  return volume ? `<span class="vl"><i class="vdn">↓</i> ${formatBytes(volume[0], language)}</span><span class="vl"><i class="vup">↑</i> ${formatBytes(volume[1], language)}</span>` : "–";
}

function row(client, state, t, now, volumes) {
  const weak = isWeak(client, state.threshold);
  const level = client.signal_dbm > -65 ? "" : client.signal_dbm > -75 ? "mid" : "low";
  const bars = signalBars(client.signal_dbm);
  const signal =
    client.link_type === "wlan" && client.online
      ? `<span class="bars ${level}" title="${escapeHtml(client.signal_dbm ?? "")} dBm">${[1, 2, 3, 4]
          .map((i) => `<i class="${i <= bars ? "on" : ""}" style="height:${3 + i * 3}px"></i>`)
          .join("")}</span>`
      : "";
  const former = formerIp(client, state.query);
  const sub = former ? fill(t.formerly, { ip: former }) : client.online ? client.vendor ?? "" : fill(t.lastOnline, { when: whenAt(client.last_online, now, t, state.language) });
  const link = client.link_type === "lan" ? "lan" : client.link_type === "wlan" ? "wifi" : "help";
  // box and repeaters say which they are where others have their vendor
  const kind = client.node ? `<span class="chip info">${escapeHtml(t.nodeKinds[client.node])}</span>` : "";
  const chips = `${isBlocked(client) ? `<span class="chip bad">${escapeHtml(t.blockedChip)}</span>` : ""}${client.guest ? `<span class="chip info">${escapeHtml(t.guestChip)}</span>` : ""}${weak ? `<span class="chip warn" title="${escapeHtml(fill(t.weakTitle, { dbm: client.signal_dbm }))}">${escapeHtml(t.weakShort)}</span>` : ""}`;
  // box and repeaters have no device page: their row does not open anything
  const open = client.node ? "" : ` data-dev="${escapeHtml(client.id)}"`;
  const name = client.node
    ? `<b>${escapeHtml(client.name)}</b>`
    : `<button class="tlink" data-dev="${escapeHtml(client.id)}">${escapeHtml(client.name)}</button>`;
  return `<tr data-key="${escapeHtml(client.id)}"${open} class="${client.online ? "" : "off"}"${state.sel === client.id ? ' aria-current="true"' : ""}>
    <td><span class="who2"><span class="dot ${client.online ? "on" : ""}"></span><span class="link">${ic(client.node === "box" ? "router" : link)}</span>
      <span class="who">${name}<small>${kind ? `${kind}${client.online ? "" : ` ${escapeHtml(sub)}`}` : escapeHtml(sub)}</small><span class="chips1">${chips}</span>${state.filter === "new" && client.new ? knownButton(client, t) : ""}</span></span></td>
    <td class="wide">${escapeHtml(client.ip ?? "–")}</td>
    <td class="wide">${escapeHtml(connectionText(client, state.data?.nodes ?? [], t))}</td>
    <td class="num">${escapeHtml(client.online ? rateText(client) : "–")}${signal}<span class="chips2">${chips}</span></td>
    <td class="hist">${sparkHtml(client, state.history, t)}</td>
    <td class="wide num vol">${volumeText(client, volumes, state.language)}</td>
    <td class="wide num">${escapeHtml(client.online ? t.nowText : whenAt(client.last_online, now, t, state.language))}</td></tr>`;
}

function head(column, state, t) {
  const label = escapeHtml(t.columns[column.id]);
  const cls = [column.wide ? "wide" : "", column.id === "history" ? "hist" : "", ["rate", "last", "traffic"].includes(column.id) ? "num" : ""].filter(Boolean).join(" ");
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
  return `<section class="card tablecard"><div class="tablewrap"><table class="devtable">
    <thead><tr>${COLUMNS.map((c) => head(c, state, t)).join("")}</tr></thead>
    <tbody>${page.items.map((c) => row(c, state, t, now, volumes)).join("")}</tbody></table></div>${pager}</section>`;
}
