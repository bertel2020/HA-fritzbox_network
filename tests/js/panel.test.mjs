import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const network = await import(`${base}panel-network.js`);
const device = await import(`${base}panel-device.js`);
const entities = await import(`${base}panel-entities.js`);
const texts = await import(`${base}texts.js`);
const cleanup = await import(`${base}panel-cleanup.js`);
const filter = await import(`${base}panel-filter.js`);
const panel = await import(`${base}fritzbox-network-panel.js`);
const map = await import(`${base}panel-map.js`);
const orbitView = await import(`${base}panel-map-orbit.js`);
const model = await import(`${base}map-model.js`);
const mapMethods = await import(`${base}panel-map-methods.js`);
const { MAP_CSS } = await import(`${base}panel-map-styles.js`);
const shared = await import(`${base}shared.js`);
const { ic } = await import(`${base}icons.js`);

const t = texts.panelTexts("de");
const NOW = Date.parse("2026-11-01T12:00:00Z");
const day = (n) => new Date(NOW - n * 86400000).toISOString();

const data = {
  can_write: true,
  nodes: [
    { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 100, utilization: 85, noise_dbm: -95 } } },
    { mac: "bb", name: "Repeater", role: "slave", radios: {} },
  ],
  clients: [
    {
      mac: "01", id: "000000000001", name: "tv <b>", ip: "192.0.2.1", vendor: "ACME", online: true, ap_mac: "aa",
      link_type: "lan", rate_download: 1000, rate_upload: 1000, wan_access: false, created_at: day(100),
      entity_id: "device_tracker.tv", device_id: "d1",
      actions: { internet_access: "switch.tv_i", priority: "switch.tv_p", wake_on_lan: "button.tv_w", access_profile: "select.tv_s" },
    },
    { mac: "02", id: "000000000002", name: "old", ip: null, online: false, ap_mac: null, link_type: null, last_online: day(3), actions: {} },
  ],
};
const state = { data, filter: "all", query: "", sort: "name", group: "ap", closed: new Set(), sel: null, threshold: -75 };
const hass = {
  states: {
    "switch.tv_i": { state: "off" },
    "switch.tv_p": { state: "on" },
    "button.tv_w": { state: "unknown" },
    "select.tv_s": { state: "Kinder", attributes: { options: ["Standard", "Kinder"] } },
  },
};

test("the when text says today, yesterday, days or unknown", () => {
  assert.equal(network.whenText(day(0), NOW, t), "heute");
  assert.equal(network.whenText(day(1), NOW, t), "gestern");
  assert.equal(network.whenText(day(5), NOW, t), "vor 5 Tagen");
  assert.equal(network.whenText(null, NOW, t), "unbekannt");
  // calendar days, not periods of 24 hours: yesterday late is yesterday early in the morning
  const morning = new Date(2026, 10, 1, 8, 0).getTime();
  assert.equal(network.whenText(new Date(2026, 9, 31, 22, 0).toISOString(), morning, t), "gestern");
  assert.equal(network.whenText(new Date(2026, 10, 1, 0, 30).toISOString(), morning, t), "heute");
});

test("the time with the clock says today or yesterday with the time, else the date", () => {
  const morning = new Date(2026, 10, 1, 8, 0).getTime();
  assert.equal(network.whenAt(new Date(2026, 10, 1, 7, 5).toISOString(), morning, t, "de"), "heute, 07:05");
  assert.equal(network.whenAt(new Date(2026, 9, 31, 22, 0).toISOString(), morning, t, "de"), "gestern, 22:00");
  assert.equal(network.whenAt(new Date(2026, 9, 3, 12, 0).toISOString(), morning, t, "de"), "3. Okt.");
  assert.equal(network.whenAt(new Date(2025, 9, 3, 12, 0).toISOString(), morning, t, "de"), "3. Okt. 2025");
  assert.equal(network.whenAt(null, morning, t, "de"), "unbekannt");
});

test("in the filter new a row says since when the device is known", () => {
  const fresh = { ...data.clients[0], created_at: day(2), new: true };
  const html = network.renderGroups({ ...state, language: "de", filter: "new", data: { ...data, clients: [fresh] } }, t, NOW);
  assert.match(html, /neu seit 30\. Okt\. · 192\.0\.2\.1 · ACME/);
  assert.doesNotMatch(network.renderGroups({ ...state, language: "de", data: { ...data, clients: [fresh] } }, t, NOW), /neu seit/);
});

test("the filter row has three fixed chips with a number and the button for the menu", () => {
  const html = network.renderChips(state, t, NOW);
  assert.match(html, /data-filter="all"[^>]*>Alle<b>2<\/b>/);
  assert.match(html, /data-filter="online"[^>]*>Online<b>1<\/b>/);
  assert.match(html, /data-filter="offline"[^>]*>Offline<b>1<\/b>/);
  // the number shown is only a word of its own while a search narrows the list
  assert.doesNotMatch(network.renderChips(state, t, NOW, 2), /class="shown"/);
  assert.match(network.renderChips({ ...state, query: "tv" }, t, NOW, 1), /<span class="shown" aria-hidden="true">1 von 2 angezeigt<\/span>/);
  assert.doesNotMatch(html, /data-filter="blocked"/);
  // LAN, blocked, no access point; "new" needs a time on record, which "old" lacks
  assert.match(html, /id="morebtn"[^>]*aria-expanded="false"[^>]*aria-label="Weitere Filter, 3 verfügbar"/);
  assert.equal(network.renderFilterMenu(state, t, NOW), "");
});

test("the menu offers the other filters with something to show, and the chosen one", () => {
  const html = network.renderFilterMenu({ ...state, menu: true }, t, NOW);
  assert.match(html, /role="menu"/);
  assert.match(html, /role="menuitemradio" aria-checked="false" data-filter="blocked"[^>]*>.*Gesperrt<\/span><b>1<\/b>/);
  assert.match(html, /data-filter="guest"[^>]*>.*Gast<\/span><b>0<\/b>/);
  assert.doesNotMatch(html, /data-filter="private"/);
  assert.doesNotMatch(html, /data-filter="online"/);
  const chosen = network.renderFilterMenu({ ...state, menu: true, filter: "guest" }, t, NOW);
  assert.match(chosen, /aria-checked="true" data-filter="guest"/);
});

test("a chosen other filter stands as a chip with ×, which goes back to all", () => {
  const html = network.renderChips({ ...state, filter: "blocked" }, t, NOW);
  assert.match(html, /data-filter="all" data-k="f-active" aria-pressed="true" aria-label="Filter Gesperrt entfernen">Gesperrt<b>1<\/b><span class="x">/);
  assert.match(html, /data-filter="all" data-k="f-all" aria-pressed="false"/);
});

test("the menu logic counts what is on offer and keeps a chosen group without devices", () => {
  const menu = shared.filterMenu(groupData, "label:gone", NOW);
  assert.deepEqual(menu.primary.map((f) => f.id), ["all", "online", "offline"]);
  // "guest" is always offered, with none to show too
  assert.deepEqual(menu.others.map((f) => f.id), ["lan", "guest", "blocked", "unassigned"]);
  assert.equal(menu.active, "label:gone");
  assert.deepEqual(menu.labels.map((l) => [l.id, l.count]), [["kids", 1]]);
  assert.equal(menu.available, 4);
  const kept = shared.filterMenu({ ...groupData, labels: [...groupData.labels, { id: "gone", name: "Gone" }] }, "label:gone", NOW);
  assert.deepEqual(kept.labels.map((l) => [l.id, l.count]), [["kids", 1], ["gone", 0]]);
  assert.equal(kept.available, 4);
  assert.equal(shared.filterMenu(groupData, "online", NOW).active, null);
});

test("the groups show access points with radios, names are escaped", () => {
  const html = network.renderGroups({ ...state, language: "de" }, t, NOW);
  assert.match(html, /Box/);
  assert.match(html, /1 LAN/);
  assert.match(html, /Kanal 100/);
  assert.match(html, /85 % Auslastung/);
  assert.match(html, /tv &lt;b&gt;/);
  assert.doesNotMatch(html, /tv <b>/);
  assert.match(html, /Nicht zugeordnet/);
  assert.match(html, /zuletzt online 29\. Okt\./);
});

test("nothing to show gives an empty state", () => {
  const html = network.renderGroups({ ...state, query: "zzz" }, t, NOW);
  assert.match(html, /Keine passenden Geräte/);
});

test("a closed access point shows no devices", () => {
  const html = network.renderGroups({ ...state, closed: new Set(["aa"]) }, t, NOW);
  assert.match(html, /ap closed/);
});

test("an action needs the right, an IP address and its entity", () => {
  const client = data.clients[0];
  assert.equal(device.actionStatus(client, "internet_access", hass, false).reason, "noRights");
  assert.equal(device.actionStatus({ ...client, ip: null }, "internet_access", hass, true).reason, "noIp");
  // the device has the entity, Home Assistant shows no state: it is switched off in the registry
  assert.equal(device.actionStatus(client, "priority", { states: {} }, true).reason, "disabled");
  assert.equal(device.actionStatus(client, "priority", { states: { "switch.tv_p": { state: "unavailable" } } }, true).reason, "noEntity");
  assert.equal(device.actionStatus({ ...client, actions: {} }, "priority", hass, true).reason, "noEntity");
  assert.equal(device.actionStatus(client, "priority", hass, true).reason, null);
  assert.equal(
    device.actionStatus({ ...client, ip: null }, "wake_on_lan", hass, true, { needsIp: false }).reason,
    null
  );
  assert.equal(device.entityState({ states: { x: { state: "unavailable" } } }, "x"), null);
});

test("the device page shows the data and the actions", () => {
  const withProfiles = { ...data, profiles: [{ id: "filtprof1", name: "Standard" }, { id: "filtprof2", name: "Kinder" }] };
  const client = { ...data.clients[0], filter_profile_id: "filtprof2", priority: true };
  const html = device.renderDevice(client, { t, now: NOW, data: withProfiles, hass, threshold: -75 });
  assert.match(html, /<h1 id="dtitle" tabindex="-1">tv &lt;b&gt;<\/h1>/);
  assert.match(html, /Internet gesperrt/);
  assert.match(html, /aria-checked="false"[^>]*data-sw="internet_access"/);
  assert.match(html, /aria-checked="true"[^>]*data-sw="priority"/);
  assert.match(html, /<option value="filtprof2" selected>Kinder<\/option>/);
  assert.match(html, /<option value="filtprof1" >Standard<\/option>/);
});

test("without the right the actions are off and say why", () => {
  const html = device.renderDevice(data.clients[0], {
    t, now: NOW, data: { ...data, can_write: false }, hass, threshold: -75,
  });
  assert.match(html, /FRITZ!Box Einstellungen/);
  assert.match(html, /role="switch"[^>]*disabled/);
});

test("only an offline device can be woken", () => {
  const ctx = { t, now: NOW, data, hass, threshold: -75 };
  assert.match(device.renderDevice(data.clients[0], ctx), /data-act="wol"[^>]*disabled/);
  const offline = { ...data.clients[0], online: false, ip: null };
  assert.doesNotMatch(device.renderDevice(offline, ctx), /data-act="wol"[^>]*disabled/);
});

test("an unknown device shows a hint and the way back", () => {
  const html = device.renderDevice(null, { t, now: NOW, data, hass, view: "map" });
  assert.match(html, /Gerät nicht gefunden/);
  assert.match(html, /data-act="back"[^>]*>.*Netzkarte<\/button>/);
});

test("the device page is a page of its own: back to where it came from, paging, the connection path", () => {
  const pager = shared.pagerFor(data.clients, "000000000001");
  const html = device.renderDevice(data.clients[0], { t, now: NOW, data, hass, threshold: -75, pager, view: "list" });
  assert.match(html, /data-act="back"[^>]*>.*Liste<\/button>/);
  assert.match(html, /<span aria-hidden="true">1 \/ 2<\/span>/);
  assert.match(html, /data-go="" data-k="prev"[^>]*disabled/);
  assert.match(html, /data-go="000000000002" data-k="next" aria-label="Nächstes Gerät: old"/);
  assert.match(html, /class="path" role="img" aria-label="Verbindungsweg: Internet, Box, tv &lt;b&gt; über LAN"/);
  assert.match(html, /data-act="show-map"/);
});

test("the connection path goes through the repeater with the line of its uplink", () => {
  const nodes = [data.nodes[0], { ...data.nodes[1], uplink: { type: "wlan", band: "5ghz", signal_dbm: -58 } }];
  const client = { ...data.clients[0], ap_mac: "bb", link_type: "wlan", band: "2_4ghz", signal_dbm: -70 };
  const steps = device.connectionPath(client, { nodes }, t, -75);
  assert.deepEqual(steps.filter((s) => s.kind).map((s) => s.name), ["Internet", "Box", "Repeater", "tv <b>"]);
  assert.deepEqual(steps.filter((s) => !s.kind).map((s) => [s.style, s.text]), [
    ["plain", ""],
    ["wlan", "WLAN 5 GHz · -58 dBm"],
    ["wlan", "WLAN 2,4 GHz · -70 dBm"],
  ]);
  const unknown = device.connectionPath(client, data, t, -75);
  assert.deepEqual(unknown[3], { style: "unknown", text: "unbekannt" });
  const offline = device.connectionPath({ ...client, online: false }, data, t, -75);
  assert.equal(offline.at(-2).text, "offline");
});

test("the controls work without entities", () => {
  const off = { states: { "switch.tv_i": { state: "off" } } };
  const html = device.renderDevice(data.clients[0], { t, now: NOW, data, hass: off, threshold: -75 });
  assert.match(html, /data-sw="priority"[^>]*>/);
  assert.doesNotMatch(html, /data-sw="priority"[^>]*disabled/);
  // the card "In Home Assistant" is read after the page opens; until then it says so
  assert.match(html, /entcard" aria-busy="true"[^>]*>[\s\S]*Liest, was Home Assistant von diesem Gerät kennt/);
  assert.doesNotMatch(html, /entities-note/);
});

test("the plan to switch on lists only what is off, can be written and is not under way", () => {
  const client = data.clients[0];
  const off = { states: { "switch.tv_i": { state: "off" } } };
  assert.deepEqual(device.enablePlan(client, off, true), ["switch.tv_p", "select.tv_s", "button.tv_w"]);
  assert.deepEqual(device.enablePlan(client, off, true, new Set(["switch.tv_p"])), ["select.tv_s", "button.tv_w"]);
  assert.deepEqual(device.enablePlan(client, hass, true), []);
  // without the right of the box user nothing would work after switching on
  assert.deepEqual(device.enablePlan(client, off, false), []);
  // without an IPv4 address only Wake on LAN is left
  assert.deepEqual(device.enablePlan({ ...client, ip: null }, off, true), ["button.tv_w"]);
  assert.deepEqual(device.enablePlan(null, off, true), []);
});

test("the texts are complete in both languages", () => {
  const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  assert.deepEqual(keys(texts.TEXTS.de).sort(), keys(texts.TEXTS.en).sort());
  assert.equal(texts.panelTexts("de-AT"), texts.TEXTS.de);
  assert.equal(texts.panelTexts("fr"), texts.TEXTS.en);
  assert.equal(texts.fill("{n} Geräte", { n: 3 }), "3 Geräte");
});

test("the panel element is defined for Home Assistant", () => {
  assert.equal(typeof panel.FritzboxNetworkPanel, "function");
});

const cleanupState = {
  cleanup: {
    days: 30,
    devices: [
      { mac: "a", name: "old <i>", vendor: "ACME", last_online: day(200), days: 200 },
      { mac: "b", name: "mid", vendor: null, last_online: day(60), days: 60 },
      { mac: "c", name: "fresh", vendor: null, last_online: day(35), days: 35 },
    ],
    hidden: [{ mac: "z", name: "gone" }],
  },
  cleanupDays: 50,
  picked: new Set(["a", "c"]),
};

test("the clean-up page offers the devices gone for long enough, names are escaped", () => {
  const html = cleanup.renderStale(cleanupState, t, NOW);
  assert.match(html, /old &lt;i&gt;/);
  assert.match(html, /mid/);
  assert.doesNotMatch(html, /fresh/);
  assert.match(html, /1 ausgewählt/);
  assert.match(html, /1 Gerät entfernen/);
  assert.match(html, /2 Geräte sind seit mindestens 50 Tagen offline/);
  assert.ok(html.indexOf("old") < html.indexOf("mid"), "the device gone for longest comes first");
});

test("a device that fell out of the offer is no longer picked", () => {
  assert.deepEqual(cleanup.pickedMacs(cleanupState), ["a"]);
  assert.match(cleanup.renderStale({ ...cleanupState, picked: new Set() }, t, NOW), /data-act="hide"[^>]*disabled/);
});

test("the clean-up page says when all is tidy, and lists the hidden devices", () => {
  assert.match(cleanup.renderStale({ ...cleanupState, cleanupDays: 365 }, t, NOW), /Alles aufgeräumt/);
  assert.match(cleanup.renderStale({ cleanup: null, picked: new Set() }, t, NOW), /Lädt/);
  assert.doesNotMatch(cleanup.renderHidden(cleanupState, t), /data-unhide/);
  assert.match(cleanup.renderHidden(cleanupState, t), /aria-expanded="false"/);
  assert.match(cleanup.renderHidden({ ...cleanupState, hiddenOpen: true }, t), /data-unhide="z"/);
  assert.match(cleanup.renderHidden({ cleanup: { hidden: [] } }, t), /Noch nichts entfernt/);
});

const page = {
  current: { filter_mode: "all", filter_devices: [], ignore_guests: false, ignore_private_macs: false },
  draft: { filter_mode: "include", filter_devices: ["x"], ignore_guests: false, ignore_private_macs: false },
  preview: {
    keep: [{ mac: "x", name: "kept" }],
    add: [],
    remove: [{ mac: "y", name: "lost <b>" }],
    devices: [
      { mac: "x", name: "kept" },
      { mac: "y", name: "lost <b>" },
    ],
  },
  search: "",
};

test("the filter page shows the mode and the picker only when needed", () => {
  assert.match(filter.renderFilterControls(page, t), /data-mode="include" aria-pressed="true"/);
  assert.match(filter.renderPicker(page, t), /data-fpick="x" checked/);
  assert.match(filter.renderPicker(page, t), /lost &lt;b&gt;/);
  assert.equal(filter.renderPicker({ ...page, draft: { ...page.draft, filter_mode: "all" } }, t), "");
  assert.doesNotMatch(filter.renderPicker({ ...page, search: "zzz" }, t), /data-fpick/);
});

test("the preview says what is removed, and applying needs a change", () => {
  const html = filter.renderPreview(page, t);
  assert.match(html, /Wird samt Entitäten entfernt: lost &lt;b&gt;/);
  assert.match(html, /data-act="apply">/);
  // nothing changes: no bar at all, even if the preview lists removals
  assert.equal(filter.renderPreview({ ...page, draft: page.current }, t), "");
  assert.match(filter.renderPreview({ ...page, preview: null }, t), /Lädt/);
});

const groupData = {
  ...data,
  labels: [{ id: "kids", name: "Kinder <i>" }],
  clients: [
    { ...data.clients[0], labels: ["kids"] },
    { ...data.clients[1], labels: [] },
  ],
};
const groupState = { ...state, data: groupData, filter: "label:kids" };

test("a group shows in the menu with its count, and as a chip and a bar when it is the filter", () => {
  const menu = network.renderFilterMenu({ ...groupState, menu: true }, t, NOW);
  assert.match(menu, /aria-checked="true" data-filter="label:kids"/);
  assert.match(menu, /Kinder &lt;i&gt;<\/span><b>1<\/b>/);
  const chips = network.renderChips(groupState, t, NOW);
  assert.match(chips, /aria-label="Filter Kinder &lt;i&gt; entfernen">/);
  assert.match(chips, /Kinder &lt;i&gt;<b>1<\/b>/);
  const bar = network.renderGroupBar(groupState, t, hass);
  assert.match(bar, /Kinder &lt;i&gt;/);
  assert.match(bar, /1 Gerät</);
  assert.equal(network.renderGroupBar({ ...groupState, filter: "all" }, t, hass), "");
});

test("the group button blocks when every device may go online, else allows", () => {
  const allowed = { states: { "switch.tv_i": { state: "on" } } };
  assert.match(network.renderGroupBar(groupState, t, allowed), /class="btn d" data-act="group-bulk">Alle sperren/);
  assert.match(network.renderGroupBar(groupState, t, hass), /class="btn p" data-act="group-bulk">Alle freigeben/);
  const plan = network.groupPlan(groupData, "kids", hass);
  assert.equal(plan.block, false);
  assert.deepEqual(plan.entities, ["switch.tv_i"]);
  assert.deepEqual(plan.names, ["tv <b>"]);
  assert.deepEqual(network.groupPlan(groupData, "kids", { states: {} }).entities, []);
});

test("the device page offers the groups and the links to the history", () => {
  const html = device.renderDevice(groupData.clients[0], { t, now: NOW, data: groupData, hass, threshold: -75 });
  assert.match(html, /data-label="kids" aria-pressed="true"/);
  assert.match(html, /data-act="new-group"/);
  assert.match(html, /data-act="logbook"[^>]*>.*Logbuch in HA</);
  assert.match(html, /data-act="history"[^>]*>.*Verlauf in HA</);
  // the explanations of the groups and of the history are one note
  assert.equal((html.match(/<details class="explain"/g) ?? []).length, 1);
  assert.match(html, /<summary>Hinweis<\/summary><p class="hint">Eine Gruppe[^<]*<\/p><p class="hint">[^<]*Logbuch/);
  const bare = { ...groupData.clients[0], actions: {} };
  const without = device.renderDevice(bare, { t, now: NOW, data: groupData, hass, threshold: -75 });
  assert.match(without, /Gruppen brauchen die Entität/);
  assert.doesNotMatch(without, /data-label=/);
  const noTracker = { ...groupData.clients[0], entity_id: null };
  assert.doesNotMatch(device.renderDevice(noTracker, { t, now: NOW, data: groupData, hass, threshold: -75 }), /data-act="logbook"/);
});

test("the actions of the device stand next to its name, the rare ones behind the menu", () => {
  const html = device.renderDevice(groupData.clients[0], { t, now: NOW, data: groupData, hass, threshold: -75 });
  const head = html.slice(html.indexOf('<div class="dtitlerow">'), html.indexOf('<div class="chips-row">'));
  for (const act of ["rename", "show-map", "cap-device", "ha", "logbook", "history", "remove"]) assert.match(head, new RegExp(`data-act="${act}"`));
  assert.match(head, /<h1 id="dtitle" tabindex="-1">[^<]*<\/h1><div class="dacts">/);
  assert.match(head, /<details class="moremenu" data-note="dev-more"><summary class="icon-btn" title="Weitere Aktionen" aria-label="Weitere Aktionen">/);
  // nothing of it is left in a card at the end of the page
  assert.equal(html.match(/data-act="rename"/g).length, 1);
  assert.doesNotMatch(html, /class="label">Gerät</);
});

test("the groups are a way to group the list", () => {
  const html = network.renderGroups({ ...groupState, filter: "all", group: "label" }, t, NOW);
  assert.match(html, /Kinder &lt;i&gt;/);
  assert.match(html, /Ohne Gruppe/);
});

const mapData = {
  can_write: true,
  nodes: [
    { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 80 } } },
    { mac: "bb", name: "Repeater", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -58 } },
    { mac: "cc", name: "Garden", role: "slave", radios: {}, uplink: null },
  ],
  labels: [],
  clients: [
    { id: "000000000011", mac: "11", name: "Zeta TV", online: true, ap_mac: "aa", link_type: "lan" },
    { id: "000000000012", mac: "12", name: "alpha phone", online: false, ap_mac: "aa", link_type: "wlan", band: "5ghz", last_online: day(2) },
    { id: "000000000013", mac: "13", name: "Beta phone", online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", signal_dbm: -78, rate_download: 10, rate_max_download: 400 },
    { id: "000000000014", mac: "14", name: "Plug", online: true, ap_mac: "bb", link_type: "wlan", band: "2_4ghz", signal_dbm: -60, wan_access: false },
    { id: "000000000015", mac: "15", name: "Mystery", online: false, ap_mac: null, link_type: null },
    { id: "000000000016", mac: "16", name: "Odd", online: true, ap_mac: "aa", link_type: "wlan", band: null },
  ],
};
const mapState = { data: mapData, filter: "all", query: "", sort: "name", group: "ap", closed: new Set(), threshold: -75, names: true, view: "map" };

test("an access point has a line for the cable and each band, online devices first", () => {
  const atBox = mapData.clients.filter((c) => c.ap_mac === "aa");
  const buses = shared.mapBuses(atBox);
  assert.deepEqual(buses.map((b) => [b.key, b.type]), [["lan", "lan"], ["5ghz", "wlan"], ["wlan", "wlan"]]);
  assert.deepEqual(buses[1].clients.map((c) => c.name), ["Beta phone", "alpha phone"]);
  assert.equal(shared.busOf({ link_type: "wlan", band: "6ghz" }), "6ghz");
  assert.equal(shared.busOf({ link_type: null }), "none");
});

test("the islands keep their access point and count what the filter hides", () => {
  const shown = mapData.clients.filter((c) => c.online);
  const islands = shared.mapIslands(mapData, shown);
  assert.deepEqual(islands.map((i) => [i.key, i.shown, i.hidden]), [["aa", 3, 1], ["bb", 1, 0], ["cc", 0, 0], ["none", 0, 1]]);
  // nobody without an access point at all: no island for them
  const placed = { ...mapData, clients: mapData.clients.filter((c) => c.ap_mac) };
  assert.deepEqual(shared.mapIslands(placed, placed.clients).map((i) => i.key), ["aa", "bb", "cc"]);
});

test("paging follows the order of the view and skips nothing, each device once", () => {
  const order = map.mapOrder(mapData, mapData.clients).map((c) => c.name);
  assert.deepEqual(order, ["Zeta TV", "Beta phone", "Odd", "Plug", "alpha phone", "Mystery"]);
  const list = network.listOrder({ ...mapState, group: "label", data: { ...mapData, labels: [{ id: "a", name: "A" }, { id: "b", name: "B" }], clients: mapData.clients.map((c, i) => ({ ...c, labels: i < 2 ? ["a", "b"] : [] })) } }, NOW);
  assert.equal(list.length, mapData.clients.length);
  const pager = shared.pagerFor(map.mapOrder(mapData, mapData.clients), "000000000012");
  assert.equal(pager.index, 4);
  assert.equal(pager.prev.name, "Plug");
  assert.equal(pager.next.name, "Mystery");
  assert.deepEqual(shared.pagerFor([], "x"), { index: -1, total: 0, prev: null, next: null });
});

test("the line to a repeater is drawn by its uplink, and neutral without one", () => {
  assert.equal(shared.uplinkStyle(mapData.nodes[1]), "wlan");
  assert.equal(shared.uplinkStyle({ uplink: { type: "lan" } }), "lan");
  assert.equal(shared.uplinkStyle(mapData.nodes[2]), "unknown");
  assert.equal(shared.uplinkStyle({}), "unknown");
});

test("a node says everything for a screen reader", () => {
  assert.equal(map.nodeLabel(mapData.clients[2], t, NOW, -75), "Beta phone, online, WLAN 5 GHz, -78 dBm, schwache Verbindung");
  assert.equal(map.nodeLabel(mapData.clients[1], t, NOW, -75), "alpha phone, offline, zuletzt online vor 2 Tagen, WLAN 5 GHz");
  assert.equal(map.nodeLabel(mapData.clients[3], t, NOW, -75), "Plug, online, WLAN 2,4 GHz, -60 dBm, Internet gesperrt");
});

test("the layers draw box and repeaters with real buttons, icons, uplink and radio load", () => {
  // the TV is online and filtered out
  const shown = mapData.clients.filter((c) => c.online && c.name !== "Zeta TV");
  const html = map.renderMap({ ...mapState, hl: "000000000013" }, t, NOW, shown);
  assert.match(html, /data-node="aa" data-up=""/);
  assert.match(html, /data-node="bb" data-up="wlan"/);
  assert.match(html, /data-node="cc" data-up="unknown"/);
  assert.match(html, /Über <b>WLAN 5 GHz<\/b>, -58 dBm/);
  assert.match(html, /class="nd weak hl" data-dev="000000000013"/);
  assert.match(html, /class="nd blk" data-dev="000000000014"/);
  assert.match(html, /1 durch den Filter ausgeblendet/);
  assert.match(html, /Kanal 36/);
  assert.match(html, /80 %/);
  assert.match(html, /class="plate busy"/);
  assert.match(html, /Legende/);
  assert.doesNotMatch(html, /data-act="names"/);
  assert.match(html, /data-view="list"[^>]*>Als Liste lesen/);

  const all = map.renderMap(mapState, t, NOW, mapData.clients);
  assert.match(all, /<button class="nd lan" data-dev="000000000011" data-key="000000000011" aria-label="Zeta TV, online, LAN"/);
  assert.doesNotMatch(all, /ausgeblendet/);
  // the offline ones are not at an access point any more
  assert.doesNotMatch(all, /data-dev="000000000012"/);
});

test("offline devices wait in a drawer that the filter offline opens", () => {
  const closed = map.renderMap(mapState, t, NOW, mapData.clients);
  assert.match(closed, /data-act="map-offline"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(closed, /class="nd[^"]*\boff\b/);
  const open = map.renderMap({ ...mapState, filter: "offline" }, t, NOW, mapData.clients.filter((c) => !c.online));
  assert.match(open, /data-act="map-offline"[^>]*aria-expanded="true"/);
  // the reader's own choice beats the filter
  const shut = map.renderMap({ ...mapState, filter: "offline", mapOffline: false }, t, NOW, mapData.clients.filter((c) => !c.online));
  assert.match(shut, /data-act="map-offline"[^>]*aria-expanded="false"/);
});

test("the drawer sorts by when a device was last there, and counts the hits of a search", () => {
  const off = (id, name, last_online) => ({ id, mac: id, name, online: false, ap_mac: null, link_type: null, last_online });
  const clients = [off("a", "now", day(0)), off("b", "week", day(2)), off("c", "old", day(30)), off("d", "never", null)];
  const open = map.renderMap({ ...mapState, data: { ...mapData, clients }, mapOffline: true }, t, NOW, clients);
  assert.match(open, /4 Geräte offline/);
  assert.match(open, /1 war heute da, 1 diese Woche, 2 schon länger nicht/);
  assert.match(open, /<h3[^>]*>Heute <span>1<\/span>[\s\S]*data-dev="a"[\s\S]*<h3[^>]*>Diese Woche <span>1<\/span>[\s\S]*data-dev="b"[\s\S]*<h3[^>]*>Länger her <span>2<\/span>[\s\S]*data-dev="c"[\s\S]*data-dev="d"/);
  const found = map.renderMap({ ...mapState, data: { ...mapData, clients }, query: "week" }, t, NOW, [clients[1]]);
  assert.match(found, /aria-expanded="true"[\s\S]*1 Treffer/);
  const none = map.renderMap({ ...mapState, data: { ...mapData, clients }, query: "zzz" }, t, NOW, []);
  assert.match(none, /data-act="map-offline"[^>]*aria-expanded="false" disabled[\s\S]*kein Treffer/);
  const online = { ...mapData, clients: [mapData.clients[0]] };
  assert.doesNotMatch(map.renderMap({ ...mapState, data: online }, t, NOW, online.clients), /map-offline/);
});

test("a closed line stays closed and keeps its count", () => {
  const html = map.renderMap({ ...mapState, mapClosed: new Set(["aa:lan"]) }, t, NOW, mapData.clients);
  assert.match(html, /data-mapbus="aa:lan"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(html, /data-dev="000000000011"/);
  assert.match(html, /data-mapbus="aa:lan"[\s\S]*?eingeklappt[\s\S]*?<span class="n">1<\/span>/);
  const weak = map.renderMap({ ...mapState, mapClosed: new Set(["aa:5ghz"]) }, t, NOW, mapData.clients);
  assert.match(weak, /eingeklappt, 1 auffällig/);
  // a search shows what it found, also in a closed line, and there is nothing to fold then
  const found = map.renderMap({ ...mapState, query: "zeta", mapClosed: new Set(["aa:lan"]) }, t, NOW, [mapData.clients[0]]);
  assert.match(found, /data-dev="000000000011"/);
  assert.doesNotMatch(found, /data-mapbus/);
});

test("a long line shows four on the phone, the conspicuous ones first, until asked for all", () => {
  const clients = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, mac: `p${i}`, name: `dev ${i}`, online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", signal_dbm: i === 6 ? -85 : -50 }));
  const draw = (extra, list = clients) => map.renderMap({ ...mapState, data: { ...mapData, clients: list }, ...extra }, t, NOW, list);
  const surplus = (html) => [...html.matchAll(/class="nd[^"]*\bsurplus\b[^"]*" data-dev="(\w+)"/g)].map((m) => m[1]);
  const html = draw({});
  assert.deepEqual(surplus(html), ["p3", "p4", "p5"]);
  assert.match(html, /data-mapmore="aa:5ghz"[^>]*>3 weitere anzeigen</);
  assert.deepEqual(surplus(draw({ hl: "p5" })), ["p2", "p3", "p4"]);
  for (const other of [draw({ mapMore: new Set(["aa:5ghz"]) }), draw({ query: "dev" }), draw({}, clients.slice(0, 6))]) {
    assert.deepEqual(surplus(other), []);
    assert.doesNotMatch(other, /data-mapmore/);
  }
});

test("the device pointed at is never cut, however many are conspicuous", () => {
  const clients = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, mac: `p${i}`, name: `dev ${i}`, online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", signal_dbm: i < 6 ? -85 : -50 }));
  const html = map.renderMap({ ...mapState, data: { ...mapData, clients }, hl: "p7" }, t, NOW, clients);
  assert.match(html, /class="nd hl" data-dev="p7"/);
});

test("the band ends at the last tile although the hidden button follows it", () => {
  assert.match(MAP_CSS, /\.mapcard \.grp > :has\(\+ \.showmore\)::after \{ display: none; \}/);
  assert.match(MAP_CSS, /@container app not \(max-width: 600px\) \{\s*\.mapcard \.grp > \.nd:has\(\+ \.showmore\)::before \{ height: 50%; \}/);
});

test("the head switches between cards and compact", () => {
  const cards = map.renderMap(mapState, t, NOW, mapData.clients);
  assert.match(cards, /data-act="map-dense" data-dense="0"[^>]*aria-pressed="true"[^>]*>Karten</);
  assert.match(cards, /class="canvas" id="mapcanvas"/);
  const compact = map.renderMap({ ...mapState, mapDense: true }, t, NOW, mapData.clients);
  assert.match(compact, /data-act="map-dense" data-dense="1"[^>]*aria-pressed="true"[^>]*>Kompakt</);
  assert.match(compact, /class="canvas dense" id="mapcanvas"/);
});

test("an offline or weak tile keeps both the block and the rest in words", () => {
  const line = (client) => {
    const one = { ...mapData.clients[0], ...client };
    const html = map.renderMap({ ...mapState, mapOffline: true, data: { ...mapData, clients: [one] } }, t, NOW, [one]);
    return html.match(/<span class="stx">([^<]*)<\/span>/)[1];
  };
  const off = { online: false, last_online: day(3), wan_access: false, release_pending: true };
  assert.equal(line(off), `${t.timed.pending}, vor 3 Tagen`);
  const timed = { wan_access: false, blocked_until: new Date(NOW + 3600000).toISOString() };
  assert.match(line({ ...timed, online: false, last_online: day(3) }), /^Gesperrt bis .+, vor 3 Tagen$/);
  const weak = { link_type: "wlan", band: "5ghz", signal_dbm: -80 };
  assert.match(line({ ...weak, ...timed }), /^Gesperrt bis .+, schwach$/);
  assert.equal(line({ ...weak, wan_access: false, release_pending: true }), `${t.timed.pending}, schwach`);
});

test("the map keeps what was folded and compact is remembered", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  try {
    assert.equal(panel.rememberedMapDense(), false);
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    let drawn = 0;
    const focused = [];
    p._state = { view: "map", tab: "net", filter: "all", query: "", mapOffline: null, mapDense: false, mapClosed: new Set(), mapMore: new Set() };
    p._hideTip = () => {};
    p._update = () => void drawn++;
    Object.defineProperty(p, "shadowRoot", { value: { querySelectorAll: () => [], querySelector: (sel) => ({ focus: () => focused.push(sel) }) } });
    Object.defineProperty(p, "_t", { value: t });
    globalThis.CSS ??= { escape: (v) => v };
    const press = (dataset) => p._onClick({ target: { dataset: {}, closest: (sel) => (sel.startsWith("button, a[data-act]") ? { dataset } : null) }, preventDefault() {} });
    press({ act: "map-offline" });
    assert.equal(p._state.mapOffline, true);
    press({ act: "map-offline" });
    assert.equal(p._state.mapOffline, false);
    press({ act: "map-dense", dense: "1" });
    assert.equal(p._state.mapDense, true);
    assert.equal(store.get("fritzbox_network_panel_map_dense"), "1");
    assert.equal(panel.rememberedMapDense(), true);
    press({ act: "map-dense", dense: "0" });
    assert.equal(panel.rememberedMapDense(), false);
    press({ mapbus: "aa:lan" });
    assert.deepEqual([...p._state.mapClosed], ["aa:lan"]);
    press({ mapbus: "aa:lan" });
    assert.deepEqual([...p._state.mapClosed], []);
    press({ mapmore: "aa:lan" });
    assert.deepEqual([...p._state.mapMore], ["aa:lan"]);
    // the button is gone with the click: the head of the line takes the focus
    assert.deepEqual(focused, [`[data-k="bus-aa:lan"]`]);
    assert.equal(drawn, 7);
  } finally {
    delete globalThis.localStorage;
  }
});

test("showing a device opens what hides it", () => {
  const state = { ...mapState, mapOffline: false, mapClosed: new Set(["aa:lan"]), mapMore: new Set() };
  map.revealInMap(state, mapData.clients[0]);
  assert.equal(state.mapClosed.has("aa:lan"), false);
  assert.equal(state.mapMore.has("aa:lan"), true);
  assert.equal(state.mapOffline, false);
  map.revealInMap(state, mapData.clients[1]); // offline
  assert.equal(state.mapOffline, true);
  // a device without a known access point is on the line of the unassigned ones
  const lost = { ...mapData.clients[0], id: "lost", ap_mac: "gone" };
  const other = { ...mapState, data: { ...mapData, clients: [lost] }, mapClosed: new Set(["none:lan"]), mapMore: new Set() };
  map.revealInMap(other, lost);
  assert.equal(other.mapClosed.size, 0);
  map.revealInMap(other, undefined);
});

test("in the network map shows an offline device although that changes the filter", () => {
  const run = (sel, extra) => {
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    p._state = { ...mapState, view: "list", sel, mapOffline: null, mapClosed: new Set(["aa:lan"]), mapMore: new Set(), ...extra };
    p._mapFind = `${p._state.filter}|${p._state.query}`;
    p._leaveDevice = () => {};
    const q = { value: "x" };
    Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => q } });
    p._showInMap();
    return p;
  };
  const off = run("000000000012", { filter: "online", query: "zeta" });
  assert.equal(off._state.filter, "all");
  assert.equal(off._state.mapOffline, true);
  // the next drawing must not take this for a new search, which would close the drawer again
  assert.equal(off._mapFind, "all|");
  assert.equal(off._reveal, "000000000012");
  assert.equal(run("000000000011")._state.mapClosed.size, 0);
});

