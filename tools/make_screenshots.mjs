// Renders the side panel and the dashboard cards with sample data in a real browser and writes
// the README screenshots to screenshots/ (German) and screenshots-en/ (English).
//
// Needs playwright-core and @mdi/js, which are not part of the repository, and Google Chrome:
//   npm install --no-save --prefix /some/dir playwright-core @mdi/js
//   NODE_DEPS=/some/dir node tools/make_screenshots.mjs [scene ...]
// CHROME=/path overrides the macOS default path. Scenes: net, map, device, cleanup, filter,
// internet, box, vpn, routes, orbit, topology, radio, devices, vpncard, routescard, ring-off, ring-on,
// ring-list, phone, phone-stats (default: all).
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = join(root, "custom_components/fritzbox_network/frontend");
const require = createRequire(join(process.env.NODE_DEPS ?? process.cwd(), "noop.js"));
const mdi = require("@mdi/js");
const { chromium } = require("playwright-core");

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ORIGIN = "http://shots.local";

const THEMES = {
  light: {
    "--primary-color": "#03a9f4",
    "--primary-text-color": "#212121",
    "--secondary-text-color": "#727272",
    "--card-background-color": "#ffffff",
    "--secondary-background-color": "#e5e5e5",
    "--divider-color": "rgba(0,0,0,0.12)",
    "--error-color": "#db4437",
    "--warning-color": "#ffa600",
    "--success-color": "#43a047",
    "--info-color": "#039be5",
    "--text-primary-color": "#ffffff",
    page: "#f4f4f4",
  },
  dark: {
    "--primary-color": "#03a9f4",
    "--primary-text-color": "#e1e1e1",
    "--secondary-text-color": "#9b9b9b",
    "--card-background-color": "#1c1c1c",
    "--secondary-background-color": "#282828",
    "--divider-color": "rgba(225,225,225,0.12)",
    "--error-color": "#ef5350",
    "--warning-color": "#ffb74d",
    "--success-color": "#66bb6a",
    "--info-color": "#29b6f6",
    "--text-primary-color": "#ffffff",
    page: "#111111",
  },
};

const ago = (days, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3600000).toISOString();

// The sample network: documentation addresses only, no real devices.
const BOX = "3c:a6:2f:00:00:01";
const REPEATER_LIVING = "3c:a6:2f:00:00:02";
const REPEATER_GARDEN = "3c:a6:2f:00:00:03";

const id = (mac) => mac.replaceAll(":", "");
const act = (key) => ({
  internet_access: `switch.${key}_internet`,
  priority: `switch.${key}_priority`,
  wake_on_lan: `button.${key}_wol`,
  access_profile: `select.${key}_profile`,
});

function client(mac, name, extra) {
  return {
    mac, id: id(mac), name, ip: null, online: true, guest: false, vendor: null, entity_id: null,
    ap_mac: BOX, link_type: "lan", band: null, ssid: null, port: null, speed: null, vpn: false,
    wan_access: true, priority: false, filter_profile: null, private_mac: false, device_id: null,
    last_online: null, created_at: ago(120), actions: {}, labels: [], signal_dbm: null,
    rate_download: null, rate_upload: null, rate_max_download: null, rate_max_upload: null, ...extra,
  };
}

function lan(mac, key, name, ip, vendor, extra = {}) {
  return client(mac, name, {
    ip, vendor, entity_id: `device_tracker.fritz_${id(mac)}`, device_id: `d_${key}`, actions: act(key),
    rate_download: 1000, rate_upload: 1000, rate_max_download: 1000, rate_max_upload: 1000, ...extra,
  });
}

function wifi(mac, key, name, ip, vendor, ap, signal, rate, extra = {}) {
  return client(mac, name, {
    ip, vendor, entity_id: `device_tracker.fritz_${id(mac)}`, device_id: `d_${key}`, actions: act(key),
    ap_mac: ap, link_type: "wlan", band: rate[2] ?? "5ghz", ssid: "Zuhause", signal_dbm: signal,
    rate_download: rate[0], rate_upload: rate[1], rate_max_download: rate[3] ?? rate[0] + 200,
    rate_max_upload: rate[3] ?? rate[1] + 200, ...extra,
  });
}

// A VDSL line with the sample throughput of the last two hours; documentation addresses only.
function internet(en) {
  const now = Math.round(Date.now() / 1000);
  const samples = Array.from({ length: 120 }, (_, i) => {
    const wave = Math.sin(i / 9);
    return [now - (119 - i) * 30, Math.round(Math.max(300, 18000 + 16000 * wave + (i % 11) * 700)), Math.round(2500 + 1200 * Math.sin(i / 5))];
  });
  const band = (from, to, base, dip) => Array.from({ length: to - from }, (_, i) => Math.round(base - ((i * 7) % 13) - (i > dip ? 8 : 0)));
  const gap = (n) => Array(n).fill(0);
  return {
    connected: true, uptime: 65439, last_error: "ERROR_NONE", access_type: "DSL", rate_down: 56316, rate_up: 11260,
    external_ipv4: "203.0.113.7", external_ipv6: "2001:db8::1", ipv6_prefix: "2001:db8:1::", ipv6_prefix_length: 56,
    dns: ["198.51.100.1", "198.51.100.2", "2001:db8::53"],
    dsl: {
      modulation: "VDSL", profile: "17a", rate_down: 56316, rate_up: 11260, max_rate_down: 96347, max_rate_up: 34957,
      noise_margin_down: 17, noise_margin_up: 22, attenuation_down: 7, attenuation_up: 7, fec_errors: 96, crc_errors: 0,
      spectrum_down: [...gap(1), ...band(0, 12, 112, 8), ...gap(5), ...band(0, 22, 80, 15), ...gap(8), ...band(0, 16, 66, 11)],
      spectrum_up: [...gap(7), ...band(0, 14, 88, 99), ...gap(10), ...band(0, 20, 60, 12), ...gap(13)],
    },
    throughput: { down: samples.at(-1)[1], up: samples.at(-1)[2] }, samples,
    events: [
      { time: ago(0, 11), kind: "ip_changed", detail: "203.0.113.7" },
      { time: ago(0, 11), kind: "reconnected", detail: null },
    ],
  };
}

