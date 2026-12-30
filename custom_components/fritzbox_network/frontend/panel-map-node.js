/* A device in the network map: the tile that opens its page, and what a screen reader says for it. */

import { escapeHtml, isBlocked, isWeak, signalBars } from "./shared.js";
import { ic } from "./icons.js";
import { deviceKind } from "./map-model.js";
import { fill } from "./texts.js";
import { isPending, untilLabel } from "./panel-block.js";
import { whenText } from "./panel-network.js";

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
  return [
    client.name,
    client.online ? m.online : fill(m.offline, { when: whenText(client.last_online, now, t) }),
    link,
    isWeak(client, threshold) ? m.weak : "",
    blockedLabel(client, t, now, timeZone),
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
  // the block first: the line may be cut, and the drawer already says roughly when
  if (!client.online) return [blocked, whenText(client.last_online, now, t)].filter(Boolean).join(", ");
  const weak = isWeak(client, state.threshold);
  if (blocked && weak) return blocked === m.blocked ? m.blockedWeak : `${blocked}, ${m.weakShort}`;
  if (blocked) return blocked;
  if (weak) return fill(m.weakAt, { dbm: client.signal_dbm });
  if (typeof client.signal_dbm === "number") return `${client.signal_dbm} dBm`;
  if (client.link_type === "lan") return client.speed ? portSpeed(client.speed, state.language) : "LAN";
  return m.online;
}

/** A device as a button: its kind as an icon, the name, the signal and what stands out. */
export function deviceButton(client, state, t, now, extra = "") {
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
  const status = [statusText(client, state, t, now), client.guest ? t.map.guest : ""].filter(Boolean).join(", ");
  const line = status.charAt(0).toUpperCase() + status.slice(1);
  const id = escapeHtml(client.id);
  return `<button class="${cls}" data-dev="${id}" data-key="${id}" aria-label="${escapeHtml(nodeLabel(client, t, now, state.threshold, state.timeZone))}" title="${escapeHtml(`${client.name}, ${status}`)}"><span class="ki" aria-hidden="true">${ic(`k-${deviceKind(client)}`)}${blocked ? '<i class="ban"></i>' : ""}</span><span class="tx" aria-hidden="true"><span class="nm">${escapeHtml(client.name)}</span><span class="sb">${signal}<span class="stx">${escapeHtml(line)}</span></span></span></button>`;
}