test("the short info names the way of a device", () => {
  const lines = map.tipText(mapData.clients[2], mapData.nodes[0], t, NOW, -75);
  assert.equal(lines[0], "Beta phone");
  assert.match(lines.join(" "), /WLAN 5 GHz.*-78 dBm/);
  assert.match(lines.join(" "), /Verbunden mit: Box/);
  const off = map.tipText({ ...mapData.clients[1], ip: "192.0.2.5", wan_access: false }, mapData.nodes[0], t, NOW, -75);
  assert.deepEqual(off, ["alpha phone", "Zuletzt online: vor 2 Tagen", "IP-Adresse: 192.0.2.5", "Internet gesperrt"]);
  assert.deepEqual(map.tipText({ ...mapData.clients[0], speed: 1000, guest: true }, null, t, NOW, -75), ["Zeta TV", "Verbunden mit: nicht zugeordnet", "LAN: 1 Gbit/s", "Gast"]);
});

test("the short info of a box or repeater names channel, load and address, also of a radio without devices", () => {
  const box = { ...mapData.nodes[0], ip: "192.0.2.1", radios: { "5ghz": { channel: 36, utilization: 80 }, "2_4ghz": { channel: 6, utilization: 12 } } };
  assert.deepEqual(map.tipText(null, box, t, NOW, -75), ["Box", "WLAN 2,4 GHz: Kanal 6, 12 % Auslastung", "WLAN 5 GHz: Kanal 36, 80 % Auslastung", "IP-Adresse: 192.0.2.1"]);
  assert.deepEqual(map.tipText(null, mapData.nodes[1], t, NOW, -75), ["Repeater", "Anbindung: WLAN 5 GHz, -58 dBm"]);
  assert.deepEqual(map.tipText(null, mapData.nodes[2], t, NOW, -75), ["Garden", t.map.upUnknown]);
  // no click target, but reached with Tab and read out
  const html = map.renderMap({ ...mapState, data: { ...mapData, nodes: [box] } }, t, NOW, mapData.clients);
  assert.match(html, /<div class="hh" tabindex="0" role="group" data-k="hub-aa" aria-label="Box, WLAN 2,4 GHz: Kanal 6, 12 % Auslastung, [^"]*192\.0\.2\.1">/);
  assert.doesNotMatch(html, /class="nd[^>]* title=/);
  const evil = map.tipHtml({ ...mapData.clients[0], name: "<img>", ip: "<img>" }, { name: "<img>" }, t, NOW, -75);
  assert.doesNotMatch(evil, /<img/);
});

test("the arrow keys go to the next device in that direction", () => {
  const at = (left, top) => ({ left, top, width: 200, height: 58, right: left + 200, bottom: top + 58 });
  //  0 1
  //  2 3   and far to the right in another card, a little lower: 4
  const rects = [at(0, 0), at(220, 0), at(0, 68), at(220, 68), at(600, 90)];
  const to = (from, key) => mapMethods.nextTile(rects, from, key);
  assert.equal(to(0, "ArrowRight"), 1);
  assert.equal(to(0, "ArrowDown"), 2);
  assert.equal(to(3, "ArrowUp"), 1);
  assert.equal(to(3, "ArrowLeft"), 2);
  assert.equal(to(3, "ArrowRight"), 4);
  assert.equal(to(0, "ArrowLeft"), -1);
  assert.equal(to(0, "ArrowUp"), -1);
  assert.equal(to(0, "Enter"), -1);
});

/** A panel on the map with the tiles given, enough of the DOM for the hover info. */
const mapPanel = (ids) => {
  const tip = { hidden: true, innerHTML: "", style: { setProperty() {} }, getBoundingClientRect: () => ({ width: 272, height: 90 }) };
  const make = (id, i) => ({
    dataset: { dev: id }, focused: 0, visible: false, attrs: {},
    classList: { contains: (c) => c === "nd" },
    closest(sel) { return sel.includes("[data-dev]") ? this : null; },
    matches() { return this.visible; },
    getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: i * 220, top: 100, right: i * 220 + 200, bottom: 158, width: 200, height: 58 }),
    focus() { this.focused++; },
  });
  let tiles = ids.map(make);
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { ...mapState, tab: "net", sel: null };
  p._hass = { language: "de" };
  Object.defineProperty(p, "_t", { value: t });
  Object.defineProperty(p, "shadowRoot", { value: {
    contains: () => true,
    querySelector: (sel) => (sel === "#maptip" ? tip : (tiles.find((x) => sel.includes(`[data-dev="${x.dataset.dev}"]`)) ?? null)),
    querySelectorAll: (sel) => (sel.includes(".nd") ? tiles : []),
  } });
  globalThis.CSS ??= { escape: (v) => v };
  return { p, tip, tiles: () => tiles, redraw: (list) => (tiles = list.map(make)) };
};

test("hovering a device shows its short info, Escape takes it away until another device is reached", () => {
  const { p, tip, tiles } = mapPanel(["000000000011", "000000000013"]);
  const over = (target, x, extra) => p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: x, clientY: 1, target, ...extra });
  const nothing = { closest: () => null };
  over(tiles()[0], 1, { pointerType: "touch" });
  assert.equal(tip.hidden, true);
  over(tiles()[0], 1);
  assert.equal(tip.hidden, false);
  assert.match(tip.innerHTML, /Zeta TV/);
  assert.equal(p._onMapKey({ key: "Escape", target: nothing }), true);
  assert.equal(tip.hidden, true);
  assert.equal(p._onMapKey({ key: "Escape", target: nothing }), false);
  over(tiles()[0], 2);
  p._syncMapHover();
  assert.equal(tip.hidden, true);
  over(tiles()[1], 3);
  assert.match(tip.innerHTML, /Beta phone/);
  assert.equal(tip.hidden, false);
  over(nothing, 4);
  assert.equal(tip.hidden, true);
});

test("a new reading leaves the short info open with the new values, or takes it with its device", () => {
  const { p, tip, tiles, redraw } = mapPanel(["000000000013"]);
  p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: 1, clientY: 1, target: tiles()[0] });
  p._state.data = { ...mapData, clients: mapData.clients.map((c) => ({ ...c, signal_dbm: -66 })) };
  redraw(["000000000011", "000000000013"]);
  p._syncMapHover();
  assert.equal(tip.hidden, false);
  assert.match(tip.innerHTML, /-66 dBm/);
  redraw(["000000000011"]);
  p._syncMapHover();
  assert.equal(tip.hidden, true);
});

const everyone = new Set(mapData.clients.map((c) => c.id));
const drawOrbit = (extra = {}, matching = everyone, data = mapData) =>
  orbitView.renderOrbit(model.mapModel(data, data.clients), matching, { ...mapState, data, orbit: { width: 1000, view: null }, ...extra }, t, NOW);

test("the orbit keeps zoom and place through a new drawing", () => {
  const html = drawOrbit({ orbit: { width: 1000, view: { k: 1.5, x: 10, y: 20 } } });
  assert.match(html, /id="world" transform="translate\(10 20\) scale\(1\.5\)"/);
  assert.match(html, /<svg id="orbit" class="zoomed"/);
});

test("the orbit dims what the filter leaves out", () => {
  const html = drawOrbit({}, new Set(["000000000011"]));
  assert.match(html, /class="nd[^"]*\bdim\b[^"]*" data-dev="000000000013"/);
  assert.doesNotMatch(html, /class="nd[^"]*\bdim\b[^"]*" data-dev="000000000011"/);
  assert.doesNotMatch(drawOrbit(), /\bdim\b/);
});

test("the orbit has every online device once, as a button, and no click target on box and repeaters", () => {
  const html = drawOrbit();
  const devices = [...html.matchAll(/<g class="nd[^"]*" data-dev="(\d+)" data-key="\1" role="button" tabindex="0" aria-label="[^"]+"/g)].map((m) => m[1]);
  assert.deepEqual(devices.sort(), ["000000000011", "000000000013", "000000000014", "000000000016"]);
  assert.match(html, /data-node="bb"[^>]*><g class="hb fade" tabindex="0" role="group" data-k="hub-bb" aria-label="Repeater, Anbindung: WLAN 5 GHz, -58 dBm, 1 Gerät">/);
  for (const key of ["in", "out", "fit"]) assert.match(html, new RegExp(`<button type="button" data-zoom="${key}"`));
  // the state in words under the name, short enough for the room it has
  assert.match(html, /class="ex"[^>]*>-78 dBm</);
  assert.match(html, /class="ex"[^>]*>gesperrt</);
  // three lines: to the internet, a dotted one to the repeater without a known link
  assert.deepEqual([...html.matchAll(/class="tk fade (\w+)" data-key="(\w+)"/g)].map((m) => m.slice(1).join()), ["lan,internet", "wlan,bb", "unknown,cc"]);
});

test("the orbit masks names and says what a screen reader needs", () => {
  const data = { ...mapData, nodes: [{ ...mapData.nodes[0], name: '<b>"x"' }], clients: [{ ...mapData.clients[0], name: '<img src="x">', id: '1"2' }] };
  const html = drawOrbit({}, everyone, data);
  assert.doesNotMatch(html, /<img|<b>|"1"2"/);
});

test("the devices without an access point are a circle without a line, and without a box there is none at all", () => {
  const lost = { ...mapData, clients: [...mapData.clients, { ...mapData.clients[0], id: "lost", ap_mac: "gone" }] };
  const html = drawOrbit({}, everyone, lost);
  assert.match(html, /data-hub="none" role="group" aria-label="Nicht zugeordnet"/);
  assert.doesNotMatch(html, /data-tk="none"/);
  assert.match(html, /data-node="none"[^>]*><g class="hb fade"><g/);
  const none = drawOrbit({}, everyone, { ...mapData, nodes: [] });
  assert.doesNotMatch(none, /data-tk=/);
  assert.match(drawOrbit({}, everyone, { nodes: [], clients: [] }), /id="world"/);
});

test("the internet in the orbit leads to its page only where the box tells something", () => {
  assert.doesNotMatch(drawOrbit(), /data-act="internet"/);
  const up = drawOrbit({}, everyone, { ...mapData, internet: { connected: true, throughput: { down: 38200, up: 4100 }, samples: [[0, 1, 2], [60, 3, 1]] } });
  assert.match(up, /<g class="net fade" data-key="internet" data-act="internet" data-k="internet" role="button" tabindex="0" aria-label="Internet, verbunden, 38.2 Mbit\/s/);
  assert.match(up, /class="sl"/);
  const down = drawOrbit({}, everyone, { ...mapData, internet: { connected: false } });
  assert.match(down, /class="ra bad"[^>]*>getrennt</);
});

test("the map draws the orbit when it is chosen, with the drawer and its own legend", () => {
  const state = { ...mapState, mapKind: "orbit", orbit: { width: 1000, view: null } };
  const html = map.renderMap(state, t, NOW, [mapData.clients[0]]);
  assert.match(html, /class="canvas orbit" id="mapcanvas"><div class="stage" data-key="orbit"/);
  assert.match(html, /class="nd[^"]*\bdim\b[^"]*" data-dev="000000000013"/);
  assert.match(html, /data-act="map-offline"/);
  assert.match(html, /LAN, eckig/);
  assert.doesNotMatch(html, /data-act="map-dense"/);
});

test("the way to the internet goes over the repeater and the box", () => {
  const state = { ...mapState, orbit: { width: 1000, view: null } };
  orbitView.renderOrbit(model.mapModel(mapData, mapData.clients), everyone, state, t, NOW);
  const way = orbitView.orbitWay(state, "000000000014");
  assert.deepEqual([[...way.devices], [...way.hubs], [...way.trunks]], [["000000000014"], ["bb", "aa"], ["internet", "bb"]]);
  assert.equal(way.live.match(/class="flow"/g).length, 3);
  assert.match(way.live, /--c:var\(--bad\)/);
  const hub = orbitView.orbitWay(state, "aa");
  assert.deepEqual([...hub.devices].sort(), ["000000000011", "000000000013", "000000000016"]);
  assert.equal(orbitView.orbitWay(state, "gone"), null);
});

test("zooming keeps the point under the pointer and stays within its limits", () => {
  const layout = { bounds: [-500, -400, 500, 400], height: 800 };
  const fit = orbitView.fitView(layout, 1000);
  assert.deepEqual(fit, { k: 1, x: 500, y: 400 });
  const near = orbitView.zoomView(fit, 1.5, 700, 300, layout, 1000);
  const under = (v) => [(700 - v.x) / v.k, (300 - v.y) / v.k].map((n) => Math.round(n * 1e6) / 1e6);
  assert.deepEqual(under(near), under(fit));
  assert.equal(orbitView.zoomView(fit, 100, 0, 0, layout, 1000).k, 3);
  assert.equal(orbitView.zoomView(fit, 0.01, 0, 0, layout, 1000).k, 0.35);
  const away = orbitView.clampView({ k: 1, x: 9000, y: -9000 }, layout, 1000);
  assert.deepEqual([away.x, away.y], [1360, -260]);
});

test("the arrow keys go through the orbit by direction", () => {
  const places = new Map([["right", [100, 10]], ["far", [300, 0]], ["up", [10, -100]], ["down", [-20, 90]]]);
  assert.equal(orbitView.nextPlace([0, 0], places, "ArrowRight"), "right");
  assert.equal(orbitView.nextPlace([0, 0], places, "ArrowUp"), "up");
  assert.equal(orbitView.nextPlace([0, 0], places, "ArrowDown"), "down");
  assert.equal(orbitView.nextPlace([0, 0], places, "ArrowLeft"), null);
  assert.equal(orbitView.nextPlace([0, 0], places, "Enter"), null);
});

test("a scrollbar does not take the zoom away, another width does", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  const view = { k: 2, x: 0, y: 0 };
  const body = { clientWidth: 1002 };
  p._state = { orbit: { width: 0, view: null } };
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => body } });
  assert.equal(p._measureOrbit(), true);
  assert.equal(p._state.orbit.width, 1000);
  p._state.orbit.view = view;
  body.clientWidth = 987;
  assert.equal(p._measureOrbit(), false);
  body.clientWidth = 0;
  assert.equal(p._measureOrbit(), false);
  assert.equal(p._state.orbit.view, view);
  body.clientWidth = 702;
  assert.equal(p._measureOrbit(), true);
  assert.deepEqual([p._state.orbit.width, p._state.orbit.view], [700, null]);
});

test("two quick steps of the zoom glide from what is on show to both together", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { ...mapState, tab: "net", sel: null, mapKind: "orbit", orbit: { width: 1000, view: null, layout: { bounds: [-500, -400, 500, 400], height: 800, pos: [], net: { x: 0, y: 0 } } } };
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => null } });
  const drawn = [];
  p._drawOrbitView = function (view, gliding) { drawn.push(view.k); this._orbitDrawn = gliding ? view : null; };
  const frames = new Map();
  let id = 0;
  globalThis.requestAnimationFrame = (f) => (frames.set(++id, f), id);
  globalThis.cancelAnimationFrame = (n) => frames.delete(n);
  try {
    p._zoomMap(1.35, undefined, undefined, 220);
    p._zoomMap(1.35, undefined, undefined, 220);
    for (const now of [0, 110, 220]) {
      const [[key, frame]] = frames;
      frames.delete(key);
      frame(now);
    }
    assert.equal(drawn[0], 1);
    assert.ok(drawn[1] > 1 && drawn[1] < drawn[2]);
    assert.ok(Math.abs(drawn[2] - 1.35 ** 2) < 1e-9);
    assert.equal(frames.size, 0);
  } finally {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});

/** A panel with an orbit of 1000 x 800 whose listeners the test calls itself. */
const orbitPanel = (view = null) => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { ...mapState, tab: "net", sel: null, mapKind: "orbit", orbit: { width: 1000, view, layout: { bounds: [-500, -400, 500, 400], height: 800, pos: [], net: { x: 0, y: 0 } } } };
  const classes = new Set();
  const on = {};
  const held = new Set();
  const world = { setAttribute: (_, v) => (world.transform = v) };
  const svg = {
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, yes) => (yes ? classes.add(c) : classes.delete(c)) },
    setAttribute: (name) => classes.add(name),
    removeAttribute: (name) => classes.delete(name),
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (type, f) => (on[type] = f),
    querySelector: () => world,
    hasPointerCapture: (id) => held.has(id),
    setPointerCapture: (id) => held.add(id),
  };
  const root = { querySelector: (sel) => (sel === "#orbit" ? svg : null), querySelectorAll: () => [] };
  Object.defineProperty(p, "shadowRoot", { value: root });
  globalThis.cancelAnimationFrame ??= () => {};
  p._bindOrbit(root);
  const fire = (type, x, y, more = {}) => on[type]({ type, pointerId: 1, pointerType: "touch", button: 0, buttons: 1, target: svg, clientX: x, clientY: y, ...more });
  /** Whether a click is kept from the panel. */
  const swallowed = () => {
    let stopped = false;
    on.click({ stopPropagation: () => (stopped = true) });
    return stopped;
  };
  return { p, fire, classes, world, swallowed, view: () => p._state.orbit.view };
};

test("a mouse moves the orbit from more than 4 px on, and the click at its end opens nothing", () => {
  const { fire, view, swallowed } = orbitPanel();
  const mouse = { pointerType: "mouse" };
  fire("pointerdown", 100, 100, mouse);
  fire("pointermove", 103, 102, mouse);
  assert.equal(view(), null);
  fire("pointerup", 103, 102, mouse);
  assert.equal(swallowed(), false);
  fire("pointerdown", 100, 100, mouse);
  fire("pointermove", 100, 110, mouse);
  assert.deepEqual(view(), { k: 1, x: 500, y: 410 });
  fire("pointerup", 100, 110, mouse);
  assert.equal(swallowed(), true);
  assert.equal(swallowed(), false);
});

test("a move that ends without a click does not swallow a later one", async () => {
  const { fire, swallowed } = orbitPanel();
  fire("pointerdown", 100, 100);
  fire("pointermove", 140, 100);
  fire("pointerup", 140, 100);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(swallowed(), false);
});

test("a finger that scrolls the page leaves the orbit alone", () => {
  const { fire, view, classes } = orbitPanel();
  fire("pointerdown", 100, 100);
  fire("pointermove", 103, 108);
  fire("pointermove", 106, 125);
  assert.equal(view(), null);
  // sideways at first, then the browser takes the finger for the page
  fire("pointermove", 160, 125);
  assert.ok(view());
  fire("pointercancel", 160, 125);
  assert.equal(view(), null);
  assert.equal(classes.has("zoomed"), false);
  assert.equal(classes.has("data-drag"), false);
});

test("a swipe sideways moves the whole map but the page can still be scrolled from it", () => {
  const { fire, view, classes } = orbitPanel();
  fire("pointerdown", 100, 100);
  fire("pointermove", 108, 100);
  assert.equal(view(), null);
  fire("pointermove", 130, 102);
  fire("pointerup", 130, 102);
  assert.equal(view().x, 530);
  // "zoomed" is what takes the finger away from the page
  assert.equal(classes.has("zoomed"), false);
  assert.doesNotMatch(drawOrbit({ orbit: { width: 1000, view: { ...orbitView.fitView(orbitPanel().p._state.orbit.layout, 1000), k: 0.5 } } }), /class="[^"]*zoomed/);
});

test("a cancelled finger gives a zoomed map its place back, and there it moves in every direction", () => {
  const before = { k: 2, x: 500, y: 400 };
  const { fire, view, classes } = orbitPanel(before);
  fire("pointerdown", 100, 100);
  fire("pointermove", 101, 110);
  assert.equal(view().y, 410);
  assert.equal(classes.has("zoomed"), true);
  assert.equal(classes.has("data-drag"), true);
  fire("pointercancel", 101, 110);
  assert.deepEqual(view(), before);
});

test("a panel that is taken away leaves no timer of the orbit behind and no half zoom", () => {
  const { p, world } = orbitPanel();
  let frame = null;
  const had = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (f) => ((frame = f), 7);
  const cancel = globalThis.cancelAnimationFrame;
  const cancelled = [];
  globalThis.cancelAnimationFrame = (id) => cancelled.push(id);
  try {
    p._zoomMap(1.5, undefined, undefined, 220);
    frame(0);
    p._orbitTimer = setTimeout(() => assert.fail("still running"), 5);
    p._stopOrbit();
    assert.ok(cancelled.includes(7));
    assert.match(world.transform, /scale\(1\.5\)/);
    assert.equal(p._orbitDrawn, null);
    assert.match(panel.FritzboxNetworkPanel.prototype.disconnectedCallback.toString(), /_stopOrbit\(\)/);
  } finally {
    globalThis.requestAnimationFrame = had;
    globalThis.cancelAnimationFrame = cancel;
  }
});

test("a device that is gone with the last reading takes its short info with it", () => {
  const { p, tip, tiles } = mapPanel(["000000000013"]);
  p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: 1, clientY: 1, target: tiles()[0] });
  assert.equal(tip.hidden, false);
  p._state.data = { ...mapData, clients: [] };
  p._syncMapHover();
  assert.equal(tip.hidden, true);
});

test("a scroll takes the short info to what is under the pointer now", () => {
  const { p, tip, tiles } = mapPanel(["000000000011", "000000000013"]);
  const [a, b] = tiles();
  let under = a;
  p.shadowRoot.elementFromPoint = () => under;
  p._onMapHover({ type: "pointermove", clientX: 1, clientY: 1 });
  p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: 1, clientY: 1, target: a });
  // a new reading may scroll the page by what came in above: the device did not move
  p._onMapScroll();
  assert.match(tip.innerHTML, /Zeta TV/);
  under = b;
  p._onMapScroll();
  assert.match(tip.innerHTML, /Beta phone/);
  under = null;
  p._onMapScroll();
  assert.equal(tip.hidden, true);
});

test("the keyboard moves between the devices and its short info wins over a resting pointer", () => {
  const { p, tip, tiles } = mapPanel(["000000000011", "000000000013"]);
  const [a, b] = tiles();
  p._onMapHover({ type: "pointermove", clientX: 5, clientY: 5 });
  p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: 5, clientY: 5, target: a });
  let stopped = 0;
  const press = (key, extra) => p._onMapKey({ key, target: a, preventDefault: () => stopped++, ...extra });
  assert.equal(press("ArrowRight", { ctrlKey: true }), false);
  assert.equal(press("ArrowRight"), true);
  assert.equal(b.focused, 1);
  assert.equal(stopped, 1);
  assert.equal(press("ArrowLeft"), false);
  b.visible = true;
  p._onMapHover({ type: "focusin", target: b });
  assert.match(tip.innerHTML, /Beta phone/);
  // the page scrolled under the pointer: that is no move of the mouse
  p._onMapHover({ type: "pointerover", pointerType: "mouse", clientX: 5, clientY: 5, target: a });
  assert.match(tip.innerHTML, /Beta phone/);
  p._onMapHover({ type: "focusout", target: b });
  assert.equal(tip.hidden, true);
  // another page: nothing stays behind
  p._onMapHover({ type: "focusin", target: b });
  p._state.sel = "000000000011";
  p._syncMapHover();
  assert.equal(tip.hidden, true);
});

test("the map is brought up to date in place, a change between list and map is written anew", () => {
  const run = (view, showsMap) => {
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    p._state = { view };
    let written = 0;
    let parsed = 0;
    const el = {
      firstElementChild: { classList: { contains: (c) => c === "mapcard" && showsMap } },
      childNodes: [],
      ownerDocument: { createElement: () => (parsed++, { content: { childNodes: [] } }) },
      set innerHTML(_value) { written++; },
    };
    p._write("body", el, "<div></div>");
    return [written, parsed];
  };
  assert.deepEqual(run("map", true), [0, 1]);
  assert.deepEqual(run("list", false), [0, 1]);
  assert.deepEqual(run("map", false), [1, 0]);
  assert.deepEqual(run("list", true), [1, 0]);
});

test("a name cannot break the markup of the map", () => {
  const evil = { ...mapData.clients[0], name: '<img src=x onerror=1>"' };
  const nodes = [{ ...mapData.nodes[0], name: "<img>", model: "<img>", firmware: "<img>" }];
  const html = map.renderMap({ ...mapState, data: { ...mapData, nodes, clients: [evil] } }, t, NOW, [evil]);
  assert.doesNotMatch(html, /<img/);
});

test("a tile of the map says the speed, the signal, the guest and what is wrong", () => {
  const sub = (client) => {
    const one = { ...mapData.clients[0], ...client };
    const html = map.renderMap({ ...mapState, language: "de", data: { ...mapData, clients: [one] } }, t, NOW, [one]);
    return html.match(/<span class="stx">([^<]*)<\/span>/)[1];
  };
  const wlan = { link_type: "wlan", band: "5ghz", signal_dbm: -60 };
  assert.equal(sub({ speed: 1000 }), "1 Gbit/s");
  assert.equal(sub({ speed: 2500 }), "2,5 Gbit/s");
  assert.equal(sub({ speed: 100 }), "100 Mbit/s");
  assert.equal(sub({}), "LAN");
  assert.equal(sub(wlan), "-60 dBm");
  assert.equal(sub({ ...wlan, guest: true }), "-60 dBm, Gast");
  assert.equal(sub({ ...wlan, signal_dbm: -80 }), "Schwach, -80 dBm");
  assert.equal(sub({ ...wlan, wan_access: false }), "Internet gesperrt");
  assert.equal(sub({ ...wlan, signal_dbm: -80, wan_access: false }), "Gesperrt, schwach");
  assert.equal(sub({ wan_access: false, release_pending: true }), t.timed.pending);
  assert.equal(sub({ link_type: null }), "Online");
});

test("without a mesh the map has only the group of the unassigned devices", () => {
  const one = mapData.clients[0];
  const html = map.renderMap({ ...mapState, data: { ...mapData, nodes: [], clients: [one] } }, t, NOW, [one]);
  assert.equal((html.match(/data-node=/g) ?? []).length, 1);
  assert.match(html, /data-node="none" data-up=""/);
  assert.match(html, /Nicht zugeordnet/);
});

test("the internet of the map has its state, the rates and the course, or only its name", () => {
  const internet = { connected: true, uptime: 90000, throughput: { down: 38200, up: 4100 }, samples: [[0, 1, 2], [60, 3, 1]] };
  const draw = (value) => map.renderMap({ ...mapState, language: "en", data: { ...mapData, internet: value } }, t, NOW, []);
  const html = draw(internet);
  assert.match(html, /<button class="inet" data-act="internet"/);
  assert.match(html, /38\.2 Mbit\/s/);
  assert.match(html, /Online seit 1\s/);
  assert.match(html, /class="graph"/);
  assert.match(draw({ ...internet, connected: false, throughput: null, samples: [] }), /class="inet down"[\s\S]*getrennt/);
  assert.doesNotMatch(draw({ ...internet, samples: [] }), /class="graph"/);
  assert.match(draw(null), /<div class="inet">/);
});

const internetPage = await import(`${base}panel-internet.js`);
const sharedHelpers = await import(`${base}shared.js`);

test("rates read as kbit/s, Mbit/s with one place and, from 100, without", () => {
  assert.equal(sharedHelpers.formatRate(56316, "en"), "56.3 Mbit/s");
  assert.equal(sharedHelpers.formatRate(56316, "de"), "56,3 Mbit/s");
  assert.equal(sharedHelpers.formatRate(250000, "en"), "250 Mbit/s");
  assert.equal(sharedHelpers.formatRate(640, "en"), "640 kbit/s");
  assert.equal(sharedHelpers.formatRate(null, "en"), "–");
});

test("a duration shows its two largest units", () => {
  const units = { d: "d", h: "h", m: "min" };
  assert.equal(sharedHelpers.formatDuration(65439, units), "18 h 10 min");
  assert.equal(sharedHelpers.formatDuration(3 * 86400 + 4 * 3600 + 59, units), "3 d 4 h");
  assert.equal(sharedHelpers.formatDuration(90, units), "1 min");
  assert.equal(sharedHelpers.formatDuration(null, units), "–");
});

test("the chart needs two samples and puts the larger rate at the top", () => {
  assert.equal(sharedHelpers.sparkPaths([[0, 1, 1]], 100, 50), null);
  assert.equal(sharedHelpers.sparkPaths(null, 100, 50), null);
  const paths = sharedHelpers.sparkPaths([[0, 0, 0], [60, 100, 50]], 100, 50);
  assert.equal(paths.top, 100);
  assert.equal(paths.seconds, 60);
  // download ends at the top of the box (y = 1), upload at half of it
  assert.match(paths.down, /^M0\.0 49\.0 L100\.0 1\.0$/);
  assert.match(paths.up, /L100\.0 25\.0$/);
});

test("the load is the share of the line rate, at most 100", () => {
  assert.equal(sharedHelpers.usedPercent(28000, 56000), 50);
  assert.equal(sharedHelpers.usedPercent(90000, 56000), 100);
  assert.equal(sharedHelpers.usedPercent(null, 56000), null);
  assert.equal(sharedHelpers.usedPercent(100, 0), null);
});

test("the internet page is a route of its own", () => {
  assert.deepEqual(sharedHelpers.routeFromHash("#/internet"), { tab: "internet", device: null });
  assert.deepEqual(sharedHelpers.routeFromHash("#/volume"), { tab: "volume", device: null });
  assert.deepEqual(sharedHelpers.routeFromHash("#/ports"), { tab: "ports", device: null });
  // the diagnosis lives in the box now
  assert.deepEqual(sharedHelpers.routeFromHash("#/diagnose"), { tab: "check", device: null });
});

const internet = {
  connected: true,
  uptime: 65439,
  last_error: "ERROR_NONE",
  access_type: "DSL",
  rate_down: 56316,
  rate_up: 11260,
  external_ipv4: "203.0.113.7",
  external_ipv6: "2001:db8::1",
  ipv6_prefix: "2001:db8:1::",
  ipv6_prefix_length: 56,
  dns: ["198.51.100.1", "198.51.100.2", "2001:db8::53"],
  dsl: {
    modulation: "VDSL",
    profile: "17a",
    rate_down: 56316,
    rate_up: 11260,
    max_rate_down: 96347,
    max_rate_up: 34957,
    noise_margin_down: 17,
    noise_margin_up: 22,
    attenuation_down: 7,
    attenuation_up: 7,
    fec_errors: 96,
    crc_errors: 0,
  },
  throughput: { down: 38200, up: 4100 },
  samples: [[1000, 10, 5], [1030, 20000, 100]],
  events: [{ time: "2026-11-01T01:00:00Z", kind: "ip_changed", detail: "203.0.113.9" }],
  addresses: {
    ipv4: [
      { value: "203.0.113.9", since: "2026-11-01T01:00:00Z", until: null },
      { value: "203.0.113.7", since: "2026-10-01T01:00:00Z", until: "2026-11-01T01:00:00Z" },
    ],
  },
};

test("the internet page shows the connection, the load, the line and the events", () => {
  const t = texts.panelTexts("en");
  const html = internetPage.renderInternet(internet, { t, language: "en", now: Date.parse("2026-11-01T12:00:00Z") });
  assert.match(html, /203\.0\.113\.7/);
  assert.match(html, /2001:db8:1::\/56/);
  assert.match(html, /198\.51\.100\.1/);
  assert.match(html, /38\.2 Mbit\/s/);
  assert.match(html, /of 56\.3 Mbit\/s line rate/);
  assert.match(html, /18 h 10 min/);
  assert.match(html, /VDSL, profile 17a/);
  assert.match(html, /FEC errors since sync<\/span><b>96<\/b>/);
  assert.match(html, /CRC errors since sync<\/span><b>0<\/b>/);
  assert.match(html, /External IPv4 changed to 203\.0\.113\.9/);
  assert.match(html, /aria-valuenow="68"/);
  assert.match(html, /<svg class="spark"/);
  // every DNS server is listed, and the addresses that were in use before
  assert.match(html, /<code>198\.51\.100\.2<\/code>/);
  assert.match(html, /<code>2001:db8::53<\/code>/);
  assert.match(html, /Address history/);
  assert.match(html, /<code>203\.0\.113\.7<\/code>/);
  assert.match(html, /<span class="badge">current<\/span>/);
});

test("the address history is one row per dial-in, the kinds that changed together side by side", () => {
  const rows = internetPage.addressRows({
    ipv4: [
      { value: "2.2.2.2", since: "2026-11-04T01:00:05Z", until: null },
      { value: "1.1.1.1", since: "2026-11-03T01:00:02Z", until: "2026-11-04T01:00:05Z" },
    ],
    ipv6: [
      { value: "b::1", since: "2026-11-04T01:00:09Z", until: null },
      { value: "a::1", since: "2026-11-03T01:00:00Z", until: "2026-11-04T01:00:09Z" },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ipv4.value, "2.2.2.2");
  assert.equal(rows[0].ipv6.value, "b::1");
  assert.equal(rows[1].ipv4.value, "1.1.1.1");
  assert.equal(rows[1].ipv6.value, "a::1");
});

test("without a line, a rate or a history the page still draws and says what is missing", () => {
  const t = texts.panelTexts("de");
  const bare = { ...internet, dsl: null, throughput: null, samples: [], events: [], addresses: {}, connected: false };
  const html = internetPage.renderInternet(bare, { t, language: "de", now: Date.now() });
  assert.doesNotMatch(html, /Leitungsqualität/);
  assert.match(html, /Getrennt/);
  assert.match(html, /nach der nächsten/);
  assert.match(html, /Der Verlauf erscheint/);
  assert.match(html, /Noch nichts vermerkt/);
  assert.match(html, /Noch kein Wechsel/);
  assert.match(internetPage.renderInternet(null, { t, language: "de", now: 0 }), /meldet ihre Internetverbindung nicht/);
});

test("a hostile value from the box is escaped", () => {
  const t = texts.panelTexts("en");
  const html = internetPage.renderInternet({ ...internet, external_ipv4: "<img src=x>" }, { t, language: "en", now: 0 });
  assert.doesNotMatch(html, /<img src=x>/);
});

test("the node of the map reads out the state and the rates", () => {
  const t = texts.panelTexts("en");
  assert.equal(internetPage.nodeLabel(internet, t, "en"), "Internet, connected, 38.2 Mbit/s Download, 4.1 Mbit/s Upload");
  assert.equal(internetPage.nodeLabel({ ...internet, connected: false, throughput: null }, t, "en"), "Internet, disconnected");
  assert.equal(internetPage.nodeRates({ throughput: null }, "en"), null);
});

test("the internet page points out what stands out, the most serious first", () => {
  const now = Date.parse("2026-11-01T12:00:00Z");
  const calm = internetPage.internetHints(internet, now);
  assert.deepEqual(calm, []);
  const keys = (changes) => internetPage.internetHints({ ...internet, ...changes }, now).map((h) => [h.level, h.key]);
  assert.deepEqual(keys({ connected: false }), [["bad", "down"]]);
  const margin = (db) => ({ dsl: { ...internet.dsl, noise_margin_down: db } });
  assert.deepEqual(keys(margin(5)), [["bad", "noiseVeryLow"]]);
  assert.deepEqual(keys(margin(9)), [["warn", "noiseLow"]]);
  assert.deepEqual(keys(margin(10)), []);
  assert.deepEqual(keys({ ...margin(9), connected: false }), [["bad", "down"], ["warn", "noiseLow"]]);
});

test("several new connections in a day are one hint, an old one does not count", () => {
  const now = Date.parse("2026-11-01T12:00:00Z");
  const at = (hours) => new Date(now - hours * 3600000).toISOString();
  const events = (kinds) => kinds.map(([kind, hours]) => ({ kind, time: at(hours), detail: null }));
  const hints = (list) => internetPage.internetHints({ ...internet, events: events(list) }, now).map((h) => h.key);
  assert.deepEqual(hints([["reconnected", 1], ["reconnected", 5], ["reconnected", 9], ["reconnected", 12], ["reconnected", 15]]), ["reconnects"]);
  assert.deepEqual(hints([["reconnected", 1], ["reconnected", 5], ["reconnected", 9], ["reconnected", 12], ["reconnected", 30]]), []);
  // a loss and its new connection are one interruption
  assert.deepEqual(hints([["disconnected", 2], ["reconnected", 1], ["disconnected", 4], ["reconnected", 3]]), []);
  assert.deepEqual(internetPage.internetHints(null, now), []);
});

test("a line that is full for the last samples is noted", () => {
  const now = Date.now();
  const full = [[1, 51000, 100], [2, 52000, 100], [3, 53000, 100]];
  assert.deepEqual(internetPage.internetHints({ ...internet, samples: full }, now).map((h) => h.key), ["saturatedDown"]);
  assert.deepEqual(internetPage.internetHints({ ...internet, samples: full.slice(1) }, now), []);
});

test("the hints show on the page and in both languages", () => {
  const html = internetPage.renderInternet({ ...internet, connected: false }, { t: texts.panelTexts("de"), language: "de", now: Date.now() });
  assert.match(html, /Die Box hat keine Internetverbindung/);
});

test("the line quality shows the spectrum only when the box gave one", () => {
  const t = texts.panelTexts("en");
  const ctx = { t, language: "en", now: Date.now() };
  const withSpectrum = { ...internet, dsl: { ...internet.dsl, spectrum_down: [0, 50, 100, 0], spectrum_up: [20, 40] } };
  const html = internetPage.renderInternet(withSpectrum, ctx);
  assert.match(html, /Signal to noise over the frequency/);
  assert.equal((html.match(/<figure class="spec s[du]">/g) ?? []).length, 2);
  // a gap draws no bar: two of four bars of the download, both of the upload
  assert.equal((html.replace(/<button class="copybtn".*?<\/button>/g, "").match(/<rect /g) ?? []).length, 4);
  assert.doesNotMatch(internetPage.renderInternet(internet, ctx), /Signal to noise over the frequency/);
  assert.doesNotMatch(
    internetPage.renderInternet({ ...internet, dsl: { ...internet.dsl, spectrum_down: [0, 0], spectrum_up: [] } }, ctx),
    /Signal to noise over the frequency/
  );
});

test("the spectrum has axes, average and the dips named by frequency, and the tip reads a point", () => {
  const t = texts.panelTexts("en");
  const ctx = { t, language: "en", now: Date.now() };
  const down = Array(100).fill(300);
  down[10] = down[11] = 100;
  const line = { ...internet, dsl: { ...internet.dsl, profile: "17a", spectrum_down: down, spectrum_up: [] } };
  const html = internetPage.renderInternet(line, ctx);
  assert.match(html, /average 29\.6 dB/);
  assert.match(html, /<em>MHz<\/em>/);
  assert.equal((html.match(/class="dip"/g) ?? []).length, 2);
  assert.match(html, /Download: dips at 1\.[89]–2\.0 MHz/);
  assert.match(html, /class="savg"/);
  assert.equal(shared.plotText([1.93, 30, "DS1"], { fmt: "spec" }, "en"), "1.9 MHz · 30.0 dB · DS1");
  assert.equal(shared.plotText([5.0, null, ""], { fmt: "spec", unused: "not used" }, "en"), "5.0 MHz · not used");
  // an unknown profile has no frequency axis and no named dips
  const unknown = internetPage.renderInternet({ ...line, dsl: { ...line.dsl, profile: null } }, ctx);
  assert.doesNotMatch(unknown, /<em>MHz<\/em>|dips at/);
});

test("the access type is named in the language of the page, an unknown one as the box says it", () => {
  const de = texts.panelTexts("de");
  const en = texts.panelTexts("en");
  assert.equal(internetPage.accessLabel("DSL", de), "DSL");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Fiber", de), "Glasfaser");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Cable", en), "Cable");
  assert.equal(internetPage.accessLabel("Ethernet", en), "Ethernet");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Satellite", en), "X_AVM-DE_Satellite");
  assert.equal(internetPage.accessLabel(null, en), "");
  const html = internetPage.renderInternet({ ...internet, access_type: "X_AVM-DE_Fiber", dsl: null }, { t: de, language: "de", now: Date.now() });
  assert.match(html, /Glasfaser/);
  assert.doesNotMatch(html, /Leitungsqualität/);
});