function sample(lang) {
  const en = lang === "en";
  const kids = en ? "Kids" : "Kinder";
  const labels = [
    { id: "kids", name: en ? "Kids" : "Kinder", icon: "mdi:account-child", color: "blue" },
    { id: "guests", name: en ? "Guests" : "Gäste", icon: "mdi:account-group", color: "green" },
    { id: "work", name: en ? "Work" : "Arbeit", icon: "mdi:briefcase", color: "orange" },
  ];
  const clients = [
    lan("3c:a6:2f:10:00:01", "nas", "NAS", "192.168.178.20", "Synology Inc."),
    lan("3c:a6:2f:10:00:02", "tv", en ? "Living room TV" : "Fernseher Wohnzimmer", "192.168.178.31", "Samsung Electronics", {
      labels: ["kids"], rate_download: 1000, rate_upload: 1000, wan_access: false,
    }),
    lan("3c:a6:2f:10:00:03", "printer", en ? "Office printer" : "Drucker Büro", "192.168.178.45", "Brother Industries", {
      ap_mac: REPEATER_LIVING, rate_download: 100, rate_upload: 100, rate_max_download: 100, rate_max_upload: 100,
    }),
    lan("3c:a6:2f:10:00:04", "desk", en ? "Desktop PC" : "Arbeits-PC", "192.168.178.50", "ASUSTek Computer", {
      ap_mac: REPEATER_LIVING, labels: ["work"],
    }),
    wifi("3c:a6:2f:20:00:01", "phone1", "Pixel 9 Anna", "192.168.178.61", "Google", BOX, -48, [866, 780], { labels: ["kids"] }),
    wifi("3c:a6:2f:20:00:02", "phone2", "iPhone Ben", "192.168.178.62", null, BOX, -57, [650, 585], { private_mac: true }),
    wifi("3c:a6:2f:20:00:03", "laptop", "MacBook Pro", "192.168.178.63", "Apple", REPEATER_LIVING, -52, [866, 866], { labels: ["work"] }),
    wifi("3c:a6:2f:20:00:04", "tablet", en ? "Kids tablet" : "Kindertablet", "192.168.178.64", "Amazon Technologies", REPEATER_LIVING, -71, [86, 72, "5ghz", 433], {
      labels: ["kids"], priority: true, filter_profile: en ? "Kids" : "Kinder", filter_profile_id: "filtprof2",
    }),
    wifi("3c:a6:2f:20:00:05", "speaker", en ? "Kitchen speaker" : "Küchenlautsprecher", "192.168.178.70", "Sonos", BOX, -62, [72, 72, "2_4ghz", 144]),
    wifi("3c:a6:2f:20:00:06", "camera", en ? "Garden camera" : "Gartenkamera", "192.168.178.71", "Espressif", REPEATER_GARDEN, -78, [29, 29, "2_4ghz", 144]),
    wifi("3c:a6:2f:20:00:07", "plug", en ? "Smart plug" : "Steckdose Terrasse", "192.168.178.72", "Espressif", REPEATER_GARDEN, -66, [72, 72, "2_4ghz", 72]),
    wifi("3c:a6:2f:20:00:08", "guest1", en ? "Guest phone" : "Gast-Handy", "192.168.179.2", "Samsung Electronics", BOX, -60, [433, 390], {
      guest: true, ssid: en ? "Guest" : "Gäste", labels: ["guests"],
    }),
    client("3c:a6:2f:30:00:03", "iPhone Ben (VPN)", { ip: "192.168.178.201", vpn: true, vendor: null, ap_mac: BOX, link_type: null }),
    client("3c:a6:2f:30:00:01", en ? "Old laptop" : "Altes Notebook", {
      online: false, vendor: "Lenovo", ap_mac: REPEATER_LIVING, link_type: "wlan", last_online: ago(3), actions: act("oldlaptop"),
      device_id: "d_oldlaptop", entity_id: "device_tracker.fritz_3ca62f300001",
    }),
    client("3c:a6:2f:30:00:02", "Raspberry Pi", {
      online: false, vendor: "Raspberry Pi Trading", last_online: ago(1, 5), actions: act("pi"), device_id: "d_pi",
      entity_id: "device_tracker.fritz_3ca62f300002",
    }),
  ];
  const topology = {
    entry_id: "box1",
    can_write: true,
    profiles: [{ id: "filtprof1", name: "Standard" }, { id: "filtprof2", name: en ? "Kids" : "Kinder" }, { id: "filtprof3", name: en ? "Guests" : "Gäste" }],
    labels,
    internet: internet(en),
    firmware: null,
    // one ring buffer runs and saved after its trigger: the overview tells it
    ring: { captures: [], running: 1, problems: [], events: [{ time: ago(0, 2), name: null, kind: "saved", cause: "trigger", trigger: en ? "NAS reachable" : "NAS erreichbar" }] },
    vpn: [
      { key: "iphone", uid: "vpn1", name: "iPhone Ben", kind: "device", enabled: true, connected: true, since: Math.floor(Date.now() / 1000) - 11520, remote_net: null, remote_endpoint: null, editable: true },
      { key: "laptop", uid: "vpn2", name: en ? "Laptop on the road" : "Laptop unterwegs", kind: "device", enabled: true, connected: false, since: null, remote_net: null, remote_endpoint: null, editable: true },
      { key: "tablet", uid: "vpn3", name: en ? "Grandma's tablet" : "Tablet Oma", kind: "device", enabled: false, connected: false, since: null, remote_net: null, remote_endpoint: null, editable: true },
      { key: "house", uid: "vpn4", name: en ? "Holiday home" : "Ferienhaus", kind: "site", enabled: true, connected: true, since: Math.floor(Date.now() / 1000) - 187200, remote_net: "192.168.50.0/24", remote_endpoint: "198.51.100.23", editable: true },
    ],
    nodes: [
      {
        mac: BOX, name: "FRITZ!Box 7590", role: "master", model: "FRITZ!Box 7590",
        radios: { "2_4ghz": { channel: 6, utilization: 34, noise_dbm: -92 }, "5ghz": { channel: 100, utilization: 52, noise_dbm: -96 } },
      },
      {
        mac: REPEATER_LIVING, name: en ? "Repeater living room" : "Repeater Wohnzimmer", role: "slave", model: "FRITZ!Repeater 6000",
        uplink: { type: "wlan", band: "5ghz", signal_dbm: -58 },
        radios: { "2_4ghz": { channel: 11, utilization: 21, noise_dbm: -93 }, "5ghz": { channel: 44, utilization: 78, noise_dbm: -94 } },
      },
      {
        mac: REPEATER_GARDEN, name: en ? "Repeater garden" : "Repeater Garten", role: "slave", model: "FRITZ!Repeater 1200",
        uplink: { type: "lan", band: null, signal_dbm: null },
        radios: { "2_4ghz": { channel: 1, utilization: 12, noise_dbm: -90 }, "5ghz": { channel: 36, utilization: 5, noise_dbm: -97 } },
      },
    ],
    clients,
  };
  const device = (c) => ({ mac: c.mac, id: c.id, name: c.name, vendor: c.vendor, ip: c.ip });
  const cleanup = {
    days: 30,
    devices: [
      [en ? "Old printer" : "Alter Drucker", "HP Inc.", 214],
      [en ? "Guest tablet" : "Gast-Tablet", "Lenovo", 142],
      ["Fire TV Stick", "Amazon Technologies", 96],
      [en ? "Holiday laptop" : "Urlaubs-Laptop", "Dell", 71],
      ["ESP32-3f9a", "Espressif", 48],
      [en ? "Neighbour phone" : "Handy Nachbar", null, 37],
    ].map(([name, vendor, days], i) => ({
      mac: `3c:a6:2f:40:00:0${i}`, id: id(`3c:a6:2f:40:00:0${i}`), name, vendor, ip: null,
      last_online: ago(days), days,
    })),
    hidden: [
      { mac: "3c:a6:2f:50:00:01", id: id("3c:a6:2f:50:00:01"), name: en ? "Smart bulb (old)" : "Lampe (alt)" },
    ],
  };
  const all = clients.map(device);
  const filterPreview = {
    options: { filter_mode: "all", filter_devices: [], ignore_guests: true, ignore_private_macs: false },
    keep: all.filter((d) => d.id !== "3ca62f200008"),
    add: [],
    remove: all.filter((d) => d.id === "3ca62f200008"),
    devices: all.slice().sort((a, b) => a.name.localeCompare(b.name)),
  };
  const states = {};
  for (const c of clients) {
    for (const [name, entity] of Object.entries(c.actions)) {
      states[entity] = {
        entity_id: entity,
        state: name === "internet_access" ? (c.wan_access ? "on" : "off")
          : name === "priority" ? (c.priority ? "on" : "off")
          : name === "wake_on_lan" ? "unknown" : kids,
        attributes: name === "access_profile" ? { options: [en ? "Standard" : "Standard", kids, en ? "Unrestricted" : "Unbeschränkt"] } : {},
      };
    }
  }
  const nas = id("3c:a6:2f:10:00:01");
  const tablet = id("3c:a6:2f:20:00:04");
  const port = (extra) => ({ family: "ipv4", source: "manual", enabled: true, lease: 0, external_port_end: null, internal_port_end: null, ...extra });
  const ports = {
    entries: [
      port({ description: "Nextcloud", protocol: "TCP", external_port: 443, internal_port: 8443, client: "192.168.178.20", device_id: nas, device_name: "NAS" }),
      port({ description: "Nextcloud", protocol: "TCP", external_port: 443, internal_port: 8443, client: "192.168.178.20", device_id: nas, device_name: "NAS", family: "ipv6" }),
      port({ description: "SSH", protocol: "TCP", external_port: 2222, internal_port: 22, client: "192.168.178.20", device_id: nas, device_name: "NAS", enabled: false }),
      port({ description: en ? "Media server" : "Medienserver", protocol: "TCP", external_port: 32400, internal_port: 32400, client: "192.168.178.20", device_id: nas, device_name: "NAS", source: "upnp", lease: 3600 }),
      port({ description: en ? "Game console" : "Spielkonsole", protocol: "UDP", external_port: 3074, external_port_end: 3080, internal_port: 3074, internal_port_end: 3080, client: "192.168.178.64", device_id: tablet, device_name: en ? "Kids tablet" : "Kindertablet", source: "upnp", lease: 3600 }),
    ],
  };
  const routes = {
    home: { network: "192.168.178.0/24", box: "192.168.178.1" },
    entries: [
      { network: "192.168.100.0/24", gateway: "192.168.178.50", enabled: true, metric: 0, interface: null, source: null, source_mask: null, device_id: id("3c:a6:2f:10:00:04"), device_mac: "3c:a6:2f:10:00:04", device_name: en ? "Desktop PC" : "Arbeits-PC", gateway_online: true },
      { network: "10.10.0.0/16", gateway: "192.168.178.60", enabled: true, metric: 5, interface: null, source: null, source_mask: null, device_id: null, device_mac: null, device_name: en ? "Cellar router" : "Kellerrouter", gateway_online: false },
      { network: "172.16.5.0/24", gateway: "192.168.178.77", enabled: false, metric: 0, interface: null, source: null, source_mask: null, device_id: null, device_mac: null, device_name: null, gateway_online: null },
    ],
  };
  // the entities Home Assistant knows of each device, for the card on the device page
  const registry = clients.filter((c) => c.device_id).flatMap((c) => [
    [c.entity_id, c.name],
    [c.actions.internet_access, en ? "Internet access" : "Internetzugang"],
    [c.actions.priority, en ? "Priority" : "Priorisierung"],
    [c.actions.wake_on_lan, "Wake on LAN"],
    [c.actions.access_profile, en ? "Access profile" : "Zugangsprofil"],
  ].filter(([entity]) => entity).map(([entity_id, name]) => ({ entity_id, name, device_id: c.device_id, platform: "fritzbox_network", disabled_by: null, labels: [] })));
  for (const c of clients) if (c.entity_id) states[c.entity_id] = { entity_id: c.entity_id, state: c.online ? "home" : "not_home", attributes: {} };
  states["binary_sensor.nas"] = { entity_id: "binary_sensor.nas", state: "on", attributes: { friendly_name: en ? "NAS reachable" : "NAS erreichbar", device_class: "connectivity" } };
  return { topology, cleanup, filterPreview, ports, routes, states, registry };
}

