/* What the network map shows, without the DOM: the kind of a device, and who is online where. */

import { mapIslands } from "./shared.js";

/** Every kind a device can be drawn as; "chip" stands for an unknown one. */
export const KIND_IDS = [
  "home", "nas", "server", "display", "speaker", "bulb", "meter", "battery", "sun", "plant", "camera",
  "washer", "fryer", "garage", "mailbox", "vacuum", "key", "thermo", "bt", "car", "laptop", "phone",
  "tablet", "watch", "matrix", "printer", "amp", "remote", "tv", "game", "router", "plug", "chip",
];

/** Words that count only where they stand alone: no letter before or after them. */
const word = (words) => `(?<!\\p{L})(?:${words})(?!\\p{L})`;
const has = (...parts) => new RegExp(parts.join("|"), "iu");

// words in a name or hostname, German and English; the first hit wins. What the device is comes
// first, then what it is about or where it stands ("Linux-Laptop", "Solar-Kamera", "Garage-iPad").
const BY_NAME = [
  [has("home[- ]?assistant", "symcon"), "home"],
  [has("qnap", "synology", word("nas")), "nas"],
  [has("echo[- ]?show"), "display"],
  [has("echo", "sonos", "homepod", "lautsprecher", "speaker", "google[- ]?home", word("alexa")), "speaker"],
  [has("licht", "lampe", "wled", word("hue|(?:night|spot|flood)?lights?|lamps?|bulbs?")), "bulb"],
  [has("smartmeter", "zaehler", "zähler"), "meter"],
  [has("solarbank", "akku"), "battery"],
  [has("gardena", "bewaesserung", "bewässerung"), "plant"],
  [has("kamera", "camera", "cam(?!\\p{L})", "ip320", "doorbell"), "camera"],
  [has("wasch", "trockner", "spuel", "spül", "washing", "washer", word("dryer")), "washer"],
  [has("airfryer", "cosori"), "fryer"],
  [has("briefkasten"), "mailbox"],
  [has("roborock", "saug", "vacuum"), "vacuum"],
  [has("nuki"), "key"],
  [has("bluetooth"), "bt"],
  [has("wallbox", "(?:ev|car)[- ]?charger"), "car"],
  [has("macbook", "notebook", "laptop", "thinkpad", "desktop", word("(?:mini[- ]?)?pc|imac|computer")), "laptop"],
  [has("iphone", "pixel(?!clock)", "galaxy(?![- ]?(?:tab|watch|buds))", "handy", word("(?:smart)?phone")), "phone"],
  [has("ipad", "tablet", word("(?:galaxy[- ]?)?tab")), "tablet"],
  [has("watch(?!\\p{L})"), "watch"],
  [has("awtrix", "pixelclock"), "matrix"],
  [has("drucker", "printer"), "printer"],
  [has("receiver", "denon", word("avr")), "amp"],
  [has("harmony", "tv[- ]?remote"), "remote"],
  [has("fernseher", "pus\\d", "chromecast", "fire[- ]?stick", word("(?:fire|apple|smart)?tv")), "tv"],
  // behind the TV: "Android TV"
  [has("android"), "phone"],
  [has(word("pve"), "docker", "linux", "proxmox", "server"), "server"],
  [has("remote"), "remote"],
  [has("piko", "solar", "wechselrichter"), "sun"],
  [has("schloss(?!er)", word("(?:door|smart)?locks?")), "key"],
  [has("garage"), "garage"],
  [has("tado", "thermo", "heiz", word("heating|heater")), "thermo"],
  [has("playstation", "nintendo", "switch[- ]?oled", "xbox", word("ps[345]")), "game"],
  [has("gl-x", "router"), "router"],
  [has("plug", "shelly", "meross", "steckdose", word("socket")), "plug"],
  [has("garten"), "plant"],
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
  const find = (rules, text) => rules.find(([words]) => words.test(String(text ?? "").replaceAll("_", " ")))?.[1];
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