test("the internet page offers to reconnect in the corner of the first card, and says why it cannot", () => {
  const t = texts.panelTexts("en");
  const page = (canWrite) => internetPage.renderInternet(internet, { t, language: "en", now: Date.now(), canWrite });
  const allowed = page(true);
  assert.match(allowed, /data-act="reconnect" data-k="reconnect">Reconnect/);
  assert.doesNotMatch(allowed, /data-act="reboot"/);
  assert.match(allowed, /hero-foot"><button class="btn" data-act="reconnect"/);
  const refused = page(false);
  assert.match(refused, /data-act="reconnect"[^>]*disabled/);
  assert.match(refused, /may not change settings/);
});

test("the events of the internet page show the clock time, the relative wording is the tooltip", () => {
  const t = texts.panelTexts("en");
  const now = new Date(2026, 10, 13, 18, 0).getTime();
  const at = (d, h, m) => new Date(2026, 10, d, h, m).toISOString();
  const events = [{ kind: "reconnected", time: at(13, 14, 32) }, { kind: "reconnected", time: at(12, 3, 5) }, { kind: "reconnected", time: at(9, 7, 8) }];
  const html = internetPage.renderInternet({ ...internet, events }, { t, language: "en", now, canWrite: true });
  assert.match(html, /title="today">Today, 02:32 PM|title="today">Today, 14:32/);
  assert.match(html, /Yesterday, (03:05 AM|03:05)/);
  assert.match(html, /Mon, Nov 9, (07:08 AM|07:08)|Mon, 9 Nov, 07:08/);
});

const hintsModule = await import(`${base}panel-hints.js`);

test("the network points out a busy radio and a weak repeater link", () => {
  const t = texts.panelTexts("en");
  const data = {
    nodes: [
      { name: "Box", role: "master", radios: { "5ghz": { utilization: 85 }, "2_4ghz": { utilization: 30 } }, uplink: null },
      { name: "Keller", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -80 } },
      { name: "Garten", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -60 } },
      { name: "Dach", role: "slave", radios: {}, uplink: { type: "lan", signal_dbm: null } },
    ],
  };
  const hints = hintsModule.networkHints(data, t);
  assert.deepEqual(hints.map((h) => [h.key, h.values.name]), [["radioBusy", "Box"], ["uplinkWeak", "Keller"]]);
  assert.equal(hints[0].values.percent, 85);
  assert.deepEqual(hintsModule.networkHints({ nodes: [] }, t), []);
  assert.deepEqual(hintsModule.networkHints(null, t), []);
  assert.equal(hintsModule.renderHints({ nodes: [] }, t), "");
  assert.match(hintsModule.renderHints(data, t), /5 GHz radio is 85 % busy/);
  // folded to the first hint and how many more; a hint about the radios leads to the Wi-Fi page
  const html = hintsModule.renderHints(data, t);
  assert.match(html, /^<details class="card sec hints hintsum" data-note="net-hints" aria-label="Notes on the network">/);
  assert.match(html, /<summary class="hintline warn">[\s\S]*<span class="one">Box: the 5 GHz radio[^<]*<\/span>[\s\S]*<span class="chip">\+1 more<\/span>/);
  assert.equal((html.match(/data-tab="wlan"/g) ?? []).length, 2);
});

test("a new firmware is a hint only when it differs from the installed one", () => {
  const t = texts.panelTexts("de");
  const data = (installed, latest) => ({ nodes: [], firmware: { installed, latest } });
  assert.match(hintsModule.renderHints(data("8.25", "8.30"), t), /neue Firmware: 8\.30/);
  assert.equal(hintsModule.renderHints(data("8.25", "8.25"), t), "");
  assert.equal(hintsModule.renderHints(data("8.25", null), t), "");
});

const portsPage = await import(`${base}panel-ports.js`);

const forwarding = (over) => ({ uid: null, description: "Web", protocol: "TCP", external_port: 443, external_port_end: null, internal_port: 443, internal_port_end: null, client: "192.0.2.10", family: "ipv4", enabled: true, lease: 0, source: "manual", device_id: "000000000001", device_name: "NAS", device_online: true, ...over });

test("the port forwarding page lists them by device, and says when there are none or they cannot be read", () => {
  const t = texts.panelTexts("en");
  const page = (ports) => internetPage.renderPortsPage(ports, { t });
  // the connection page itself no longer carries them
  assert.doesNotMatch(internetPage.renderInternet(internet, { t, language: "en", now: Date.now(), canWrite: true }), /pfcard/);
  const entries = [
    forwarding({ internal_port: 8443 }),
    forwarding({ description: null, protocol: "UDP", external_port: 5000, internal_port: 5000, client: "192.0.2.250", device_id: null, device_name: null, device_online: null, enabled: false, lease: 3600, source: "upnp" }),
  ];
  const html = page({ entries, manual_known: true });
  assert.match(html, /<button class="linklike" data-dev="000000000001">NAS<\/button>/);
  assert.match(html, /<span class="mono">443<\/span><span class="arrow" aria-hidden="true">→<\/span><span class="mono">8443<\/span>/);
  assert.match(html, /Without a name/);
  assert.match(html, /UPnP · ends after 1 h 0 min/);
  // a device the box does not list is shown by its address, without the online chip
  assert.match(html, /<b>192\.0\.2\.250<\/b>/);
  assert.match(html, /class="pfstate open"><i class="dot warn" aria-hidden="true"><\/i>open/);
  assert.match(page({ entries: [], manual_known: true }), /No ports are open to the internet/);
  assert.match(page("failed"), /did not tell its port forwardings[\s\S]*data-act="ports-retry"[^>]*>Try again/);
  assert.match(page(null), /class="card skel" aria-busy="true"><span class="sr">Loading/);
  // a hostile description is escaped
  assert.doesNotMatch(page({ entries: [{ ...entries[0], description: "<b>x</b>" }], manual_known: true }), /<b>x<\/b>/);
});

test("IPv4 and IPv6 of one forwarding are one row, open only where both are on", () => {
  const rows = portsPage.mergePortRules([
    forwarding({ description: "Tracker", protocol: "UDP", external_port: 5027, internal_port: 5027 }),
    forwarding({ description: "Tracker", protocol: "UDP", external_port: 5027, internal_port: 5027, client: "2001:db8::1", family: "ipv6" }),
    forwarding({ description: "Server", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015 }),
    forwarding({ description: "Server", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015, family: "ipv6", enabled: false }),
    forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false }),
    forwarding({ description: "Other", external_port: 80, internal_port: 80, device_id: "000000000002", device_name: "Pi" }),
  ]);
  assert.deepEqual(rows.map((r) => [r.description, r.families.map((f) => f.family).join("+"), r.state]), [
    ["Tracker", "ipv4+ipv6", "open"],
    ["Server", "ipv4+ipv6", "part"],
    ["VPN", "ipv4", "closed"],
    ["Other", "ipv4", "open"],
  ]);
  // two rules of one family that say the same stay two rows
  assert.equal(portsPage.mergePortRules([forwarding({}), forwarding({})]).length, 2);
});

test("the port forwardings are counted, grouped by device with the open ones first, and filtered", () => {
  const entries = [
    forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false }),
    forwarding({ description: "Web", source: "manual" }),
    forwarding({ description: "Game", external_port: 3074, internal_port: 3074, device_id: "000000000002", device_name: "Console", client: "192.0.2.60", source: "upnp", lease: 600 }),
    forwarding({ description: "Game", external_port: 3074, internal_port: 3074, device_id: "000000000002", device_name: "Console", client: "2001:db8::2", family: "ipv6", source: "upnp", lease: 600 }),
  ];
  const all = portsPage.portsModel(entries);
  assert.deepEqual([all.open, all.closed, all.devices], [2, 1, 2]);
  assert.deepEqual(all.counts, { all: 3, open: 2, closed: 1, ipv6: 1, upnp: 1 });
  assert.deepEqual(all.groups.map((g) => [g.name, g.rows.map((r) => r.description)]), [["NAS", ["Web", "VPN"]], ["Console", ["Game"]]]);
  // the address of a group is the IPv4 one, not that of IPv6
  assert.equal(all.groups[1].address, "192.0.2.60");
  assert.deepEqual(portsPage.portsModel(entries, "closed").groups.map((g) => g.name), ["NAS"]);
  assert.deepEqual(portsPage.portsModel(entries, "upnp").groups.map((g) => g.name), ["Console"]);
  assert.deepEqual(portsPage.portsModel(entries, "ipv6").groups.map((g) => g.name), ["Console"]);
});

test("the port forwardings card shows tiles and filters, and what the box did not tell", () => {
  const t = texts.panelTexts("de");
  const entries = [forwarding({ description: "Games", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015 }), forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false })];
  const html = portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "all" });
  assert.match(html, /class="pftile open"><small>offen aus dem Internet<\/small><b>1<\/b>/);
  assert.match(html, /<span class="mono">27015–27030<\/span><span class="arrow" aria-hidden="true">→<\/span><span class="mono">27000–27015<\/span>/);
  assert.match(html, /<span class="mono">1194<\/span><small>von außen und am Gerät/);
  assert.match(html, /data-act="ports-filter" data-f="open" data-k="pf-open" aria-pressed="false">Offen<em>1<\/em>/);
  assert.match(html, /data-f="all"[^>]*aria-pressed="true"/);
  assert.match(portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "ipv6" }), /Keine Freigabe passt zum Filter/);
  assert.doesNotMatch(html, /nicht genannt/);
  const gap = portsPage.renderPorts({ entries, manual_known: false }, { t, filter: "all" });
  assert.match(gap, /class="pfnote warn">Die Box hat die von Hand gesetzten Freigaben nicht genannt, nur die per UPnP/);
  assert.match(portsPage.renderPorts({ entries: [], manual_known: false }, { t }), /Kein Gerät hat per UPnP einen Port geöffnet\. Die Box hat die von Hand gesetzten nicht genannt/);
  assert.match(portsPage.renderPorts({ entries: [], manual_known: true }, { t }), /Es sind keine Ports zum Internet offen/);
  // an unknown filter counts as "all"
  assert.match(portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "nope" }), /data-f="all"[^>]*aria-pressed="true"/);
});

const table = await import(`${base}panel-table.js`);

test("a page of the list keeps inside the list and 0 rows per page shows all", () => {
  const list = Array.from({ length: 120 }, (_, i) => i);
  assert.deepEqual(
    (({ items, ...rest }) => ({ n: items.length, ...rest }))(shared.pageSlice(list, 0, 50)),
    { n: 50, page: 0, pages: 3, from: 1, to: 50, total: 120 }
  );
  assert.equal(shared.pageSlice(list, 9, 50).page, 2);
  assert.equal(shared.pageSlice(list, 2, 50).items.length, 20);
  assert.equal(shared.pageSlice(list, 3, 0).items.length, 120);
  assert.deepEqual(shared.pageSlice([], 0, 50), { items: [], page: 0, pages: 1, from: 0, to: 0, total: 0 });
});

test("sorting can be turned round, online devices stay first", () => {
  const list = [
    { name: "b", online: true }, { name: "a", online: true }, { name: "c", online: false },
  ];
  assert.deepEqual(shared.sortClients(list, "name").map((c) => c.name), ["a", "b", "c"]);
  assert.deepEqual(shared.sortClients(list, "name", true).map((c) => c.name), ["b", "a", "c"]);
});

test("a sparkline leaves gaps for missing values and needs two values", () => {
  assert.equal(shared.sparkLine([1], 96, 26), null);
  assert.equal(shared.sparkLine([null, null, 3], 96, 26), null);
  const { line } = shared.sparkLine([1, null, 3, 4], 90, 20);
  assert.equal(line.split("M").length - 1, 2);
  assert.match(line, /^M0\.0 /);
});

test("a sparkline stays inside its box when a value lies beyond a fixed scale", () => {
  const { line } = shared.sparkLine([-38, -95, -60], 300, 90, { min: -90, max: -50 });
  const ys = [...line.matchAll(/[ML][\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(ys, [2, 88, 23.5]);
});

test("the sparkline shows the signal of a Wi-Fi device, the rate of a cable and else the hours online", () => {
  const history = { w: { signal: [-60, -61], rate: [1, 2], online: [1, 1] }, x: { signal: [null, null], rate: [null, null], online: [0, 1] } };
  assert.equal(shared.historySeries({ mac: "w", online: true, link_type: "wlan" }, history).kind, "signal");
  assert.equal(shared.historySeries({ mac: "w", online: true, link_type: "lan" }, history).kind, "rate");
  assert.equal(shared.historySeries({ mac: "w", online: false, link_type: "wlan" }, history).kind, "online");
  assert.equal(shared.historySeries({ mac: "x", online: true, link_type: "lan" }, history).kind, "online");
  assert.equal(shared.historySeries({ mac: "none", online: true }, history), null);
});

test("the table sorts by the header, pages and escapes names", () => {
  const html = table.renderTable({ ...state, sort: "rate", sortDesc: true, page: 0, pageSize: 50, history: null }, t, NOW, data.clients);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /data-sort="name"/);
  assert.match(html, /tv &lt;b&gt;/);
  assert.match(html, /1–2 von 2|1–2 von 2/);
  assert.doesNotMatch(html, /tv <b>/);
});

test("a data volume is written in decimal units and the traffic of the last days is summed", () => {
  assert.equal(shared.formatBytes(812, "en"), "812 B");
  assert.equal(shared.formatBytes(3_400_000, "en"), "3.40 MB");
  assert.equal(shared.formatBytes(1_270_000_000, "en"), "1.27 GB");
  assert.equal(shared.formatBytes(null, "en"), "–");
  const days = { "2026-11-02": [100, 10], "2026-11-01": [50, 5], "2026-10-01": [7, 7] };
  const now = new Date(2026, 10, 2);
  assert.deepEqual(shared.trafficSum(days, 1, now), [100, 10]);
  assert.deepEqual(shared.trafficSum(days, 7, now), [150, 15]);
  assert.deepEqual(shared.trafficSum(days, 30, now), [150, 15]);
  assert.deepEqual(shared.trafficSum(days, 35, now), [157, 22]);
});

test("devices can be sorted by their data volume, the largest first", () => {
  const now = new Date(2026, 10, 2);
  const traffic = {
    a: { "2026-11-02": [10, 5] },
    b: { "2026-11-01": [500, 50], "2026-09-01": [9999, 9999] },
    c: {},
  };
  const volumes = shared.sumVolumes(traffic, 7, now);
  assert.deepEqual(volumes, { a: 15, b: 550 });
  const clients = ["a", "b", "c"].map((mac) => ({ mac, name: mac, online: true }));
  assert.deepEqual(shared.sortClients(clients, "traffic", false, volumes).map((c) => c.mac), ["b", "a", "c"]);
});

test("the days of the line are summed over all devices and the tooltip names time and values", () => {
  const now = new Date(2026, 10, 2);
  const rows = shared.dailyTotals({ a: { "2026-11-02": [10, 1], "2026-11-01": [5, 5] }, b: { "2026-11-02": [20, 2] } }, 3, now);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.down, r.up]), [[0, 0], [5, 5], [30, 3]]);
  assert.match(shared.plotText([1_800_000_000, 1500, 200], { fmt: "rate", range: "day" }, "en"), /↓ 1\.5 Mbit\/s · ↑ 200 kbit\/s$/);
  assert.match(shared.plotText([1_800_000_000, -67], { unit: "dBm" }, "en"), /-67 dBm$/);
});

test("the traffic summary tells how old the history is and compares only with enough of it", () => {
  const now = new Date(2026, 10, 5);
  const days = { "2026-11-01": [10, 10], "2026-11-02": [20, 20], "2026-11-03": [30, 30], "2026-11-04": [10, 10], "2026-11-05": [10, 10] };
  const week = shared.trafficSummary({ a: days }, 7, now);
  assert.equal(week.available, 5);
  assert.equal(week.down + week.up, 160);
  assert.equal(week.average, 32);
  assert.equal(week.peak.down, 30);
  assert.equal(week.change, null);
  const today = shared.trafficSummary({ a: days }, 1, now);
  assert.equal(today.change.base, 35);
  assert.ok(Math.abs(today.change.ratio - (20 / 35 - 1)) < 1e-9);
  const month = shared.trafficMonth({ a: days }, now);
  assert.deepEqual([month.down, month.up], [80, 80]);
  assert.equal(shared.trafficSummary({}, 7, now).available, 0);
});

test("the clean-up search narrows the list and the picker only offers what it shows", () => {
  const found = { ...cleanupState, cleanupQuery: "acme" };
  assert.deepEqual(cleanup.visibleStale(found).map((d) => d.mac), ["a"]);
  assert.match(cleanup.renderStale({ ...cleanupState, cleanupQuery: "zzz" }, t), /Kein Gerät passt zur Suche/);
});

test("the filter page explains each mode and counts the picked devices", () => {
  assert.match(filter.renderFilterControls(page, t), /Nur die Geräte, die du unten ankreuzt/);
  assert.match(filter.renderPickerHead(page, t), /1 ausgewählt/);
  assert.equal(filter.renderPickerHead({ ...page, draft: { ...page.draft, filter_mode: "all" } }, t), "");
  assert.deepEqual(filter.pickable({ ...page, search: "lost" }).map((d) => d.mac), ["y"]);
});

const addresses = await import(`${base}panel-addresses.js`);

const lan = {
  network: { mask: "255.255.255.0", gateway: "192.168.79.1", dhcp: true, pool_from: "192.168.79.100", pool_to: "192.168.79.200", reserved: ["192.168.79.250"] },
  nodes: [{ mac: "M0", name: "FRITZ!Box 7590", role: "master" }],
  clients: [
    { id: "d1", mac: "M1", ip: "192.168.79.10", name: "NAS", online: true },
    { id: "d2", mac: "M2", ip: "192.168.79.150", name: "Wallbox", online: true },
    { id: "d3", mac: "M3", ip: "192.168.79.120", name: "Phone", online: true },
    { id: "d4", mac: "M4", ip: "192.168.79.37", name: "Printer", online: false },
    { id: "d5", mac: "M5", ip: "192.168.79.1", name: "box", online: true },
  ],
  fixed: { M1: { fixed: true }, M2: { fixed: true }, M3: { fixed: false }, M4: { fixed: true }, M5: null },
  own: { notes: {}, names: {}, marks: [], muted: [], blocks: [], entries: [{ id: 1, name: "Neu", from: 45, to: 45, kind: "plan", note: "" }] },
};

test("masks and addresses are read as numbers", () => {
  assert.equal(addresses.ipToInt("192.168.79.1"), 0xc0a84f01);
  assert.equal(addresses.ipToInt("192.168.79.256"), null);
  assert.equal(addresses.intToIp(0xc0a84f01), "192.168.79.1");
  assert.equal(addresses.prefixOf("255.255.255.0"), 24);
  assert.equal(addresses.prefixOf("255.255.254.0"), 23);
  assert.equal(addresses.prefixOf("255.0.255.0"), null);
});

test("a repeater of the mesh holds its address although it is not a client", () => {
  const m = addresses.addressModel({ ...lan, nodes: [...lan.nodes, { mac: "R1", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77" }] });
  assert.equal(m.cells[77].state, "dyn");
  assert.equal(m.cells[77].device.name, "Repeater 6000");
  assert.equal(m.used, 6);
});

test("the repeaters are asked about by the MAC of their host entry, the box is not", () => {
  const nodes = [{ mac: "BOX", role: "master", ip: "192.168.79.1" }, { mac: "R1", ip_mac: "R1H", role: "repeater", ip: "192.168.79.77" }, { mac: "R2", role: "repeater", ip: null }];
  assert.deepEqual(addresses.fixedTodo([{ mac: "M1", ip: "192.168.79.10" }, { mac: "M2", ip: null }], nodes, { M3: null }), ["M1", "R1H"]);
  assert.deepEqual(addresses.fixedTodo([{ mac: "M1", ip: "192.168.79.10" }], nodes, { M1: null, R1H: null }), []);
});

test("a route can lead through a repeater, offline ones are marked", async () => {
  const { gatewayCandidates } = await import(`${base}panel-routes.js`);
  const list = gatewayCandidates([{ mac: "M1", ip: "192.168.79.10", name: "PC", online: true }], [{ mac: "B", role: "master", ip: "192.168.79.1", name: "box" }, { mac: "R1", role: "repeater", ip: "192.168.79.77", name: "Rep", online: false }, { mac: "R2", role: "repeater", ip: null, name: "No" }]);
  assert.deepEqual(list.map((c) => [c.ip, c.online]), [["192.168.79.10", true], ["192.168.79.77", false]]);
});

test("devices the filters leave out hold their address, each device once", () => {
  const others = [{ mac: "H1", ip: "192.168.79.201", name: "Hidden", online: true }, { mac: "M1", ip: "192.168.79.10", name: "Twin" }];
  const clients = addresses.addressClients(lan.clients, others);
  assert.equal(clients.filter((c) => c.mac === "M1").length, 1);
  assert.equal(addresses.addressModel({ ...lan, clients }).cells[201].device.name, "Hidden");
  assert.equal(addresses.addressClients(lan.clients, undefined), lan.clients);
});

test("a repeater that is off counts as offline", () => {
  const nodes = [...lan.nodes, { mac: "R1", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77", online: false }];
  assert.equal(addresses.addressModel({ ...lan, nodes }).cells[77].state, "off");
});

test("a repeater is looked up under the MAC of its host entry for the fixed address", () => {
  const nodes = [...lan.nodes, { mac: "R1", ip_mac: "R1H", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77" }];
  const m = addresses.addressModel({ ...lan, nodes, fixed: { ...lan.fixed, R1H: { fixed: true } } });
  assert.equal(m.cells[77].state, "fix");
});

test("the model sorts the addresses of the /24 by what they are", () => {
  const m = addresses.addressModel(lan);
  const state = (n) => m.cells[n].state;
  assert.equal(m.baseText, "192.168.79.");
  assert.deepEqual([state(0), state(255), state(1), state(10), state(120), state(150), state(37), state(45), state(250), state(60)], ["na", "na", "box", "fix", "dyn", "fix", "offfix", "plan", "res", "free"]);
  assert.equal(m.cells[1].device.name, "FRITZ!Box 7590");
  assert.equal(m.usable, 254);
  assert.equal(m.used, 5);
  assert.equal(m.fixed, 4);
  assert.equal(m.poolSize, 101);
  assert.equal(m.poolUsed, 2);
  assert.equal(m.free, 254 - 5 - 1);
  assert.deepEqual(m.zones.map((z) => [z.id, z.from, z.to]), [["low", 1, 99], ["pool", 100, 200], ["high", 201, 254]]);
  // the first free address of the range: free, in the range, and nothing free below it
  assert.equal(m.cells[m.firstFree].state, "free");
  assert.ok(m.firstFree >= 100 && m.firstFree <= 200);
  assert.ok(m.cells.slice(100, m.firstFree).every((c) => c.state !== "free"));
});

test("a network smaller than a /24 leaves the rest unusable, a missing gateway still finds the network", () => {
  const small = addresses.addressModel({ ...lan, network: { ...lan.network, mask: "255.255.255.192", pool_from: null, pool_to: null } });
  assert.equal(small.usable, 62);
  assert.equal(small.cells[64].state, "na");
  assert.equal(small.hasPool, false);
  assert.deepEqual(small.zones.map((z) => z.id), ["whole"]);
  assert.equal(addresses.addressModel({ ...lan, network: null }), null);
  assert.ok(addresses.addressModel({ ...lan, network: { ...lan.network, gateway: null } }));
});

// a /21 as in a box at .0.1 that hands out addresses in the last /24
const wide = {
  ...lan,
  network: { mask: "255.255.248.0", gateway: "192.168.0.1", dhcp: true, pool_from: "192.168.7.10", pool_to: "192.168.7.250", reserved: ["192.168.3.9"] },
  clients: [
    { id: "w1", mac: "M1", ip: "192.168.0.20", name: "NAS", online: true },
    { id: "w2", mac: "M2", ip: "192.168.3.255", name: "Edge", online: true },
    { id: "w3", mac: "M3", ip: "192.168.7.10", name: "Phone", online: true },
    { id: "w4", mac: "M4", ip: "192.168.7.50", name: "Wallbox", online: true },
    { id: "w5", mac: "M5", ip: "192.168.9.5", name: "Elsewhere", online: true },
  ],
  fixed: { M1: { fixed: true }, M2: { fixed: false }, M3: { fixed: false }, M4: { fixed: true } },
  own: { notes: {}, names: {}, marks: [], muted: [], blocks: [{ id: 1, name: "Home", from: 10, to: 19, color: "--b1" }], entries: [{ id: 2, name: "Held", from: 11, to: 12, kind: "hold", note: "", net: "192.168.7.0" }] },
};

test("a network larger than a /24 is shown a block at a time, the DHCP range counts for all of it", () => {
  const home = addresses.addressModel(wide);
  assert.equal(home.baseText, "192.168.0.");
  assert.equal(home.netText, "192.168.0.0");
  assert.deepEqual(home.blocks.map((b) => [b.net, b.devices, b.box, b.pool]).filter((b) => b[1] || b[2] || b[3]), [["192.168.0.0", 2, true, false], ["192.168.3.0", 1, false, false], ["192.168.7.0", 2, false, true]]);
  assert.equal(home.blocks.length, 8);
  assert.equal(home.hasPool, false);
  assert.equal(addresses.poolText(home), "192.168.7.10 – .250");
  assert.deepEqual([home.poolSize, home.poolUsed], [241, 2]);
  // .10 is taken by a device, .11 and .12 by an entry of that block: the first free one is .13
  assert.equal(home.base + home.firstFree, addresses.ipToInt("192.168.7.13"));
  assert.deepEqual(home.zones.map((z) => z.id), ["outside"]);
  // what was noted before there were blocks stays with the block of the box
  assert.equal(home.cells[11].state, "free");

  const pool = addresses.addressModel({ ...wide, block: "192.168.7.0" });
  assert.equal(pool.baseText, "192.168.7.");
  assert.deepEqual([pool.hasPool, pool.poolFrom, pool.poolTo], [true, 10, 250]);
  assert.equal(addresses.poolText(pool), ".10 – .250");
  assert.deepEqual([pool.cells[10].state, pool.cells[11].state, pool.cells[50].state, pool.cells[255].state], ["dyn", "hold", "fix", "na"]);
  assert.deepEqual(addresses.ownOfBlock(wide.own, pool.base, pool.home).blocks, []);
  assert.ok(addresses.addressHints(pool, { fixedKnown: true }).some((h) => h.id === "pool-fix:50@192.168.7.0"));

  // .255 inside the network is an address like any other; a block outside the network is not shown
  assert.equal(addresses.addressModel({ ...wide, block: "192.168.3.0" }).cells[255].device.name, "Edge");
  assert.equal(addresses.addressModel({ ...wide, block: "192.168.9.0" }).baseText, "192.168.0.");
  // a very large network lists only the blocks with something in them
  const huge = addresses.addressModel({ ...wide, network: { ...wide.network, mask: "255.0.0.0" } });
  assert.deepEqual(huge.blocks.map((b) => b.net), ["192.168.0.0", "192.168.3.0", "192.168.7.0", "192.168.9.0"]);
});

test("a search and the hints reach the other blocks of a larger network", () => {
  const twin = { ...wide, clients: [...wide.clients, { id: "w6", mac: "M6", ip: "192.168.3.255", name: "Twin", online: true }] };
  const m = addresses.addressModel(twin);
  const hint = addresses.addressHints(m, { fixedKnown: true }).find((h) => h.key === "dupElsewhere");
  assert.deepEqual([hint.id, hint.level, hint.n, hint.jump], ["dup:255@192.168.3.0", "bad", null, { net: "192.168.3.0", n: 255 }]);
  // the block of the box keeps the id it had; in a /24 there is nothing elsewhere
  const away = addresses.addressModel({ ...twin, block: "192.168.7.0", clients: [...twin.clients, { id: "w7", mac: "M7", ip: "192.168.0.20", name: "Twin2", online: true }] });
  assert.ok(addresses.addressHints(away, { fixedKnown: true }).some((h) => h.id === "dup:20"));
  assert.equal(addresses.addressModel(lan).elsewhereDuplicates.length, 0);

  const own = { ...wide.own, notes: { "192.168.3.255": "Keller" }, names: { M2: "Hobbyraum" } };
  assert.deepEqual(addresses.elsewhere(m, own, "").length, 0);
  assert.deepEqual(addresses.elsewhere(m, own, "wallbox").map((r) => [r.ip, r.net, r.n]), [["192.168.7.50", "192.168.7.0", 50]]);
  assert.deepEqual(addresses.elsewhere(m, own, "held").map((r) => r.ip), ["192.168.7.11"]);
  assert.deepEqual(addresses.elsewhere(m, own, "hobby").map((r) => r.ip), ["192.168.3.255"]);
  assert.deepEqual(addresses.elsewhere(m, own, "keller").map((r) => r.ip), ["192.168.3.255"]);
  // what is in the block shown is found by the page itself
  assert.deepEqual(addresses.elsewhere(m, own, "nas"), []);
  assert.deepEqual(addresses.elsewhere(addresses.addressModel(lan), lan.own, "wall"), []);

  const addr = { status: "ready", network: wide.network, own, fixed: wide.fixed, filter: "all", query: "wallbox", view: "map", sel: null, blockMessage: "", progress: null };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: wide.clients, nodes: lan.nodes });
  assert.match(html, /In anderen Blöcken \(1\)/);
  assert.match(html, /<button class="njump" data-ablock="192\.168\.7\.0" data-an="50"/);
  const hints = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, query: "" }, clients: twin.clients, nodes: lan.nodes });
  assert.match(hints, /wird doppelt benutzt<\/b>, im Block 192\.168\.3\.0[\s\S]*?<button class="njump" data-ablock="192\.168\.3\.0" data-an="255"/);
});

test("in a larger network the DHCP range is typed as whole addresses and checked against all devices", () => {
  const m = addresses.addressModel(wide);
  assert.deepEqual(addresses.poolDraftOf(m), { first: "192.168.7.10", last: "192.168.7.250" });
  assert.equal(addresses.poolChange(m, "10", "250").error, "rangeWide");
  assert.equal(addresses.poolChange(m, "192.168.9.1", "192.168.9.9").error, "outside");
  assert.equal(addresses.poolChange(m, "192.168.0.1", "192.168.0.9").error, "gateway");
  assert.equal(addresses.poolChange(m, "192.168.7.10", "192.168.7.250").same, true);
  const change = addresses.poolChange(m, "192.168.6.0", "192.168.7.20");
  assert.deepEqual([change.first, change.last, change.size], ["192.168.6.0", "192.168.7.20", 277]);
  assert.deepEqual(change.outside.map((d) => d.ip), ["192.168.3.255"]);
});

test("the page of a larger network offers the blocks and keeps entries to the one shown", () => {
  const addr = { status: "ready", network: wide.network, own: wide.own, fixed: wide.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, block: "192.168.7.0" };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: wide.clients, nodes: lan.nodes, canWrite: true });
  assert.match(html, /<button data-anet="192\.168\.7\.0" data-k="nb-192\.168\.7\.0" aria-pressed="true">.*?2 Geräte · DHCP</);
  assert.match(html, /<button data-anet="192\.168\.0\.0"[^>]*aria-pressed="false">.*?2 Geräte · Box</);
  assert.doesNotMatch(html, /id="a-net"/);
  // more than eight blocks do not fit as buttons: the choice stays a list
  const many = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, network: { ...wide.network, mask: "255.255.240.0" } }, clients: wide.clients, nodes: lan.nodes });
  assert.match(many, /id="a-net"/);
  assert.match(many, /<option value="192\.168\.7\.0" selected>192\.168\.7\.0 · 2 Geräte, DHCP<\/option>/);
  assert.doesNotMatch(many, /data-anet=/);
  assert.match(html, /192\.168\.0\.0\/21/);
  assert.doesNotMatch(html, /class="poolform/);
  assert.match(addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, poolOpen: true }, clients: wide.clients, nodes: lan.nodes, canWrite: true }), /class="poolform wide"/);
  assert.doesNotMatch(html, /Gruppe Home/);
  assert.doesNotMatch(addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, network: lan.network }, clients: lan.clients, nodes: lan.nodes }), /id="a-net"|data-anet=/);
  const m = addresses.addressModel({ ...wide, block: "192.168.7.0" });
  const own = addresses.ownOfBlock(wide.own, m.base, m.home);
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: "192.168.5.20" }, t.addr).text, /nicht im Block 192\.168\.7\.0/);
  assert.equal(addresses.entryPreview(m, own, { kind: "hold", range: "192.168.7.20-.30" }, t.addr).ok, true);
  assert.equal(addresses.groupPreview(own, m.baseText, { name: "", range: ".10-.19" }, t.addr).ok, true);
  const json = JSON.parse(exporter.toJson(m, wide.own, exporter.addressRows(m, own, t, {}), { now: new Date("2026-11-02T10:00:00Z") }));
  assert.deepEqual([json.network.address, json.shown], ["192.168.0.0/21", "192.168.7.0/24"]);
  assert.deepEqual(json.network.dhcp_range, { from: "192.168.7.10", to: "192.168.7.250" });
  assert.match(exporter.fileName(m, "csv", new Date("2026-11-02T10:00:00Z")), /^adressraum-192-168-7-0-24-/);
});

test("the title to focus is the one of the page that is open, not of one that was open before", () => {
  const title = (name, hidden) => ({ name, closest: (sel) => (sel === "[hidden]" && hidden ? {} : null) });
  const root = { querySelectorAll: () => [title("overview", true), title("wlan", true), title("device", false)] };
  assert.equal(panel.pageTitle(root).name, "device");
  assert.equal(panel.pageTitle({ querySelectorAll: () => [title("overview", true)] }), null);
  assert.equal(panel.pageTitle({ querySelectorAll: () => [] }), null);
});

test("the hints name what stands out, the worst first", () => {
  const m = addresses.addressModel({ ...lan, clients: [...lan.clients, { id: "d6", mac: "M6", ip: "192.168.79.120", name: "Twin", online: true }] });
  const ids = addresses.addressHints(m, { fixedKnown: true }).map((h) => h.id);
  assert.equal(ids[0], "dup:120");
  assert.ok(ids.includes("res:250"));
  assert.ok(ids.includes("pool-fix:150"));
  assert.ok(ids.includes("offline-fix"));
  assert.ok(ids.includes("pool-usage"));
  assert.ok(!ids.includes("fixed-unknown"));
  assert.ok(addresses.addressHints(m, { fixedKnown: false }).some((h) => h.id === "fixed-unknown"));
});

test("manual entries show as their own states, a reserved one under a device is a conflict", () => {
  const own = {
    ...lan.own,
    entries: [
      { id: 1, name: "Besucher", from: 200, to: 202, kind: "hold", note: "" },
      { id: 2, name: "Switch", from: 55, to: 55, kind: "ext", note: "Keller" },
      { id: 3, name: "Drucker", from: 150, to: 150, kind: "hold", note: "" },
    ],
  };
  const m = addresses.addressModel({ ...lan, own });
  assert.equal(m.cells[201].state, "hold");
  assert.equal(m.cells[55].state, "ext");
  assert.equal(m.cells[55].entry.note, "Keller");
  // the device wins on the map, the entry stays on the cell and is a hint
  assert.equal(m.cells[150].device.name, "Wallbox");
  assert.equal(m.cells[150].entry.name, "Drucker");
  const hint = addresses.addressHints(m, { fixedKnown: true }).find((h) => h.id === "entry:150");
  assert.equal(hint.key, "entryConflict");
  assert.equal(m.free, m.usable - m.used - m.reservedFree);
  assert.ok(m.reservedFree >= 4);
});