// The telephone page: what FRITZ!Box Telefon (fritzbox_phone) would tell, all invented. The numbers
// come from the ranges kept free for fiction (Bundesnetzagentur, Ofcom).
function phone(lang) {
  const en = lang === "en";
  const own = en ? "020 7946 0100" : "030 23125100";
  const fax = en ? "020 7946 0101" : "030 23125101";
  const num = (i) => (en ? `020 7946 0${200 + i}` : `030 23125${200 + i}`);
  const mobile = (i) => (en ? `07700 900${100 + i}` : `0171 39200${10 + i}`);
  const people = [
    [en ? "Grandma Rose" : "Oma Erika", num(1), true],
    [en ? "Emma Taylor" : "Lena Hoffmann", mobile(2), true],
    [en ? "Dr Patel" : "Praxis Dr. Wagner", num(3), false],
    [en ? "Oliver Brown" : "Jonas Becker", mobile(4), false],
    [en ? "Plumber Smith" : "Klempner Schulz", num(5), false],
    [en ? "Tennis club" : "Sportverein", num(6), false],
    [en ? "Office" : "Büro", num(7), false],
    ["", num(8), false],
  ];
  const pad = (n) => String(n).padStart(2, "0");
  const boxDate = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${pad(d.getFullYear() % 100)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const at = (days, hour, minute) => {
    const d = new Date(Date.now() - days * 86400000);
    d.setHours(hour, minute, 0, 0);
    return days === 0 && d > new Date() ? new Date(Date.now() - (24 - hour) * 420000) : d;
  };
  let n = 0;
  const call = (when, type, who, minutes, extra = {}) => {
    const [name, number] = who;
    const out = type === "outgoing";
    return {
      id: `c${n++}`, type, name, datetime: when.toISOString(), date: boxDate(when), duration: `0:${pad(minutes)}`,
      caller_number: out ? own : number, called_number: out ? number : own, vip: who[2], in_list: true, ...extra,
    };
  };
  const spam = ["", en ? "020 7946 0999" : "069 90009999", false];
  // thirty days: busier on weekdays, peaks late in the morning and early in the evening
  const calls = [];
  for (let day = 29; day >= 1; day--) {
    const weekday = new Date(Date.now() - day * 86400000).getDay();
    const count = weekday === 0 || weekday === 6 ? 2 + (day % 2) : 4 + ((day * 7) % 5);
    for (let i = 0; i < count; i++) {
      const hour = [9, 10, 11, 11, 13, 16, 17, 18, 18, 19][(day * 3 + i * 7) % 10];
      const who = people[(day + i * i + i) % ((day + i) % 3 ? 8 : 3)];
      const roll = (day * 5 + i * 3) % 11;
      const type = roll < 5 ? "incoming" : roll < 9 ? "outgoing" : "missed";
      calls.push(call(at(day, hour, (day * 13 + i * 17) % 60), type, who, type === "missed" ? 0 : 1 + ((day + i * 5) % 17)));
    }
    if (day % 5 === 2) calls.push(call(at(day, 14, 12), "rejected_incoming", spam, 0, { is_spam: true, spam_confidence: 92, spam_rating: "E_ADVERTISING" }));
  }
  calls.push(
    call(at(0, 8, 14), "incoming", people[1], 6),
    call(at(0, 9, 2), "outgoing", people[2], 3),
    call(at(0, 10, 37), "missed", people[0], 0),
    call(at(0, 11, 5), "rejected_incoming", spam, 0, { is_spam: true, spam_confidence: 92, spam_rating: "E_ADVERTISING" }),
    call(at(0, 12, 21), "outgoing", people[0], 14),
    call(at(0, 13, 48), "incoming", people[4], 2, { is_answering_machine: true, has_recording: false }),
  );
  const message = (index, when, who, duration, fresh) => ({
    index, id: `m${index}`, name: who[0], number: who[1], called: own, date: boxDate(when), duration, new: fresh, in_phonebook: Boolean(who[0]), has_recording: true, recording_path: `/api/rec/${index}`,
  });
  const contacts = people.filter((p) => p[0]).map(([name, number, vip], i) => ({ name, uniqueid: `u${i}`, vip, numbers: [{ number, type: /^07|^01/.test(number) ? "mobile" : "home" }], emails: [] }));
  const ws = {
    entries: { entries: [{ entry_id: "ph1", title: "FRITZ!Box Telefon", serial: "3CA62F000001", loaded: true, privacy_mode: false, history_days: 0, call_list_days: 30, call_list_max: 500, version: "2.10.0" }] },
    calls: { calls, privacy_mode: false, window: { days: 30, max: 500, oldest: at(29, 9, 0).toISOString(), source: "box" }, total: calls.length },
    tams: {
      privacy_mode: false,
      tams: [{
        index: 0, name: en ? "Answering machine" : "Anrufbeantworter", enabled: true, running: true, capacity_minutes_remaining: 42, total: 3, new_count: 2,
        messages: [
          message(2, at(0, 10, 38), people[0], "0:34", true),
          message(1, at(1, 17, 5), people[4], "0:52", true),
          message(0, at(3, 9, 41), people[2], "0:19", false),
        ],
      }],
    },
    phonebooks: { phonebooks: [{ id: 0, name: en ? "Phone book" : "Telefonbuch", count: contacts.length }], privacy_mode: false },
    contacts: { contacts, privacy_mode: false },
    blocklist: { supported: true, entries: [{ name: en ? "Cold calls" : "Werbeanrufe", numbers: [spam[1]] }], numbers: [spam[1]] },
  };
  // what the command stats answers, counted from the calls
  const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const kind = (c) => (c.is_spam ? "spam" : c.type === "outgoing" ? "outgoing" : c.type === "incoming" && !c.is_answering_machine ? "incoming" : "missed");
  const minutes = (c) => Number(c.duration.split(":")[1]);
  const totals = (list, factor = 1) => {
    const talked = list.filter((c) => (kind(c) === "incoming" || kind(c) === "outgoing"));
    const talk = talked.reduce((a, c) => a + minutes(c), 0);
    const outgoing = list.filter((c) => c.type === "outgoing").length;
    const missed = list.filter((c) => kind(c) === "missed" || kind(c) === "spam").length;
    const of = (n) => Math.round(n * factor);
    return { calls: of(list.length), outgoing: of(outgoing), missed: of(missed), missed_rate: missed / (list.length - outgoing), connected: of(talked.length), talk_minutes: of(talk), avg_talk_minutes: talk / talked.length, spam: of(list.filter((c) => c.is_spam).length) };
  };
  const top = (pick) => {
    const map = new Map();
    for (const c of calls.filter(pick)) {
      const number = c.type === "outgoing" ? c.called_number : c.caller_number;
      const e = map.get(number) ?? { number, name: c.name, vip: c.vip, count: 0, talk_minutes: 0, spam: Boolean(c.is_spam) };
      e.count += 1;
      e.talk_minutes += minutes(c);
      map.set(number, e);
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  };
  const dates = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86400000));
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const c of calls) heat[(new Date(c.datetime).getDay() + 6) % 7][new Date(c.datetime).getHours()] += 1;
  ws.stats = {
    window: { days: 30, from: day(dates[0]), to: day(dates[29]), oldest: dates[0].toISOString(), newest: new Date().toISOString(), count: calls.length, undated: 0, source: "box" },
    totals: totals(calls), previous: totals(calls, 0.86), compare: { kind: "full" },
    per_day: dates.map((d) => {
      const list = calls.filter((c) => day(new Date(c.datetime)) === day(d));
      return { date: day(d), ...Object.fromEntries(["incoming", "outgoing", "missed", "spam"].map((k) => [k, list.filter((c) => kind(c) === k).length])) };
    }),
    heat, per_line: [{ own_number: own, count: calls.length }],
    top_callers: top((c) => c.type !== "outgoing"), top_called: top((c) => c.type === "outgoing"), privacy_mode: false,
  };
  const states = {};
  const entities = {};
  const add = (entity_id, translation_key, state, attributes = {}) => {
    states[entity_id] = { entity_id, state: String(state), attributes, last_changed: at(2, 3, 0).toISOString() };
    entities[entity_id] = { entity_id, translation_key, device_id: "d_fon", platform: "fritzbox_phone" };
  };
  const today = calls.filter((c) => new Date(c.datetime).toDateString() === new Date().toDateString());
  add("sensor.fon_calls", "call_list", calls.length, { calls });
  add("sensor.fon_today", "calls_today", today.length, {
    incoming: today.filter((c) => c.type === "incoming").length, outgoing: today.filter((c) => c.type === "outgoing").length, missed: today.filter((c) => c.type === "missed").length,
  });
  add("sensor.fon_talk", "talk_time_today", 23);
  add("sensor.fon_spam", "spam_calls_today", 1);
  add("sensor.fon_spam_total", "spam_calls_total", 37);
  add("sensor.fon_monitor", "call_monitor", "ringing", { from: people[1][1], from_name: people[1][0], to: own, vip: true, area_name: "", type: "incoming", initiated: new Date(Date.now() - 7000).toISOString() });
  add("switch.fon_tam", "tam_enabled", "on", { tam_index: 0, friendly_name: en ? "Answering machine" : "Anrufbeantworter" });
  add("switch.fon_night", "deflection_enabled", "off", { friendly_name: en ? "At night to the mobile" : "Nachts aufs Handy", number: own, to_number: mobile(2), mode: "eImmediately" });
  [own, fax].forEach((number, i) => add(`binary_sensor.fon_line${i}`, "line_registered", "on", { number, status: "registered" }));
  add("sensor.fon_phones", "phones", 2, {
    dial_phones: ["DECT: FRITZ!Fon C6"], dial_phone: "DECT: FRITZ!Fon C6",
    dect: [{ name: "FRITZ!Fon C6", model: "FRITZ!Fon C6", active: true }, { name: en ? "Handset kitchen" : "Mobilteil Küche", model: "FRITZ!Fon C5", active: true }], ip: [],
  });
  const devices = {
    d_box: { id: "d_box", config_entries: ["box1"], identifiers: [], serial_number: "3CA62F000001" },
    d_fon: { id: "d_fon", config_entries: ["ph1"], identifiers: [["fritzbox_phone", "ph1"]], name: "FRITZ!Box Telefon", serial_number: "3CA62F000001" },
  };
  const quiet = { ...states, "sensor.fon_monitor": { ...states["sensor.fon_monitor"], state: "idle", attributes: {} } };
  return { ws, states, quiet, entities, devices };
}

