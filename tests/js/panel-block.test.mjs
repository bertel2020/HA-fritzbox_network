import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const block = await import(`${base}panel-block.js`);
const device = await import(`${base}panel-device.js`);
const network = await import(`${base}panel-network.js`);
const table = await import(`${base}panel-table.js`);
const texts = await import(`${base}texts.js`);
const map = await import(`${base}panel-map.js`);
const { FritzboxNetworkPanel } = await import(`${base}fritzbox-network-panel.js`);

const t = texts.panelTexts("de");
const ZONE = "Europe/Berlin";
// winter: Berlin is UTC+1
const at = (day, time) => new Date(`2026-12-${day}T${time}:00+01:00`);
const NOW = at("23", "17:48").getTime();
const END = at("23", "18:30").toISOString();

test("the end of each choice", () => {
  const end = (choice, now, clock) => block.blockEnd(choice, now, clock, ZONE).toISOString();
  assert.equal(end("30m", NOW), at("23", "18:18").toISOString());
  assert.equal(end("1h", NOW), at("23", "18:48").toISOString());
  assert.equal(end("2h", NOW), at("23", "19:48").toISOString());
  assert.equal(end("tomorrow7", NOW), at("24", "07:00").toISOString());
  assert.equal(end("tomorrow7", at("23", "03:00").getTime()), at("24", "07:00").toISOString());
  assert.equal(end("clock", NOW, "18:30"), at("23", "18:30").toISOString());
  assert.equal(end("clock", NOW, "07:15"), at("24", "07:15").toISOString());
  assert.equal(end("clock", NOW, "17:48"), at("24", "17:48").toISOString());
});

test("a clock time keeps its wall time across the change to summer time", () => {
  const now = new Date("2027-03-27T12:00:00+01:00").getTime();
  assert.equal(block.blockEnd("tomorrow7", now, undefined, ZONE).toISOString(), new Date("2027-03-28T07:00:00+02:00").toISOString());
});

test("the end in words: today, tomorrow, later", () => {
  const label = (until) => block.untilLabel(until, NOW, t, ZONE);
  assert.equal(label(END), "18:30");
  assert.equal(label(at("24", "07:00")), "morgen 07:00");
  assert.equal(label(at("27", "07:00")), "27.12. 07:00");
});

test("the time left", () => {
  const left = (ms) => block.remainingText(NOW + ms, NOW, t);
  assert.equal(left(42 * 60000), "noch 42 Minuten");
  assert.equal(left(30000), "noch 1 Minute");
  assert.equal(left(90 * 60000), "noch 1 Std. 30 Min.");
  assert.equal(left(50 * 3600000), "noch 2 Tage 2 Std.");
});

const free = {
  mac: "01", id: "000000000001", name: "Tablet", ip: "192.0.2.1", online: true, link_type: "lan", device_id: "d1",
  wan_access: true, blocked_until: null, release_pending: false, labels: ["kids"],
  actions: { internet_access: "switch.tablet_i" },
};
const timed = { ...free, wan_access: false, blocked_until: END };
const forever = { ...free, wan_access: false };
const pending = { ...timed, blocked_until: at("23", "17:00").toISOString(), release_pending: true };

const page = (client, data = {}) =>
  device.renderDevice(client, {
    t, now: NOW, timeZone: ZONE, data: { can_write: true, nodes: [], clients: [client], ...data }, hass: { states: {} },
    threshold: -75, view: "list", language: "de",
  });

test("a free device offers to block it for a while", () => {
  const html = page(free);
  assert.match(html, /<details class="moremenu blockmenu"/);
  for (const choice of ["30m", "1h", "2h", "tomorrow7", "clock"]) {
    assert.match(html, new RegExp(`data-act="block-for" data-choice="${choice}" data-scope="device"`));
  }
  assert.doesNotMatch(html, /block-lift/);
});

test("a timed block says its end and what can be done with it", () => {
  const html = page(timed);
  assert.match(html, /Internet gesperrt bis 18:30/);
  assert.match(html, /noch 42 Minuten, danach von allein wieder frei/);
  assert.match(html, /data-act="block-more"[^>]*>\+30 Min\./);
  assert.match(html, /data-act="block-lift"[^>]*>Jetzt freigeben/);
  assert.match(html, /data-act="block-forever"[^>]*>Dauerhaft sperren/);
  assert.doesNotMatch(html, /blockmenu/);
  assert.match(html, /class="chip bad">gesperrt bis 18:30</);
});