test("older marks become planned entries and entries may not overlap", () => {
  const own = addresses.normalizeOwn({ notes: {}, names: {}, marks: ["192.168.79.45", "192.168.79.46"], muted: [], blocks: [], entries: [{ id: 5, name: "x", from: 46, to: 46, kind: "hold", note: "" }] });
  assert.deepEqual(own.marks, []);
  assert.equal(own.entries.length, 2);
  assert.equal(own.entries.find((e) => e.from === 45).kind, "plan");
  assert.equal(addresses.checkEntry(own, { from: 100, to: 110, kind: "hold" }), null);
  assert.equal(addresses.checkEntry(own, { from: 46, to: 50, kind: "hold" }).key, "errOverlap");
  assert.equal(addresses.checkEntry(own, { from: 46, to: 46, kind: "hold", id: 5 }), null);
  assert.equal(addresses.checkEntry(own, { from: 1, to: 2, kind: "nope" }).key, "errRange");
  const a = texts.panelTexts("de").addr;
  const m = addresses.addressModel({ ...lan, own });
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: ".200-.210" }, a).text, /11 Adressen, .*Alle frei/);
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: ".148-.152" }, a).text, /1 davon ist von einem Gerät belegt/);
});

test("an address group is typed as one address or a range, with or without the network", () => {
  assert.deepEqual(addresses.parseRange(".42"), { from: 42, to: 42 });
  assert.deepEqual(addresses.parseRange("42"), { from: 42, to: 42 });
  assert.deepEqual(addresses.parseRange(".60-.69"), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange(" 60 – 69 "), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange("192.168.178.60-192.168.178.69"), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange("192.168.178.7"), { from: 7, to: 7 });
  assert.equal(addresses.parseRange("abc"), null);
  assert.equal(addresses.parseRange(""), null);
  const a = texts.panelTexts("de").addr;
  const own = { blocks: [{ id: 1, name: "Cams", from: 60, to: 69, color: "--b2" }] };
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: "" }, a).text, "");
  assert.match(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".70-.79" }, a).text, /10 Adressen, 192\.168\.178\.70 bis \.79/);
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".42" }, a).ok, true);
  assert.match(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".65" }, a).text, /Cams/);
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: "x" }, a).ok, false);
});

test("a block must be a range of the network and may not overlap another", () => {
  const own = { blocks: [{ id: 1, name: "Cams", from: 60, to: 69, color: "--b2" }] };
  assert.equal(addresses.checkBlock(own, { name: "Servers", from: 1, to: 19 }), null);
  assert.equal(addresses.checkBlock(own, { name: "", from: 1, to: 19 }).key, "errRange");
  assert.equal(addresses.checkBlock(own, { name: "x", from: 20, to: 10 }).key, "errRange");
  assert.equal(addresses.checkBlock(own, { name: "x", from: 0, to: 10 }).key, "errRange");
  assert.deepEqual(addresses.checkBlock(own, { name: "x", from: 65, to: 70 }), { key: "errOverlap", values: { name: "Cams", from: 60, to: 69 } });
  assert.equal(addresses.blockOf(own, 65).name, "Cams");
  assert.equal(addresses.blockOf(own, 70), null);
});

test("the filters count entries of every kind and only really free addresses", () => {
  const own = { ...lan.own, entries: [{ id: 1, name: "A", from: 45, to: 45, kind: "plan", note: "" }, { id: 2, name: "B", from: 46, to: 46, kind: "hold", note: "" }] };
  const m = addresses.addressModel({ ...lan, own });
  const pick = (filter) => m.cells.filter((c) => addresses.matches(m, c, { filter, query: "", own })).map((c) => c.n);
  assert.deepEqual(addresses.FILTERS, ["all", "fix", "dyn", "plan", "free", "online", "offline"]);
  assert.deepEqual(pick("plan"), [45, 46]);
  assert.ok(!pick("free").includes(45));
  assert.equal(pick("free").length, m.cells.filter((c) => c.state === "free").length);
});

test("free addresses in a row are one range, cut at the zones and at notes", () => {
  const own = { ...lan.own, notes: { "192.168.79.60": "x" } };
  const m = addresses.addressModel({ ...lan, own });
  const runs = addresses.freeRuns(m, m.cells, own);
  assert.ok(runs.some((r) => r.to === 59) && runs.some((r) => r.from === 61));
  assert.ok(runs.some((r) => r.to === 99) && runs.some((r) => r.from === 100 && r.pool));
  assert.ok(runs.every((r) => r.from >= 1 && r.to <= 254));
});

test("the list of free addresses shows ranges, noted ones on their own, sorted by address", () => {
  const own = { ...lan.own, notes: { "192.168.79.60": "Printer soon" } };
  const addr = { status: "ready", network: lan.network, own, fixed: lan.fixed, filter: "free", query: "", view: "list", sort: { key: "name", dir: -1 }, sel: null, blockMessage: "", progress: null };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.match(html, /<tr class="nrow" data-aip="100"[^>]*tabindex="0"[^>]*><td class="ad">[\s\S]*?<span class="mono ipt">\.100 – \.119<\/span>/);
  assert.match(html, /<b>20 Adressen frei<\/b><small>Die Box kann sie jederzeit vergeben<\/small><small class="only-n">\.100 – \.119<\/small>/);
  assert.match(html, /Gut für eine feste Adresse/);
  assert.doesNotMatch(html, /id="n-sort"/);
  assert.match(html, /data-aip="60"[\s\S]*?Printer soon/);
  assert.doesNotMatch(html, /Früher|data-asort/);
  assert.match(html, /aria-sort="ascending"/);
  assert.ok(html.indexOf('data-aip="2"') < html.indexOf('data-aip="100"'));
});

test("the rows of the address list carry tile, name, group, note and state", () => {
  const own = {
    ...lan.own,
    names: { M1: "<b>x</b>" },
    notes: { "192.168.79.10": "<i>n</i>" },
    blocks: [{ id: 1, name: '<g "1">', from: 1, to: 19, color: "--b2" }],
  };
  const clients = [...lan.clients, { id: "d8", mac: "M8", ip: "192.168.79.38", name: "Old phone", vendor: "Acme", online: false, linkType: "lan", port: 2 }];
  const addr = { status: "ready", network: lan.network, own, fixed: lan.fixed, filter: "all", query: "", view: "list", sel: null, blockMessage: "", progress: null, sort: { key: "name", dir: -1 } };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr, clients, nodes: lan.nodes });
  assert.doesNotMatch(html, /<b>x<\/b>|<i>n<\/i>|<g "1">/);
  assert.match(html, /<b title="&lt;b&gt;x&lt;\/b&gt;">&lt;b&gt;x&lt;\/b&gt;<\/b>/);
  assert.match(html, /<span class="nb" data-s="fix"><b>10<\/b>/);
  assert.match(html, /<span class="nnote">[\s\S]*?&lt;i&gt;n&lt;\/i&gt;<\/span>/);
  assert.match(html, /<td class="grp"><span class="ng"><i style="background:var\(--b2\)"><\/i><span>&lt;g &quot;1&quot;&gt;<\/span><\/span><\/td>/);
  assert.match(html, /<tr class="nrow off" data-aip="38"/);
  assert.match(html, /<th class="name" scope="col" aria-sort="descending"/);
  assert.match(html, /<option value="name" selected>/);
  // sorted by another column the zones have no dividers
  assert.doesNotMatch(html, /class="nzr/);
});

const listOf = (more, language = "de", words = t) => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "list", sel: null, blockMessage: "", progress: null, sort: { key: "ip", dir: 1 }, ...more.addr };
  return addresses.renderAddresses({ t: words, language, now: NOW, width: 1010, addr, clients: more.clients ?? lan.clients, nodes: lan.nodes, older: more.older });
};

test("the hint mark of a list row keeps its whole text in the title, quotes included", () => {
  const own = { ...lan.own, entries: [{ id: 2, name: 'Say "hi"', from: 150, to: 150, kind: "hold", note: "" }] };
  const html = listOf({ addr: { own } }, "en", texts.panelTexts("en"));
  const [, title, label] = /<span class="nflag warn" role="img" title="([^"]*)" aria-label="([^"]*)">/.exec(html);
  assert.equal(title, label);
  assert.match(title, /&quot;Say &quot;hi&quot;&quot;/);
  assert.match(title, /Wallbox/);
  assert.doesNotMatch(title, /<|&lt;b&gt;/);
});

test("a long name is cut before the hint mark and carries the whole name as title", () => {
  const html = listOf({});
  assert.match(html, /<span class="nline"><b title="Wallbox">Wallbox<\/b><span class="nflag warn"/);
});

test("what a column of the list shows stands under the name too, for where the column is dropped", () => {
  const own = { ...lan.own, blocks: [{ id: 1, name: "<Cams>", from: 1, to: 19, color: "--b2" }] };
  const clients = lan.clients.map((c) => (c.id === "d1" ? { ...c, vendor: "A <co>" } : c));
  const html = listOf({ addr: { own }, clients });
  assert.match(html, /<small class="only-m"><span class="ov">A &lt;co&gt;<\/span><span class="og">&lt;Cams&gt;<\/span><\/small>/);
});

test("an address reserved in the box says so although the box has an old entry for it", () => {
  const html = listOf({ older: [{ ip: "192.168.79.250", mac: "Q", name: "Gone" }] });
  const row = /<tr class="nrow" data-aip="250"[\s\S]*?<\/tr>/.exec(html)[0];
  assert.match(row, /<td class="kd"><span class="badge warn">in der Box reserviert<\/span>/);
  assert.doesNotMatch(row, /alter Eintrag/);
});

test("a row of the address list opens with Enter, the choice of the narrow layout sorts", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { own: { muted: [] }, sel: null, sort: { key: "ip", dir: -1 } } };
  const chosen = [];
  p._onAddressClick = (ds) => chosen.push(ds.aip);
  let updated = 0;
  p._update = () => updated++;
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => null, activeElement: null } });
  const row = { classList: { contains: (c) => c === "nrow" }, dataset: { aip: "150" } };
  let prevented = 0;
  for (const key of ["Enter", " "]) p._onKey({ key, target: row, preventDefault: () => prevented++ });
  assert.deepEqual(chosen, ["150", "150"]);
  assert.equal(prevented, 2);
  p._onChange({ target: { id: "n-sort", value: "vendor", dataset: {} } });
  assert.deepEqual(p._state.addr.sort, { key: "vendor", dir: 1 });
  assert.equal(updated, 1);
});

test("leaving a field of the address page does not draw it anew: the next field keeps the focus", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: {} };
  let updated = 0;
  p._update = () => updated++;
  // the search and the fields of the three forms are all taken while typing
  for (const id of ["a-q", "a-bn", "a-br", "a-en", "a-er", "a-eno", "a-pf", "a-pt"]) p._onChange({ target: { id, value: "x", dataset: {}, closest: () => null } });
  assert.equal(updated, 0);
});

test("deleting a group or an entry keeps the focus in its dialog or detail, so Escape still closes it", () => {
  const run = (ds) => {
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    p._state = { tab: "addresses", addr: { own: { notes: {}, names: {}, muted: [], blocks: [{ id: 1 }], entries: [{ id: 2 }] } } };
    p._saveOwn = () => {};
    p._update = () => {};
    const focused = [];
    Object.defineProperty(p, "shadowRoot", { value: { activeElement: null, querySelector: (q) => ({ focus: () => focused.push(q) }) } });
    p._onAddressClick(ds);
    return focused;
  };
  assert.deepEqual(run({ adel: "1" }), ['#a-groups button[data-agroups="close"]']);
  assert.deepEqual(run({ aentry: "del", aid: "2" }), ['[data-k="entry-new"], [data-k="ad-close"]']);
});

test("the address page draws the map, escapes names and says what it is still reading", () => {
  const addr = { status: "ready", network: lan.network, own: { ...lan.own, notes: { "192.168.79.10": "<b>x</b>" } }, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: 150, blockMessage: "", progress: { done: 2, total: 5 } };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, width: 900, addr, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.equal((html.match(/class="nc[ "]/g) ?? []).length, 256);
  assert.match(html, /Lese, welche Adressen fest sind … 2 von 5/);
  // the head says how much of the network and of each zone is taken
  assert.match(html, /<strong>5<\/strong> von 254 belegt/);
  assert.match(html, /Wallbox/);
  assert.match(html, /feste Adresse mitten im DHCP-Bereich/);
  assert.doesNotMatch(html, /<b>x<\/b>/);
  const list = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, view: "list", query: "wall", sel: null }, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.deepEqual([...list.matchAll(/<tr class="nrow[^"]*" data-aip="(\d+)"/g)].map((x) => x[1]), ["150"]);
  // one status column, sortable columns, no detail beside the list
  assert.match(list, /aria-sort="ascending"><button class="sortb" data-asort="ip"/);
  assert.match(list, /<span class="badge fix">fest<\/span>/);
  assert.match(list, /<span class="nflag warn" role="img" title="[^"]*feste Adresse mitten im DHCP-Bereich/);
  assert.match(list, /<select id="n-sort" data-k="n-sort"><option value="ip" selected>Adresse<\/option>/);
  assert.match(list, /<tr class="nzr pool"><td colspan="5"><b>/);
  assert.doesNotMatch(list, /adetail|id="a-detail"|Zuletzt gesehen/);
  assert.doesNotMatch(list, /<th[^>]*>Gruppe/);
  // a device chosen opens the popup over the page, with the steps and the way out
  const open = addresses.renderAddresses({ t, language: "de", now: NOW, width: 900, addr: { ...addr, view: "list", query: "wall", sel: 150 }, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.match(open, /<div class="backdrop open" id="a-detail"><div class="dialog adlg" role="dialog" aria-modal="true" aria-label="192\.168\.79\.150">/);
  assert.match(open, /data-adnav="-1"[\s\S]*data-adnav="1"[\s\S]*data-adclose="1"/);
  assert.match(open, /<tr class="nrow" data-aip="150" data-k="a150" tabindex="0" aria-current="true"/);
  assert.match(addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, network: null }, clients: [], nodes: [], backIcon: "" }), /meldet ihr Netz nicht/);
});

test("the map is drawn in tens, one cell per address, with the range outlined", () => {
  const addr = { status: "ready", network: lan.network, own: { ...lan.own, notes: { "192.168.79.10": "n" }, names: { M1: '<img "x">' } }, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, sort: { key: "ip", dir: 1 } };
  const draw = (width) => addresses.renderAddresses({ t, language: "de", now: NOW, width, addr, clients: lan.clients, nodes: lan.nodes });
  const wide = draw(1200);
  assert.equal((wide.match(/class="nc[ "]/g) ?? []).length, 256);
  assert.match(wide, /class="nmap[^"]*" style="--c:20"/);
  assert.match(draw(390), /style="--c:10"/);
  assert.match(wide, /class="nc in t[^"]*"[^>]*data-aip="100"/);
  assert.match(wide, /class="mn"/);
  assert.doesNotMatch(wide, /class="nc[^"]*\bnote\b/);
  assert.doesNotMatch(wide, /<img "x">/);
  assert.equal((wide.match(/class="nc[^"]*"[^>]*tabindex="0"/g) ?? []).length, 1);
});

test("the layout of the address page follows the width of the panel", () => {
  assert.deepEqual(addresses.layoutOf(undefined, "map"), { wide: true, cols: 20, view: "map" });
  assert.deepEqual(addresses.layoutOf(999, "map"), { wide: false, cols: 20, view: "map" });
  assert.deepEqual(addresses.layoutOf(759, "list"), { wide: false, cols: 10, view: "list" });
  assert.deepEqual(addresses.layoutOf(1200, "names"), { wide: true, cols: 10, view: "names" });
  assert.deepEqual(addresses.layoutOf(699, "names"), { wide: false, cols: 10, view: "map" });
});

test("search, views and export of the address page stand in one toolbar", () => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null };
  const draw = (more, width = 1200) => addresses.renderAddresses({ t, language: "de", now: NOW, width, addr: { ...addr, ...more }, clients: lan.clients, nodes: lan.nodes });
  const closed = draw({ exportOpen: false });
  const head = closed.slice(closed.indexOf('class="pheadrow"'), closed.indexOf('class="card nhead"'));
  assert.match(head, /data-aexport="open"[^>]*>[\s\S]*?<span class="xl">Exportieren und drucken<\/span><span class="xs">Export<\/span>/);
  assert.doesNotMatch(head, /data-agroups="open"/);
  assert.doesNotMatch(closed, /data-aexport="csv"|id="a-export"/);
  const open = draw({ exportOpen: true, progress: { done: 2, total: 5 } });
  assert.match(open, /<div class="backdrop open" id="a-export"><div class="dialog groups" role="dialog" aria-modal="true" aria-labelledby="a-xtitle">/);
  for (const kind of ["close", "csv", "json", "print"]) assert.match(open, new RegExp(`data-aexport="${kind}"`));
  for (const opt of ["free", "mac", "map", "poolNames"]) assert.match(open, new RegExp(`data-aopt="${opt}" data-k="x-${opt}"`));
  assert.match(open, /noch nicht vollständig gelesen \(2 von 5\)/);
  assert.match(open, /Als PDF speichern/);
  // one toolbar: the search, the three views, then the filters with the colour of their tiles
  assert.match(closed, /<div class="ntools"><label class="search">[\s\S]*?id="a-q"[\s\S]*?data-aview="map"[\s\S]*?data-aview="names"[\s\S]*?data-aview="list"/);
  assert.equal((closed.match(/data-afilter=/g) ?? []).length, 7);
  assert.match(closed, /data-afilter="fix"[^>]*><i class="nb mini" data-s="fix"/);
  assert.match(closed, /class="nsep"[^>]*><\/span><button class="achip" data-afilter="online"/);
  // the names need room
  const phone = draw({ view: "names" }, 390);
  assert.doesNotMatch(phone, /data-aview="names"/);
  assert.match(phone, /data-aview="map"[^>]*aria-pressed="true"/);
  assert.match(draw({ view: "names" }), /class="nmap names"/);
});

test("a search names its hits as buttons, those of other blocks behind them", () => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null };
  const draw = (more, clients = lan.clients, network = lan.network) => addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr: { ...addr, network, ...more }, clients, nodes: lan.nodes });
  assert.doesNotMatch(draw({ query: "  " }), /class="nhits"/);
  const one = draw({ query: "wall " });
  assert.match(one, /class="nhits"[^>]*><span>1 Treffer<\/span><button class="njump" data-aip="150"[^>]*><span class="mono">\.150<\/span><span class="nn">Wallbox<\/span>/);
  const many = Array.from({ length: 11 }, (_, i) => ({ id: `h${i}`, mac: `H${i}`, ip: `192.168.79.${20 + i}`, name: `Hue <${i}>`, online: true }));
  const all = draw({ query: "hue" }, many);
  const hits = all.slice(all.indexOf('class="nhits"'), all.indexOf('class="nmap'));
  assert.equal((hits.match(/data-aip=/g) ?? []).length, 8);
  assert.match(hits, /11 Treffer[\s\S]*Hue &lt;0&gt;[\s\S]*und 3 weitere/);
  const away = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, mac: `W${i}`, ip: `192.168.7.${20 + i}`, name: `Hue ${i}`, online: true }));
  const larger = draw({ query: "hue" }, [...wide.clients, ...away], wide.network);
  assert.match(larger, /In anderen Blöcken \(10\)<\/span><button class="njump" data-ablock="192\.168\.7\.0" data-an="20"/);
  assert.equal((larger.match(/data-ablock=/g) ?? []).length, 8);
  assert.match(larger, /und 2 weitere/);
});

test("the export dialog opens, closes with Escape and the backdrop, and gives the focus back", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { own: { muted: [] }, exportOpen: false, sel: null } };
  let drawn = 0;
  p._renderAddresses = () => drawn++;
  const focused = [];
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => (sel === "#backdrop" ? null : { focus: () => focused.push(sel) }), activeElement: null } });
  p._onAddressClick({ aexport: "open" });
  assert.equal(p._state.addr.exportOpen, true);
  p._onKey({ key: "Escape", target: {}, preventDefault: () => {} });
  assert.equal(p._state.addr.exportOpen, false);
  p._onAddressClick({ aexport: "open" });
  p._onAddressClick({ aexport: "close" });
  assert.equal(p._state.addr.exportOpen, false);
  assert.equal(drawn, 4);
  assert.deepEqual(focused, ['[data-k="x-close"]', '[data-aexport="open"]', '[data-k="x-close"]', '[data-aexport="open"]']);
});

test("drawing the page anew leaves the export dialog where it was scrolled to", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  let dialog = { scrollTop: 90 };
  const el = {
    contains: () => false,
    querySelector: (sel) => (sel === "#a-export .dialog" ? dialog : null),
    querySelectorAll: () => [],
    set innerHTML(value) {
      dialog = { scrollTop: 0 };
    },
  };
  p._html = {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => el, activeElement: null } });
  p._set("addresses-view", "<div></div>");
  assert.equal(dialog.scrollTop, 90);
});

test("the page is drawn without error when the scrolled export dialog is closed", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  let dialog = { scrollTop: 90 };
  let focused = 0;
  const el = {
    contains: () => false,
    querySelector: (sel) => (sel === "#a-export .dialog" ? dialog : null),
    querySelectorAll: () => [],
    set innerHTML(value) {
      dialog = null;
    },
  };
  p._html = {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => (sel === '[data-aexport="open"]' ? { focus: () => focused++ } : el), activeElement: null } });
  p._state = { addr: { exportOpen: true } };
  p._renderAddresses = () => p._set("addresses-view", "<div></div>");
  p._closeExport();
  assert.equal(focused, 1);
});

test("the hits count every address the search marks on the map, also a free one with a note", () => {
  const own = { ...lan.own, notes: { "192.168.79.77": "Keller <frei>" } };
  const addr = { status: "ready", network: lan.network, own, fixed: lan.fixed, filter: "all", query: "keller", view: "map", sel: null, blockMessage: "", progress: null };
  const draw = (more) => addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr: { ...addr, ...more }, clients: lan.clients, nodes: lan.nodes });
  const html = draw({});
  assert.match(html, /class="nhits"[^>]*><span>1 Treffer<\/span><button class="njump" data-aip="77"[^>]*><span class="mono">\.77<\/span><span class="nn">Keller &lt;frei&gt;<\/span>/);
  assert.equal((html.match(/<button class="nc(?![^"]*dim)[ "]/g) ?? []).length, 1);
  // by address: what somebody has or has noted stands before the free ones
  const many = draw({ query: "192.168.79." });
  const hits = many.slice(many.indexOf('class="nhits"'), many.indexOf('class="nmap'));
  assert.match(hits, /256 Treffer/);
  assert.match(hits, /data-aip="1"[\s\S]*data-aip="10"[\s\S]*data-aip="37"[\s\S]*data-aip="45"[\s\S]*data-aip="77"/);
  assert.match(hits, /und 248 weitere/);
});

const addressMap = await import(`${base}panel-address-map.js`);

test("the map marks entries, what stands out, old entries and groups, and outlines a range tried out", () => {
  const own = { ...lan.own, blocks: [{ id: 1, name: 'Cams "<i>"', from: 38, to: 42, color: "--b2" }] };
  const older = [{ ip: "192.168.79.60", mac: "M9", name: "Old <b>" }];
  const m = addresses.addressModel({ ...lan, own, older });
  const ctx = { t, own, filter: "all", query: "", sel: 45, hints: addresses.addressHints(m, { fixedKnown: true }) };
  const cell = (html, n) => html.match(new RegExp(`<button class="nc[^>]*data-aip="${n}".*?</button>`))[0];
  const html = addressMap.mapHtml(m, ctx, { cols: 10, names: false });
  assert.match(cell(html, 45), /^<button class="nc sel"[^>]*tabindex="0"[\s\S]*data-s="plan"><b>45<\/b><svg/);
  assert.match(cell(html, 1), /tabindex="-1"[\s\S]*data-s="box"><svg/);
  assert.match(cell(html, 150), /class="mw"/);
  assert.match(cell(html, 60), /aria-label="192\.168\.79\.60, Früher Old &lt;b&gt;, Frei"[\s\S]*class="mo"/);
  // the line of a group is closed at its ends and where a row ends
  assert.match(cell(html, 38), /class="gl s"/);
  assert.match(cell(html, 39), /class="gl e"/);
  assert.match(cell(html, 40), /class="gl s"/);
  assert.match(cell(html, 41), /class="gl"/);
  assert.match(cell(html, 42), /class="gl e"/);
  assert.doesNotMatch(html, /<i>"/);
  assert.doesNotMatch(html, /class="nmap[^"]*draft/);
  const tried = addressMap.mapHtml(m, { ...ctx, preview: { from: 130, to: 180 } }, { cols: 20, names: false });
  assert.match(tried, /class="nmap draft"/);
  assert.match(cell(tried, 130), /class="nc in t l"/);
  assert.match(cell(tried, 100), /class="nc"/);
  assert.match(tried, /neuer DHCP-Bereich \(Vorschau\)/);
  assert.match(cell(addressMap.mapHtml(m, { ...ctx, query: "nas" }, { cols: 20, names: false }), 150), /class="nc in[^"]* dim"/);
});

test("the range and a group run on through the space between the two tens of a row", () => {
  const own = { ...lan.own, blocks: [{ id: 1, name: "Across", from: 28, to: 31, color: "--b2" }, { id: 2, name: "Left", from: 45, to: 49, color: "--b1" }, { id: 3, name: "Right", from: 50, to: 55, color: "--b3" }] };
  const m = addresses.addressModel({ ...lan, own });
  const gaps = (from, to) => {
    const html = addressMap.mapHtml(m, { t, own, filter: "all", query: "", sel: null, hints: [], preview: { from, to } }, { cols: 20, names: false });
    return [...html.matchAll(/<span class="(gap[^"]*)">(.*?)<\/span>/g)].map((x) => ({ cls: x[1], line: x[2] }));
  };
  // from .130 the space above, between .129 and .130, is not part of the range: the frame needs its top here
  const right = gaps(130, 189);
  assert.equal(right.length, 13);
  assert.deepEqual(right.slice(6, 10).map((g) => g.cls), ["gap", "gap in t", "gap in b", "gap"]);
  assert.deepEqual(gaps(129, 190).slice(6, 10).map((g) => g.cls), ["gap in t", "gap in", "gap in", "gap in b"]);
  assert.deepEqual(gaps(125, 135).slice(5, 8).map((g) => g.cls), ["gap", "gap in t b", "gap"]);
  // one group on both sides goes on, two groups that meet there do not
  assert.equal(right[1].line, '<i class="gl" style="--bc:var(--b2)"></i>');
  assert.equal(right[2].line, "");
  assert.equal(right[0].line, "");
});

test("the arrow keys move through the map by one address or one row", () => {
  const grid = { style: { getPropertyValue: () => "10" } };
  const cells = [44, 45, 55].map((n) => ({ dataset: { aip: String(n) }, tabIndex: n === 45 ? 0 : -1, focused: 0, tagName: "BUTTON", classList: { contains: (c) => c === "nc" }, closest: () => grid, focus() { this.focused++; } }));
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { sel: null } };
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => cells.find((c) => sel === `.nc[data-aip="${c.dataset.aip}"]`) ?? null } });
  let prevented = 0;
  const key = (target, name, more = {}) => p._onKey({ key: name, target, preventDefault: () => prevented++, ...more });
  key(cells[1], "ArrowDown");
  assert.deepEqual(cells.map((c) => [c.tabIndex, c.focused]), [[-1, 0], [-1, 0], [0, 1]]);
  key(cells[2], "ArrowUp");
  key(cells[1], "ArrowLeft");
  assert.deepEqual(cells.map((c) => [c.tabIndex, c.focused]), [[0, 1], [-1, 1], [-1, 1]]);
  // at the edge the focus stays, and the page does not scroll instead
  key(cells[0], "ArrowUp");
  assert.equal(cells[0].tabIndex, 0);
  assert.equal(prevented, 4);
  key(cells[0], "ArrowRight", { altKey: true });
  assert.equal(prevented, 4);
});

test("a new width draws the address page anew only where its layout changes", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  const drawn = [];
  p._state = { tab: "addresses", addr: { view: "map" } };
  let width = 1200;
  Object.defineProperty(p, "clientWidth", { get: () => width });
  p._addressLayout = JSON.stringify(addresses.layoutOf(1200, "map"));
  p._renderAddresses = () => drawn.push(width);
  for (const w of [1100, 0, 900]) {
    width = w;
    p._addressResized();
  }
  assert.deepEqual(drawn, [900]);
  p._state.tab = "net";
  width = 400;
  p._addressResized();
  assert.deepEqual(drawn, [900]);
});

test("a new DHCP range says which devices it touches and what is wrong with it", () => {
  const m = addresses.addressModel(lan);
  assert.equal(addresses.poolChange(m, "", ""), null);
  assert.equal(addresses.poolChange(m, "200", "100").error, "range");
  assert.equal(addresses.poolChange(m, "abc", "100").error, "range");
  assert.equal(addresses.poolChange(m, "0", "100").error, "range");
  assert.equal(addresses.poolChange(m, "1", "100").error, "gateway");
  assert.equal(addresses.poolChange(m, "100", "200").same, true);
  const change = addresses.poolChange(m, "130", "180");
  assert.equal(change.size, 51);
  assert.deepEqual(change.outside.map((d) => d.name), ["Phone"]);
  assert.deepEqual(change.fixedInside.map((d) => d.name), ["Wallbox"]);
  assert.equal(change.tooSmall, false);
  const tiny = addresses.addressModel({ ...lan, clients: [...lan.clients, { id: "d7", mac: "M7", ip: "192.168.79.130", name: "A", online: true }, { id: "d8", mac: "M8", ip: "192.168.79.131", name: "B", online: true }], fixed: { ...lan.fixed, M7: { fixed: false }, M8: { fixed: false } } });
  assert.equal(addresses.poolChange(tiny, "130", "130").tooSmall, true);
});

test("the pool card is only offered to someone who may write, and warns before it is applied", () => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, poolOpen: true, poolDraft: { first: "130", last: "180" } };
  const ctx = { t, language: "de", now: NOW, addr, clients: lan.clients, nodes: lan.nodes, backIcon: "" };
  assert.doesNotMatch(addresses.renderAddresses(ctx), /a-poolform/);
  const html = addresses.renderAddresses({ ...ctx, canWrite: true });
  assert.match(html, /a-poolform/);
  assert.match(html, /1 dynamisches Gerät<\/b> hat eine Adresse außerhalb des neuen Bereichs \(Phone\)/);
  assert.match(html, /Neuer Bereich \.130 – \.180: 51 Adressen/);
  assert.match(addresses.renderAddresses({ ...ctx, canWrite: true, addr: { ...addr, poolDraft: { first: "9", last: "5" } } }), /die erste nicht größer als die zweite/);
});

const head = await import(`${base}panel-address-head.js`);
const headAddr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null };
const headDraw = (more = {}, addr = {}) => addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...headAddr, ...addr }, clients: lan.clients, nodes: lan.nodes, ...more });

test("the head counts each zone and names its first free address", () => {
  const m = addresses.addressModel(lan);
  const pool = m.zones.find((z) => z.id === "pool");
  const low = m.zones.find((z) => z.id === "low");
  assert.equal(head.zoneStats(m, pool).used, 2);
  assert.equal(head.zoneStats(m, pool).next, m.firstFree);
  assert.deepEqual(head.zoneStats(m, low), { used: 3, entries: 1, free: 95, next: 2 });
  const full = { ...m, cells: m.cells.map((c) => (c.n <= 99 ? { ...c, state: "dyn", device: {} } : c)) };
  assert.equal(head.zoneStats(full, low).next, null);
  // in a larger network the first free address of the range may be in another block: then the first of this one
  const block = addresses.addressModel({ ...wide, network: { ...wide.network, pool_from: "192.168.6.10" }, block: "192.168.7.0" });
  const range = block.zones.find((z) => z.id === "pool");
  assert.ok(block.firstFree < 0);
  assert.equal(head.zoneStats(block, range).next, 0);
  const taken = { ...block, cells: block.cells.map((c) => (c.n <= range.to ? { ...c, state: "dyn", device: {} } : c)) };
  assert.equal(head.zoneStats(taken, range).next, null);
  // an address the box still keeps for another device is not offered
  const kept = addresses.addressModel({ ...lan, older: [{ ip: "192.168.79.2", mac: "M9", name: "Old" }] });
  assert.equal(head.zoneStats(kept, low).next, 3);
});

test("the head shows the network and its zones, a zone without a free address says so", () => {
  const html = headDraw();
  assert.match(html, /<section class="card nhead" style="--z:3">/);
  assert.match(html, /192\.168\.79\.0\/24/);
  assert.match(html, /<span class="chip ok"><i class="dot on" aria-hidden="true"><\/i>DHCP-Server der Box an<\/span><\/div><div class="nzones">/);
  assert.match(html, /<button class="nfree" data-aip="2" data-k="next-low">Nächste freie <span class="mono">\.2<\/span>/);
  assert.match(html, /data-hl="100-200"/);
  const clients = [...lan.clients, ...Array.from({ length: 98 }, (_, i) => ({ id: `f${i}`, mac: `F${i}`, ip: `192.168.79.${i + 2}`, name: "x", online: true }))];
  const full = addresses.renderAddresses({ t, language: "de", now: NOW, addr: headAddr, clients, nodes: lan.nodes });
  assert.match(full, /Keine Adresse frei/);
  assert.doesNotMatch(full, /data-k="next-low"/);
});

test("the head copes without a DHCP range and with one in another block", () => {
  // a box that reports no range can still be given one
  const bare = { ...lan.network, pool_from: null, pool_to: null };
  const none = headDraw({ canWrite: true }, { network: bare, poolOpen: true });
  assert.match(none, /Ganzes Netz<button class="nlink" data-apool="toggle"/);
  assert.match(none, /id="a-poolform"/);
  assert.doesNotMatch(headDraw({}, { network: bare, poolOpen: true }), /data-apool="toggle"|a-poolform/);
  assert.doesNotMatch(headDraw({ canWrite: true }, { network: { ...bare, dhcp: false }, poolOpen: true }), /data-apool="toggle"|a-poolform/);
  const away = addresses.renderAddresses({ t, language: "de", now: NOW, canWrite: true, addr: { ...headAddr, network: wide.network, fixed: wide.fixed, own: wide.own }, clients: wide.clients, nodes: lan.nodes });
  assert.match(away, /style="--z:2"/);
  assert.match(away, /<b class="long">192\.168\.7\.10 – \.250<\/b>/);
  assert.match(away, /data-apool="toggle"/);
});

test("a network smaller than a /24 offers no free address outside of it", () => {
  const html = headDraw({}, { network: { ...lan.network, mask: "255.255.255.192", pool_from: null, pool_to: null } });
  const next = [...html.matchAll(/class="nfree" data-aip="(\d+)"/g)].map((x) => Number(x[1]));
  assert.ok(next.length && next.every((n) => n <= 62));
});

test("the range is changed from the head, the map shows the new one while it is typed", () => {
  assert.doesNotMatch(headDraw(), /data-apool="toggle"/);
  const closed = headDraw({ canWrite: true }, { poolDraft: { first: "130", last: "180" } });
  assert.match(closed, /data-apool="toggle" data-k="pool-toggle" aria-expanded="false"/);
  assert.doesNotMatch(closed, /a-poolform|nmap[^"]*draft/);
  const open = headDraw({ canWrite: true }, { poolOpen: true, poolDraft: { first: "130", last: "180" } });
  assert.match(open, /id="a-poolform"/);
  assert.match(open, /data-apool="toggle" data-k="pool-close" aria-label="Schließen"/);
  assert.match(open, /class="nmap[^"]*draft/);
  const cell = (n) => open.match(new RegExp(`<button class="nc[^>]*data-aip="${n}"`))[0];
  assert.match(cell(130), /in t/);
  assert.doesNotMatch(cell(100), / in /);
  assert.doesNotMatch(headDraw({ canWrite: true }, { poolOpen: true }), /nmap[^"]*draft/);
  assert.doesNotMatch(headDraw({ canWrite: true }, { poolOpen: true, poolDraft: { first: "9", last: "5" } }), /nmap[^"]*draft/);
});

test("on a phone a zone of the head may wrap its label and never grows wider than the card", async () => {
  const { PANEL_CSS } = await import(`${base}panel-styles.js`);
  assert.match(PANEL_CSS, /\.nz \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.doesNotMatch(PANEL_CSS, /\.nz \.label \{[^}]*nowrap/);
});

test("opening the range form brings it into view", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { poolOpen: false } };
  p._renderAddresses = () => {};
  p._leaveField = () => {};
  const scrolled = [];
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => ({ focus: () => {}, scrollIntoView: (o) => scrolled.push([sel, o.block]) }) } });
  p._onAddressClick({ apool: "toggle" });
  p._onAddressClick({ apool: "toggle" });
  assert.deepEqual(scrolled, [[".npool", "nearest"]]);
});

test("the range form opens and closes by its button and Escape, typing draws the preview", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { sel: null, own: lan.own, poolOpen: false, poolDraft: { first: "1", last: "2" } } };
  let drawn = 0;
  p._renderAddresses = () => drawn++;
  p._update = () => drawn++;
  p._leaveField = () => {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => null } });
  p._onAddressClick({ apool: "toggle" });
  assert.deepEqual([p._state.addr.poolOpen, p._state.addr.poolDraft], [true, null]);
  p._onAddressClick({ apool: "toggle" });
  assert.equal(p._state.addr.poolOpen, false);
  p._onAddressClick({ apool: "toggle" });
  p._onKey({ key: "Escape", target: null, preventDefault: () => {} });
  assert.equal(p._state.addr.poolOpen, false);
  assert.equal(drawn, 4);
  p._onAddressClick({ anet: "192.168.7.0" });
  assert.equal(p._state.addr.block, "192.168.7.0");

  // the page is not drawn under the fingers, but the preview of the range follows what is typed
  const q = Object.create(panel.FritzboxNetworkPanel.prototype);
  const field = { matches: (sel) => sel.includes("#a-pf") };
  const sets = [];
  q._state = { addr: { status: "loading", view: "map" }, data: null };
  Object.defineProperty(q, "_t", { value: t });
  q._set = (id) => sets.push(id);
  q._subTabs = () => "";
  Object.defineProperty(q, "shadowRoot", { value: { activeElement: field, querySelector: () => ({ contains: () => true }) } });
  q._renderAddresses();
  assert.equal(sets.length, 0);
  q._renderAddresses(true);
  assert.deepEqual(sets, ["addresses-view"]);
});