const SCENES = {
  // the pictures of the ring buffer page, light only, written next to its drawings
  "ring-off": { kind: "panel", viewport: [666, 1900], hash: "#/capture", ring: "off", part: ".ringcard", doc: "panel-aus" },
  "ring-on": { kind: "panel", viewport: [666, 2100], hash: "#/capture", ring: "on", part: ".ringcard", doc: "panel-laeuft" },
  "ring-list": { kind: "panel", viewport: [666, 1400], hash: "#/capture", ring: "off", part: ".capexisting", doc: "panel-liste" },
  overview: { kind: "panel", viewport: [1280, 960], hash: "" },
  "overview-narrow": { kind: "panel", viewport: [390, 1300], hash: "" },
  palette: { kind: "panel", viewport: [1280, 760], hash: "", press: ["Control+k"], type: "ann" },
  "palette-narrow": { kind: "panel", viewport: [390, 760], hash: "#/net", press: ["Control+k"], type: "nas" },
  net: { kind: "panel", viewport: [1280, 1200], hash: "#/net" },
  phone: { kind: "panel", viewport: [1280, 1200], hash: "#/phone", phone: true },
  "phone-stats": { kind: "panel", viewport: [1280, 1200], hash: "#/phone", phone: true, quiet: true, click: ['[data-ph-val="stats"]', '[data-ph-val="30"]'] },
  map: { kind: "panel", viewport: [1280, 1200], hash: "#/net", view: "map" },
  orbit: { kind: "panel", viewport: [1280, 1200], hash: "#/net", view: "map", mapKind: "orbit" },
  internet: { kind: "panel", viewport: [1280, 1500], hash: "#/internet" },
  volume: { kind: "panel", viewport: [1280, 1300], hash: "#/volume" },
  ports: { kind: "panel", viewport: [1280, 1000], hash: "#/ports" },
  box: { kind: "panel", viewport: [1280, 722], hash: "#/box" },
  check: { kind: "panel", viewport: [1280, 900], hash: "#/check" },
  wlan: { kind: "panel", viewport: [1280, 1100], hash: "#/wlan" },
  "net-narrow": { kind: "panel", viewport: [390, 900], hash: "#/net" },
  "device-narrow": { kind: "panel", viewport: [390, 1100], hash: "#/device/3ca62f200004" },
  vpn: { kind: "panel", viewport: [1280, 880], hash: "#/vpn" },
  routes: { kind: "panel", viewport: [1280, 880], hash: "#/routes" },
  device: { kind: "panel", viewport: [1280, 1500], hash: "#/device/3ca62f200004" },
  cleanup: { kind: "panel", viewport: [1280, 780], hash: "#/cleanup" },
  filter: { kind: "panel", viewport: [1280, 780], hash: "#/filter" },
  topology: { kind: "card", viewport: [460, 700], type: "fritzbox-network-topology-card", config: {} },
  vpncard: { kind: "card", viewport: [460, 560], type: "fritzbox-network-vpn-card", config: {} },
  routescard: { kind: "card", viewport: [460, 420], type: "fritzbox-network-routes-card", config: {} },
  radio: { kind: "card", viewport: [460, 420], type: "fritzbox-network-radio-card", config: {} },
  devices: {
    kind: "card", viewport: [460, 420], type: "fritzbox-network-device-card",
    config: { entities: ["device_tracker.fritz_3ca62f200004", "device_tracker.fritz_3ca62f100002", "device_tracker.fritz_3ca62f200001"] },
  },
};