test("a block without an end has no menu", () => {
  const html = page(forever);
  assert.doesNotMatch(html, /blockmenu|block-lift|block-more/);
  assert.match(html, /class="chip bad">Gesperrt</);
});

test("a block that could not be lifted says so", () => {
  const html = page(pending);
  assert.match(html, /Freigabe steht aus/);
  assert.match(html, /block-lift/);
  assert.doesNotMatch(html, /block-more|gesperrt bis/);
});

test("without right or address the menu is as dead as the switch", () => {
  for (const html of [page(free, { can_write: false }), page({ ...free, ip: null }), page({ ...free, device_id: null })]) {
    assert.doesNotMatch(html, /blockmenu/);
    assert.match(html, /<button[^>]*class="btn sm" data-k="block-device" disabled/);
  }
  assert.match(page(timed, { can_write: false }), /data-act="block-lift"[^>]*disabled/);
});

test("list and table carry the mark, compact too", () => {
  const state = { data: { clients: [timed] }, filter: "all", query: "", sort: "name", language: "de", timeZone: ZONE };
  assert.match(network.deviceRow(timed, state, t, NOW), /class="chip bad">bis 18:30</);
  for (const dense of [false, true]) {
    assert.match(table.renderTable({ ...state, dense }, t, NOW, [timed]), /class="chip bad">bis 18:30</);
    assert.match(table.renderTable({ ...state, dense, columns: [{ id: "ip", on: true }] }, t, NOW, [timed]), /class="chip bad">bis 18:30</);
  }
  assert.match(network.deviceRow(pending, state, t, NOW), /Freigabe steht aus/);
});

const members = [
  free,
  { ...timed, mac: "02", name: "Phone", device_id: "d2", actions: { internet_access: "switch.phone_i" } },
];
const hass = { states: { "switch.tablet_i": { state: "on" }, "switch.phone_i": { state: "off" } } };

test("a timed block does not turn the group button into allowing", () => {
  const plan = network.groupPlan({ clients: members }, "kids", hass);
  assert.equal(plan.block, true);
  assert.deepEqual(plan.entities, ["switch.tablet_i", "switch.phone_i"]);
});

test("a group that is all timed offers to allow all", () => {
  const all = [{ ...free, ...{ blocked_until: END, wan_access: false } }, members[1]];
  const states = { "switch.tablet_i": { state: "off" }, "switch.phone_i": { state: "off" } };
  assert.equal(network.groupPlan({ clients: all }, "kids", { states }).block, false);
});

test("allowing a mixed group takes the timed one along", () => {
  const clients = [...members, { ...forever, mac: "03", name: "TV", actions: { internet_access: "switch.tv_i" } }];
  const states = { ...hass.states, "switch.tv_i": { state: "off" } };
  const plan = network.groupPlan({ clients }, "kids", { states });
  assert.equal(plan.block, false);
  assert.deepEqual(plan.entities, ["switch.phone_i", "switch.tv_i"]);
  assert.deepEqual(plan.names, ["Phone", "TV"]);
});

test("the buttons say what they block", () => {
  const row = page(free);
  assert.match(row, /<div>Zeitsperre<small>/);
  assert.match(row, />Sperren für …<\/summary>/);
  assert.doesNotMatch(row, /Alle sperren für/);
  const bar = network.renderGroupBar({ filter: "label:kids", data: { can_write: true, clients: members, labels: [{ id: "kids", name: "Kinder" }] } }, t, hass);
  assert.match(bar, />Alle sperren für …<\/summary>/);
  const en = texts.panelTexts("en");
  assert.match(block.renderBlockMenu(en, "device"), />Block for …</);
  assert.match(block.renderBlockMenu(en, "group"), />Block all for …</);
});

