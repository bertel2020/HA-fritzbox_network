/* What the network map shows, without the DOM: the kind of a device, and who is online where. */

import { mapIslands } from "./shared.js";

/** Every kind a device can be drawn as; "chip" stands for an unknown one. */
export const KIND_IDS = [
  "home", "nas", "server", "display", "speaker", "bulb", "meter", "battery", "sun", "plant", "camera",
  "washer", "fryer", "garage", "mailbox", "vacuum", "key", "thermo", "bt", "car", "laptop", "phone",
  "tablet", "watch", "matrix", "printer", "amp", "remote", "tv", "game", "router", "plug", "chip",
];

// words in a name or hostname; the first hit wins, so the narrower word stands first
const BY_NAME = [
  [/home-?assistant|symcon/i, "home"],
  [/qnap|synology|(?<![a-z])nas(?![a-z])/i, "nas"],
  [/\bpve|docker|linux|proxmox|server/i, "server"],
  [/echo-?show/i, "display"],
  [/echo|sonos|homepod|lautsprecher/i, "speaker"],
  [/hue|licht|lampe|wled/i, "bulb"],
  [/smartmeter|zaehler|zähler/i, "meter"],
  [/solarbank|akku/i, "battery"],
  [/piko|solar|wechselrichter/i, "sun"],
  [/gardena|bewaesserung|bewässerung/i, "plant"],
  [/kamera|cam\b|ip320/i, "camera"],
  [/wasch|trockner|spuel|spül/i, "washer"],
  [/airfryer|cosori/i, "fryer"],
  [/briefkasten/i, "mailbox"],
  [/roborock|saug|vacuum/i, "vacuum"],
  [/nuki|schloss/i, "key"],
  [/bluetooth/i, "bt"],
  [/wallbox/i, "car"],
  [/macbook|notebook|laptop|thinkpad|\bpc\b/i, "laptop"],
  [/iphone|pixel(?!clock)|galaxy-s|android|handy/i, "phone"],
  [/ipad|tab\b|tablet/i, "tablet"],
  [/watch/i, "watch"],
  [/awtrix|pixelclock/i, "matrix"],
  [/drucker|printer/i, "printer"],
  [/avr|receiver|denon/i, "amp"],
  [/harmony|remote/i, "remote"],
  [/fire ?tv|\btv\b|fernseher|pus\d|chromecast|apple-?tv/i, "tv"],
  // also rooms ("Garage-iPad"), so behind the devices that are named by what they are
  [/garage/i, "garage"],
  [/tado|thermo|heiz/i, "thermo"],
  [/playstation|switch-oled|xbox/i, "game"],
  [/gl-x|router/i, "router"],
  [/plug|shelly|meross|steckdose/i, "plug"],
  [/garten/i, "plant"],
];

// only vendors that make one kind of thing; Amazon or Apple say nothing about the device
const BY_VENDOR = [
  [/synology|qnap/i, "server"],
  [/sonos/i, "speaker"],
  [/shelly|allterco|meross/i, "plug"],
  [/signify/i, "bulb"],
  [/\btado\b/i, "thermo"],
  [/gardena/i, "plant"],
  [/roborock/i, "vacuum"],
  [/\bnuki\b/i, "key"],
  [/hikvision|dahua|reolink|axis communications/i, "camera"],
  [/nintendo|sony interactive/i, "game"],
  [/brother industries|seiko epson|lexmark|kyocera/i, "printer"],
  [/gl technologies/i, "router"],
];

/** The kind of a device: the one chosen for it, else guessed from its name, then its hostname, then its vendor. */
export function deviceKind(client) {
  if (KIND_IDS.includes(client.icon_kind)) return client.icon_kind;
  const find = (rules, text) => rules.find(([words]) => words.test(text ?? ""))?.[1];
  return find(BY_NAME, client.name) ?? find(BY_NAME, client.hostname) ?? find(BY_VENDOR, client.vendor) ?? "chip";
}

/** Newest first, never seen last, then by name. */
function byLastSeen(a, b) {
  const seen = (client) => (client.last_online ? Date.parse(client.last_online) : 0);
  return seen(b) - seen(a) || a.name.localeCompare(b.name);
}

/**
 * The islands of the map with the online devices only, and the shown offline devices apart.
 * An island counts as hidden only what is online and filtered out.
 */
export function mapModel(data, shown) {
  const online = (data?.clients ?? []).filter((c) => c.online);
  return {
    islands: mapIslands({ ...data, clients: online }, shown),
    offline: shown.filter((c) => !c.online).sort(byLastSeen),
  };
}