const LANGS = process.env.ONLY_DE ? { de: "screenshots" } : { de: "screenshots", en: "screenshots-en" };
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png" };
const brand = join(frontend, "..", "brand");

const iconPath = (name) => mdi["mdi" + name.replace(/^mdi:/, "").replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())];

const HARNESS = (theme, name) => {
  const vars = Object.entries(theme).filter(([k]) => k.startsWith("--")).map(([k, v]) => `${k}:${v}`).join(";");
  return `<!doctype html><html><body style="margin:0;background:${theme.page};${vars};font-family:Roboto,system-ui,sans-serif;font-size:14px;color:var(--primary-text-color)">
<div id="host" style="${name === "card" ? "padding:16px" : "height:100vh"}"></div></body></html>`;
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(SCENES);
for (const n of names) if (!SCENES[n]) throw new Error(`unknown scene ${n}`);
if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}; set CHROME=/path`);

// every icon the frontend names, and the ones the cards put together at run time
const cardSource = readdirSync(frontend).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(frontend, f), "utf-8")).join("\n");
const iconNames = new Set([...cardSource.matchAll(/mdi:[a-z0-9]+(-[a-z0-9]+)*(?![a-z0-9$-])/g)].map((m) => m[0]));
for (const n of ["mdi:chevron-down", "mdi:chevron-right", "mdi:help-network-outline"]) iconNames.add(n);
const iconMap = Object.fromEntries([...iconNames].map((n) => [n, iconPath(n)]));

const browser = await chromium.launch({ executablePath: CHROME });
try {
  for (const [lang, dir] of Object.entries(LANGS)) {
    const outDir = join(root, dir);
    mkdirSync(outDir, { recursive: true });
    const data = sample(lang);
    const fon = phone(lang);
    for (const [themeName, theme] of Object.entries(THEMES)) {
      for (const name of names) {
        const scene = SCENES[name];
        if (scene.doc && themeName !== "light") continue;
        const [width, height] = scene.viewport;
        const context = await browser.newContext({
          viewport: { width, height }, deviceScaleFactor: 2, colorScheme: themeName, locale: lang === "en" ? "en-GB" : "de-DE",
        });
        const page = await context.newPage();
        page.on("pageerror", (err) => console.error(`[${lang} ${themeName} ${name}]`, err.message));
        await page.route(`${ORIGIN}/**`, (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path === "/") return route.fulfill({ contentType: "text/html", body: HARNESS(theme, scene.kind) });
          // Home Assistant serves the brand folder next to the frontend files
          const inBrand = path.startsWith("/brand/");
          const base = inBrand ? brand : frontend;
          const file = inBrand ? join(brand, path.slice(7)) : join(frontend, path);
          if (!file.startsWith(base) || !existsSync(file)) return route.fulfill({ status: 404 });
          return route.fulfill({ contentType: TYPES[extname(file)] ?? "text/plain", body: readFileSync(file) });
        });
        await page.goto(`${ORIGIN}/${scene.hash ?? ""}`);
        await page.evaluate((map) => {
          window.__paths = map;
          customElements.define("ha-menu-button", class extends HTMLElement {});
          customElements.define("ha-card", class extends HTMLElement {
            static get observedAttributes() { return ["header"]; }
            connectedCallback() { this.render(); }
            attributeChangedCallback() { this.render(); }
            render() {
              if (this._slotted) return;
              this._slotted = true;
              const shadow = this.attachShadow({ mode: "open" });
              shadow.innerHTML = `<style>:host{display:block;background:var(--card-background-color);border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.2);overflow:hidden;color:var(--primary-text-color)}
                .h{padding:16px 16px 8px;font-size:20px;font-weight:500}</style><div class="h"></div><slot></slot>`;
              const head = shadow.querySelector(".h");
              const sync = () => { head.textContent = this.getAttribute("header") ?? ""; head.hidden = !head.textContent; };
              sync();
              new MutationObserver(sync).observe(this, { attributes: true });
            }
          });
          customElements.define("ha-icon", class extends HTMLElement {
            static get observedAttributes() { return ["icon"]; }
            attributeChangedCallback() { this.render(); }
            connectedCallback() { this.render(); }
            render() {
              const d = window.__paths[this.getAttribute("icon")];
              const shadow = this.shadowRoot || this.attachShadow({ mode: "open" });
              shadow.innerHTML = `<style>:host{display:inline-flex;flex:none;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}</style>${
                d ? `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="${d}"/></svg>` : ""}`;
            }
          });
        }, iconMap);
        await page.addScriptTag({
          type: "module",
          content: `import "${ORIGIN}/${scene.kind === "panel" ? "fritzbox-network-panel.js" : "fritzbox-network-topology-card.js"}";
            window.__ready = true;`,
        });
        await page.waitForFunction(() => window.__ready === true);
        await page.evaluate(
          async ({ scene, data, lang, dark, fon }) => {
            const hass = {
              language: lang, locale: { language: lang }, themes: { darkMode: dark },
              states: data.states, entities: {}, callService: async () => {},
              // the words Home Assistant has for the states of the trigger entity in the pictures
              formatEntityState: (entity, value) => ({ on: lang === "en" ? "Connected" : "Verbunden", off: lang === "en" ? "Disconnected" : "Getrennt" })[value ?? entity.state] ?? value ?? entity.state,
              callWS: async (msg) => {
                if (fon && msg.type.startsWith("fritzbox_phone/")) return fon.ws[msg.type.split("/")[1]];
                switch (msg.type) {
                  case "config/entity_registry/list": return data.registry;
                  case "config/label_registry/list": return [];
                  case "search/related": return {};
                  case "fritzbox_network/entries": return [{ entry_id: "box1", title: lang === "en" ? "Home" : "Zuhause" }];
                  case "fritzbox_network/cleanup/list": return data.cleanup;
                  case "fritzbox_network/filter/preview": return data.filterPreview;
                  case "fritzbox_network/ports/list": return data.ports;
                  case "fritzbox_network/diagnose/latency": return { enabled: false, interval: 300, steps: ["box", "internet", "dns", "web", "ipv6"], samples: [] };
                  case "fritzbox_network/box/info": return { model: "FRITZ!Box 7590", firmware: "8.03", uptime_seconds: 1987200, last_restart: new Date(Date.now() - 1987200000).toISOString(), cpu_load: 22, cpu_temperature: 74, ram_usage: 41, can_write: true };
                  case "fritzbox_network/box/history": {
                    // [epoch seconds, cpu %, temperature °C, ram %]: a calm wobble, a busier hour in the evening
                    const [count, step] = msg.range === "day" ? [288, 300] : msg.range === "week" ? [168, 3600] : [180, 14400];
                    const end = Math.floor(Date.now() / 1000);
                    const points = Array.from({ length: count }, (_, i) => i === count - 1 ? [end, 22, 74, 41] : [
                      end - (count - 1 - i) * step,
                      Math.round(18 + 9 * Math.sin(i / 9) ** 2 + 6 * Math.sin(i / 3.1) + (i % 40 > 30 ? 22 : 0)),
                      Math.round(70 + 4 * Math.sin(i / 14) + (i % 40 > 30 ? 3 : 0)),
                      Math.round(38 + 3 * Math.sin(i / 20)),
                    ]);
                    return { range: msg.range, step, points, enabled: true, interval: 300, since: end - 30 * 86400 };
                  }
                  case "fritzbox_network/wlan/list": return { networks: [], guest: { enabled: false, ssid: "Gast", security: "wpa2", password: "" }, can_write: true };
                  case "fritzbox_network/routes/list": return { entries: data.routes.entries, home: data.routes.home };
                  case "fritzbox_network/device/ip": return { reservation: { fixed: true } };
                  case "fritzbox_network/capture/status": {
                    const en = lang === "en";
                    const running = scene.ring === "on";
                    const settings = { interface: "1-lan", minutes: running ? 10 : 5, mb: 100, filter: "host 192.168.178.21", device: null };
                    const file = (hours, bytes, packets, extra) => ({ name: `1lan_${hours}-ring.pcap`, bytes, packets, seconds: 300, time: new Date(Date.now() - hours * 3600000).toISOString(), interface: "1lan", interface_id: "1-lan", ring: true, ...extra });
                    return {
                      job: null, repeaters: [], detecting: false, url: "/captures/",
                      interfaces: [{ id: "1-lan", label: "lan", group: "lan" }],
                      files: [file(2, 9800000, 12507, { cause: "trigger", trigger: "binary_sensor.nas", bpf: "host 192.168.178.21" }), file(4, 4100000, 5210, { cause: "action" })],
                      failures: [{ id: "f1", time: new Date(Date.now() - 5 * 3600000).toISOString(), interface: "1-lan", ring: true, cause: "filter", bpf: "hostt 192.168.178.21", error: "the box refused the packet filter" }],
                      ring: running ? { active: true, interface: "1-lan", minutes: 5, max_mb: 100, seconds: 214, bytes: 44000000, bpf: "host 192.168.178.21", outdated: true, error: null } : { active: false },
                      ring_config: settings, ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 30 }, ring_save_on_end: true,
                      limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_min_minutes: 1, ring_max_minutes: 30, ring_minutes: 5, ring_max_mb: 500, ring_mb: 100, ring_max_after: 1790 },
                    };
                  }
                  case "fritzbox_network/history/device": {
                    const c = data.topology.clients.find((x) => x.mac === msg.mac);
                    const make = (count, step) => Array.from({ length: count }, (_, i) => [
                      i * step, 1, c?.link_type === "wlan" ? Math.round((c.signal_dbm ?? -60) + 6 * Math.sin(i / 7) + (i % 5)) : null,
                      Math.round((c?.rate_download ?? 100) * (0.8 + 0.2 * Math.sin(i / 5))),
                    ]);
                    const pad = (n) => String(n).padStart(2, "0");
                    const traffic = {};
                    for (let i = 0; i < 20; i++) {
                      const d = new Date(Date.now() - i * 86400000);
                      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                      const down = (0.6 + 0.5 * Math.sin(i / 2) ** 2) * 1e9;
                      traffic[key] = [Math.round(i === 0 ? 1.26e9 : down), Math.round(i === 0 ? 3.68e8 : down / 7)];
                    }
                    return { day: make(288, 300), week: make(168, 3600), traffic };
                  }
                  case "fritzbox_network/history/summary": {
                    // a steady wobble per device, so the sparklines have something to draw
                    const devices = {};
                    data.topology.clients.forEach((c, n) => {
                      const wave = (base, amp) => Array.from({ length: 24 }, (_, i) => Math.round((base + amp * Math.sin((i + n * 3) / 3)) * 10) / 10);
                      devices[c.mac] = {
                        online: Array.from({ length: 24 }, (_, i) => (c.online || i < 12 ? 1 : 0)),
                        signal: c.link_type === "wlan" ? wave(c.signal_dbm ?? -60, 5) : Array(24).fill(null),
                        rate: wave(c.rate_download ?? 100, (c.rate_download ?? 100) / 5),
                      };
                    });
                    // the data volume of the line per device and day, for the internet page
                    const pad = (n) => String(n).padStart(2, "0");
                    const traffic = {};
                    data.topology.clients.forEach((c, n) => {
                      if (!c.online) return;
                      traffic[c.mac] = {};
                      for (let i = 0; i < 35; i++) {
                        const d = new Date(Date.now() - i * 86400000);
                        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                        const down = (0.35 + 0.3 * Math.sin((i + n) / 2) ** 2) * (1.6 / (1 + n * 0.55)) * 1e9;
                        traffic[c.mac][key] = [Math.round(i === 0 ? down * 0.6 : down), Math.round(i === 0 ? down / 9 : down / 7)];
                      }
                    });
                    return { devices, traffic };
                  }
                  default: return {};
                }
              },
              connection: {
                subscribeMessage: async (callback) => {
                  setTimeout(() => callback(data.topology), 0);
                  return () => {};
                },
              },
            };
            if (fon) {
              hass.states = { ...data.states, ...(scene.quiet ? fon.quiet : fon.states) };
              hass.entities = fon.entities;
              hass.devices = fon.devices;
              hass.config = { components: ["fritzbox_phone"] };
            }
            // the card shows the states of its devices' switches; give the ones that only the cards use
            const host = document.getElementById("host");
            let el;
            if (scene.kind === "panel") {
              // the panel starts with the view chosen last
              localStorage.setItem("fritzbox_network_panel_view", scene.view ?? "list");
              localStorage.setItem("fritzbox_network_panel_map", scene.mapKind ?? "layers");
              el = document.createElement("fritzbox-network-panel");
              el.style.cssText = "display:block;height:100vh;overflow:auto";
              host.appendChild(el);
              el.narrow = false;
              el.hass = hass;
            } else {
              el = document.createElement(scene.type);
              el.style.cssText = "display:block;width:428px";
              host.appendChild(el);
              el.setConfig(scene.config);
              el.hass = hass;
            }
          },
          { scene, data, lang, dark: themeName === "dark", fon: scene.phone ? fon : null }
        );
        await page.waitForTimeout(600);
        for (const key of scene.press ?? []) await page.keyboard.press(key);
        if (scene.type) await page.keyboard.type(scene.type);
        if (scene.press) await page.waitForTimeout(200);
        if (scene.part) {
          // what saves by itself is folded on the page; the picture shows it open
          await page.locator("details.rgauto").evaluate((el) => (el.open = true)).catch(() => {});
          await page.waitForTimeout(200);
        }
        for (const selector of scene.click ?? []) {
          await page.locator(selector).first().click();
          await page.waitForTimeout(400);
        }
        // the toast that tells a change would cover the picture
        if (scene.click) await page.locator("#toast").evaluate((el) => el.remove()).catch(() => {});
        await page.mouse.move(0, 0);
        const target = scene.part ? page.locator(scene.part) : scene.kind === "panel" ? page : page.locator(scene.type);
        const file = scene.doc ? join("docs/images/ringpuffer", `${lang}-${scene.doc}.png`) : join(dir, `${name}-${themeName}.png`);
        await target.screenshot({ path: scene.doc ? join(root, file) : join(outDir, `${name}-${themeName}.png`) });
        await context.close();
        console.log(file);
      }
    }
  }
} finally {
  await browser.close();
}