test("the pages are tabs, the internet tab carries the state of the line, the gear of Manage the clean-up count", () => {
  const html = panel.renderNav({ tab: "internet", data: { internet: { connected: false } } }, t);
  const labels = [...html.matchAll(/<button[^>]*>([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Übersicht", "Netzwerk", "Internet", "Box", "Telefon"]);
  assert.match(html, /data-tab="internet" aria-selected="true" aria-label="Internet, Getrennt"/);
  assert.match(html, /<i class="dot " aria-hidden="true"><\/i>/);
  assert.doesNotMatch(html, /data-tab="devices"/);
  const gear = panel.renderManage({ tab: "internet" }, t, 3);
  assert.match(gear, /<button class="iconbtn managebtn" data-tab="devices" data-k="manage" title="Einstellungen, 3 lange offline" aria-label="Einstellungen, 3 lange offline">/);
  assert.match(gear, /<em aria-hidden="true">3<\/em><\/button>$/);
  assert.doesNotMatch(panel.renderManage({ tab: "net" }, t, 0), /<em|aria-current/);
  assert.match(panel.renderManage({ tab: "net" }, t, 0), /aria-label="Einstellungen"/);
  assert.match(panel.renderNav({ tab: "net", data: { internet: { connected: true } } }, t), /<i class="dot on"/);
  assert.doesNotMatch(panel.renderNav({ tab: "net", data: null }, t), /<i class="dot|<em>/);
});

test("the line under the title names the box and its model, the model only once when both are the same", () => {
  assert.equal(panel.boxSubline({ name: "FRITZ!Box 7590", model: "FRITZ!Box 7590" }), "FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "Keller", model: "FRITZ!Box 7590" }), "Keller · FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "", model: "FRITZ!Box 7590" }), "FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "Keller" }), "Keller");
  assert.equal(panel.boxSubline(null), "");
});

const exporter = await import(`${base}panel-export.js`);

test("the rows of the export are the addresses in use, free ones only when asked for", () => {
  const own = { ...lan.own, names: { M3: "Handy Anna" }, notes: { "192.168.79.150": "Garage; Wand" } };
  const m = addresses.addressModel({ ...lan, own });
  const rows = exporter.addressRows(m, own, t, { free: false });
  assert.deepEqual(rows.map((r) => r.ip), ["192.168.79.1", "192.168.79.10", "192.168.79.37", "192.168.79.45", "192.168.79.120", "192.168.79.150", "192.168.79.250"]);
  assert.deepEqual(rows.map((r) => r.kind), ["box", "fixed", "fixed", "planned", "dynamic", "fixed", "reserved"]);
  assert.equal(rows.find((r) => r.ip.endsWith(".120")).name, "Handy Anna");
  assert.equal(rows.find((r) => r.ip.endsWith(".120")).boxName, "Phone");
  assert.equal(exporter.addressRows(m, own, t, { free: true }).length, 254);
});

test("the CSV has a byte order mark, semicolons and quotes where a cell needs them", () => {
  const own = { ...lan.own, notes: { "192.168.79.150": 'Garage; "Wand"' } };
  const m = addresses.addressModel({ ...lan, own });
  const csv = exporter.toCsv(exporter.addressRows(m, own, t, {}), t, { mac: true });
  assert.ok(csv.startsWith("﻿Adresse;Gerät;Art;Status;Hersteller;MAC;Anbindung;Zuletzt online;Gruppe;Bereich;Notiz\r\n"));
  assert.match(csv, /192\.168\.79\.150;Wallbox;Fest;online;;M2;;;;DHCP-Bereich;"Garage; ""Wand"""\r\n/);
  assert.ok(csv.endsWith("\r\n"));
  // texts from devices and users never become a formula in a spreadsheet
  const evil = [{ ip: "=1+1", name: " @SUM(A1)", kindText: "-2", vendor: "+cmd|' /C calc'!A0", mac: "\t=x", note: "fine = text" }];
  const cells = exporter.toCsv(evil, t, { mac: true }).split("\r\n")[1].split(";");
  assert.deepEqual(
    [cells[0], cells[1], cells[2], cells[4], cells[5], cells[10]],
    ["'=1+1", "' @SUM(A1)", "'-2", "'+cmd|' /C calc'!A0", "'\t=x", "fine = text"]
  );
  assert.doesNotMatch(exporter.toCsv(exporter.addressRows(m, own, t, {}), t, { mac: false }), /;MAC;|;M2;/);
});

test("the JSON keeps the network, the numbers and what the user noted", () => {
  const m = addresses.addressModel(lan);
  const json = JSON.parse(exporter.toJson(m, lan.own, exporter.addressRows(m, lan.own, t, {}), { mac: false, now: new Date("2026-11-02T10:00:00Z") }));
  assert.equal(json.network.address, "192.168.79.0/24");
  assert.deepEqual(json.network.dhcp_range, { from: "192.168.79.100", to: "192.168.79.200" });
  assert.equal(json.summary.used, 5);
  assert.equal(json.addresses[1].address, "192.168.79.10");
  assert.equal("mac" in json.addresses[1], false);
  assert.deepEqual(json.own.entries, [{ id: 1, name: "Neu", from: 45, to: 45, kind: "plan", note: "" }]);
  assert.equal(json.generated, "2026-11-02T10:00:00.000Z");
});

test("the file name carries the network and the day", () => {
  const m = addresses.addressModel(lan);
  assert.equal(exporter.fileName(m, "csv", new Date(2026, 10, 2)), "adressraum-192-168-79-0-24-2026-11-02.csv");
});

test("the print sheet is an A4 document with the numbers, the map, the list and no raw markup", () => {
  const own = { ...lan.own, notes: { "192.168.79.150": "<script>x</script>" }, blocks: [{ id: 1, name: "Kameras", from: 60, to: 69, color: "--b2" }] };
  const m = addresses.addressModel({ ...lan, own });
  const html = exporter.printSheet({ m, own, t, language: "de", opts: { map: true, mac: true, poolNames: true }, now: new Date(2026, 10, 2, 14, 35) });
  assert.match(html, /@page \{ size: A4 portrait/);
  assert.match(html, /<h1>Adressen<\/h1>/);
  assert.match(html, /content: "FRITZ!Box · Adressen"/);
  assert.match(html, /Stand 2\. November 2026/);
  assert.equal((html.match(/class="cell /g) ?? []).length >= 256, true);
  assert.match(html, /Kameras/);
  assert.match(html, /Alle Adressen/);
  assert.equal((html.match(/<td class="mono">192\.168\.79\.\d+<\/td>/g) ?? []).length, 256);
  assert.doesNotMatch(html, />online<|>offline<|Zuletzt online/);
  assert.doesNotMatch(html, /<script>x/);
  const lean = exporter.printSheet({ m, own, t, language: "de", opts: { map: false, mac: false }, now: new Date() });
  assert.doesNotMatch(lean, /Karte der Adressen/);
  assert.doesNotMatch(lean, /<th>MAC<\/th>/);
});

const capture = await import(`${base}panel-capture.js`);

test("the capture card offers the interfaces, locks the form while recording and lists the files", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500.pcap", bytes: 2500000, time: "2026-11-04T10:15:00Z", interface: "1lan" }],
    interfaces: [
      { id: "2-1", label: "1. Internetverbindung", group: "internet", slug: "21" },
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan" },
      { id: "1-vap1", label: "vap1", group: "wlan", slug: "1vap1" },
    ],
    url: "/api/fritzbox_network/capture/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, form: capture.captureDefaults(status.limits) };
  const idle = capture.renderCapture(status, ctx);
  assert.match(idle, /<optgroup label="WLAN">.*WLAN 5 GHz \(angenommen\) \(1-vap1\)/s);
  assert.match(idle, /<option value="2-1">1\. Internetverbindung \(2-1\)/);
  assert.equal(capture.defaultInterface(status.interfaces), "1-lan");
  const name = (id, label, band) => capture.interfaceLabel({ id, label, band }, t);
  assert.equal(name("1-eth2", "eth2"), "LAN-Anschluss 3 (1-eth2)");
  assert.equal(name("1-guest5", "guest5"), "Gastnetz 5 GHz (1-guest5)");
  assert.equal(name("1-guest4", "guest4"), "Gastnetz 2,4 GHz (1-guest4)");
  assert.equal(name("1-guest", "guest"), "Gastnetz (1-guest)");
  assert.equal(name("1-vap0", "vap0"), "WLAN 2,4 GHz (angenommen) (1-vap0)");
  assert.equal(name("1-vap1", "vap1", "5ghz"), "WLAN 5 GHz (1-vap1)");
  assert.equal(name("1-vap7", "vap7"), "WLAN-Zugangspunkt 8 (1-vap7)");
  assert.equal(name("1-wg0", "wg0"), "WireGuard-Verbindung 0 (1-wg0)");
  assert.equal(name("3-0", "Routing-Schnittstelle"), "Routing, gesamter Verkehr (3-0)");
  assert.match(idle, /data-act="cap-dl" data-name="1lan_20261104-101500.pcap"/);
  assert.match(idle, /Vorhandene Mitschnitte \(1\)/);
  assert.match(capture.renderCapture({ ...status, files: [] }, ctx), /Vorhandene Mitschnitte \(0\)[\s\S]*Noch keine Aufzeichnungen/);
  assert.doesNotMatch(idle.split("<section")[1], /disabled/); // the card of the ring buffer is another matter

  const busy = capture.renderCapture({ ...status, job: { state: "running", seconds: 60, elapsed: 12, bytes: 1000000 } }, ctx);
  assert.match(busy, /data-act="cap-stop"/);
  assert.match(busy, /<select id="cap-if" disabled[ >]/);
  assert.doesNotMatch(busy, /Ringpuffer läuft/);
  assert.match(idle, /Ein Mitschnitt nimmt genau eine Schnittstelle auf\./);
  assert.doesNotMatch(idle, /Ringpuffer läuft/);

  // a running ring buffer locks the form and says why
  const ringOn = capture.renderCapture({ ...status, ring: { active: true, interface: "1-lan", minutes: 5, max_mb: 100, seconds: 10, bytes: 1 } }, ctx);
  assert.match(ringOn, /<select id="cap-if" disabled[ >]/);
  assert.match(ringOn, /Der Ringpuffer läuft, und die Box nimmt immer nur eines auf\./);
  const withRepeater = { ...status, repeaters: [{ source: "r1", name: "Repeater 6000", interfaces: status.interfaces, job: null, ring: { active: true, minutes: 5, seconds: 10, bytes: 1 } }] };
  assert.match(capture.renderCapture(withRepeater, { ...ctx, form: { ...ctx.form, source: "r1" } }), /Auf Repeater 6000 läuft der Ringpuffer/);

  assert.match(capture.renderCapture("failed", ctx), /nichts gesagt/);
});

test("the capture card narrows to a device and shows the summary of a file", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500-aabbccddee01.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1lan", device: "aabbccddee01" }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const clients = [{ mac: "aa:bb:cc:dd:ee:01", id: "aabbccddee01", name: "Fernseher" }];
  const summary = {
    name: status.files[0].name,
    data: { packets: 4, bytes: 4000, seconds: 3, protocols: { udp: 4 }, flows: [{ a: "192.168.1.10", b: "8.8.8.8", a_name: "Fernseher", b_name: null, protocol: "udp", port: 53, bytes: 900, packets: 2 }], dns: [{ name: "example.org", count: 2 }] },
  };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, summary, form: { ...capture.captureDefaults(status.limits), mac: "aa:bb:cc:dd:ee:01" } });
  assert.match(html, /id="cap-dev" [^>]*value="Fernseher"/);
  assert.match(html, /<span class="chip">Fernseher<\/span>/);
  assert.match(html, /<b>Fernseher<\/b><code>192\.168\.1\.10<\/code>[\s\S]*<b>8\.8\.8\.8<\/b><code>ohne Namen<\/code>/);
  assert.match(html, /example\.org/);
  assert.match(html, /Auf der Internetseite/);
});

test("a kept capture tells packets, duration, why it ended and where it came from; a failed one stays listed", () => {
  const status = {
    job: null,
    files: [
      { name: "30_20261128-101500-ring.pcap", bytes: 5000, time: "2026-11-28T10:15:00Z", interface: "30", interface_id: "3-0", device: "aabbccddee02", device_name: "Drucker", ring: true, trigger: "binary_sensor.nas", reason: null, packets: 1234, seconds: 125.4, recording: false },
      { name: "1lan_20261128-090000.pcap", bytes: 900, time: "2026-11-28T09:00:00Z", interface: "1lan", interface_id: "1-lan", device: null, ring: false, reason: "error", packets: 3, seconds: 12, recording: false },
      { name: "1lan_20261128-110000.pcap", bytes: 24, time: "2026-11-28T11:00:00Z", interface: "1lan", device: null, ring: false, recording: true },
    ],
    failures: [{ id: "abc123", time: "2026-11-28T10:30:00Z", interface: "1-lan", device: "aabbccddee01", device_name: "Fernseher", ring: false, trigger: null, error: "the device sent or received nothing in that time" }],
    interfaces: [
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan" },
      { id: "3-0", label: "Routing-Schnittstelle", group: "routing", slug: "30" },
    ],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) });
  assert.match(html, /<b>Routing, gesamter Verkehr<\/b><code>3-0<\/code>/); // the id of the box from the details
  assert.match(html, /Ringpuffer, durch binary_sensor\.nas/);
  assert.match(html, /<span class="chip">Drucker<\/span>/); // the name kept with the capture, the device is gone
  assert.match(html, /1\.234 Pakete/);
  assert.match(html, /2 Min\. 5 s/);
  assert.match(html, /<span class="chip warn">abgebrochen<\/span>/);
  assert.match(html, /<span class="chip bad">fehlgeschlagen<\/span>[\s\S]*Fernseher[\s\S]*nothing in that time/);
  assert.match(html, /data-act="cap-dismiss" data-id="abc123"/);
  assert.match(html, /Vorhandene Mitschnitte \(3\)/);
  // the one that records has no buttons yet
  assert.match(html, /<span class="chip info">läuft<\/span>/);
  assert.doesNotMatch(html, /data-name="1lan_20261128-110000\.pcap"/);
  // newest first, the failed one between the files
  const order = capture.captureItems(status).map((i) => i.item.name ?? i.item.id);
  assert.deepEqual(order, ["1lan_20261128-110000.pcap", "abc123", "30_20261128-101500-ring.pcap", "1lan_20261128-090000.pcap"]);
  assert.equal(capture.captureSpan(12.4, t.inet.capture), "12 s");
  assert.equal(capture.captureSpan(null, t.inet.capture), "");
  const english = texts.panelTexts("en");
  assert.match(capture.renderCapture(status, { t: english, language: "en", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) }), /1,234 packets[\s\S]*2 min 5 s/);
});

test("the capture page reads again quickly while recording and now and then otherwise", () => {
  assert.equal(capture.captureRefreshMs({ job: { state: "running" } }), 1000);
  assert.equal(capture.captureRefreshMs({ job: { state: "done" }, ring: { active: true } }), 3000);
  assert.equal(capture.captureRefreshMs({ job: null, ring: { active: false } }), 15000);
  assert.equal(capture.captureRefreshMs("failed"), 15000);
});

const check = await import(`${base}panel-check.js`);

test("the connection card shows the steps as tiles and names what to look at", () => {
  const empty = { enabled: false, interval: 300, steps: ["box", "internet", "dns", "web", "ipv6"], samples: [] };
  const ctx = { t, language: "de", now: 0 };
  assert.match(check.renderConnection(null, empty, ctx), /Verbindung prüfen/);
  assert.match(check.renderConnection("running", empty, ctx), /data-act="check-run" data-k="check-run" disabled/);
  const result = {
    verdict: "dns",
    steps: [
      { key: "box", ok: true, ms: 3.2, error: null },
      { key: "internet", ok: true, ms: 12, error: null },
      { key: "dns", ok: false, ms: null, error: "timeout" },
      { key: "web", ok: false, ms: null, error: "timeout" },
      { key: "ipv6", ok: false, ms: null, error: "timeout" },
    ],
  };
  const html = check.renderConnection(result, empty, ctx);
  assert.match(html, /3.2 ms/);
  assert.match(html, /fehlgeschlagen \(timeout\)/);
  assert.match(html, /Namensserver/);
  assert.match(html, /<b>nicht verfügbar<\/b>/);
  assert.match(html, /class="checktile off" title="[^"]*kein Fehler/);
  assert.equal((html.match(/<details class="explain"/g) ?? []).length, 1); // the two notes are one
  assert.match(check.renderConnection("failed", empty, ctx), /nicht gelaufen/);
});

const logPage = await import(`${base}panel-log.js`);

test("the event log shows the messages newest first and marks the chosen group", () => {
  const log = { events: [{ id: "1", group: "wlan", date: "04.11.26", time: "09:00:00", msg: "Gerät angemeldet" }] };
  const html = logPage.renderLog(log, { t, group: "wlan" });
  assert.match(html, /Gerät angemeldet/);
  assert.match(html, /04\.11\.26 09:00:00 · WLAN/);
  // a radio group: the chosen one carries aria-checked, not aria-pressed
  assert.match(html, /<button role="radio" aria-checked="true" data-log-group="wlan" data-k="log-g-wlan">WLAN/);
  assert.doesNotMatch(html, /role="radio"[^>]*aria-pressed/);
  assert.match(logPage.renderLog({ events: [] }, { t, group: "" }), /Keine Meldungen/);
  assert.match(logPage.renderLog("failed", { t, group: "" }), /nicht geliefert/);
  assert.match(logPage.renderLog(null, { t, group: "" }), new RegExp(t.loading));
});


test("the gear of Manage is the current page on all of its pages, and each page has the switch between them", () => {
  for (const tab of ["cleanup", "filter", "migrate"]) {
    assert.match(panel.renderManage({ tab }, t, 0), /data-tab="devices" data-k="manage" aria-current="page"/);
    const nav = panel.renderNav({ tab, data: null }, t);
    assert.doesNotMatch(nav, /data-tab="(devices|cleanup|filter)"|aria-selected="true"/);
    // no tab of the bar is open: the first one is in the tab order, so the bar can still be reached
    assert.match(nav, /^<button role="tab" tabindex="0" data-tab="overview"/);
    assert.equal([...nav.matchAll(/tabindex="0"/g)].length, 1);
  }
  assert.doesNotMatch(panel.renderManage({ tab: "net" }, t, 0), /aria-current/);

  // tabs carry aria-selected only, never aria-pressed
  const switchBar = panel.renderSubTabs("cleanup", t);
  assert.match(switchBar, /data-tab="filter" aria-selected="false" data-k="sub-filter"><span class="sname">Einbinden/);
  assert.match(switchBar, /data-tab="cleanup" aria-selected="true" data-k="sub-cleanup"><span class="sname">Aufräumen/);
  assert.doesNotMatch(switchBar, /aria-pressed/);
  assert.deepEqual(panel.TAB_GROUPS.devices, ["filter", "cleanup", "migrate", "look", "about"]);
});

const radioPage = await import(`${base}panel-radio.js`);

test("the radio check lists the radios with their load and counts the weak devices and links", () => {
  const radioData = {
    nodes: [
      { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 100, utilization: 88, noise_dbm: -95 }, "2_4ghz": { channel: 6, utilization: 20, noise_dbm: -90 } }, uplink: null },
      { mac: "bb", name: "Flur", role: "slave", radios: { "5ghz": { channel: 100, utilization: 10, noise_dbm: -96 } }, uplink: { type: "wlan", band: "5ghz", signal_dbm: -80 } },
    ],
    clients: [
      { mac: "01", online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", rate_download: 100, rate_upload: 100, max_rate_download: 1000, max_rate_upload: 1000 },
      { mac: "02", online: true, ap_mac: "aa", link_type: "lan" },
      { mac: "03", online: false, ap_mac: "aa", link_type: "wlan", band: "5ghz" },
    ],
  };
  const check = radioPage.radioCheck(radioData);
  const box = check.nodes[0];
  assert.deepEqual(box.radios.map((r) => [r.band, r.level, r.devices]), [["5ghz", "bad", 1], ["2_4ghz", "ok", 0]]);
  assert.equal(box.wired, 1);
  assert.equal(check.nodes[1].uplinkWeak, true);
  assert.ok(check.issues >= 2);
  assert.equal(radioPage.utilizationLevel(70), "warn");
  assert.equal(radioPage.utilizationLevel(null), "ok");

  const html = radioPage.renderRadio(radioData, { t, language: "de" });
  assert.match(html, /Funk-Check/);
  assert.match(html, /Flur<\/b>\s*<span class="chip warn">per WLAN angebunden, 5 GHz, -80 dBm<\/span><\/div>/); // no empty note after it
  assert.match(html, /Kanal 100 · Rauschen -95 dBm · 1 Gerät</);
  assert.match(html, /88 %/);
  assert.match(html, /Funkmodul ist zu 88 % ausgelastet/); // each finding is said, not only counted
  assert.match(html, /Flur: Der Repeater hängt per schwachem WLAN \(-80 dBm\)/);
  assert.equal(radioPage.renderRadio({ nodes: [], clients: [] }, { t, language: "de" }), "");
  assert.match(radioPage.renderRadio({ nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95 } } }], clients: [] }, { t, language: "de" }), /fällt nichts auf/);
});

test("the event log marks what stands out, counts the last 24 hours and narrows to one kind", () => {
  const NOW_LOG = new Date(2026, 10, 4, 14, 0, 0).getTime();
  const events = [
    { id: "1", group: "wlan", date: "04.11.26", time: "13:29:39", msg: "Temporärer Kanalwechsel (Zero Wait DFS) wegen Radar" },
    { id: "2", group: "wlan", date: "03.11.26", time: "19:24:11", msg: "Radar wurde auf Kanal 100 erkannt" },
    { id: "3", group: "wlan", date: "01.11.26", time: "08:00:00", msg: "Radar wurde auf Kanal 52 erkannt" },
    { id: "4", group: "net", date: "04.11.26", time: "03:12:13", msg: "IPv6-Präfix wurde erfolgreich aktualisiert." },
    { id: "5", group: "sys", date: "04.11.26", time: "13:43:13", msg: "Anmeldung des Benutzers anna an der Benutzeroberfläche." },
    { id: "6", group: "sys", date: "04.11.26", time: "13:50:00", msg: "Die Anmeldung des Benutzers bob ist fehlgeschlagen." },
  ];
  assert.equal(logPage.classify(events[3].msg), "prefix");
  assert.equal(logPage.classify(events[4].msg), null);
  assert.equal(logPage.classify(events[5].msg), "login");
  assert.ok(logPage.eventTime(events[0]) > logPage.eventTime(events[1]));
  assert.ok(Number.isNaN(logPage.eventTime({ date: "x", time: "y" })));

  const marks = Object.fromEntries(logPage.logHighlights(events, NOW_LOG).map((m) => [m.id, [m.total, m.recent]]));
  assert.deepEqual(marks.radar, [3, 2]);
  assert.deepEqual(marks.login, [1, 1]);
  assert.equal(marks.dsl, undefined);

  const all = logPage.renderLog({ events }, { t, group: "", now: NOW_LOG });
  assert.match(all, /2 Radar-Ereignisse \(24 h\)/);
  assert.match(all, /data-log-kind="radar" data-k="log-k-radar" aria-pressed="false"/);
  const narrowed = logPage.renderLog({ events }, { t, group: "", kind: "radar", now: NOW_LOG });
  assert.match(narrowed, /data-log-kind="radar" data-k="log-k-radar" aria-pressed="true"/);
  assert.doesNotMatch(narrowed, /Präfix wurde/);
  assert.match(narrowed, /Kanal 52/);
});

const latencyPage = await import(`${base}panel-latency.js`);

test("the course of the connection is put into 15 minute buckets by the worst result", () => {
  const steps = ["box", "internet", "dns", "web", "ipv6"];
  const now = 1_793_000_000;
  const at = (minutesAgo, ...ms) => [now - minutesAgo * 60, ...ms];
  const samples = [
    at(5, 3, 12, 20, 80, 30),
    at(4, 3, 12, 400, 80, null), // dns slow, no IPv6
    at(40, 3, null, null, null, null), // the internet was gone
  ];
  const dns = latencyPage.latencyBuckets(samples, steps, "dns", now);
  assert.equal(dns.length, 96);
  const slow = dns.filter((b) => b.state === "slow");
  assert.equal(slow.length, 1); // the two runs of a quarter of an hour make one bar: the worse one counts
  assert.equal(slow[0].ms, 400);
  assert.equal(dns.filter((b) => b.state === "fail").length, 1);
  assert.equal(dns.filter((b) => b.state === "none").length, 94);

  const ipv6 = latencyPage.latencyBuckets(samples, steps, "ipv6", now);
  assert.equal(ipv6.filter((b) => b.state === "fail").length, 0); // an absent IPv6 is not a failure

  const summary = latencyPage.latencySummary(samples.sort((a, b) => a[0] - b[0]), steps, "internet");
  assert.deepEqual(summary, { last: 12, median: 12, failed: 1, runs: 3 });
});

test("the course has a switch, previews itself when off and draws a strip per step", () => {
  const base = { enabled: false, interval: 300, steps: ["box", "internet", "dns", "web", "ipv6"], samples: [] };
  const ctx = { t, language: "de", now: 1_793_000_000 };
  assert.match(latencyPage.latencySwitch(base, t), /aria-checked="false"[^>]*data-act="latency-switch" data-on="1"/);
  assert.match(latencyPage.latencySwitch(base, t), /Aufzeichnung aus/);
  const off = latencyPage.latencyBody(base, ctx);
  assert.match(off, /So sähe der Verlauf aus/);
  assert.match(off, /alle 5 Minuten 1\.1\.1\.1/);
  assert.equal((off.match(/<svg class="latstrip"/g) ?? []).length, 3);
  assert.match(latencyPage.latencyBody({ ...base, enabled: true }, ctx), /Aufzeichnung läuft/);
  const on = { ...base, enabled: true, samples: [[1_792_999_700, 3, 12, 20, 80, null]] };
  assert.match(latencyPage.latencySwitch(on, t), /aria-checked="true"[^>]*data-on="0"/);
  assert.match(latencyPage.latencySwitch(on, t), /Aufzeichnung an · alle 5 Min\./);
  const body = latencyPage.latencyBody(on, ctx);
  assert.equal((body.match(/<svg class="latstrip"/g) ?? []).length, 5);
  assert.match(body, /zuletzt 12 ms/);
  assert.match(body, /15 Minuten je Balken/);
  assert.match(latencyPage.latencyBody(on, { ...ctx, range: "days3" }), /3 Tage, 45 Minuten je Balken/);
  assert.match(latencyPage.latencyBody("failed", ctx), /nicht gelesen/);
  assert.match(latencyPage.latencyHint(on, t), /alle 5 Minuten/);
  const section = latencyPage.latencySection(on, { ...ctx, range: "days3" });
  assert.match(section, /data-act="latency-range" data-range="days3" aria-pressed="true"/);
  assert.doesNotMatch(latencyPage.latencySection(base, ctx), /latency-range/);
});

test("three days are 96 bars of 45 minutes", () => {
  const steps = ["box", "internet", "dns", "web", "ipv6"];
  const now = 1_793_000_000;
  const samples = [[now - 2 * 86400, 3, null, 20, 80, 30], [now - 60, 3, 12, 20, 80, 30]];
  const day = latencyPage.latencyBuckets(samples, steps, "internet", now);
  assert.equal(day.filter((b) => b.state !== "none").length, 1);
  const days = latencyPage.latencyBuckets(samples, steps, "internet", now, latencyPage.RANGES.days3.bucket);
  assert.equal(days.length, 96);
  assert.equal(days.filter((b) => b.state === "fail").length, 1);
  assert.equal(days.filter((b) => b.state === "ok").length, 1);
  // the bars cover three days, not more: each is 45 minutes, and the run of two days ago stands a third in
  assert.deepEqual(latencyPage.RANGES.days3, { bucket: 45 * 60, seconds: 3 * 86400 });
  assert.equal(days[1].from - days[0].from, 45 * 60);
  const at = days.findIndex((b) => b.state === "fail");
  assert.ok(at >= 30 && at <= 33, `bar ${at}`);
});

test("the capture list names the Wi-Fi access points after their band and offers to find it", () => {
  const status = {
    job: null,
    files: [{ name: "1vap1_20261104-101500.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1vap1", device: null }],
    interfaces: [
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null },
      { id: "1-vap0", label: "vap0", group: "wlan", slug: "1vap0", band: "2_4ghz" },
      { id: "1-vap1", label: "vap1", group: "wlan", slug: "1vap1", band: "5ghz" },
    ],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<option value="1-vap0">WLAN 2,4 GHz \(1-vap0\)/);
  assert.match(html, /<option value="1-lan">Gesamtes Heimnetz \(1-lan\)/); // no band known: the name of the box
  assert.match(html, /<b>WLAN 5 GHz<\/b><code>1-vap1<\/code>/); // also in the list of the files
  assert.match(html, /data-act="cap-detect">WLAN-Bänder erkennen/);

  assert.match(capture.renderCapture(status, { ...ctx, detecting: true }), /data-act="cap-detect" disabled>Erkenne/);
  const noPoints = { ...status, interfaces: status.interfaces.filter((i) => i.id === "1-lan") };
  assert.doesNotMatch(capture.renderCapture(noPoints, ctx), /cap-detect/); // nothing to detect on a box without them
});

test("the ring buffer card starts it, shows what it holds and blocks the other recording", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500-ring.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1lan", device: null, ring: true }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_min_minutes: 1, ring_max_minutes: 30, ring_minutes: 5, ring_max_mb: 500, ring_mb: 100 },
    ring: { active: false },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "", device: null },
    ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 30 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), ringForm: capture.ringDefaults(status) };
  const idle = capture.renderCapture(status, ctx);
  assert.match(idle, /data-act="cap-ring-start">Ringpuffer starten/);
  assert.match(idle, /binary_sensor\.nas/);
  assert.match(idle, /<span class="chip">Ringpuffer<\/span>/); // the saved file says where it came from
  const on = { ...status, ring: { active: true, interface: "1-lan", minutes: 5, max_mb: 100, seconds: 150, bytes: 4096, error: null } };
  const running = capture.renderCapture(on, ctx);
  assert.match(running, /data-act="cap-ring-save">Jetzt sichern/);
  assert.match(running, /data-act="cap-ring-stop"/);
  assert.match(running, /data-act="cap-start" disabled/); // the box records one thing at a time
  assert.match(capture.renderCapture({ ...status, job: { state: "running", interface: "1-lan", seconds: 60, elapsed: 3, bytes: 1, max_bytes: 5 } }, ctx), /data-act="cap-ring-start" disabled/);
});

const vpnPage = await import(`${base}panel-vpn.js`);
const routesPage = await import(`${base}panel-routes.js`);

const vpnData = {
  vpn: [
    { key: "a", uid: "a", name: "Haus <b>", kind: "site", enabled: true, connected: true, since: 1000, remote_net: "192.0.2.0/24", remote_endpoint: "198.51.100.9:13729" },
    { key: "b", uid: "b", name: "Handy", kind: "device", enabled: true, connected: false, since: null, remote_net: "192.0.2.201/32", remote_endpoint: null },
    { key: "c", uid: "c", name: "Tablet", kind: "device", enabled: false, connected: false, since: null, remote_net: null, remote_endpoint: null },
  ],
  clients: [
    { name: "Handy", ip: "192.0.2.201", online: true, vpn: true },
    { name: "TV", ip: "192.0.2.5", online: true, vpn: false },
  ],
};

test("the VPN page is a page of the internet tab, offered only where the box tells its connections", () => {
  assert.doesNotMatch(panel.renderNav({ tab: "net", data: vpnData }, t), /data-tab="vpn"/);
  assert.match(panel.renderNav({ tab: "vpn", data: vpnData }, t), /data-tab="internet" aria-selected="true"/);
  assert.match(panel.renderSubTabs("internet", t, { data: vpnData }), /data-tab="vpn"[^>]*>VPN/);
  assert.doesNotMatch(panel.renderSubTabs("internet", t, { data: { vpn: null } }), /data-tab="vpn"/);
  assert.deepEqual(shared.routeFromHash("#/vpn"), { tab: "vpn", device: null });
});

test("a connection is up, on but not connected, or off", () => {
  const m = vpnPage.vpnModel(vpnData);
  assert.deepEqual(m.connections.map((c) => c.state), ["up", "idle", "off"]);
  assert.equal(m.up, 1);
  assert.equal(m.enabled, 2);
  assert.equal(m.remote.length, 1);
});

test("the VPN page lists devices and sites with their state and escapes names", () => {
  const html = vpnPage.renderVpn(vpnData, { t, now: 8200 });
  assert.match(html, /1 von 3/);
  assert.match(html, /Haus &lt;b&gt;/);
  assert.doesNotMatch(html, /Haus <b>/);
  assert.match(html, /verbunden seit 2 Std\./);
  assert.match(html, /von 198\.51\.100\.9:13729/);
  assert.match(html, /Ein, nicht verbunden/);
  assert.match(html, /Geräte im Heimnetz per VPN/);
});

test("the VPN page draws one bar per connection with sessions, switched-off times and the share connected", () => {
  const stats = { sessions: [[2000, 3000], [5000, null]], enabled_periods: [[1000, 4000], [4500, null]], tracked_since: 1000 };
  const segs = vpnPage.vpnSegments(stats, 0, 6000);
  assert.deepEqual(segs, [[0, 1000, "none"], [1000, 2000, "idle"], [2000, 3000, "up"], [3000, 4000, "idle"], [4000, 4500, "off"], [4500, 5000, "idle"], [5000, 6000, "up"]]);
  // 2000 of the 5000 recorded seconds stood
  assert.equal(vpnPage.vpnShare(segs), 40);
  assert.equal(vpnPage.vpnShare([[0, 10, "none"]]), null);
  // without notes of the switch the whole recorded time counts as on
  assert.deepEqual(vpnPage.vpnSegments({ sessions: [[10, 20]], tracked_since: 0 }, 0, 30), [[0, 10, "idle"], [10, 20, "up"], [20, 30, "idle"]]);
  const data = { ...vpnData, vpn: vpnData.vpn.map((c, i) => ({ ...c, stats: { ...stats, tracked_since: 8000 - 3600 * (i + 1) } })) };
  const vpnHistory = Object.fromEntries(data.vpn.map((c) => [c.key, stats]));
  // until the sessions are read the chart says so
  assert.match(vpnPage.renderVpn(data, { t, now: 8200, vpnRange: "day" }), /Lädt|Wird geladen|Loading|Lade/i);
  const html = vpnPage.renderVpn(data, { t, now: 8200, vpnRange: "day", vpnHistory });
  assert.equal((html.match(/class="vbar"/g) ?? []).length, 3);
  assert.match(html, /data-vrange="week" aria-pressed="false"/);
  assert.match(html, /data-vrange="day" aria-pressed="true"/);
  assert.match(html, /% verbunden/);
  assert.match(html, /Haus &lt;b&gt;/);
  assert.doesNotMatch(vpnPage.renderVpn(vpnData, { t, now: 8200 }), /class="vbar"/);
});

test("the VPN page says so where the box tells nothing or has no connection", () => {
  assert.match(vpnPage.renderVpn({ vpn: null }, { t, now: 0 }), /nennt ihre VPN-Verbindungen nicht/);
  assert.match(vpnPage.renderVpn({ vpn: [] }, { t, now: 0 }), /Keine WireGuard-Verbindung/);
});

test("the VPN page offers the switch only with the right to write and for connections the box lets us change", () => {
  const data = { ...vpnData, vpn: vpnData.vpn.map((c, i) => ({ ...c, editable: i !== 2 })) };
  const rw = vpnPage.renderVpn(data, { t, now: 0, canWrite: true });
  assert.match(rw, /role="switch" aria-checked="true" aria-label="[^"]*eingeschaltet" title="Ausschalten" data-act="vpn-switch" data-k="vpn-sw-[^"]*" data-key="a" data-on="0"/);
  assert.match(rw, /data-act="vpn-switch" data-k="vpn-sw-[^"]*" data-key="b"/);
  assert.doesNotMatch(rw, /data-act="vpn-switch" data-k="vpn-sw-[^"]*" data-key="c"/);
  assert.equal((rw.match(/data-act="vpn-switch"/g) ?? []).length, 2);
  assert.doesNotMatch(vpnPage.renderVpn(data, { t, now: 0, canWrite: false }), /vpn-switch/);
  const off = vpnPage.renderVpn({ ...data, vpn: [{ ...data.vpn[0], enabled: false, connected: false, editable: true }] }, { t, now: 0, canWrite: true });
  assert.match(off, /aria-checked="false"[^>]*title="Einschalten"[^>]*data-on="1"/);
  assert.match(vpnPage.renderVpn(data, { t, now: 0, canWrite: true, busy: new Set(["a"]) }), /data-key="a" data-on="0" disabled/);
});

const routeRows = {
  entries: [
    { network: "10.8.0.0/24", gateway: "192.0.2.5", interface: "LanHostConfigManagement1", metric: 0, enabled: true, device_id: "aabbccddee01", device_name: "Pi <b>", gateway_online: true },
    { network: "192.168.2.0/24", gateway: "192.0.2.20", interface: "LanHostConfigManagement1", metric: 10, enabled: true, device_id: "aabbccddee02", device_name: "Keller", gateway_online: false },
    { network: "172.16.0.0/16", gateway: "192.0.2.99", interface: null, metric: 20, enabled: false, device_id: null, device_name: null, gateway_online: null },
  ],
};

test("the routes page is a page of the network tab, reached by #/routes", () => {
  assert.deepEqual(shared.routeFromHash("#/routes"), { tab: "routes", device: null });
  assert.match(panel.renderNav({ tab: "routes", data: {} }, t), /data-tab="net" aria-selected="true"/);
  const tabs = panel.renderSubTabs("routes", t, { data: {} });
  assert.match(tabs, /data-tab="routes" aria-selected="true"[^>]*>Routen/);
  assert.match(tabs, /data-tab="addresses" aria-selected="false"/);
});