test("the map says the end too", () => {
  const label = (client) => map.renderMap({ data: { nodes: [{ mac: "aa", name: "Box", role: "master", radios: {} }], clients: [{ ...client, ap_mac: "aa" }] }, filter: "all", query: "", closed: new Set(), threshold: -75, timeZone: ZONE }, t, NOW, [{ ...client, ap_mac: "aa" }]);
  assert.match(label(timed), /gesperrt bis 18:30/);
  assert.match(label(pending), /Freigabe steht aus/);
  assert.doesNotMatch(label(forever), /gesperrt bis/);
  assert.match(label(forever), /gesperrt/);
});

test("the tick does not redraw under an open select", () => {
  for (const [used, drawn] of [[true, 0], [false, 1]]) {
    let count = 0;
    FritzboxNetworkPanel.prototype._tickBlock.apply({
      _state: { tab: "net", sel: "1" }, _selected: () => timed, _inUse: () => used, _renderDetail: () => count++,
    });
    assert.equal(count, drawn);
  }
});

test("the group bar offers the menu only with the right to change", () => {
  const state = { filter: "label:kids", data: { can_write: true, clients: members, labels: [{ id: "kids", name: "Kinder" }] } };
  assert.match(network.renderGroupBar(state, t, hass), /data-scope="group"/);
  assert.doesNotMatch(network.renderGroupBar({ ...state, data: { ...state.data, can_write: false } }, t, hass), /blockmenu/);
});

function fakePanel(clients, { fail = {}, answer = true } = {}) {
  const calls = [];
  const toasts = [];
  const asked = [];
  const panel = {
    _t: t,
    _state: { filter: "label:kids", data: { clients } },
    _hass: {
      config: { time_zone: ZONE },
      states: {},
      callService: async (domain, service, data) => {
        calls.push([domain, service, data.device_id, data.until]);
        if (fail[data.device_id]) throw new Error(fail[data.device_id]);
      },
    },
    _selected: () => clients[0],
    _toast: (message) => toasts.push(message),
    _ask: async (question) => {
      asked.push(question);
      return answer;
    },
    _askClock: async () => "18:30",
    _now: () => NOW,
    _blockUntil: FritzboxNetworkPanel.prototype._blockUntil,
  };
  return { panel, calls, toasts, asked };
}

const run = (name, fake, ...args) => FritzboxNetworkPanel.prototype[name].apply(fake.panel, args);

test("a device is blocked by its device and until the chosen time", async () => {
  const fake = fakePanel([free]);
  await run("_blockFor", fake, "clock", "device");
  assert.deepEqual(fake.calls, [["fritzbox_network", "block_internet", "d1", END]]);
  assert.deepEqual(fake.toasts, ["Internet für Tablet bis 18:30 gesperrt"]);
});

test("30 minutes more is added to the old end", async () => {
  const fake = fakePanel([timed]);
  await run("_blockMore", fake);
  assert.deepEqual(fake.calls, [["fritzbox_network", "block_internet", "d1", at("23", "19:00").toISOString()]]);
});

test("a group is blocked one by one, naming the skipped and the failed", async () => {
  const clients = [
    free,
    { ...forever, mac: "02", name: "TV", device_id: "d2" },
    { ...free, mac: "03", name: "Laptop", device_id: "d3" },
    { ...timed, mac: "04", name: "Phone", device_id: "d4" },
  ];
  const fake = fakePanel(clients, { fail: { d3: "no answer" } });
  await run("_blockFor", fake, "1h", "group");
  assert.deepEqual(fake.calls.map((c) => c[2]), ["d1", "d3", "d4"]);
  assert.deepEqual(fake.asked[0].list, ["Tablet", "Laptop", "Phone"]);
  assert.equal(fake.asked[0].title, "3 Geräte bis 18:48 sperren?");
  assert.deepEqual(fake.toasts, ["2 Geräte bis 18:48 gesperrt. Bereits gesperrt: TV. Nicht gesperrt: Laptop (no answer)"]);
});

test("a group that is blocked for good already is not asked about", async () => {
  const fake = fakePanel([forever]);
  await run("_blockFor", fake, "1h", "group");
  assert.equal(fake.asked.length, 0);
  assert.equal(fake.calls.length, 0);
  assert.deepEqual(fake.toasts, ["Bereits gesperrt: Tablet"]);
});

test("no to the question blocks nothing", async () => {
  const fake = fakePanel(members, { answer: false });
  await run("_blockFor", fake, "1h", "group");
  assert.equal(fake.calls.length, 0);
});
