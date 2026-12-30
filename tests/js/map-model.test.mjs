import assert from "node:assert/strict";
import test from "node:test";

const base = "../../custom_components/fritzbox_network/frontend/";
const model = await import(`${base}map-model.js`);
const icons = await import(`${base}icons.js`);

const kind = (name, vendor = null) => model.deviceKind({ name, hostname: name, vendor });

test("the kind of a device is read from name, hostname and vendor", () => {
  assert.equal(kind("amazon-echo-bad"), "speaker");
  assert.equal(kind("Shelly-Plug-Keller"), "plug");
  assert.equal(kind("Roberto-iPhone16"), "phone");
  assert.equal(kind("x-123", "Synology"), "server");
  assert.equal(kind("x-123"), "chip");
});

test("the name says more than the hostname, and both more than the vendor", () => {
  assert.equal(model.deviceKind({ name: "Küche Licht", hostname: "shelly-1a2b", vendor: "Shelly Europe Ltd." }), "bulb");
  assert.equal(model.deviceKind({ name: "Küche", hostname: "amazon-echo", vendor: null }), "speaker");
  assert.equal(model.deviceKind({ name: null, hostname: null, vendor: null }), "chip");
});

test("a keyword inside another word does not count", () => {
  assert.equal(kind("Jonas-iPhone"), "phone");
  assert.equal(kind("NAS01"), "nas");
  assert.equal(kind("pixelclock"), "matrix");
});

test("every kind that is guessed is a known one", () => {
  assert.equal(new Set(model.KIND_IDS).size, model.KIND_IDS.length);
  for (const [name, vendor] of [["echo-show"], ["Drucker"], ["x", "Sonos, Inc."], ["x", "Nintendo Co.,Ltd"], ["x"]]) {
    assert.ok(model.KIND_IDS.includes(kind(name, vendor)), name);
  }
});

test("offline devices leave the islands and are listed by last seen", () => {
  const data = { nodes: [{ mac: "aa" }], clients: [
    { id: "1", name: "on", online: true, ap_mac: "aa", link_type: "lan" },
    { id: "2", name: "old", online: false, ap_mac: "aa", last_online: "2026-01-01T00:00:00Z" },
    { id: "3", name: "new", online: false, ap_mac: null, last_online: "2026-02-01T00:00:00Z" },
  ] };
  const { islands, offline } = model.mapModel(data, data.clients);
  assert.deepEqual(islands.map((i) => i.key), ["aa"]);
  assert.deepEqual(offline.map((c) => c.id), ["3", "2"]);
});

test("offline devices never seen come last, then by name, and only the shown ones", () => {
  const off = (id, name, last_online) => ({ id, name, online: false, ap_mac: null, last_online });
  const data = { nodes: [], clients: [
    off("1", "zoe", null),
    off("2", "seen", "2026-01-01T00:00:00Z"),
    off("3", "anna", null),
    off("4", "filtered", "2026-03-01T00:00:00Z"),
  ] };
  const shown = data.clients.slice(0, 3);
  assert.deepEqual(model.mapModel(data, shown).offline.map((c) => c.name), ["seen", "anna", "zoe"]);
});

test("an island counts only the online devices the filter hides", () => {
  const data = { nodes: [{ mac: "aa" }], clients: [
    { id: "1", name: "on", online: true, ap_mac: "aa", link_type: "lan" },
    { id: "2", name: "hidden", online: true, ap_mac: "aa", link_type: "lan" },
    { id: "3", name: "off", online: false, ap_mac: "aa", last_online: null },
  ] };
  const [island] = model.mapModel(data, [data.clients[0]]).islands;
  assert.deepEqual([island.shown, island.hidden], [1, 1]);
});

test("without a mesh every online device is in the group without an access point", () => {
  const data = { nodes: [], clients: [{ id: "1", name: "a", online: true, ap_mac: null, link_type: "lan" }] };
  assert.deepEqual(model.mapModel(data, data.clients).islands.map((i) => i.key), ["none"]);
});

test("the room in a name does not beat the device in it", () => {
  assert.equal(kind("Garage-iPad"), "tablet");
  assert.equal(kind("Garage-iPhone"), "phone");
  assert.equal(kind("Garagen-Laptop"), "laptop");
  assert.equal(kind("Heizungsraum-PC"), "laptop");
  assert.equal(kind("Garage-TV"), "tv");
  // with nothing but the room, it is still the best guess
  assert.equal(kind("Shelly-Garage"), "garage");
  assert.equal(kind("Shelly-Heizung"), "thermo");
});

test("every kind has its own line icon", () => {
  const drawn = model.KIND_IDS.map((k) => icons.ic(`k-${k}`));
  for (const svg of drawn) assert.notEqual(svg, icons.ic("help"));
  assert.equal(new Set(drawn).size, drawn.length);
});

test("a chosen icon wins over the guess, an unknown one does not", () => {
  assert.equal(model.deviceKind({ name: "amazon-echo", icon_kind: "plug" }), "plug");
  assert.equal(model.deviceKind({ name: "amazon-echo", icon_kind: "toaster" }), "speaker");
  assert.equal(model.deviceKind({ name: "amazon-echo", icon_kind: null }), "speaker");
});

test("English names and product names get a fitting icon", () => {
  const table = {
    "Garden camera": "camera", Doorbell: "camera", "Kitchen speaker": "speaker", Alexa: "speaker", "Google Home Mini": "speaker",
    "Guest phone": "phone", "Samsung-Galaxy": "phone", "Living Room Light": "bulb", "Front Door Lock": "key",
    "Washing machine": "washer", Dryer: "washer", Dishwasher: "washer", Socket: "plug", Heating: "thermo", "EV Charger": "car",
    "Nintendo Switch": "game", PS5: "game", iMac: "laptop", "DESKTOP-AB12": "laptop", "Fire Stick": "tv", "Android TV": "tv",
  };
  for (const [name, expected] of Object.entries(table)) assert.equal(kind(name), expected, name);
});

test("the word for the device beats the topic beside it, in any spelling", () => {
  const table = {
    "Schlosserei-PC": "laptop", "Linux-Laptop": "laptop", "Solar-Kamera": "camera", "Server-iPad": "tablet", "Schloss-TV": "tv",
    Arbeits_PC: "laptop", Samsung_TV: "tv", Galaxy_Tab_S9: "tablet", "Galaxy Watch": "watch", "Apple_TV": "tv", "home_assistant": "home",
    "TV-Licht": "bulb", "TV-IP320PI": "camera", "Türschloss": "key", "Linux-Server": "server", "Solar-Garage": "sun",
  };
  for (const [name, expected] of Object.entries(table)) assert.equal(kind(name), expected, name);
});

test("short words count only where they stand alone", () => {
  assert.equal(kind("huebner-pc"), "laptop");
  assert.equal(kind("Matthues-iPhone"), "phone");
  assert.equal(kind("Alexander-iPhone"), "phone");
  for (const name of ["Stab", "Matthues", "Flight", "Clock", "Block", "Headphones", "Alexandra", "Avram", "Theater"]) assert.equal(kind(name), "chip", name);
  for (const [name, expected] of [["philips-hue", "bulb"], ["Hue2", "bulb"], ["AVR-X1600", "amp"], ["Tab2", "tablet"], ["PC1", "laptop"], ["Wohnzimmerlicht", "bulb"]]) assert.equal(kind(name), expected, name);
});