test("the routes page counts the routes and warns where the gateway is offline", () => {
  const m = routesPage.routesModel(routeRows.entries);
  assert.deepEqual(m.routes.map((r) => r.state), ["on", "down", "off"]);
  assert.equal(m.on, 2);
  assert.equal(m.down.length, 1);
  const html = routesPage.renderRoutes(routeRows, { t, subTabs: "<i>tabs</i>" });
  assert.match(html, /^<div class="phead"><div class="pheadrow"><i>tabs<\/i>/);
  assert.match(html, /Keller ist offline\. Der Verkehr an 192\.168\.2\.0\/24 geht ins Leere/);
  assert.match(html, /href="#\/device\/aabbccddee01">Pi &lt;b&gt;<\/a>/);
  assert.match(html, /172\.16\.0\.0\/16[\s\S]*192\.0\.2\.99[\s\S]*Metrik 20/);
  assert.equal((html.match(/chip bad/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Pi <b>/);
  // without the right to write there is nothing to switch or delete, only to select
  assert.doesNotMatch(html, /route-switch|route-delete/);
  assert.equal((html.match(/data-act="route-pick"/g) ?? []).length, 3);
});

test("the routes page switches a route by its network, only with the right to write", () => {
  const rw = routesPage.renderRoutes(routeRows, { t, canWrite: true });
  assert.match(rw, /role="switch" aria-checked="true" aria-label="Route zu 10\.8\.0\.0\/24 eingeschaltet" title="Ausschalten" data-act="route-switch" data-k="route-sw-[^"]*" data-network="10\.8\.0\.0\/24" data-on="0"/);
  assert.match(rw, /aria-checked="false"[^>]*data-network="172\.16\.0\.0\/16" data-on="1"/);
  // a switch and a delete button in each row, none in the detail
  assert.equal((rw.match(/data-act="route-switch"/g) ?? []).length, 3);
  assert.equal((rw.match(/data-act="route-delete"/g) ?? []).length, 3);
  assert.match(routesPage.renderRoutes(routeRows, { t, canWrite: true, busy: new Set(["10.8.0.0/24"]) }), /data-network="10\.8\.0\.0\/24" data-on="0" disabled>/);
});

const HOME = { network: "192.168.178.0/24", box: "192.168.178.1" };

test("the form of a new route keeps the rules of the server", () => {
  const cases = [
    ["10.9.0.0/24", "192.168.178.5", "10", "ok"],
    ["10.9.0.7", "192.168.178.5", "0", "ok"],
    ["abc", "192.168.178.5", "10", "invalid_network"],
    ["10.9.0.1/24", "192.168.178.5", "10", "invalid_network"],
    ["127.0.0.0/8", "192.168.178.5", "10", "invalid_network"],
    ["224.0.0.0/4", "192.168.178.5", "10", "invalid_network"],
    ["0.0.0.0/0", "192.168.178.5", "10", "all_traffic"],
    ["192.168.178.0/25", "192.168.178.5", "10", "overlaps_home"],
    ["192.168.0.0/16", "192.168.178.5", "10", "overlaps_home"],
    ["10.9.0.0/24", "nope", "10", "invalid_gateway"],
    ["10.9.0.0/24", "10.1.1.1", "10", "gateway_outside"],
    ["10.9.0.0/24", "192.168.178.1", "10", "gateway_is_box"],
    ["172.16.0.0/16", "192.168.178.5", "10", "duplicate"],
    ["10.9.0.0/24", "192.168.178.5", "-1", "invalid_metric"],
    ["10.9.0.0/24", "192.168.178.5", "70000", "invalid_metric"],
    ["10.9.0.0/24", "192.168.178.5", "", "invalid_metric"],
  ];
  for (const [network, gateway, metric, code] of cases) {
    assert.equal(routesPage.checkRoute({ network, gateway, metric }, routeRows.entries, HOME)?.code, code, `${network} via ${gateway} metric ${metric}`);
  }
  // nothing to say while the form is empty, and nothing to check without the home network
  assert.equal(routesPage.checkRoute({ network: "", gateway: "", metric: "10" }, [], HOME), null);
  assert.equal(routesPage.checkRoute({ network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" }, [], null).code, "home_unknown");
  const offline = routesPage.checkRoute({ network: "10.9.0.0/24", gateway: "192.168.178.20", metric: "10" }, [], HOME, [{ ip: "192.168.178.20", name: "Keller", online: false }]);
  assert.deepEqual([offline.tone, offline.code, offline.name], ["warn", "offline", "Keller"]);
});

test("the routes page offers adding and deleting only with the right to write and a known home network", () => {
  const withHome = { ...routeRows, home: HOME };
  const rw = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [] });
  assert.match(rw, /data-act="route-new"/);
  assert.match(rw, /data-act="route-delete" data-network="10\.8\.0\.0\/24"/);
  const ro = routesPage.renderRoutes(withHome, { t, canWrite: false, clients: [] });
  assert.doesNotMatch(ro, /route-new|route-delete/);
  // without the home network nothing can be checked: no form, and the page says why
  const blind = routesPage.renderRoutes(routeRows, { t, canWrite: true, clients: [] });
  assert.doesNotMatch(blind, /route-new/);
  assert.match(blind, /nennt ihr Heimnetz nicht/);
});

test("the form shows the check while the user types and blocks the button for a refused route", () => {
  const withHome = { ...routeRows, home: HOME };
  const ctx = { t, canWrite: true, clients: [{ ip: "192.168.178.5", name: "Pi <b>", online: true }] };
  const refused = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "0.0.0.0/0", gateway: "192.168.178.5", metric: "10" } });
  assert.match(refused, /class="routemsg bad"[^>]*>Eine Route für alles/);
  assert.match(refused, /data-act="route-add" disabled/);
  assert.doesNotMatch(refused, /data-act="route-new"/); // the form is open: no second button
  const fine = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" } });
  assert.match(fine, /class="routemsg ok"[^>]*>Verkehr an 10\.9\.0\.0\/24 geht künftig über 192\.168\.178\.5/);
  assert.match(fine, /data-act="route-add">Anlegen/);
  assert.match(fine, /<option value="192\.168\.178\.5">Pi &lt;b&gt;<\/option>/);
  const empty = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "", gateway: "", metric: "10" } });
  assert.match(empty, /data-act="route-add" disabled/);
  const busy = routesPage.renderRoutes(withHome, { ...ctx, adding: true, draft: { network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" } });
  assert.match(busy, /data-act="route-add" disabled/);
});

test("the detail of a route shows the way of the traffic for the selected route", () => {
  const withHome = { ...routeRows, home: HOME };
  const html = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "192.168.2.0/24" });
  // the first route is selected where the selection names none; here it is the second
  assert.match(html, /<li class="routerow down" aria-current="true">/);
  assert.equal((html.match(/aria-current="true"/g) ?? []).length, 1);
  assert.match(html, /class="rnode"><b>Heimnetz<\/b><small class="mono">192\.168\.178\.0\/24/);
  assert.match(html, /class="rnode"><b>FRITZ!Box<\/b><small class="mono">192\.168\.178\.1/);
  assert.match(html, /class="rnode gw down"><b>Keller<\/b>/); // the gateway is offline
  assert.match(html, /class="rnode dst"><b class="mono">192\.168\.2\.0\/24<\/b>/);
  assert.match(html, /<button class="iconbtn del" data-act="route-delete" data-network="192\.168\.2\.0\/24" title="Löschen" aria-label="Löschen">/);
  const first = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [] });
  assert.match(first, /class="rnode gw "><b>Pi &lt;b&gt;<\/b>/);
  // a switched-off route draws a dashed gateway and grey links
  const off = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "172.16.0.0/16" });
  assert.match(off, /class="rnode gw off"><b>192\.0\.2\.99<\/b><small>kein bekanntes Gerät<\/small>/);
  assert.match(off, /class="rlink off"><span>aus<\/span>/);
});

test("a gateway that is no device of the list is shown by its address once, and without the rows that need a device", () => {
  const withHome = { ...routeRows, home: HOME };
  const html = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "172.16.0.0/16" });
  const detail = html.slice(html.indexOf('class="card sec routedetail"'));
  // the address in the box and in the row, not twice in each
  assert.equal((detail.match(/192\.0\.2\.99/g) ?? []).length, 2);
  assert.match(detail, /Gateway<\/dt><dd><span class="mono">192\.0\.2\.99<\/span><br><span class="muted">kein bekanntes Gerät<\/span>/);
  assert.doesNotMatch(detail, /Feste Adresse/);
  // the usual interface is no news, another one is
  assert.doesNotMatch(detail, /Schnittstelle/);
  const other = { ...withHome, entries: withHome.entries.map((e) => ({ ...e, interface: "Other1" })) };
  assert.match(routesPage.renderRoutes(other, { t, canWrite: true, clients: [] }), /Schnittstelle<\/dt><dd class="mono">Other1/);
  assert.doesNotMatch(html, /Eingeschaltet|Ausgeschaltet/); // the switch says it
});

test("the detail warns where the gateway has no fixed address and says nothing where that is not known", () => {
  const withHome = { ...routeRows, home: HOME };
  const entries = withHome.entries.map((e, i) => ({ ...e, device_mac: i === 0 ? "aa:bb:cc:dd:ee:01" : null }));
  const ctx = { t, canWrite: true, clients: [], sel: "10.8.0.0/24" };
  const page = (fixed) => routesPage.renderRoutes({ ...withHome, entries }, { ...ctx, fixed });
  const warn = page({ "aa:bb:cc:dd:ee:01": { at: 1, value: { fixed: false, editable: true } } });
  assert.match(warn, /Pi &lt;b&gt; hat keine feste Adresse\. Ändert sie sich, stimmt die Route nicht mehr\. <a href="#\/addresses">Feste Adresse vergeben/);
  assert.match(warn, /Feste Adresse<\/dt><dd><span class="chip warn">nein/);
  assert.doesNotMatch(warn, /Zustand|LanHostConfigManagement1/); // nothing the list does not say already
  const fine = page({ "aa:bb:cc:dd:ee:01": { at: 1, value: { fixed: true, editable: true } } });
  assert.doesNotMatch(fine, /hat keine feste Adresse/);
  assert.match(fine, /Feste Adresse<\/dt><dd><span class="chip ok">ja/);
  // not read yet, or the box did not tell: unknown, no warning
  for (const fixed of [{}, { "aa:bb:cc:dd:ee:01": { pending: true, at: 0, value: null } }, { "aa:bb:cc:dd:ee:01": { at: 1, value: null } }]) {
    const html = page(fixed);
    assert.doesNotMatch(html, /hat keine feste Adresse/);
    assert.match(html, /Feste Adresse<\/dt><dd><span class="muted">unbekannt/);
  }
});

test("the routes page says so where the box tells nothing, has no route or is still loading", () => {
  assert.match(routesPage.renderRoutes("failed", { t }), /nicht genannt/);
  assert.match(routesPage.renderRoutes({ entries: [] }, { t }), /keine statischen Routen/);
  assert.match(routesPage.renderRoutes(null, { t }), new RegExp(t.loading));
});

test("a repeater the box no longer lists is a hint and a finding of the radio check", () => {
  const data = {
    nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95, channel_width: "160 MHz", guest: true } }, firmware: "8.20", mesh_version: "8.207" }],
    lost_repeaters: [{ mac: "bb", name: "Keller" }],
    clients: [],
  };
  const hints = hintsModule.networkHints(data, t);
  assert.deepEqual(hints.map((h) => [h.key, h.level, h.values.name]), [["repeaterLost", "warn", "Keller"]]);
  assert.match(hintsModule.renderHints(data, t), /Keller: Die Box führt diesen Repeater nicht mehr/);

  const check = radioPage.radioCheck(data);
  assert.deepEqual(check.findings, [{ kind: "lost", node: "Keller" }]);
  const html = radioPage.renderRadio(data, { t, language: "de" });
  assert.match(html, /Keller: Die Box führt diesen Repeater nicht mehr in ihrem Mesh/);
  assert.match(html, /Firmware 8\.20 · Mesh 8\.207/);
  assert.match(html, /Kanal 36 · 160 MHz · Rauschen -95 dBm · 0 Geräte · Gästenetz/);
});

test("the radio line names the network and the encryption as people say it", () => {
  assert.equal(radioPage.securityLabel("WPA2PSK"), "WPA2");
  assert.equal(radioPage.securityLabel("WPA2_WPA3_MIXED"), "WPA2/WPA3");
  assert.equal(radioPage.securityLabel("UNDEFINED"), "");
  assert.equal(radioPage.securityLabel(null), "");
  assert.equal(radioPage.securityLabel("WEIRD"), "WEIRD");
  const data = {
    nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95, ssid: "Zuhause", channel_width: "160 MHz", security: "WPA2_WPA3_MIXED" } } }],
    clients: [],
  };
  assert.match(radioPage.renderRadio(data, { t, language: "de" }), /Zuhause · Kanal 36 · 160 MHz · WPA2\/WPA3 · Rauschen -95 dBm · 0 Geräte/);
});

test("the device page shows the hostname where it tells more than the name", () => {
  const ctx = { t, now: NOW, data, hass, threshold: -75 };
  const named = { ...data.clients[0], hostname: "esp-kitchen<1>" };
  assert.match(device.renderDevice(named, ctx), /<dt>Hostname<\/dt><dd><span class="mono">esp-kitchen&lt;1&gt;<\/span><\/dd>/);
  const same = { ...data.clients[0], hostname: data.clients[0].name.toUpperCase() };
  assert.doesNotMatch(device.renderDevice(same, ctx), /<dt>Hostname<\/dt>/);
  assert.doesNotMatch(device.renderDevice({ ...data.clients[0], hostname: null }, ctx), /<dt>Hostname<\/dt>/);
});

test("a long hint is folded behind a note, a short one stays; an opened note stays open", () => {
  const tt = { hintLabel: "Hinweis" };
  assert.equal(sharedHelpers.hintNote("Kurz.", tt), '<p class="hint">Kurz.</p>');
  const long = "Ein langer Hinweis, der erklärt, wie etwas gemessen wird und warum die Werte so sind, wie sie sind, auch wenn das viel Text ist.";
  const closed = sharedHelpers.hintNote(long, tt);
  assert.match(closed, /^<details class="explain" data-note="[^"]+"><summary>Hinweis<\/summary><p class="hint">Ein langer/);
  const key = /data-note="([^"]+)"/.exec(closed)[1];
  sharedHelpers.rememberNote({ dataset: { note: key }, open: true });
  assert.match(sharedHelpers.hintNote(long, tt), /<details class="explain" data-note="[^"]+" open>/);
  sharedHelpers.rememberNote({ dataset: { note: key }, open: false });
  assert.doesNotMatch(sharedHelpers.hintNote(long, tt), / open>/);
  assert.equal(sharedHelpers.hintNote("", tt), "");
});

test("a row is a button that opens the device; its pencil and trash are buttons beside it, not inside", () => {
  const html = network.renderGroups(state, t, NOW);
  const rows = html.split(/<div class="devrow" data-key="[^"]*">/).slice(1);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const open = row.slice(0, row.indexOf("</button>"));
    assert.match(open, /^<button class="dev /);
    assert.doesNotMatch(open, /data-act=|role="button"/);
  }
  // the online device with an entity can be renamed but not removed
  assert.match(rows[0], /<\/button><span class="acts"><button type="button" class="rn" data-act="rename-row" data-rid="000000000001"/);
  assert.doesNotMatch(rows[0], /remove-row/);
  // the offline one without an entity can be removed but not renamed
  assert.match(rows[1], /<button type="button" class="rn" data-act="remove-row" data-rid="000000000002"/);
  assert.doesNotMatch(rows[1], /rename-row/);
  assert.doesNotMatch(html, /role="button" tabindex="0" data-act/);
});

test("the list sorts by address, device, vendor, kind and status; online first, then the most recent", () => {
  const dev = (n, o) => ({ n, device: { mac: `m${n}`, name: `D${n}`, online: o.online, lastOnline: o.last ?? null, kind: o.kind ?? "dyn", vendor: o.vendor ?? null } });
  const cells = [dev(30, { online: false }), dev(20, { online: false, last: "2026-01-02T00:00:00Z" }), dev(10, { online: true }), dev(40, { online: false, last: "2026-01-05T00:00:00Z" }), { n: 50, device: null }];
  const own = { names: {} };
  const order = (sort) => addresses.sortCells(cells, sort, own).map((c) => c.n);
  assert.deepEqual(order({ key: "ip", dir: 1 }), [10, 20, 30, 40, 50]);
  assert.deepEqual(order({ key: "ip", dir: -1 }), [50, 40, 30, 20, 10]);
  // online, then the newest offline one, then those never seen, then what has no device
  assert.deepEqual(order({ key: "status", dir: 1 }), [10, 40, 20, 30, 50]);
  assert.deepEqual(order({ key: "name", dir: 1 }), [10, 20, 30, 40, 50]);
  assert.deepEqual(order({ key: "bogus" }), [10, 20, 30, 40, 50]);
});

test("a filter for devices with a locally assigned MAC shows them, and says when the options leave them out", () => {
  const withPrivate = { ...data, clients: [...data.clients, { mac: "f2", id: "f2", name: "Handy", online: true, private_mac: true, actions: {} }] };
  assert.equal(shared.panelCounts(withPrivate, NOW).private, 1);
  assert.equal(shared.panelMatches({ private_mac: true }, "private"), true);
  assert.equal(shared.panelMatches({ private_mac: false }, "private"), false);
  const menu = shared.filterMenu(withPrivate, "all", NOW);
  assert.deepEqual(menu.others.find((o) => o.id === "private"), { id: "private", count: 1, ignored: false });

  // none to show and nothing left out: not offered; left out: offered, with the reason
  assert.equal(shared.filterMenu(data, "all", NOW).others.some((o) => o.id === "private"), false);
  const left = { ...data, ignored: { guests: true, private: true } };
  assert.deepEqual(shared.filterMenu(left, "all", NOW).others.filter((o) => ["guest", "private"].includes(o.id)),
    [{ id: "guest", count: 0, ignored: true }, { id: "private", count: 0, ignored: true }]);
  const html = network.renderFilterMenu({ ...state, data: left, menu: true }, t, NOW);
  assert.match(html, /Geräte im Gastnetz werden ignoriert \(Einstellungen › Einbinden\)/);
  assert.match(html, /Geräte mit lokal vergebener MAC werden ignoriert/);
  assert.match(html, /data-filter="private"[^>]*>.*Lokal vergebene MAC<\/span><b>0<\/b>/);
  // the numbers of the "More" button count only what has something to show
  assert.equal(shared.filterMenu(left, "all", NOW).available, shared.filterMenu(data, "all", NOW).available);
});

test("a menu hangs under its button, and under the right end of it where it would stick out", () => {
  // room on the right: the left edges line up
  assert.equal(shared.menuLeft(900, 120, 260, 300), 120);
  // no room: the right edges line up
  assert.equal(shared.menuLeft(830, 585, 805, 300), 505);
  // never left of the row
  assert.equal(shared.menuLeft(200, 10, 60, 300), 0);
});

// ---------- the card "In Home Assistant" ----------

const registry = [
  { entity_id: "device_tracker.fritz_tv", platform: "fritzbox_network", device_id: "d1", name: null, original_name: "TV", disabled_by: null, labels: ["tv"] },
  { entity_id: "switch.fritz_tv_internet_access", platform: "fritzbox_network", device_id: "d1", name: null, original_name: "Internetzugang", disabled_by: null, labels: [] },
  { entity_id: "button.fritz_tv_wake_on_lan", platform: "fritzbox_network", device_id: "d1", name: null, original_name: "Wake on LAN", disabled_by: "integration", labels: [] },
  { entity_id: "select.fritz_tv_access_profile", platform: "fritzbox_network", device_id: "d1", name: null, original_name: "Zugangsprofil", disabled_by: "user", labels: [] },
  { entity_id: "sensor.other", platform: "other", device_id: "d1", name: null, original_name: "Other", disabled_by: null, labels: [] },
  { entity_id: "sensor.elsewhere", platform: "fritzbox_network", device_id: "d2", name: null, original_name: "Elsewhere", disabled_by: null, labels: [] },
];
const entHass = {
  states: {
    "device_tracker.fritz_tv": { state: "home" },
    "switch.fritz_tv_internet_access": { state: "on" },
    "automation.tv": { state: "on", attributes: { friendly_name: "Fernseher an" } },
  },
  devices: { d1: { area_id: "living", labels: [] } },
  areas: { living: { name: "Wohnzimmer" } },
};

test("the entities of the card are those of this integration on this device, tracker first", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  assert.deepEqual(rows.map((r) => r.entity_id), [
    "device_tracker.fritz_tv",
    "switch.fritz_tv_internet_access",
    "button.fritz_tv_wake_on_lan",
    "select.fritz_tv_access_profile",
  ]);
  assert.equal(rows[0].name, "TV");
  assert.deepEqual(entities.deviceEntities(registry, { ...data.clients[0], device_id: null }), []);
  assert.deepEqual(entities.deviceEntities(null, data.clients[0]), []);
});

test("'Enable all' turns on what the integration left off, not what the user turned off, nor what is under way", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  assert.deepEqual(entities.offRows(rows).map((r) => r.entity_id), ["button.fritz_tv_wake_on_lan"]);
  assert.deepEqual(entities.offRows(rows, new Set(["button.fritz_tv_wake_on_lan"])), []);
});

test("where the entities are used: each place once, by name, in a fixed order", () => {
  const related = {
    "device_tracker.fritz_tv": { automation: ["automation.tv", "automation.other"], person: ["person.anna"] },
    "switch.fritz_tv_internet_access": { automation: ["automation.tv"], script: ["script.night"] },
  };
  const used = entities.usedBy(related, entHass);
  // an id Home Assistant has no name for stays as it is
  assert.deepEqual(used.map((u) => [u.kind, u.name]), [
    ["automation", "automation.other"],
    ["automation", "Fernseher an"],
    ["script", "script.night"],
    ["person", "person.anna"],
  ]);
  assert.deepEqual(entities.usesOf(related, "device_tracker.fritz_tv"), ["automation.tv", "automation.other", "person.anna"]);
  assert.deepEqual(entities.usesOf(related, "none"), []);
});

test("the card shows the entities with state and switch, the area, the labels and the places of use", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  const ents = { mac: data.clients[0].mac, at: NOW, rows, related: { "device_tracker.fritz_tv": { automation: ["automation.tv"] } }, labels: [{ label_id: "tv", name: "Fernseher" }] };
  const html = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents });
  assert.match(html, /4 Entitäten, 1 davon noch aus/);
  assert.match(html, /data-enable="all"[^>]*>Alle aktivieren/);
  assert.match(html, /<span class="mono">device_tracker\.fritz_tv<\/span>/);
  assert.match(html, /aktiv · zuhause/);
  // only the tracker names its state; a switch is "active" whatever it is switched to
  assert.doesNotMatch(html, /aktiv · an/);
  assert.match(html, /aus \(von dir\)/);
  assert.match(html, /data-ent-toggle="switch\.fritz_tv_internet_access"[^>]*>/);
  assert.match(html, /role="switch" aria-checked="false"[^>]*data-ent-toggle="button\.fritz_tv_wake_on_lan"/);
  assert.match(html, /<dt>Bereich<\/dt><dd>Wohnzimmer<\/dd>/);
  assert.match(html, /<span class="chip">Fernseher<\/span>/);
  assert.match(html, /Automation <b>Fernseher an<\/b>/);
  assert.match(html, /Entity-ID kopieren: device_tracker\.fritz_tv/);
  // the list is open while something is off
  assert.match(html, /<details class="entlist"[^>]* open>/);
  // being turned on: the row says so and its switch waits
  const under = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents, enabling: new Set(["button.fritz_tv_wake_on_lan"]) });
  assert.match(under, /wird eingeschaltet/);
  assert.doesNotMatch(under, /data-enable="all"/);
});

test("the device page offers separate switches for the WAN byte sensors", () => {
  const client = data.clients[0];
  const received = "sensor.fritz_tv_wan_bytes_received";
  const sent = "sensor.fritz_tv_wan_bytes_sent";
  const rows = entities.deviceEntities([
    { entity_id: received, platform: "fritzbox_network", device_id: client.device_id, original_name: "WAN bytes received", disabled_by: "integration" },
    { entity_id: sent, platform: "fritzbox_network", device_id: client.device_id, original_name: "WAN bytes sent", disabled_by: null },
  ], client);
  const html = device.renderDevice(client, { t, now: NOW, data, hass: entHass, ents: { mac: client.mac, rows } });
  assert.match(html, /role="switch" aria-checked="false"[^>]*data-ent-toggle="sensor\.fritz_tv_wan_bytes_received"/);
  assert.match(html, /role="switch" aria-checked="true"[^>]*data-ent-toggle="sensor\.fritz_tv_wan_bytes_sent"/);
  assert.deepEqual(entities.offRows(rows).map((row) => row.entity_id), [received]);
});

test("the card is short when everything is on, and says when it could not read", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]).filter((r) => !r.disabled_by);
  const ents = { mac: data.clients[0].mac, at: NOW, rows, related: {}, labels: [] };
  const html = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents });
  assert.match(html, /2 Entitäten, alle aktiv/);
  assert.doesNotMatch(html, /data-enable="all"/);
  assert.doesNotMatch(html, /<details class="entlist"[^>]* open>/);
  assert.match(html, /nicht gesetzt|von keiner Automation/);
  assert.match(entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { mac: data.clients[0].mac, rows: null } }), /ließen sich nicht lesen/);
  assert.equal(entities.entitiesCard({ ...data.clients[0], device_id: null }, { t, hass: entHass, ents }), "");
  // the reading belongs to another device: the card waits for its own
  assert.match(entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { ...ents, mac: "other" } }), /aria-busy="true"/);
});

test("a device with a locally assigned MAC and its tracker off gets the note about the address", () => {
  const phone = { ...data.clients[0], private_mac: true };
  const rows = [{ entity_id: "device_tracker.fritz_p", domain: "device_tracker", name: "Phone", disabled_by: "integration", labels: [], area_id: null }];
  const html = entities.entitiesCard(phone, { t, hass: entHass, ents: { mac: phone.mac, at: NOW, rows, related: {}, labels: [] } });
  assert.match(html, /Der Gerätetracker ist aus/);
  const plain = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { mac: phone.mac, at: NOW, rows, related: {}, labels: [] } });
  assert.doesNotMatch(plain, /Der Gerätetracker ist aus/);
});

test("the settings of the capture page chosen last are kept and come before the defaults", () => {
  const key = capture.CAPTURE_FORMS_KEY;
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const interfaces = [{ id: "1-lan" }, { id: "1-vap1" }];
  const defaults = { capture: { interface: "1-lan", seconds: 60, mb: 50, mac: "" } };
  // nothing kept yet: the defaults
  assert.deepEqual(capture.rememberedForms(storage, defaults, interfaces, null), defaults);
  capture.rememberForms(storage, { interface: "1-vap1", seconds: 120, mb: 20, mac: "aa:bb:cc:dd:ee:ff" });
  assert.ok(store.has(key));
  const kept = capture.rememberedForms(storage, defaults, interfaces, ["aa:bb:cc:dd:ee:ff"]);
  assert.deepEqual(kept.capture, { interface: "1-vap1", seconds: 120, mb: 20, mac: "aa:bb:cc:dd:ee:ff" });
  // an interface the box no longer offers and a device no longer known fall back; a device chosen by a link stays
  const gone = capture.rememberedForms(storage, { capture: { ...defaults.capture, mac: "11:22:33:44:55:66" } }, [{ id: "1-lan" }], ["x"]);
  assert.equal(gone.capture.interface, "1-lan");
  assert.equal(gone.capture.mac, "11:22:33:44:55:66");
  // broken or blocked storage changes nothing and throws nothing
  store.set(key, "{not json");
  assert.deepEqual(capture.rememberedForms(storage, defaults, interfaces, null), defaults);
  capture.rememberForms({ setItem() { throw new Error("blocked"); } }, {});
});

test("the data volume tiles of the device page name Download and Upload and say what the colours mean", () => {
  const client = data.clients[0];
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const trend = { mac: client.mac, range: "day", data: { day: [], week: [], traffic: { [key]: [1800000, 1400000] } } };
  const html = device.renderDevice(client, { t, now: NOW, data, hass, threshold: -75, trend });
  assert.match(html, /Datenvolumen \(Internet\)/);
  assert.match(html, /Blau ist empfangen, Lila ist gesendet/);
  assert.match(html, /Download <b>[^<]+<\/b> <small>\(\d+ %\)<\/small>/);
  assert.match(html, /Upload <b>[^<]+<\/b> <small>\(\d+ %\)<\/small>/);
});

test("the list of entities names the type where an entity is named like its ID", () => {
  const client = { ...data.clients[0], device_id: "dev1" };
  const rows = [
    { entity_id: "device_tracker.fritz_x", name: "device_tracker.fritz_x", domain: "device_tracker", disabled_by: null, labels: [] },
    { entity_id: "switch.fritz_x_priority", name: "Priorisierung", domain: "switch", disabled_by: "user", labels: [] },
  ];
  const html = device.renderDevice(client, { t, now: NOW, data, hass, threshold: -75, ents: { mac: client.mac, rows, related: [], labels: [] } });
  assert.match(html, /<div class="en"><b>Gerätetracker<\/b><\/div>/);
  assert.match(html, /<div class="en"><b>Priorisierung<\/b><small>Schalter<\/small><\/div>/);
  assert.match(html, /class="mono">device_tracker\.fritz_x</);
});

test("the capture card records on a repeater and tells where a file came from", () => {
  const repeater = {
    source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null,
    interfaces: [
      { id: "1-ath0", label: "ath0", group: "wlan", slug: "1ath0", band: "2_4ghz", repeater: true },
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null, repeater: true },
    ],
  };
  const status = {
    job: null,
    repeaters: [repeater],
    ring: { active: true, seconds: 5, minutes: 5, bytes: 1 },
    files: [{ name: "r000009x1ath0_20261203-101500.pcap", bytes: 5000, time: "2026-12-03T10:15:00Z", interface: "r000009x1ath0", interface_id: "1-ath0", source: repeater.source, source_name: "Repeater Flur" }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }, { id: "1-vap0", label: "vap0", group: "wlan", slug: "1vap0" }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [] };
  const form = { ...capture.captureDefaults(status.limits), source: repeater.source, interface: "1-ath0" };
  const html = capture.renderCapture(status, { ...ctx, form });
  assert.match(html, /<select id="cap-src">.*<option value="aa:bb:cc:00:00:09" selected>Repeater Flur/s);
  assert.match(html, /<option value="1-ath0" selected>WLAN 2,4 GHz \(1-ath0\)/);
  assert.match(html, /Netzwerk des Repeaters \(1-lan\)/);
  assert.match(html, /data-act="cap-start">/); // the ring buffer of the box does not block a repeater
  assert.doesNotMatch(html, /cap-detect/);
  assert.match(html, /<span class="chip info">Repeater Flur<\/span>/);
  assert.equal(capture.defaultInterface(repeater.interfaces), "1-ath0");

  // while the box is chosen, a recording of the repeater is shown and can be stopped
  const running = { ...status, repeaters: [{ ...repeater, job: { state: "running", seconds: 60, elapsed: 3, bytes: 1 } }] };
  const other = capture.renderCapture(running, { ...ctx, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  assert.match(other, /data-act="cap-stop" data-source="aa:bb:cc:00:00:09"/);
  assert.equal(capture.captureRefreshMs(running), 1000);
  assert.equal(capture.captureSource(status, "gone").source, "");
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [] }, { ...ctx, form }), /cap-src/);

  const saved = JSON.stringify({ capture: { source: repeater.source, interface: "1-lan" } });
  const forms = { capture: capture.captureDefaults(status.limits), ring: capture.ringDefaults(status) };
  const kept = capture.rememberedForms({ getItem: () => saved }, forms, status.interfaces, null, status.repeaters);
  assert.deepEqual([kept.capture.source, kept.capture.interface], [repeater.source, "1-lan"]);
});

test("a saved ring buffer tells what saved it", () => {
  const file = (extra) => ({ name: "1lan_20261203-101500-ring.pcap", bytes: 5000, time: "2026-12-03T10:15:00Z", interface: "1lan", ring: true, ...extra });
  const status = { job: null, ring: { active: false }, interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const chip = (extra) => capture.renderCapture({ ...status, files: [file(extra)] }, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) });
  assert.match(chip({ cause: "trigger", trigger: "binary_sensor.nas" }), /<span class="chip">Ringpuffer, durch binary_sensor\.nas<\/span>/);
  assert.match(chip({ cause: "button" }), /<span class="chip">Ringpuffer, per Knopf<\/span>/);
  assert.match(chip({ cause: "stop" }), /<span class="chip">Ringpuffer, beim Beenden gesichert<\/span>/);
  assert.match(chip({ cause: "unload" }), /<span class="chip">Ringpuffer, beim Neuladen der Integration gesichert<\/span>/);
  assert.match(chip({ cause: "shutdown" }), /<span class="chip">Ringpuffer, beim Stopp von Home Assistant gesichert<\/span>/);
  assert.match(chip({}), /<span class="chip">Ringpuffer<\/span>/); // kept before the reason was
});

test("the ring buffer card runs on a repeater beside the one of the box", () => {
  const held = { active: true, interface: "1-ath0", seconds: 30, minutes: 5, bytes: 100 };
  const repeater = {
    source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null, ring: { active: false },
    interfaces: [{ id: "1-ath0", label: "ath0", group: "wlan", slug: "1ath0", band: "2_4ghz", repeater: true }, { id: "1-lan", label: "lan", group: "lan", slug: "1lan", repeater: true }],
  };
  const status = {
    job: null, repeaters: [repeater], ring: { active: false }, files: [], url: "/x/",
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_mb: 100, ring_max_mb: 500 },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "", device: null },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  repeater.ring_config = { interface: "1-lan", minutes: 7, mb: 40, filter: "arp", device: null };
  const on = { ...ctx, ringForm: capture.ringDefaults(status, repeater.source) };
  assert.deepEqual(on.ringForm, { source: repeater.source, interface: "1-lan", minutes: 7, mb: 40, mac: "", bpf: "arp" });
  const other = capture.ringDefaults({ ...status, repeaters: [{ ...repeater, ring_config: undefined }] }, repeater.source);
  assert.deepEqual([other.interface, other.mb], ["1-ath0", 100]);
  assert.equal(capture.ringDefaults(status, "gone").source, "");

  const html = capture.renderCapture(status, on);
  assert.match(html, /<select id="rg-src"[^>]*>.*<option value="aa:bb:cc:00:00:09" selected>Repeater Flur/s);
  assert.match(html, /zusammen bis 500 MB/);
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [] }, ctx), /rg-src/);

  // the one of the repeater runs while the box is chosen: it can be saved and ended from there
  const running = { ...status, repeaters: [{ ...repeater, ring: held }] };
  const beside = capture.renderCapture(running, ctx);
  assert.match(beside, /<b>Repeater Flur<\/b><span class="chip ok">läuft<\/span>/);
  assert.match(beside, /<b>FRITZ!Box<\/b><span class="chip">aus<\/span>/); // every recorder has its line, the box first
  assert.ok(beside.indexOf("<b>FRITZ!Box</b>") < beside.indexOf("<b>Repeater Flur</b>"));
  assert.match(beside, /data-act="cap-ring-stop" data-source="aa:bb:cc:00:00:09">Beenden und sichern</);
  assert.match(beside, /data-act="cap-ring-save" data-source="aa:bb:cc:00:00:09"/);
  assert.match(beside, /data-act="cap-ring-start">/); // the box is free for its own
  assert.equal(capture.captureRefreshMs(running), 3000);

  // a ring buffer of the box does not take the repeater
  const boxRuns = capture.renderCapture({ ...status, ring: held }, on);
  assert.match(boxRuns, /data-act="cap-ring-start">/);
  assert.match(boxRuns, /data-act="cap-ring-stop">/);
});

test("a packet filter is checked, goes along on home network interfaces only and shows in the list", () => {
  const c = t.inet.capture;
  assert.equal(capture.checkBpf("  host 192.168.178.21   and (tcp port 443 || arp) ", c), "");
  assert.equal(capture.cleanBpf("  host  a\n or host b "), "host a or host b");
  assert.match(capture.checkBpf("host a; reboot", c), /Unzulässiges Zeichen: ;/);
  assert.match(capture.checkBpf("(host a", c), /Klammern/);
  assert.match(capture.checkBpf("host a or", c), /„or“/);
  assert.match(capture.checkBpf("a".repeat(513), c), /513 eingegeben/);
  assert.equal(capture.addHost("", "192.168.178.21"), "host 192.168.178.21");
  assert.equal(capture.addHost("host 192.168.178.21", "192.168.178.25"), "host 192.168.178.21 or host 192.168.178.25");
  assert.equal(capture.addHost("host 192.168.178.21", "192.168.178.21"), "host 192.168.178.21");
  assert.equal(capture.filterToSend({ interface: "1-lan", bpf: " arp " }), "arp");
  assert.equal(capture.filterToSend({ interface: "2-1", bpf: "arp" }), "");

  const long = "host 192.168.178.21 or host 192.168.178.25 or host 192.168.178.30";
  const status = {
    job: null,
    files: [{ name: "1lan_20261204-101500.pcap", bytes: 100, time: "2026-12-04T10:15:00Z", interface: "1lan", bpf: long }],
    failures: [{ id: "f1", time: "2026-12-04T09:00:00Z", interface: "1-lan", error: "the box refused the packet filter", bpf: "hostt a", ring: true, cause: "filter" }],
    interfaces: [{ id: "2-1", label: "Internet", group: "internet", slug: "21" }, { id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    ring: { active: false },
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "udp port 53" },
  };
  const clients = [{ mac: "aa:bb:cc:dd:ee:01", name: "NAS", ip: "192.168.178.21" }];
  const form = { ...capture.captureDefaults(status.limits), interface: "1-lan", bpf: "host a or" };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form });
  assert.match(html, /id="cap-bpf" [^>]*value="host a or"[^>]*aria-invalid="true"/);
  assert.match(html, /data-act="cap-start" disabled/);
  const offered = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form: { ...form, bpf: "" }, devPick: { id: "cap-bpf-add", query: "", at: 0 } });
  assert.match(offered, /data-dp-value="192\.168\.178\.21"[^>]*>.*?<span class="nm">NAS<\/span><small>192\.168\.178\.21/);
  assert.match(html, /id="rg-bpf" [^>]*value="udp port 53"/);
  assert.match(html, /data-act="cap-ring-start">/);
  assert.match(html, /class="chip proto" title="host 192[^"]+">Filter: host 192\.168\.178\.21 or host 192\.168\.178\.…</);
  assert.match(html, /Die Box hat den Filter abgelehnt\./);
  assert.match(html, /Ringpuffer, Filter abgelehnt/);

  // on the internet connection the field is closed and a leftover filter does not hold the start
  const internet = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form: { ...form, interface: "2-1" } });
  assert.match(internet, /id="cap-bpf" [^>]*disabled/);
  assert.match(internet, /nur im Heimnetz und WLAN/);
  assert.match(internet, /data-act="cap-start">/);

  const quiet = capture.renderCapture({ ...status, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 0, bytes: 0, bpf: "arp" } }, { t, language: "de", canWrite: true, clients, form });
  assert.match(quiet, /Filter: <code>arp<\/code>[\s\S]*Noch hat kein Paket/);

  const kept = capture.rememberedForms({ getItem: () => JSON.stringify({ capture: { bpf: "arp" } }) }, { capture: form }, status.interfaces, null);
  assert.equal(kept.capture.bpf, "arp");
});

