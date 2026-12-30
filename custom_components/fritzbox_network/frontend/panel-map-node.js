/* A device in the network map: the tile that opens its page, and what a screen reader says for it. */

import { BANDS, BUSY_UTILIZATION, escapeHtml, isBlocked, isWeak, signalBars, uplinkStyle } from "./shared.js";
import { ic } from "./icons.js";
import { deviceKind } from "./map-model.js";
import { fill } from "./texts.js";
import { isPending, untilLabel } from "./panel-block.js";
import { whenText } from "./panel-network.js";
import { profileTimeText } from "./panel-profile-time.js";

/** The mark of a node in words, with the end of a timed block. */
function blockedLabel(client, t, now, timeZone) {
  if (isPending(client, now)) return t.timed.pending;
  if (client.blocked_until) return fill(t.timed.blockedUntil, { when: untilLabel(client.blocked_until, now, t, timeZone) });
  return isBlocked(client) ? t.map.blocked : "";
}

/** What a screen reader says for a node: "iPad Ben, online, WLAN 5 GHz, -71 dBm, weak link". */
export function nodeLabel(client, t, now, threshold, timeZone) {
  const m = t.map;
  const link =
    client.link_type === "lan"
      ? "LAN"
      : client.link_type === "wlan"
        ? [
            m.buses[client.band] ?? m.buses.wlan,
            client.online && typeof client.signal_dbm === "number" ? `${client.signal_dbm} dBm` : "",
          ]
            .filter(Boolean)
            .join(", ")
        : "";
  const profile = profileTimeText(client, t, now, timeZone);
  return [
    client.name,
    client.online ? m.online : fill(m.offline, { when: whenText(client.last_online, now, t) }),
    link,
    isWeak(client, threshold) ? m.weak : "",
    blockedLabel(client, t, now, timeZone),
    profile ? `${t.profileTime.profile}: ${profile.text}` : "",
    client.guest ? m.guest : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The speed of a network port: "100 Mbit/s", "2.5 Gbit/s". */
function portSpeed(mbit, language) {
  return mbit >= 1000 ? `${(mbit / 1000).toLocaleString(language || "en")} Gbit/s` : `${mbit} Mbit/s`;
}

/** The line under the name: what is wrong with the device, else how good its link is. */
function statusText(client, state, t, now) {
  const m = t.map;
  const blocked = blockedLabel(client, t, now, state.timeZone);
  const profile = profileTimeText(client, t, now, state.timeZone);
  const pending = profile?.pending ? profile.text : "";
  // the block first: the line may be cut, and the drawer already says roughly when
  if (!client.online) return [blocked, pending, whenText(client.last_online, now, t)].filter(Boolean).join(", ");
  const weak = isWeak(client, state.threshold);
  const wrong = blocked && weak ? (blocked === m.blocked ? m.blockedWeak : `${blocked}, ${m.weakShort}`) : blocked || (weak ? fill(m.weakAt, { dbm: client.signal_dbm }) : "");
  if (wrong || pending) return [wrong, pending].filter(Boolean).join(", ");
  if (typeof client.signal_dbm === "number") return `${client.signal_dbm} dBm`;
  if (client.link_type === "lan") return client.speed ? portSpeed(client.speed, state.language) : "LAN";
  return m.online;
}

/** The rows of the short info as [label, value, tone]; without a label the value takes the whole line. */
function tipRows(client, node, t, now, threshold, timeZone, language) {
  const m = t.map;
  if (!client) {
    const rows = Object.keys(BANDS).filter((band) => node.radios?.[band]).map((band) => {
      const { channel, utilization } = node.radios[band];
      const load = typeof utilization === "number";
      const parts = [typeof channel === "number" ? fill(t.channel, { n: channel }) : "", load ? fill(t.load, { n: utilization }) : ""].filter(Boolean);
      return [m.buses[band], parts.join(", ") || t.unknown, load && utilization >= BUSY_UTILIZATION ? "warn" : ""];
    });
    if (node.role !== "master") {
      const { band, signal_dbm: dbm } = node.uplink ?? {};
      const style = uplinkStyle(node);
      if (style === "unknown") rows.push(["", m.upUnknown]);
      else rows.push([m.uplink, [style === "lan" ? m.buses.lan : (m.buses[band] ?? m.buses.wlan), typeof dbm === "number" ? `${dbm} dBm` : ""].filter(Boolean).join(", ")]);
    }
    if (node.ip) rows.push([t.ip, node.ip]);
    return rows;
  }
  const rows = [];
  if (client.online) {
    rows.push([m.linkedTo, node?.name ?? t.notAssigned]);
    if (client.link_type === "lan") rows.push([m.buses.lan, client.speed ? portSpeed(client.speed, language) : m.busInfo.lan]);
    else if (client.link_type === "wlan") {
      const weak = isWeak(client, threshold);
      const signal = typeof client.signal_dbm === "number" ? `${client.signal_dbm} dBm` : m.online;
      rows.push([m.buses[client.band] ?? m.buses.wlan, weak ? `${signal}, ${m.weak}` : signal, weak ? "warn" : ""]);
    }
  } else rows.push([t.columns.last, whenText(client.last_online, now, t)]);
  if (client.ip) rows.push([t.ip, client.ip]);
  const blocked = blockedLabel(client, t, now, timeZone);
  if (blocked) rows.push(["", blocked.charAt(0).toUpperCase() + blocked.slice(1), "bad"]);
  const profile = profileTimeText(client, t, now, timeZone);
  if (profile) rows.push([t.profileTime.profile, profile.text, profile.pending ? "warn" : ""]);
  if (client.guest) rows.push(["", m.guest]);
  return rows;
}

/** The short info in words: of a device with its access point, or, without a device, of the box or a repeater. */
export function tipText(client, node, t, now, threshold, timeZone, language) {
  return [(client ?? node).name, ...tipRows(client, node, t, now, threshold, timeZone, language).map(([label, value]) => (label ? `${label}: ${value}` : value))];
}

/** The short info as it is shown over the map. */
export function tipHtml(client, node, t, now, threshold, timeZone, language) {
  const rows = tipRows(client, node, t, now, threshold, timeZone, language).map(([label, value, tone = ""]) =>
    `${label ? `<span>${escapeHtml(label)}</span>` : ""}<span class="${[label ? "v" : "all", tone].filter(Boolean).join(" ")}">${escapeHtml(value)}</span>`);
  return `<b>${escapeHtml((client ?? node).name)}</b>${rows.length ? `<div>${rows.join("")}</div>` : ""}`;
}

/** A device as a button: its kind as an icon, the name, the signal and what stands out; `where` names its access point. */
export function deviceButton(client, state, t, now, extra = "", where = "") {
  const weak = isWeak(client, state.threshold);
  const blocked = isBlocked(client);
  const cls = [
    "nd",
    client.link_type === "lan" ? "lan" : "",
    client.online ? "" : "off",
    weak ? "weak" : "",
    blocked ? "blk" : "",
    state.hl === client.id ? "hl" : "",
    extra,
  ]
    .filter(Boolean)
    .join(" ");
  const bars = client.online && client.link_type === "wlan" ? signalBars(client.signal_dbm) : 0;
  const signal = bars
    ? `<span class="sig">${[1, 2, 3, 4].map((i) => `<i class="${i <= bars ? "on" : ""}"></i>`).join("")}</span>`
    : "";
  const status = [statusText(client, state, t, now), client.guest ? t.map.guest : "", where].filter(Boolean).join(", ");
  const line = status.charAt(0).toUpperCase() + status.slice(1);
  const id = escapeHtml(client.id);
  return `<button class="${cls}" data-dev="${id}" data-key="${id}" aria-label="${escapeHtml([nodeLabel(client, t, now, state.threshold, state.timeZone), where].filter(Boolean).join(", "))}"><span class="ki" aria-hidden="true">${ic(`k-${deviceKind(client)}`)}${blocked ? '<i class="ban"></i>' : ""}</span><span class="tx" aria-hidden="true"><span class="nm">${escapeHtml(client.name)}</span><span class="sb">${signal}<span class="stx">${escapeHtml(line)}</span></span></span></button>`;
}