test("the ring buffer card says that the trigger waits while no ring buffer runs", () => {
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {}, ring_trigger: { entity: "binary_sensor.nas", after: 5 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  assert.match(capture.renderCapture(status, ctx), /Gerade läuft kein Ringpuffer – der Auslöser wartet\./);
  assert.match(capture.renderCapture(status, ctx), /data-act="cap-ring-trigger-remove">Auslöser entfernen/);
  const running = { ...status, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 1, bytes: 1 } };
  assert.doesNotMatch(capture.renderCapture(running, ctx), /der Auslöser wartet/);
  const none = capture.renderCapture({ ...status, ring_trigger: { entity: null, after: 30 } }, ctx);
  assert.match(none, /Kein Auslöser: Gesichert wird nur von Hand/);
  assert.doesNotMatch(none, /cap-ring-trigger-remove/);
});

test("the ring buffer card says why one ended, keeps the box first and names whose settings and limit it is", () => {
  const held = (minutes) => ({ active: true, interface: "1-lan", minutes, seconds: 1, bytes: 1 });
  const repeater = { source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null, ring: { active: false }, ring_problem: { state: "filter_refused", error: "x" }, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }] };
  const status = { job: null, files: [], url: "/x/", repeaters: [repeater], ring: { active: false }, ring_problem: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], limits: { ring_max_after: 300 }, ring_config: { interface: "1-lan", minutes: 8, mb: 100, filter: "" }, ring_trigger: { entity: null, after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };

  // a refused filter of the other one is said in its line, of the chosen one by its buttons
  const beside = capture.renderCapture(status, ctx);
  assert.match(beside, /<b>Repeater Flur<\/b><span class="chip">aus<\/span><\/div><p class="bad rgnote" role="alert">Der Ringpuffer ist beendet: Der Paketfilter wurde abgelehnt/);
  // the settings say they are those of one recorder, the trigger that it is for all of them
  assert.match(beside, /<h3 class="rgtitle">Einstellungen je Gerät<\/h3>[\s\S]*<span class="label">Einstellungen für<\/span><select id="rg-src"/);
  assert.match(beside, /Gilt für jeden Ringpuffer: FRITZ!Box, Repeater Flur\./);
  const own = capture.renderCapture(status, { ...ctx, ringForm: capture.ringDefaults(status, repeater.source) });
  assert.equal(own.split("Der Ringpuffer ist beendet").length - 1, 1); // not twice
  assert.match(own, /<div class="ringset"><div class="rghead">[\s\S]*<p class="bad rgnote" role="alert">Der Ringpuffer ist beendet[\s\S]*data-act="cap-ring-start"/);
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [{ ...repeater, ring_problem: { state: "trigger_without_ring" } }] }, ctx), /role="alert"/);

  // the box stays first, also while the repeater is chosen
  const both = { ...status, ring: held(8), repeaters: [{ ...repeater, ring: held(5), ring_problem: null }] };
  const running = capture.renderCapture(both, { ...ctx, ringForm: capture.ringDefaults(both, repeater.source) });
  assert.ok(running.indexOf('data-k="cap-ring-save-"') < running.indexOf(`data-k="cap-ring-save-${repeater.source}"`));

  // a wait that is too long names the ring buffer that sets the limit
  const form = { triggerForm: { entity: "binary_sensor.nas", state: "", after: 300, dirty: true } };
  assert.match(capture.renderCapture(both, { ...ctx, ...form }), /Höchstens 290 s: Der laufende Ringpuffer von Repeater Flur hält 5 min\./);
  const idle = { ...status, ring_config: { ...status.ring_config, minutes: 3 } };
  assert.match(capture.renderCapture(idle, { ...ctx, ...form }), /Höchstens 170 s: Der Ringpuffer von FRITZ!Box ist auf 3 min eingestellt\./);
});

test("the ring buffer card shows the settings, offers to save what was changed and to restart", () => {
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], limits: {}, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 1, bytes: 1, outdated: true }, ring_config: { interface: "1-eth7", minutes: 9, mb: 100, filter: "" }, ring_trigger: { entity: null, state: null, after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), entities: [{ id: "binary_sensor.nas", name: "NAS erreichbar", state: "on" }, { id: "light.flur", name: "Flur", state: "off" }] };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<option value="1-eth7" selected>/); // an interface the list does not have stays
  assert.match(html, /id="rg-min" data-k="rg-min" value="9"/);
  assert.match(html, /data-act="cap-ring-restart">Jetzt neu starten/);
  assert.match(html, /data-act="cap-ring-config" disabled/); // nothing to save yet
  assert.match(html, /data-act="cap-ring-trigger" disabled/);
  assert.doesNotMatch(html, /cap-ring-start|cap-ring-save-restart|cap-ring-discard|rg-trig-clear/);
  assert.match(html, /<select id="rg-trig-pick" data-k="rg-trig-pick" disabled>/); // no entity yet
  assert.match(html, /id="rg-save-end"[^>]*checked/);
  assert.doesNotMatch(capture.renderCapture({ ...status, ring_save_on_end: false }, ctx), /id="rg-save-end"[^>]*checked/);
  assert.match(capture.renderCapture(status, { ...ctx, saveOnEnd: false }), /id="rg-save-end" data-k="rg-save-end" disabled/); // while it is kept

  // the entity of the trigger is searched by name or id, and picked from what matches
  assert.doesNotMatch(html, /rgpick/);
  const form = (more) => ({ ...ctx, triggerForm: { entity: "", state: "", after: 30, dirty: true, ...more } });
  assert.doesNotMatch(capture.renderCapture(status, form({ open: true })), /rgpick/); // an empty field offers nothing
  const typing = capture.renderCapture(status, form({ entity: "erreich", open: true }));
  assert.match(typing, /data-act="cap-ring-pick" data-id="binary_sensor\.nas"><span>NAS erreichbar<\/span>/);
  assert.doesNotMatch(typing, /data-id="light\.flur"/);
  assert.match(typing, /aria-label="Entität entfernen"/);
  const picked = capture.renderCapture(status, form({ entity: "binary_sensor.nas" }));
  assert.match(picked, /binary_sensor\.nas · aktuell: on/);
  assert.match(picked, /<option value="" selected>wechselt \(jede Änderung\)<\/option><option value="on">on<\/option><option value="off">off<\/option><option value="unavailable">nicht verfügbar \(unavailable\)/);
  assert.match(picked, /Wenn NAS erreichbar wechselt, wird 30 s später gesichert\./);
  assert.match(picked, /etwa 270 s davor und 30 s danach/); // the running one holds 5 minutes: 300 - 30
  assert.match(picked, /data-act="cap-ring-trigger">Auslöser speichern/);
  const words = capture.renderCapture(status, { ...form({ entity: "binary_sensor.nas", state: "off", after: 0 }), stateText: (id, value) => (value === "off" ? "Aus" : value) });
  assert.match(words, /<option value="off" selected>Aus \(off\)/);
  assert.match(words, /auf „Aus“ wechselt, wird sofort gesichert/);
  const own = capture.renderCapture(status, form({ entity: "binary_sensor.nas", state: "kaputt" }));
  assert.match(own, /<option value="__custom" selected>/);
  assert.match(own, /id="rg-trig-state" [^>]*value="kaputt"/);
  const empty = capture.renderCapture(status, form({ entity: "binary_sensor.nas", custom: true }));
  assert.match(empty, /data-act="cap-ring-trigger" disabled/);
  assert.match(empty, /Gib den Wert an\./);
  assert.match(capture.renderCapture(status, form({ entity: "nichts.da" })), /Diese Entität gibt es nicht[\s\S]*data-act="cap-ring-trigger" disabled/);
  // the wait stays within the shortest ring buffer that runs
  const long = capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "295" }));
  assert.match(long, /Länger als der Puffer – das Ereignis wäre nicht mehr drin\. Höchstens 290 s\./);
  assert.match(long, /data-act="cap-ring-trigger" disabled/);
  assert.match(capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "abc" })), /Gib ganze Sekunden von 0 bis 290 an\./);
  // what is wrong with the wait stands below the row of the trigger, and the field points to it
  assert.match(capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "abc" })), /id="rg-trig-after"[^>]*aria-describedby="rg-trig-wrong"[\s\S]*<\/label>\s*<\/div>\s*<small class="bad rgwrong" id="rg-trig-wrong" role="alert">/);

  const changed = capture.renderCapture(status, { ...ctx, ringForm: { ...capture.ringDefaults(status), minutes: "40", dirty: true } });
  assert.match(changed, /data-act="cap-ring-config" disabled/); // 40 minutes are too many
  assert.match(changed, /data-act="cap-ring-save-restart" disabled/);
  assert.match(changed, /Zeitraum: Gib 1 bis 30 Minuten an\./);
  assert.match(changed, /data-act="cap-ring-discard">Verwerfen/);
});

test("the trigger folds to its sentence, opens while it is changed, and running captures keep the box first", () => {
  const box = { state: "running", seconds: 60, elapsed: 5, bytes: 1 };
  const repeater = { source: "aa", name: "Flur", interfaces: [{ id: "1-lan", label: "lan", group: "lan", repeater: true }], job: { ...box }, ring: { active: false } };
  const status = { job: box, files: [], url: "/x/", repeaters: [repeater], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {}, ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: { ...capture.captureDefaults(status.limits), source: "aa" }, entities: [{ id: "binary_sensor.nas", name: "NAS erreichbar", state: "on" }] };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<details class="ringset rgauto" data-keep="rg-auto"><summary data-k="rg-auto"><span class="rgsum"><h3 class="rgtitle">Automatisch sichern, alle Geräte<\/h3><small>Wenn NAS erreichbar auf „off“ wechselt, wird 30 s später gesichert\.<\/small>/);
  const typing = capture.renderCapture(status, { ...ctx, triggerForm: { entity: "binary_sensor.nas", state: "", after: 10, dirty: true } });
  assert.match(typing, /data-keep="rg-auto" open>[\s\S]*auf „off“ wechselt, wird 30 s später/); // the summary keeps the saved one
  const tooLong = { ...status, ring_trigger: { ...status.ring_trigger, after: 300 }, ring_config: { minutes: 1 } };
  assert.match(capture.renderCapture(tooLong, ctx), /data-keep="rg-auto" open>[\s\S]*Höchstens 50 s/); // a wait that no longer fits is not folded away
  // the repeater is chosen above, yet the capture of the box is shown first, each with its name
  assert.ok(html.indexOf('data-act="cap-stop" data-source=""') < html.indexOf('data-act="cap-stop" data-source="aa"'));
  assert.match(html, /<span class="label">FRITZ!Box<\/span>/);
});

test("the states a trigger offers follow the kind of the entity", () => {
  const of = (id, state, attributes) => capture.stateChoices({ id, state, attributes });
  assert.deepEqual(of("switch.x", "on").values, ["on", "off", "unavailable", "unknown"]);
  assert.deepEqual(of("select.x", "b", { options: ["a", "b"] }).values, ["a", "b", "unavailable", "unknown"]);
  assert.deepEqual(of("sensor.text", "bereit").values, ["bereit", "unavailable", "unknown"]);
  assert.deepEqual([of("sensor.t", "21.5", { unit_of_measurement: "°C" }).numeric, of("sensor.t", "21.5", { unit_of_measurement: "°C" }).values], [true, []]);
  assert.equal(of("button.x", "2026-12-04T10:00:00Z").stateless, true);
  assert.equal(capture.triggerLimit({ ring_config: { minutes: 1 } }).max, 50);
  assert.equal(capture.triggerLimit({ ring_config: { minutes: 30 } }).max, 1790);
});

test("a repeater that refuses the login says so and starts nothing", () => {
  const repeater = { source: "aa", name: "Flur", login_refused: true, interfaces: [{ id: "1-lan", label: "lan", group: "lan", repeater: true }], job: null, ring: { active: false } };
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [repeater], ring: { active: false }, files: [], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_min_minutes: 1, ring_max_minutes: 30, ring_minutes: 5, ring_max_mb: 500, ring_mb: 100 } };
  const form = { ...capture.captureDefaults(status.limits), source: "aa", interface: "1-lan" };
  const ctx = { t, language: "de", canWrite: true, form, ringForm: capture.ringDefaults(status, "aa") };
  const html = capture.renderCapture(status, ctx);
  assert.equal(html.split("Der Repeater lehnt die Anmeldung ab").length - 1, 2);
  assert.match(html, /data-act="cap-start"[^>]*disabled/);
  assert.match(html, /data-act="cap-ring-start"[^>]*disabled/);
  const fine = capture.renderCapture({ ...status, repeaters: [{ ...repeater, login_refused: false }] }, ctx);
  assert.doesNotMatch(fine, /lehnt die Anmeldung ab/);
});

test("the capture page shows the ring buffer before the kept files", () => {
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [], ring: { active: false }, files: [{ name: "a.pcap", bytes: 1, time: "2026-12-04T10:00:00Z", interface: "1lan" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const html = capture.renderCapture(status, { t: texts.panelTexts("de"), language: "de", canWrite: true, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  const at = (words) => html.indexOf(words);
  assert.ok(at('id="cap-if"') < at('id="rg-if"') && at('id="rg-if"') < at("capexisting") && at("capexisting") < at("a.pcap"));
  assert.match(html, /<div class="field c7"><label class="label" for="cap-if">/);
  // the filter belongs to the capture: the start comes after it
  assert.ok(html.indexOf('id="cap-bpf"') < html.indexOf('data-act="cap-start"'));
});

test("the arrow keys walk from the field of the trigger through the entities offered", () => {
  let focused = null;
  const node = (name, cls) => ({ id: name === "field" ? "rg-trig" : "", classList: { contains: (c) => c === cls }, focus: () => (focused = name) });
  const field = node("field", "");
  const picks = [node("first", "rgpick"), node("second", "rgpick")];
  const self = { _state: { tab: "capture", triggerForm: { open: true } }, shadowRoot: { querySelector: (s) => (s === "#rg-trig" ? field : null), querySelectorAll: () => picks } };
  const press = (target, key) => {
    focused = null;
    panel.FritzboxNetworkPanel.prototype._onKey.call(self, { key, target, preventDefault() {} });
    return focused;
  };
  assert.equal(press(field, "ArrowDown"), "first");
  assert.equal(press(picks[0], "ArrowDown"), "second");
  assert.equal(press(picks[1], "ArrowDown"), "second");
  assert.equal(press(picks[1], "ArrowUp"), "first");
  assert.equal(press(picks[0], "ArrowUp"), "field");
});

test("the capture page names its files for a screen reader, folds the examples and says an id once", () => {
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [], ring: { active: false }, files: [{ name: "a.pcap", bytes: 1, time: "2026-12-04T10:00:00Z", interface: "r1", interface_id: "1-ath0" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const t = texts.panelTexts("de");
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  assert.match(html, /aria-label="a\.pcap auswerten"/);
  assert.match(html, /aria-label="a\.pcap herunterladen"/);
  assert.equal(html.match(/<h2 class="label">/g).length, 3);
  assert.match(html, /<details class="capex" data-keep="cap-ex">/);
  assert.match(html, /<details class="capex" data-keep="rg-ex">/);
  assert.match(html, /<b>1-ath0<\/b>(?!<code>)/);
  assert.equal(capture.interfaceLabel({ id: "1-ath0", label: "1-ath0", repeater: true }, t), "1-ath0");
});

test("the fixed address can be set once the box has said how it is", () => {
  const client = { ...data.clients[0], ip: "192.0.2.10", guest: false };
  const ctx = { t, now: NOW, data: { ...data, can_write: true }, hass, threshold: -75 };
  const page = (reservation) => device.renderDevice(client, { ...ctx, ip: { mac: client.mac, reservation } });

  assert.match(device.renderDevice(client, ctx), /data-act="res-set"[^>]*disabled/);
  assert.match(page(null), /data-act="res-set"[^>]*disabled/);
  assert.match(page({ fixed: true, editable: false }), /data-act="res-lift"[^>]*disabled/);
  assert.doesNotMatch(page({ fixed: false }), /data-act="res-set"[^>]*disabled/);
  assert.doesNotMatch(page({ fixed: false }), /data-act="res-lift"/);
  assert.doesNotMatch(page({ fixed: true }), /data-act="res-lift"[^>]*disabled/);
});

test("only a dotted IPv4 address is sent", () => {
  assert.ok(device.isIpv4("192.0.2.10"));
  for (const text of ["192.0.2", "192.0.2.256", "192.0.2.010", "a.b.c.d", ""]) assert.ok(!device.isIpv4(text), text);
});

test("the analysis of a capture puts the own device first, names services and can be closed", () => {
  const flow = { a: "2001:db8::1", a_name: "shop.example.com", a_own: false, b: "2001:db8:7::10", b_name: "Notebook", b_own: true, protocol: "tcp", port: 443, bytes: 750, packets: 3 };
  const box = { a: "192.168.178.1", a_name: "FRITZ!Box", a_own: true, a_node: true, b: "192.168.178.20", b_name: "NAS", b_own: true, protocol: "tcp", port: 12345, bytes: 250, packets: 1 };
  assert.equal(capture.flowSides(flow)[0].name, "Notebook");
  assert.equal(capture.flowSides(box)[0].name, "NAS");
  assert.equal(capture.flowSides({ a: "8.8.8.8", b: "192.168.178.5" })[0].ip, "192.168.178.5");
  const status = { job: null, files: [], interfaces: [], ring: { active: false }, limits: {} };
  const summary = { name: "a.pcap", data: { packets: 4, bytes: 1000, seconds: 125, protocols: { tcp: 3, other: 1 }, flows: [flow, box, { ...flow, a_name: "<img>" }], dns: [{ name: "example.org", count: 2 }] } };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), summary });
  assert.match(html, /data-act="cap-sum-close"/);
  assert.match(html, /<b>2 min 5 s<\/b>|<b>2 Min[^<]*5 s<\/b>/);
  assert.match(html, /<b>Sonstige<\/b> 1 <small>25 %/);
  assert.match(html, /<b>Notebook<\/b><code>2001:db8:7::10<\/code>[\s\S]*<b>shop\.example\.com<\/b>[\s\S]*>HTTPS<\/span><small>TCP 443<\/small>[\s\S]*75 %/);
  assert.match(html, /<span class="chip">TCP 12345<\/span><\/span>/);
  assert.match(html, /&lt;img&gt;/);
});

test("a download is named by date and recorder, and the box and the repeaters can be added to a filter", () => {
  assert.equal(capture.downloadName({ name: "1lan_20261204-201500.pcap" }), "20261204-201500_Box_1lan.pcap");
  assert.equal(capture.downloadName({ name: "r000009x1ath0_20261204-201500-ring.pcap", source_name: "FRITZ!Repeater Büro" }), "20261204-201500_FRITZ-Repeater-Büro_1ath0-ring.pcap");
  assert.equal(capture.downloadName({ name: "r000009x1lan_20261204-201500-aabbccddee01.pcap", device_name: "NAS/1" }), "20261204-201500_Repeater-000009_1lan_NAS-1.pcap");
  assert.equal(capture.downloadName({ name: "other.pcap" }), "other.pcap");
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {} };
  const nodes = [{ mac: "aa:bb:cc:00:00:01", name: "FRITZ!Box", role: "master", ip: "192.168.178.1" }, { mac: "aa:bb:cc:00:00:09", name: "Repeater", role: "slave", ip: null }];
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [{ mac: "aa:bb:cc:dd:ee:01", name: "NAS", ip: "192.168.178.21" }], nodes, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" }, devPick: { id: "cap-bpf-add", query: "", at: 0 } });
  // the box first, then the devices; a node without an address cannot go into a filter
  assert.deepEqual([...html.matchAll(/data-dp-value="([^"]*)"/g)].map((m) => m[1]), ["192.168.178.1", "192.168.178.21"]);
});

test("with all rows on one page the choice of the page size stays", () => {
  const html = table.renderTable({ ...state, page: 0, pageSize: 0, history: null }, t, NOW, data.clients);
  assert.match(html, /id="pagesize"/);
  assert.match(html, /<option value="0" selected>/);
  assert.doesNotMatch(html, /data-act="page-(prev|next)"/);
});

test("the noise margin note follows the configured limit", () => {
  const keys = (db, limit) =>
    internetPage
      .internetHints({ ...internet, noise_warn_db: limit, dsl: { ...internet.dsl, noise_margin_down: db } }, 0)
      .map((h) => [h.level, h.key]);
  assert.deepEqual(keys(9, 6), []);
  assert.deepEqual(keys(5, 6), [["bad", "noiseVeryLow"]]);
  assert.deepEqual(keys(1, 0), []);
  assert.deepEqual(keys(4, 3), []);
  assert.deepEqual(keys(2, 3), [["bad", "noiseVeryLow"]]);
  assert.deepEqual(keys(9, 12), [["warn", "noiseLow"]]);
  assert.deepEqual(keys(9, undefined), [["warn", "noiseLow"]]);
});

test("the dot of the noise margin follows the configured limit", () => {
  const tones = (limit) => {
    const html = internetPage.renderInternet(
      { ...internet, noise_warn_db: limit, dsl: { ...internet.dsl, noise_margin_down: 9, noise_margin_up: 9, crc_errors: 0 } },
      { t, language: "de", now: 0 }
    );
    return [...html.matchAll(/ldot (\w+)/g)].map((m) => m[1]);
  };
  assert.deepEqual(tones(6), ["ok", "ok"]);
  assert.deepEqual(tones(10), ["warn", "warn"]);
  assert.deepEqual(tones(0), []);
});

test("sorted by address the online state does not count and devices without one stay last", () => {
  const list = [
    { name: "a-on-none", online: true },
    { name: "on7", online: true, ip: "192.0.2.7" },
    { name: "off6", online: false, ip: "192.0.2.6" },
    { name: "off-none", online: false, ip: "" },
    { name: "on10", online: true, ip: "192.0.2.10" },
  ];
  const names = (desc) => shared.sortClients(list, "ip", desc).map((c) => c.name);
  assert.deepEqual(names(false), ["off6", "on7", "on10", "a-on-none", "off-none"]);
  assert.deepEqual(names(true), ["on10", "on7", "off6", "a-on-none", "off-none"]);
});

test("the address can be chosen as sorting in both languages", () => {
  assert.equal(texts.panelTexts("de").sorts.ip, "Adresse");
  assert.equal(texts.panelTexts("en").sorts.ip, "Address");
});

test("grouped and sorted by address, an offline row names its address too", () => {
  const offline = { ...data.clients[0], online: false, last_online: day(1) };
  const html = (sort) => network.deviceRow(offline, { ...state, sort }, t, NOW);
  assert.match(html("ip"), /192\.0\.2\.1/);
  assert.doesNotMatch(html("name"), /192\.0\.2\.1/);
});

test("sorting and grouping are remembered in this browser", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  try {
    const usual = { sort: "name", sortDesc: false, group: "flat", showNodes: false };
    assert.deepEqual(panel.rememberedList(), usual);
    panel.rememberList({ sort: "ip", sortDesc: true, group: "band", showNodes: true, query: "x" });
    assert.deepEqual(panel.rememberedList(), { sort: "ip", sortDesc: true, group: "band", showNodes: true });
    for (const group of Object.keys(texts.panelTexts("en").groups)) {
      panel.rememberList({ sort: "name", sortDesc: false, group });
      assert.equal(panel.rememberedList().group, group);
    }
    for (const [key] of store) store.set(key, '{"sort":"toString","sortDesc":"yes","group":"x"}');
    assert.deepEqual(panel.rememberedList(), usual);
    for (const [key] of store) store.set(key, "null");
    assert.deepEqual(panel.rememberedList(), usual);
  } finally {
    delete globalThis.localStorage;
  }
});

test("Manage has a sidebar with groups; the link to the integration stands above the panel's own pages, outside the tab list", async () => {
  for (const page of panel.TAB_GROUPS.devices) {
    const row = panel.renderSubTabs(page, t);
    assert.match(row, /^<div class="side"><div class="sidetabs" role="tablist"/);
    assert.match(row, /<span aria-hidden="true">Home Assistant<\/span><a class="intout" href="\/config\/integrations\/integration\/fritzbox_network" data-act="integration"/);
    assert.match(row, /<span class="t">Integration<\/span><svg/);
  }
  assert.doesNotMatch(panel.renderSubTabs("internet", t), /intout|class="side/);
  const groups = [...panel.renderSubTabs("look", t, {}).matchAll(/<span aria-hidden="true">([^<]+)<\/span>/g)].map((m) => m[1]);
  // in the markup the link follows the tab list; the styles set the group of the panel below it
  assert.deepEqual(groups, ["Geräte", "Panel", "Home Assistant"]);
  const { PANEL_CSS } = await import("../../custom_components/fritzbox_network/frontend/panel-styles.js");
  assert.match(PANEL_CSS, /\.sidegroup\.side-panel \{ order: 1; \}/);
});

// ---------- new until acknowledged ----------

const newData = {
  ...data,
  clients: [{ ...data.clients[0], new: true }, { ...data.clients[1], new: false, created_at: day(1) }],
};

test("the filter new goes by the flag, not by the age", () => {
  assert.equal(shared.panelMatches(newData.clients[0], "new", NOW), true);
  assert.equal(shared.panelMatches(newData.clients[1], "new", NOW), false);
  assert.equal(shared.panelCounts(newData, NOW).new, 1);
  assert.equal(shared.NEW_DAYS, undefined);
  assert.equal(t.filters.new, "Neu");
  assert.equal(texts.panelTexts("en").filters.new, "New");
});

test("a row and a table row have the button only in the filter new", () => {
  const filtered = { ...state, language: "de", filter: "new", data: newData };
  for (const html of [network.renderGroups(filtered, t, NOW), table.renderTable(filtered, t, NOW, newData.clients.slice(0, 1))]) {
    assert.match(html, /data-act="known" data-rid="000000000001"[^>]*aria-label="Bekannt: tv &lt;b&gt;"/);
  }
  const all = { ...filtered, filter: "all" };
  for (const html of [network.renderGroups(all, t, NOW), table.renderTable(all, t, NOW, newData.clients)]) assert.doesNotMatch(html, /data-act="known"/);
});

test("mark all as known stands by the chips only in the filter new with something in it", () => {
  assert.match(network.renderChips({ ...state, filter: "new", data: newData }, t, NOW), /data-act="known-all"[^>]*>.*Alle als bekannt/);
  assert.doesNotMatch(network.renderChips({ ...state, data: newData }, t, NOW), /known-all/);
  assert.doesNotMatch(network.renderChips({ ...state, filter: "new" }, t, NOW), /known-all/);
});

test("the device page offers to acknowledge a new device", () => {
  const ctx = { t, now: NOW, data: newData, hass, language: "de" };
  const html = device.renderDevice(newData.clients[0], ctx);
  assert.match(html, /<span class="chip info">Neu<\/span>/);
  assert.match(html, /data-act="known" data-rid="000000000001"/);
  assert.doesNotMatch(device.renderDevice(newData.clients[1], ctx), /data-act="known"|>Neu</);
});

test("an address the box keeps for another device is free, but not offered as the first one", () => {
  const older = [
    { mac: "M1", name: "NAS", ip: "192.168.79.100", last_used: 5 },
    // the present address of another device: that device counts
    { mac: "M1", name: "NAS", ip: "192.168.79.150", last_used: 5 },
  ];
  const m = addresses.addressModel({ ...lan, older });
  assert.equal(m.cells[100].state, "free");
  assert.equal(m.cells[100].old[0].name, "NAS");
  assert.equal(m.cells[150].old, null);
  assert.equal(m.firstFree, 101);
  assert.equal(m.used, addresses.addressModel(lan).used);
});

test("a search finds a device by an older address and says so", () => {
  const [client] = shared.withOldAddresses([{ mac: "01", name: "tv", ip: "192.0.2.119" }], [{ mac: "01", ip: "192.0.2.50", last_used: 5 }, { mac: "02", ip: "192.0.2.60" }]);
  assert.deepEqual(client.old.map((o) => o.ip), ["192.0.2.50"]);
  assert.ok(shared.matches(client, "all", "2.50"));
  assert.equal(shared.formerIp(client, "2.50"), "192.0.2.50");
  assert.equal(shared.formerIp(client, "119"), null);
  assert.ok(shared.looksLikeAddress(".50"));
  assert.ok(!shared.looksLikeAddress("switch 2"));
});

const meshData = {
  ...data,
  nodes: [
    { mac: "aa", name: "Box", role: "master", ip: "192.0.2.254", online: true, model: "FRITZ!Box 6690", uplink: null, ap_mac: null },
    {
      mac: "bb", name: "Repeater", role: "slave", ip: "192.0.2.0", online: true, model: "FRITZ!Repeater 1700",
      uplink: { type: "wlan", band: "5ghz", signal_dbm: -80 }, ap_mac: "aa", rate_download: 866, rate_upload: 650, last_online: null,
    },
  ],
};
const listState = { ...state, group: "flat", view: "list", sort: "ip", sortDesc: false, showNodes: true, data: meshData, language: "de", page: 0, pageSize: 50, history: null };

test("with the switch on, box and repeaters are rows of the flat list, sorted with the rest", () => {
  const rows = network.visibleClients(listState, NOW);
  assert.deepEqual(rows.map((c) => c.name), ["Repeater", "tv <b>", "Box", "old"]);
  const [repeater] = rows;
  assert.deepEqual(
    [repeater.node, repeater.link_type, repeater.band, repeater.signal_dbm, repeater.rate_download, repeater.ap_mac],
    ["repeater", "wlan", "5ghz", -80, 866, "aa"]
  );
  assert.equal(rows[2].node, "box");
});

test("box and repeaters stay out with the switch off, in groups and on the map", () => {
  for (const other of [{ showNodes: false }, { group: "ap" }, { view: "map" }]) {
    assert.deepEqual(network.visibleClients({ ...listState, ...other }, NOW).map((c) => c.name), ["tv <b>", "old"]);
  }
});

test("filters, their numbers and the search take box and repeaters in; the box is not unassigned", () => {
  const names = (filter, query = "") => network.visibleClients({ ...listState, filter, query }, NOW).map((c) => c.name);
  assert.deepEqual(names("weak"), ["Repeater"]);
  assert.deepEqual(names("unassigned"), ["old"]);
  assert.deepEqual(names("all", "1700"), ["Repeater"]);
  assert.match(network.renderChips(listState, t, NOW), />Alle<b>4<\/b>/);
  assert.match(network.renderChips({ ...listState, showNodes: false }, t, NOW), />Alle<b>2<\/b>/);
});

test("the row of the box or a repeater says which it is and opens no device page", () => {
  const html = table.renderTable(listState, t, NOW, network.visibleClients(listState, NOW));
  const row = html.slice(html.indexOf("<tbody>")).split("</tr>")[0];
  assert.match(row, /Repeater/);
  // under the name, where it does not widen the columns of the numbers; the box has its own icon
  assert.match(row.slice(0, row.indexOf('<td class="wide"')), /<small><span class="chip info">Repeater<\/span><\/small>/);
  assert.equal(row.match(/class="chip info"/g).length, 1);
  const [boxRow] = table.renderTable(listState, t, NOW, network.visibleClients({ ...listState, query: "Box" }, NOW).filter((c) => c.node === "box")).split("<tbody>")[1].split("</tr>");
  assert.ok(boxRow.includes(ic("router")));
  assert.match(row, /Box · WLAN 5 GHz/);
  assert.match(row, /866 \/ 650 Mbit\/s/);
  assert.doesNotMatch(row, /data-dev/);
  assert.equal(network.listOrder(listState, NOW).some((c) => c.node), false);
});

test("the list of Manage on a narrow screen says what each page is set to and leaves out what is unknown", () => {
  const sums = panel.sideSummaries(t, { filterMode: "exclude", stale: 3, look: { theme: "ocean", mode: "ha", size: "m" }, version: "1.30.0" });
  const side = panel.renderSubTabs("filter", t, {}, sums);
  for (const text of ["Alle außer ausgewählten", "3 lange offline", "Ozean, Wie Home Assistant, Normal", "Version 1.30.0"]) {
    assert.ok(side.includes(`<span class="ssum">${text}</span>`), text);
  }
  const none = panel.sideSummaries(t);
  assert.deepEqual([none.filter, none.cleanup, none.look, none.about], ["", "", "", ""]);
});

test("a changed selection can be discarded, an unchanged one has nothing to discard", async () => {
  const filter = await import(`${base}panel-filter.js`);
  const current = { filter_mode: "all", filter_devices: [], ignore_guests: false, ignore_private_macs: false };
  const page = { current, draft: { ...current }, preview: { keep: [], add: [], remove: [], devices: [] } };
  assert.doesNotMatch(filter.renderPreview(page, t), /fdiscard/);
  assert.match(filter.renderPreview({ ...page, draft: { ...current, ignore_guests: true } }, t), /data-act="fdiscard">Verwerfen/);
});

test("hints of one kind stand once and a quiet range usage is not one", () => {
  const h = (id, key, level, n) => ({ id, key, level, n, values: {} });
  const list = [h("a", "poolFixed", "warn", 1), h("b", "poolFixed", "warn", 2), h("c", "poolUsage", "info", null), h("d", "dup", "bad", 3), h("e", "dup", "bad", 4)];
  const groups = head.hintGroups(list, ["d"]);
  assert.deepEqual(groups.map((g) => [g.key, g.list.length]), [["poolFixed", 2], ["dup", 1]]);
  assert.equal(head.hintGroups([h("f", "poolUsage", "warn", null)], []).length, 1);
});

const aside = (html) => html.match(/<aside class="nside">([\s\S]*?)<\/aside>/)[1];

test("the chosen address stands beside the map when the panel is wide, else in a popup, and stays across the threshold", () => {
  const wideHtml = headDraw({ width: 1200 }, { sel: 150 });
  assert.match(wideHtml, /<div class="nlay"><section class="card nmain">/);
  assert.match(aside(wideHtml), /class="adetail"/);
  assert.match(aside(wideHtml), /data-adnav="-1"[\s\S]*data-adclose="1"/);
  assert.doesNotMatch(aside(wideHtml), /Auffälligkeiten|[↑↓✕]/);
  assert.doesNotMatch(wideHtml, /id="a-detail"/);
  const narrow = headDraw({ width: 900 }, { sel: 150 });
  assert.match(narrow, /id="a-detail"/);
  assert.doesNotMatch(aside(narrow), /adetail/);
  assert.match(headDraw({ width: 1200 }, { sel: 150 }), /class="adetail"/);
});

test("without a chosen address the side column has the hints and the groups", () => {
  const own = { ...lan.own, blocks: [{ id: 1, name: '<b>"Cams"', from: 40, to: 49, color: "--b1" }] };
  const side = aside(headDraw({ width: 1200 }, { own }));
  assert.match(side, /Auffälligkeiten/);
  assert.match(side, /Adressgruppen/);
  assert.match(side, /data-agroups="open" data-k="groups-open"[\s\S]*Bearbeiten/);
  assert.match(side, /&lt;b&gt;&quot;Cams&quot;/);
  assert.match(aside(headDraw({ width: 1200 })), /Anlegen/);
  // the button has gone from the head of the page
  assert.equal(headDraw({ width: 1200 }).split('data-agroups="open"').length, 2);
});

test("the hints fold away below 1000 px and are hidden by kind", () => {
  const clients = [...lan.clients, { id: "f1", mac: "F1", ip: "192.168.79.121", name: "A<", online: true }, { id: "f2", mac: "F2", ip: "192.168.79.122", name: "B", online: true }];
  const fixed = { ...lan.fixed, F1: { fixed: true }, F2: { fixed: true } };
  const draw = (width, addr = {}) => aside(addresses.renderAddresses({ t, language: "de", now: NOW, width, addr: { ...headAddr, fixed, ...addr }, clients, nodes: lan.nodes }));
  assert.match(draw(900), /<button class="nhh" data-ahints="toggle" data-k="n-hints" aria-expanded="false">/);
  assert.match(draw(900, { hintsOpen: true }), /class="card nhints open"[\s\S]*aria-expanded="true"/);
  const side = draw(1200);
  assert.doesNotMatch(side, /data-ahints/);
  assert.match(side, /feste Adressen im DHCP-Bereich\.<\/b>/);
  assert.match(side, /data-amute="(pool-fix:\d+\|){2}pool-fix:\d+"/);
  assert.match(side, /<button class="njump" data-aip="121" data-k="nj-pool-fix:121"><span class="mono">\.121<\/span><span class="nn">A&lt;<\/span>/);
  assert.match(draw(1200, { own: { ...lan.own, muted: ["offline-fix"] } }), /1 ausgeblendet · <button data-aunmute>/);

  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { sel: null, own: { ...lan.own, muted: ["a"] }, hintsOpen: false } };
  p._update = () => {};
  p._saveOwn = () => {};
  p._onAddressClick({ ahints: "toggle" });
  assert.equal(p._state.addr.hintsOpen, true);
  p._onAddressClick({ amute: "a|b|c" });
  assert.deepEqual(p._state.addr.own.muted, ["a", "b", "c"]);
});

test("an address used twice says so in its detail", () => {
  const clients = [...lan.clients, { id: "d6", mac: "M6", ip: "192.168.79.150", name: "Twin<", online: true }];
  const draw = (sel) => addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr: { ...headAddr, sel }, clients, nodes: lan.nodes });
  assert.match(draw(150), /Doppelt benutzt von [^<]*Twin&lt;\./);
  assert.doesNotMatch(draw(150), /data-key="ad-/);
  assert.doesNotMatch(aside(draw(45)), /Doppelt benutzt/);
});

test("the side column sticks below the header, whether that has one row or two", async () => {
  const { PANEL_CSS } = await import(`${base}panel-styles.js`);
  assert.match(PANEL_CSS, /@container app \(min-width: 1000px\) \{[\s\S]*?\.nside \{[^}]*position: sticky; top: 112px; max-height: calc\(100vh - 176px\);/);
  assert.match(PANEL_CSS, /@container app \(min-width: 1181px\) \{ \.nside \{ top: 72px; max-height: calc\(100vh - 136px\); \} \}/);
  // the hints of the routes page stand apart
  assert.match(PANEL_CSS, /\.ahints \{ display: grid; gap: 8px; \}/);
  assert.match(PANEL_CSS, /\.ngroups \.nlink \{ min-height: 44px; margin-block: -8px; \}/);
});

test("drawing the page anew leaves the side column where it was scrolled to", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  let side = { scrollTop: 240 };
  const el = {
    contains: () => false,
    querySelector: (sel) => (sel === ".nside" ? side : null),
    querySelectorAll: () => [],
    set innerHTML(value) {
      side = { scrollTop: 0 };
    },
  };
  p._html = {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => el, activeElement: null } });
  p._set("addresses-view", "<aside class=\"nside\"></aside>");
  assert.equal(side.scrollTop, 240);
});

test("a note left by pressing elsewhere draws the page only after the press is over", async () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { addr: { own: { notes: {}, names: {} } }, colDrag: null };
  p._saveOwn = () => {};
  let drawn = 0;
  p._update = () => drawn++;
  const note = { value: "Keller", dataset: { aown: "note", ip: "192.168.79.10" } };
  // left by the keyboard: at once
  p._onAddressOwn(note);
  await tick();
  assert.equal(drawn, 1);
  p._pressAt = Date.now();
  p._onAddressOwn(note);
  await tick();
  assert.equal(drawn, 1);
  p._onRelease({ type: "pointerup", pointerId: 1 });
  // the click comes right after the release, before the page is drawn
  assert.equal(drawn, 1);
  await tick();
  assert.equal(drawn, 2);
  p._onRelease({ type: "pointerup", pointerId: 1 });
  await tick();
  assert.equal(drawn, 2);
});

test("Escape in a text field beside the column keeps the chosen address", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { sel: 150 } };
  let closed = 0;
  p._closeDetail = () => closed++;
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: () => null } });
  const field = (popup) => ({ matches: (sel) => sel.includes("textarea"), closest: (sel) => (popup && sel === "#a-detail" ? {} : null) });
  const press = (target) => p._onKey({ key: "Escape", target, preventDefault: () => {} });
  press(field(false));
  assert.equal(closed, 0);
  press(field(true));
  press({ matches: () => false, closest: () => null });
  assert.equal(closed, 2);
});

const namesDraw = (more = {}, width = 1200) => addresses.renderAddresses({ t, language: "de", now: NOW, width, addr: { ...headAddr, view: "names", ...more }, clients: lan.clients, nodes: lan.nodes });
const namesCell = (html, n) => html.match(new RegExp(`<button class="nc[^>]*data-aip="${n}".*?</button>`))?.[0];

test("the names view writes who has an address into the tile and folds the rows that are all free", () => {
  const html = namesDraw();
  assert.match(namesCell(html, 150), /<span class="nm">Wallbox<\/span>/);
  assert.match(namesCell(html, 1), /data-s="box"><b>1<\/b><svg[\s\S]*<span class="nm">FRITZ!Box 7590<\/span>/);
  // .50 to .99 are free and outside the range: one line for them, the range starts a new one
  assert.match(html, /<button class="nfold" data-aopen="50" data-ato="99" data-k="nfold-50">[\s\S]*?\.50 – \.99<\/span><span>50 Adressen frei<\/span><\/button>/);
  assert.match(html, /<button class="nfold in[^"]*" data-aopen="130" data-ato="149"/);
  assert.equal(namesCell(html, 60), undefined);
  // an opened block stands in full
  const open = namesDraw({ openRows: [50, 60, 70, 80, 90] });
  for (const n of [50, 99]) assert.ok(namesCell(open, n));
  assert.doesNotMatch(open, /data-aopen="50"/);
  // nothing is folded while filtering or searching, nor the row of the chosen address
  assert.doesNotMatch(namesDraw({ query: "wall" }), /class="nfold/);
  assert.doesNotMatch(namesDraw({ filter: "free" }), /class="nfold/);
  assert.ok(namesCell(namesDraw({ sel: 75 }), 75));
  // too narrow for names: the map
  assert.doesNotMatch(namesDraw({}, 600), /class="nm"|class="nfold/);
});

test("the outline of the DHCP range stays closed where a folded block meets a row that is only partly in it", () => {
  const network = { ...lan.network, pool_from: "192.168.79.25", pool_to: "192.168.79.200" };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr: { ...headAddr, network, own: undefined, view: "names" }, clients: [], nodes: [] });
  // above .30 the addresses .20 to .24 are outside, below .199 those from .201 on
  assert.match(html, /<button class="nfold in tp bp" style="--t:5;--b:1" data-aopen="30" data-ato="199"/);
});

test("one address of the names view is a stop of the Tab key, also without the box in a shown row", () => {
  const m = addresses.addressModel(lan);
  const ctx = { t, own: lan.own, filter: "all", query: "", sel: null, hints: [] };
  const bare = { ...m, gatewayOctet: null, cells: m.cells.map((c) => (c.n < 10 ? { ...c, state: "free", device: null } : c)) };
  const html = addressMap.mapHtml(bare, ctx, { cols: 10, names: true });
  assert.equal((html.match(/tabindex="0"/g) ?? []).length, 1);
});

test("the tooltip says address, holder, kind, state, range, group and note, all escaped", () => {
  const own = { ...lan.own, names: { M1: "NAS" }, notes: { "192.168.79.10": '<b>"x"</b>' }, blocks: [{ id: 1, name: "<i>", from: 10, to: 12, color: "--b1" }] };
  const m = addresses.addressModel({ ...lan, own });
  const tip = addressMap.tooltipHtml(m, own, 10, t, NOW);
  assert.match(tip, /<span class="mono">192\.168\.79\.10<\/span><b>NAS<\/b>/);
  assert.match(tip, /<small>fest · online · Gruppe &lt;i&gt;<\/small>/);
  assert.match(tip, /<small>&lt;b&gt;&quot;x&quot;&lt;\/b&gt;<\/small>/);
  assert.match(addressMap.tooltipHtml(m, own, 120, t, NOW), /dynamisch · online · im DHCP-Bereich/);
  assert.match(addressMap.tooltipHtml(m, own, 37, t, NOW), /offline, zuletzt /);
  assert.match(addressMap.tooltipHtml(m, own, 45, t, NOW), /<b>Neu<\/b><small>Geplant<\/small>$/);
  assert.match(addressMap.tooltipHtml(m, own, 60, t, NOW), /<b>Frei<\/b>$/);
  assert.match(addressMap.tooltipHtml(m, own, 0, t, NOW), /<b>Nicht nutzbar<\/b>/);
});

/** A panel on the address page with cells that can be hovered. */
const hoverPanel = (addr = {}) => {
  const classes = () => {
    const set = new Set();
    return { set, contains: (c) => set.has(c), toggle: (c, on) => (on ? set.add(c) : set.delete(c)) };
  };
  const cells = [10, 65, 150].map((n) => {
    const el = { dataset: { aip: String(n) }, classList: classes(), matches: () => false, getBoundingClientRect: () => ({ left: 100, top: 300, bottom: 340, width: 40 }) };
    el.closest = (sel) => (sel === ".nc" ? el : null);
    return el;
  });
  const tip = { hidden: true, innerHTML: "", style: {}, getBoundingClientRect: () => ({ width: 120, height: 60 }) };
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { ...headAddr, ...addr }, data: { clients: lan.clients, nodes: lan.nodes }, oldAddr: null };
  Object.defineProperty(p, "_t", { value: t });
  Object.defineProperty(p, "shadowRoot", {
    value: {
      querySelector: (sel) => (sel === "#ntip" ? tip : (cells.find((c) => sel === `#addresses-view .nc[data-aip="${c.dataset.aip}"]`) ?? null)),
      querySelectorAll: () => cells,
    },
  });
  const zone = { closest: (sel) => (sel === "[data-hl]" ? { dataset: { hl: "60-69" } } : null) };
  const away = () => cells.filter((c) => c.classList.set.has("away")).map((c) => c.dataset.aip);
  return { p, cells, tip, zone, away };
};

test("resting on a cell shows its tooltip, on a zone or group dims the rest, never for a finger", () => {
  const { p, cells, tip, zone, away } = hoverPanel();
  p._onAddressHover({ pointerType: "mouse", target: cells[0] });
  assert.equal(tip.hidden, false);
  assert.match(tip.innerHTML, /192\.168\.79\.10/);
  assert.deepEqual([tip.style.left, tip.style.top], ["60px", "234px"]);
  p._onAddressHover({ pointerType: "mouse", target: zone });
  assert.equal(tip.hidden, true);
  assert.deepEqual(away(), ["10", "150"]);
  p._onAddressHover({ pointerType: "touch", target: cells[0] });
  assert.equal(tip.hidden, true);
  assert.deepEqual(away(), []);
  // the form of the range shows its own outline
  p._state.addr.poolOpen = true;
  p._onAddressHover({ pointerType: "mouse", target: zone });
  assert.deepEqual(away(), []);
});

test("the tooltip of the keyboard, and what a redraw, a click and another page leave of it", () => {
  const { p, cells, tip, zone, away } = hoverPanel();
  // focus by a tap or a click shows nothing
  p._onAddressFocus({ target: cells[0] });
  assert.equal(tip.hidden, true);
  cells[0].matches = (sel) => sel === ".nc:focus-visible";
  p._onAddressFocus({ target: cells[0] });
  assert.equal(tip.hidden, false);
  // drawn anew: found again on the new cell, gone with it
  tip.innerHTML = "";
  p._restoreAddressHover();
  assert.match(tip.innerHTML, /192\.168\.79\.10/);
  cells[0].dataset.aip = "11";
  p._restoreAddressHover();
  assert.equal(tip.hidden, true);
  p._onAddressHover({ pointerType: "mouse", target: zone });
  cells[1].classList.set.clear();
  cells[0].classList.set.clear();
  p._restoreAddressHover();
  assert.deepEqual(away(), ["11", "150"]);
  p._onAddressHover({ pointerType: "mouse", target: cells[2] });
  p._hideTip();
  p._restoreAddressHover();
  assert.equal(tip.hidden, true);
});

test("a folded block opens in full, another block folds again", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  const focused = [];
  let drawn = 0;
  p._state = { tab: "addresses", addr: { sel: null, openRows: [] } };
  p._renderAddresses = () => drawn++;
  p._update = () => {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => ({ focus: () => focused.push(sel) }) } });
  assert.equal(p._onAddressClick({ aopen: "50", ato: "99" }), true);
  assert.deepEqual(p._state.addr.openRows, [50, 60, 70, 80, 90]);
  assert.equal(drawn, 1);
  assert.deepEqual(focused, ['.nc[data-aip="50"]']);
  p._onAddressClick({ anet: "192.168.7.0" });
  assert.deepEqual(p._state.addr.openRows, []);
  p._state.addr.openRows = [50];
  p._onAddressClick({ ablock: "192.168.7.0", an: "3" });
  assert.deepEqual(p._state.addr.openRows, []);
});

test("the arrow keys step over a folded block", () => {
  const grid = { style: { getPropertyValue: () => "10" } };
  const cells = [45, 49, 100, 105].map((n) => ({ dataset: { aip: String(n) }, tabIndex: -1, focused: 0, classList: { contains: (c) => c === "nc" }, closest: () => grid, focus() { this.focused++; } }));
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => cells.find((c) => sel === `.nc[data-aip="${c.dataset.aip}"]`) ?? null } });
  const key = (target, name) => p._onAddressKey(target, { key: name, preventDefault: () => {} });
  key(cells[0], "ArrowDown");
  key(cells[1], "ArrowRight");
  key(cells[3], "ArrowUp");
  assert.deepEqual(cells.map((c) => c.focused), [1, 0, 1, 1]);
});

/** A panel in the names view; the page holds the cells given and, where asked, folded rows. */
const namesPanel = (addr, { cells = [], folds = true } = {}) => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { ...headAddr, view: "names", openRows: [], ...addr } };
  p._renderAddresses = () => {};
  Object.defineProperty(p, "shadowRoot", {
    value: { querySelector: (sel) => (sel === ".nfold" && folds ? {} : null), querySelectorAll: () => cells.map((n) => ({ dataset: { aip: String(n) } })) },
  });
  return p;
};

test("closing the detail keeps the row of the address open in the names view", () => {
  const p = namesPanel({ sel: 75 });
  p._closeDetail();
  assert.deepEqual(p._state.addr.openRows, [70]);
  assert.match(namesDraw({ openRows: p._state.addr.openRows }), /<button class="nc[^>]*data-aip="75"/);
});

test("previous and next in the detail go to every address, also a folded one", () => {
  const p = namesPanel({ sel: 49 }, { cells: [49, 100] });
  p._stepAddress(1);
  assert.equal(p._state.addr.sel, 50);
  p._state.addr.sel = 255;
  p._stepAddress(1);
  assert.equal(p._state.addr.sel, 255);
  // without folded rows the page as drawn says what comes next
  const q = namesPanel({ sel: 49 }, { cells: [49, 100], folds: false });
  q._stepAddress(1);
  assert.equal(q._state.addr.sel, 100);
});

test("the tooltip is measured at the left edge, not where it stood before", () => {
  const { p, cells, tip } = hoverPanel();
  tip.style.left = "900px";
  tip.style.top = "500px";
  const measured = [];
  tip.getBoundingClientRect = () => {
    measured.push([tip.style.left, tip.style.top]);
    return { width: 120, height: 60 };
  };
  p._onAddressHover({ pointerType: "mouse", target: cells[0] });
  assert.deepEqual(measured, [["0px", "0px"]]);
});

test("a scroll hides the tooltip, but the one of the focused cell moves with it", () => {
  const { p, cells, tip } = hoverPanel();
  cells[0].matches = (sel) => sel === ".nc:focus-visible";
  p.shadowRoot.activeElement = cells[0];
  p._onAddressFocus({ target: cells[0] });
  cells[0].getBoundingClientRect = () => ({ left: 100, top: 200, bottom: 240, width: 40 });
  p._onAddressScroll();
  assert.equal(tip.hidden, false);
  assert.equal(tip.style.top, "134px");
  p.shadowRoot.activeElement = null;
  p._onAddressScroll();
  assert.equal(tip.hidden, true);
});

test("Escape in the note of the popup closes it although the field has the focus", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", data: { clients: lan.clients, nodes: lan.nodes }, addr: { ...headAddr, sel: 150 } };
  p._hass = { language: "de" };
  p._html = {};
  const view = { innerHTML: "", contains: () => true, querySelector: () => null, querySelectorAll: () => [] };
  const note = { dataset: {}, matches: (sel) => sel.includes("textarea"), closest: (sel) => (sel === "#a-detail" ? {} : null), blur: () => (root.activeElement = null) };
  const root = { activeElement: note, querySelector: (sel) => (sel === "#addresses-view" ? view : null), querySelectorAll: () => [] };
  Object.defineProperty(p, "shadowRoot", { value: root });
  Object.defineProperty(p, "clientWidth", { value: 800 });
  p._onKey({ key: "Escape", target: note, preventDefault: () => {} });
  assert.equal(p._state.addr.sel, null);
  assert.equal(root.activeElement, null);
  assert.match(view.innerHTML, /class="nmap/);
  assert.doesNotMatch(view.innerHTML, /id="a-detail"/);
});

test("Escape in the search field leaves the form of the DHCP range and what is typed there", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  const draft = { first: "120", last: "180" };
  p._state = { tab: "addresses", addr: { sel: null, poolOpen: true, poolDraft: draft } };
  p._renderAddresses = () => {};
  Object.defineProperty(p, "shadowRoot", { value: { activeElement: null, querySelector: () => null } });
  const field = (form) => ({ matches: (sel) => sel.includes("input"), closest: (sel) => (form && sel === ".npool" ? {} : null) });
  const press = (target) => p._onKey({ key: "Escape", target, preventDefault: () => {} });
  press(field(false));
  assert.equal(p._state.addr.poolOpen, true);
  assert.equal(p._state.addr.poolDraft, draft);
  press(field(true));
  assert.equal(p._state.addr.poolOpen, false);
});

test("a chosen address that the list does not show leaves the focus on Close", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { tab: "addresses", addr: { sel: 77 } };
  const focused = [];
  const close = { focus: () => focused.push("close") };
  const root = { activeElement: null, querySelector: (sel) => (sel === '[data-k="ad-close"]' ? close : null) };
  Object.defineProperty(p, "shadowRoot", { value: root });
  p._focusChosen();
  assert.deepEqual(focused, ["close"]);
});

test("the DHCP usage below the warning is not counted among the hidden hints", () => {
  const m = addresses.addressModel(lan);
  const usage = addresses.addressHints(m, { fixedKnown: true }).find((h) => h.key === "poolUsage");
  assert.equal(usage.level, "info");
  const html = headDraw({ width: 1200 }, { own: { ...lan.own, muted: [usage.id] } });
  assert.doesNotMatch(html, /ausgeblendet/);
});

test("a count of one is told in the singular on the address page", () => {
  for (const language of ["de", "en"]) {
    const words = texts.panelTexts(language);
    const m = addresses.addressModel(lan);
    const card = (first, last) => addresses.poolCard(m, { t: words, addr: { poolDraft: { first, last } } });
    // one address, holding the Wallbox, which is fixed
    const one = card("150", "150");
    assert.match(one, language === "de" ? /: 1 Adresse, davon/ : /: 1 address, 1 of them/);
    assert.match(one, language === "de" ? /<b>1 festes Gerät<\/b> liegt/ : /<b>1 fixed device<\/b> lies/);
    // all but the Phone at .120
    assert.match(card("130", "200"), language === "de" ? /<b>1 dynamisches Gerät<\/b> hat/ : /<b>1 dynamic device<\/b> has/);
    const taken = addresses.entryPreview(m, lan.own, { kind: "hold", range: ".148-.152" }, words.addr).text;
    assert.match(taken, language === "de" ? /1 davon ist von einem Gerät belegt\./ : /1 of them is taken by a device\./);
    const own = { ...lan.own, blocks: [{ id: 1, name: "x", from: 40, to: 40, color: "--b1" }] };
    const groups = head.groupsHtml(m, { t: words, own });
    assert.match(groups, language === "de" ? /, 1 Adresse"/ : /, 1 address"/);
    const sheet = exporter.printSheet({ m: { ...m, poolSize: 1 }, own: lan.own, t: words, language, opts: {}, now: new Date() });
    assert.match(sheet, language === "de" ? />1 Adresse</ : />1 address</);
  }
});

// the WireGuard connections as the panel gets them; the box gives each device an address behind the DHCP range
const tunnel = (n, name, more = {}) => ({ key: name, uid: name, name, kind: "device", enabled: true, connected: false, since: null, remote_net: `192.168.79.${n}/32`, ...more });
const tunnels = [
  tunnel(201, "Phone <away>", { connected: true, since: NOW / 1000 - 7200, remote_net: "192.168.79.201/32,fd00::1/128" }),
  tunnel(202, "Laptop"),
  tunnel(203, "Tablet", { enabled: false }),
  tunnel(0, "Parents", { kind: "site", connected: true, remote_net: "192.168.20.0/24" }),
  tunnel(0, "Nothing", { remote_net: null }),
];
const wgPage = (more = {}, width = 1200, words = t, language = "de") => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, ...more };
  return addresses.renderAddresses({ t: words, language, now: NOW, width, addr, clients: lan.clients, nodes: lan.nodes, vpn: tunnels });
};

test("the address of a WireGuard connection is taken, also while the tunnel is down or switched off", () => {
  const before = addresses.addressModel(lan);
  const m = addresses.addressModel({ ...lan, vpn: tunnels });
  assert.deepEqual([201, 202, 203, 204].map((n) => m.cells[n].state), ["vpn", "offvpn", "offvpn", "free"]);
  assert.equal(m.cells[201].device.name, "Phone <away>");
  assert.equal(m.used, before.used + 3);
  assert.equal(m.free, before.free - 3);
  assert.equal(m.fixed, before.fixed + 3);
  assert.equal(m.online, before.online + 1);
  assert.equal(addresses.addressModel({ ...lan, vpn: null }).used, before.used);
});

test("a WireGuard address is never offered as the next free one", async () => {
  const { zoneStats } = await import(`${base}panel-address-head.js`);
  const m = addresses.addressModel({ ...lan, vpn: [...tunnels, tunnel(100, "Inside")] });
  assert.equal(zoneStats(m, m.zones.find((z) => z.id === "high")).next, 204);
  assert.equal(m.firstFree, 101);
});

test("a link between two sites and an address outside the network take nothing", () => {
  const before = addresses.addressModel(lan);
  const vpn = [tunnel(0, "Site", { kind: "site", remote_net: "192.168.79.210/32" }), tunnel(0, "Net", { remote_net: "192.168.79.0/24" }), tunnel(0, "Far", { remote_net: "10.0.0.5/32" }), tunnel(0, "Junk", { remote_net: "x/32,," })];
  assert.equal(addresses.addressModel({ ...lan, vpn }).used, before.used);
});

test("a device the box lists keeps its address against a WireGuard connection", () => {
  const m = addresses.addressModel({ ...lan, vpn: [tunnel(150, "Tunnel"), tunnel(1, "Box?")] });
  assert.equal(m.cells[150].device.name, "Wallbox");
  assert.equal(m.cells[1].state, "box");
  assert.equal(m.duplicates.size, 0);
});

test("an own entry on a WireGuard address stays and raises no warning", () => {
  const own = { ...lan.own, entries: [{ id: 7, name: "By hand", from: 201, to: 201, kind: "hold", note: "mine" }] };
  const m = addresses.addressModel({ ...lan, own, vpn: tunnels });
  assert.equal(m.cells[201].state, "vpn");
  const keys = addresses.addressHints(m, { fixedKnown: true }).map((h) => h.key);
  assert.ok(!keys.includes("entryConflict"));
  const html = wgPage({ own, sel: 201 });
  assert.match(html, /By hand/);
  assert.doesNotMatch(html, /reserviert diese Adresse/);
});

test("the filters and the search find the WireGuard addresses", () => {
  const m = addresses.addressModel({ ...lan, vpn: tunnels });
  const pick = (filter, query = "") => m.cells.filter((c) => c.n > 200 && c.n < 250 && addresses.matches(m, c, { filter, query, own: lan.own })).map((c) => c.n);
  assert.deepEqual(pick("fix"), [201, 202, 203]);
  assert.deepEqual(pick("online"), [201]);
  assert.deepEqual(pick("offline"), [202, 203]);
  assert.deepEqual(pick("all", "laptop"), [202]);
  assert.deepEqual(pick("all", "wireguard"), [201, 202, 203]);
});

test("map, legend and tooltip show a WireGuard address with its shield", () => {
  const html = wgPage();
  assert.match(html, /<span class="nb" data-s="vpn"><b>201<\/b><svg/);
  assert.match(html, /<span class="nb" data-s="offvpn"><b>202<\/b><svg/);
  assert.match(html, /<i class="nb mini" data-s="vpn"><svg[^]*?<\/i>WireGuard<\/span>/);
  assert.match(html, /aria-label="192\.168\.79\.202, Laptop, WireGuard, nicht verbunden"/);
  const none = addresses.renderAddresses({ t, language: "de", now: NOW, width: 1200, addr: { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null }, clients: lan.clients, nodes: lan.nodes });
  assert.doesNotMatch(none.slice(none.indexOf("nlegend"), none.indexOf("</section>", none.indexOf("nlegend"))), /WireGuard/);
  const m = addresses.addressModel({ ...lan, vpn: tunnels });
  const tip = (n) => addressMap.tooltipHtml(m, lan.own, n, t, NOW);
  assert.match(tip(201), /<b>Phone &lt;away&gt;<\/b><small>WireGuard · Verbunden<\/small>/);
  assert.match(tip(202), /WireGuard · Ein, nicht verbunden/);
  assert.match(tip(203), /WireGuard · Aus/);
});

test("the list names the WireGuard connection and its state", () => {
  const html = wgPage({ view: "list" });
  const row = (n) => new RegExp(`<tr class="nrow[^"]*" data-aip="${n}"[^]*?</tr>`).exec(html)[0];
  assert.match(row(201), /Phone &lt;away&gt;[^]*WireGuard[^]*Verbunden/);
  assert.match(row(202), /Ein, nicht verbunden/);
  assert.match(row(203), /Aus</);
  assert.doesNotMatch(row(202), /zuletzt/);
});

test("the chosen WireGuard address tells its connection and leads to the VPN page", () => {
  const html = wgPage({ sel: 201 });
  assert.match(html, /Phone &lt;away&gt;/);
  assert.match(html, /<dt>Verbunden seit<\/dt><dd>/);
  assert.match(html, /data-avpn="1"/);
  // it has no MAC, so no display name of its own can be kept for it
  assert.doesNotMatch(html, /id="a-alias"|<dt>MAC<\/dt>/);
  assert.doesNotMatch(wgPage({ sel: 202 }), /Verbunden seit/);
  assert.match(wgPage({ sel: 201 }, 1200, texts.panelTexts("en"), "en"), /<dt>Connected since<\/dt>/);
});

test("a new DHCP range over a WireGuard address says so", () => {
  const m = addresses.addressModel({ ...lan, vpn: tunnels });
  const change = addresses.poolChange(m, "100", "202");
  assert.ok(change.fixedInside.map((d) => d.name).includes("Laptop"));
  assert.ok(!change.outside.some((d) => d.vpn));
});

test("the export has the WireGuard addresses as fixed ones", () => {
  const m = addresses.addressModel({ ...lan, vpn: tunnels });
  const row = exporter.addressRows(m, lan.own, t, {}).find((r) => r.n === 202);
  assert.deepEqual([row.kind, row.name, row.link, row.online, row.mac], ["fixed", "Laptop", "WireGuard", false, ""]);
  const sheet = exporter.printSheet({ m, own: lan.own, t, language: "de", opts: { map: true, mac: true, poolNames: false }, now: new Date() });
  assert.match(sheet, /<span class="cell fix" >202<\/span>/);
  assert.match(sheet, /<td class="nm">Laptop<\/td><td><span class="tag fix">/);
});

test("the address page of the panel gets the WireGuard connections of the box", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { data: { clients: lan.clients, nodes: lan.nodes, vpn: tunnels }, addr: { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed } };
  assert.equal(p._addressModel().cells[201].state, "vpn");
});

test("orbit needs a mesh and is not the first view", () => {
  assert.equal(map.mapKindFor({ ...mapState }), "layers");
  assert.equal(map.mapKindFor({ ...mapState, mapKind: "orbit" }), "orbit");
  assert.equal(map.mapKindFor({ ...mapState, mapKind: "orbit", data: { nodes: [], clients: [] } }), "layers");
  assert.match(map.renderMap({ ...mapState, data: { nodes: [], clients: [] } }, t, NOW, []), /data-mapkind="orbit"[^>]*disabled/);
});

test("the head of the map switches between layers and orbit", () => {
  const layers = map.renderMap(mapState, t, NOW, mapData.clients);
  assert.match(layers, /data-mapkind="layers" data-k="kind-layers" aria-pressed="true">Ebenen</);
  assert.match(layers, /data-mapkind="orbit" data-k="kind-orbit" aria-pressed="false">Orbit</);
  assert.match(layers, /data-act="map-dense"/);
  const orbit = map.renderMap({ ...mapState, mapKind: "orbit", orbit: { width: 1000, view: null } }, t, NOW, mapData.clients);
  assert.match(orbit, /data-mapkind="orbit" data-k="kind-orbit" aria-pressed="true">/);
  // without a mesh the choice is kept, but the layers are on show and pressed
  const flat = map.renderMap({ ...mapState, mapKind: "orbit", data: { ...mapData, nodes: [] } }, t, NOW, mapData.clients);
  assert.match(flat, /data-mapkind="layers"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(flat, /id="orbit"/);
});

test("the chosen view of the map is kept in this browser", () => {
  const stored = new Map();
  globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) };
  try {
    assert.equal(panel.rememberedMapKind(), "layers");
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    p._state = { ...mapState, mapKind: "layers" };
    let drawn = 0;
    p._update = () => drawn++;
    p._hideTip = () => {};
    Object.defineProperty(p, "shadowRoot", { value: { querySelectorAll: () => [] } });
    const press = (kind) => {
      const button = { dataset: { mapkind: kind }, closest: (sel) => (sel.startsWith("button") ? button : null) };
      p._onClick({ target: button });
    };
    press("orbit");
    assert.equal(p._state.mapKind, "orbit");
    assert.equal(stored.get("fritzbox_network_panel_map"), "orbit");
    assert.equal(panel.rememberedMapKind(), "orbit");
    press("layers");
    assert.equal(panel.rememberedMapKind(), "layers");
    assert.equal(drawn, 2);
  } finally {
    delete globalThis.localStorage;
  }
  assert.equal(panel.rememberedMapKind(), "layers");
});

test("without a mesh the panel does not treat the map as an orbit", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { ...mapState, tab: "net", sel: null, mapKind: "orbit" };
  assert.equal(p._onOrbit(), true);
  p._state.data = { ...mapData, nodes: [] };
  assert.equal(p._onOrbit(), false);
});

test("in the network map centres the device in the orbit, near enough to read it", () => {
  const layout = { bounds: [-500, -400, 500, 400], height: 800, net: { x: 0, y: 0 }, pos: [{ hub: { id: "aa" }, x: 0, y: 0, layout: { nodes: [{ id: "d", x: 200, y: -100 }] } }] };
  const run = (view, inStage = true) => {
    const p = Object.create(panel.FritzboxNetworkPanel.prototype);
    p._state = { ...mapState, tab: "net", sel: null, mapKind: "orbit", orbit: { width: 1000, view, layout } };
    const calls = [];
    const stage = { scrollIntoView: () => calls.push("stage") };
    const node = { closest: (sel) => (inStage && sel === ".stage" ? stage : null), scrollIntoView: () => calls.push("node"), focus: () => calls.push("focus") };
    const classes = new Set(["data-intro"]);
    const svg = { querySelector: () => ({ setAttribute() {} }), removeAttribute: (name) => classes.delete(name), classList: { toggle() {} } };
    Object.defineProperty(p, "shadowRoot", { value: { querySelector: (sel) => (sel === "#orbit" ? svg : node) } });
    p._reveal = "d";
    globalThis.CSS = { escape: (s) => s };
    try {
      p._backToList("d");
    } finally {
      delete globalThis.CSS;
    }
    return { view: p._state.orbit.view, calls, intro: classes.has("data-intro") };
  };
  // near already: the zoom stays, the device goes to the middle
  const near = run({ k: 2, x: 0, y: 0 });
  assert.deepEqual(near.view, { k: 2, x: 100, y: 600 });
  assert.deepEqual(near.calls, ["stage", "focus"]);
  // the devices must not fly in from elsewhere while one is shown
  assert.equal(near.intro, false);
  // so far out that the names are gone: closer
  assert.deepEqual(run({ k: 0.4, x: 0, y: 0 }).view, { k: 0.95, x: 310, y: 495 });
  // an offline device is a tile in the drawer below: the orbit stays as it is
  const offline = run(null, false);
  assert.equal(offline.view, null);
  assert.deepEqual(offline.calls, ["node", "focus"]);
});

const phoneOrbit = (extra = {}, matching = everyone, data = mapData) =>
  drawOrbit({ orbit: { width: 360, view: null }, ...extra }, matching, data);
const orbitCircle = (html) => html.slice(html.indexOf('<svg id="pmap"'), html.indexOf('class="olist'));
const orbitList = (html) => html.slice(html.indexOf('class="olist'));

test("on a phone the orbit shows one access point as a tab, its circle and a list", () => {
  const html = orbitView.renderOrbit(model.mapModel(mapData, mapData.clients), new Set(mapData.clients.map((c) => c.id)), { ...mapState, mapHub: "bb", orbit: { width: 360, view: null } }, t, NOW);
  assert.match(html, /role="tab"[^>]*data-maphub="bb"[^>]*aria-selected="true"/);
  assert.match(html, /class="olist/);
  assert.doesNotMatch(html, /data-zoom=/);
  assert.doesNotMatch(html, /id="orbit"/);
});

test("on a phone the circle has symbols only and the list the names, as buttons", () => {
  const html = phoneOrbit();
  // the box first, where nothing was chosen and where the chosen one is gone
  assert.match(html, /data-maphub="aa"[^>]*aria-selected="true"/);
  assert.match(phoneOrbit({ mapHub: "gone" }), /data-maphub="aa"[^>]*aria-selected="true"/);
  assert.equal(orbitCircle(html).match(/<g class="nd[^>]*data-dev=/g).length, 3);
  assert.doesNotMatch(orbitCircle(html), /Zeta TV|role="button"|class="lb"/);
  assert.equal(orbitList(html).match(/<button class="nd[^>]*data-dev=/g).length, 3);
  assert.match(orbitList(html), /Zeta TV/);
  assert.doesNotMatch(orbitList(html), /Plug/);
  // the box is still there to be asked for its channel and load
  assert.match(orbitCircle(html), /data-node="aa"[^>]*><g class="hb[^"]*" tabindex="0" role="group"/);
});

test("on a phone a filter lists its devices of every access point and dims the circle", () => {
  const html = phoneOrbit({}, new Set(["000000000014"]));
  assert.match(orbitList(html), /data-dev="000000000014"[\s\S]*Repeater/);
  assert.doesNotMatch(orbitList(html), /Zeta TV/);
  assert.match(orbitCircle(html), /class="nd[^"]*\bdim\b[^"]*" data-dev="000000000011"/);
  assert.match(orbitList(phoneOrbit({}, new Set())), /Kein Gerät passt/);
});

test("on a phone nothing says that no device matches while the drawer has the hits", () => {
  const off = phoneOrbit({ filter: "offline" }, new Set(["000000000012"]));
  assert.doesNotMatch(orbitList(off), /Kein Gerät passt/);
});

test("on a phone the list has the colour of its line, and the tabs belong to the list", () => {
  const html = phoneOrbit();
  assert.match(orbitList(html), /<div class="offs" data-key="lan" style="--c:var\(--lan\)">/);
  const id = html.match(/role="tab" id="([^"]+)" aria-controls="maplist"[^>]*aria-selected="true"/)[1];
  assert.match(html, new RegExp(`id="maplist"[^>]*role="tabpanel" aria-labelledby="${id}"`));
  // with a filter the list has devices of every access point
  const all = phoneOrbit({}, new Set(["000000000014"]));
  assert.match(all, /role="tabpanel" aria-label="Geräte"/);
});

test("without internet its line is red and nothing runs along it", () => {
  const data = { ...mapData, internet: { connected: false } };
  const down = drawOrbit({}, everyone, data);
  assert.match(down, /class="tk fade lan cut" data-key="internet"[^>]*--c:var\(--bad\)/);
  assert.equal(down.match(/class="tk fade [^"]*cut/g).length, 1);
  assert.doesNotMatch(drawOrbit({}, everyone, { ...mapData, internet: { connected: true } }), /\bcut\b/);
  const state = { ...mapState, data, orbit: { width: 1000, view: null } };
  orbitView.renderOrbit(model.mapModel(data, data.clients), everyone, state, t, NOW);
  assert.equal(orbitView.orbitWay(state, "000000000014").live.match(/class="flow"/g).length, 2);
  // the phone: the line to the tab and on to the circle of the box
  const phone = phoneOrbit({}, everyone, data);
  assert.match(phone, /data-maphub="aa"[^>]*data-line="lan cut" style="--c:var\(--bad\)"/);
  assert.match(orbitCircle(phone), /class="tk fade lan cut"/);
  assert.match(phone, /data-maphub="bb"[^>]*data-line="wlan"/);
});

test("the orbit on a phone needs no legend and no wide layout", () => {
  const state = { ...mapState, mapKind: "orbit", orbit: { width: 360, view: null, layout: {} } };
  const html = map.renderMap(state, t, NOW, mapData.clients);
  assert.doesNotMatch(html, /class="legend"/);
  assert.match(html, /data-act="map-offline"/);
  assert.equal(state.orbit.layout, null);
});

test("showing a device in the map chooses the tab of its access point", () => {
  const state = { ...mapState, mapClosed: new Set(), mapMore: new Set(), mapHub: "aa" };
  map.revealInMap(state, mapData.clients[3]);
  assert.equal(state.mapHub, "bb");
});

test("a tab of the phone orbit is chosen by a click and by the arrow keys", () => {
  const p = Object.create(panel.FritzboxNetworkPanel.prototype);
  p._state = { ...mapState, tab: "net", sel: null, mapKind: "orbit", mapHub: "" };
  const focused = [];
  const tabs = ["aa", "bb", "cc"].map((maphub) => {
    const tab = { dataset: { maphub }, focus: () => focused.push(maphub), closest: (sel) => (sel.startsWith("button") ? tab : null) };
    return tab;
  });
  let drawn = 0;
  p._update = () => drawn++;
  p._hideTip = () => {};
  Object.defineProperty(p, "shadowRoot", { value: { querySelectorAll: (sel) => (sel.includes("data-maphub") ? tabs : []), querySelector: () => null } });
  p._onClick({ target: tabs[1] });
  assert.deepEqual([p._state.mapHub, drawn], ["bb", 1]);
  const press = (key, target) => {
    let used = false;
    p._onKey({ key, target, preventDefault: () => (used = true) });
    return used;
  };
  assert.equal(press("ArrowRight", tabs[1]), true);
  assert.equal(p._state.mapHub, "cc");
  press("ArrowRight", tabs[2]);
  assert.equal(p._state.mapHub, "aa");
  press("End", tabs[0]);
  assert.equal(p._state.mapHub, "cc");
  assert.deepEqual(focused, ["cc", "aa", "cc"]);
});

test("the orbit switch without a mesh says why it is off", async () => {
  const { MAP_CSS } = await import(`${base}panel-map-styles.js`);
  const flat = { ...mapState, data: { nodes: [], clients: [] } };
  assert.match(map.renderMap(flat, t, NOW, []), /data-mapkind="orbit"[^>]*disabled title="Orbit braucht ein Mesh[^"]*"/);
  assert.doesNotMatch(map.renderMap(mapState, t, NOW, mapData.clients), /data-mapkind="orbit"[^>]*title=/);
  assert.match(MAP_CSS, /\.seg button:disabled:hover \{ background: var\(--surface\); \}/);
});

test("the number on the gear is named: its tooltip says what it counts, and so does Clean up", () => {
  assert.match(panel.renderManage({ tab: "net" }, t, 2), /title="Einstellungen, 2 lange offline"/);
  const side = panel.renderSubTabs("cleanup", t, {}, {}, 2);
  assert.match(side, /data-tab="cleanup"(?:(?!<\/button>).)*<em class="smark" aria-hidden="true">2<\/em><span class="sr smarktext">2 lange offline<\/span>/);
  assert.equal(side.match(/class="smark"/g).length, 1);
  assert.doesNotMatch(panel.renderSubTabs("cleanup", t), /smark/);
});
