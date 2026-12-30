/* Regressions for the findings of the code and UI review. */
import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const panel = await import(`${base}fritzbox-network-panel.js`);
const dialogs = await import(`${base}panel-dialogs.js`);
const columns = await import(`${base}panel-columns.js`);
const filter = await import(`${base}panel-filter.js`);
const texts = await import(`${base}texts.js`);
const cards = await import(`${base}fritzbox-network-topology-card.js`);

const P = panel.FritzboxNetworkPanel.prototype;
const de = texts.panelTexts("de");

/** A panel without a DOM: the real methods, everything else given. */
function fake(state, more = {}) {
  const self = Object.create(P);
  Object.defineProperty(self, "_t", { value: de, configurable: true });
  self.isConnected = true;
  self._state = state;
  self.shadowRoot = { querySelector: () => null, querySelectorAll: () => [] };
  self._update = () => {};
  Object.assign(self, more);
  return self;
}

/** A click on a button with these data attributes. */
function click(dataset) {
  const target = { dataset, disabled: false, closest: (sel) => (sel.startsWith("button, a") || sel === "button[data-k]" ? target : null) };
  return { target, preventDefault() {} };
}

test("the range buttons of the latency and of the box history answer to a click", () => {
  const asked = [];
  const self = fake({}, { _onBoxClick: (act, ds) => asked.push([act, ds.range]) });
  self._onClick(click({ act: "latency-range", range: "days3" }));
  assert.equal(self._state.latencyRange, "days3");
  self._onClick(click({ act: "box-history-range", range: "week" }));
  assert.deepEqual(asked, [["box-history-range", "week"]]);
});

test("an open dialog is closed with its key listener when the panel is left", async () => {
  const listeners = new Set();
  globalThis.document = { addEventListener: (type, fn) => listeners.add(fn), removeEventListener: (type, fn) => listeners.delete(fn) };
  const node = () => ({ focus() {}, select() {}, scrollIntoView() {}, classList: { add() {}, remove() {} }, style: {} });
  for (const open of [
    (root) => dialogs.openDialog(root, de, { title: "x", ok: "ok" }),
    (root) => dialogs.openFormDialog(root, de, { title: "x", ok: "ok" }),
    (root) => dialogs.openPasswordDialog(root, de, { ssid: "x", submit: async () => {}, rules: () => [], generate: () => "x" }),
  ]) {
    const parts = new Map();
    const part = (sel) => parts.get(sel) ?? parts.set(sel, Object.assign(node(), { querySelector: part, querySelectorAll: () => [], setAttribute() {}, removeAttribute() {}, getAttribute: () => null })).get(sel);
    const root = { querySelector: part, activeElement: null };
    const answer = open(root);
    assert.equal(listeners.size, 1);
    dialogs.closeDialogs(root);
    assert.equal(listeners.size, 0);
    assert.ok(!(await answer));
  }
  delete globalThis.document;
});

test("a failed preview keeps the draft and stays on the page", async () => {
  const page = { current: { filter_mode: "all", filter_devices: [] }, draft: { filter_mode: "include", filter_devices: [] }, preview: null };
  let failed = false;
  const self = fake({ filterPage: page, tab: "filter" }, {
    _ws: async () => { throw new Error("busy"); },
    _fail: () => { failed = true; },
    _renderFilter() {},
  });
  assert.equal(await self._runPreview(), false);
  assert.equal(failed, false);
  await self._loadFilter();
  assert.equal(self._state.filterPage, page);
  assert.ok(!self._state.filterFailed);
});

test("applying does not ask with the numbers of an older preview", async () => {
  const page = { current: { filter_mode: "all", filter_devices: [] }, draft: { filter_mode: "include", filter_devices: [] }, preview: { remove: [], add: [] } };
  const self = fake({ filterPage: page }, { _runPreview: async () => false });
  Object.defineProperty(self, "shadowRoot", { value: { querySelector: () => assert.fail("no dialog") } });
  assert.equal(await self._applyFilter(), false);
});

test("a panel that was left sets no new timer for the capture and the latency", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  for (const [method, tab, answer] of [["_loadCapture", "capture", null], ["_loadLatency", "check", { enabled: true }]]) {
    let reads = 0;
    const self = fake({ tab, captureForm: {}, capture: null }, { isConnected: false });
    self._ws = async () => { reads += 1; if (answer) return answer; throw new Error("x"); };
    self._inUse = () => true;
    await self[method]();
    const before = reads;
    context.mock.timers.tick(120000);
    assert.equal(reads, before, method);
  }
});

test("a voice message does not start once the phone page is left", async () => {
  let played = 0;
  const self = fake({ tab: "phone", phone: { play: null } });
  Object.assign(self, {
    _boxRun: 1,
    _phoneMessage: () => ({ tam: {}, msg: { hasRecording: true, recordingPath: "/r", index: 0 } }),
    _phoneAudioEl: () => ({ play: async () => { played += 1; }, pause() {} }),
    _phoneStop() {},
    _phoneFocus() {},
    _renderPhone() {},
    _phoneSigned: async () => { self._state.tab = "net"; return "/signed"; },
  });
  await self._phonePlay("tam", 0);
  assert.equal(played, 0);
  assert.equal(self._state.phone.play, null);
});

test("another box starts without the save mark and without the search of the filter", async () => {
  const field = { value: "zzz" };
  const self = fake({ ringSaveOnEnd: true }, {
    _dropSubscription() {}, _dropSecret() {}, _setMigrateFailed() {}, _phoneStop() {}, _phoneClearTimers() {}, _readPhone() {},
    _subscribe: async () => false,
  });
  self.shadowRoot = { querySelector: (sel) => (sel === "#f-search" ? field : null) };
  await self._switchBox("other");
  assert.equal(self._state.ringSaveOnEnd, null);
  assert.equal(field.value, "");
});

test("the routes card reads the routes again after a failed read", async (context) => {
  context.mock.timers.enable({ apis: ["Date"] });
  const card = Object.create(cards.FritzboxNetworkRoutesCard.prototype);
  let calls = 0;
  Object.assign(card, { _data: { entry_id: "a" }, _loadedFor: null, _render() {}, _hass: { callWS: async () => { calls += 1; if (calls === 1) throw new Error("x"); return { entries: [] }; } } });
  card._onData();
  await new Promise(setImmediate);
  assert.equal(card._routes, "failed");
  context.mock.timers.tick(31000);
  card._onData();
  await new Promise(setImmediate);
  assert.equal(calls, 2);
  assert.deepEqual(card._routes, []);
  // and after a while it looks again, so the state of a gateway does not stay as it was
  context.mock.timers.tick(5 * 60000 + 1);
  card._onData();
  assert.equal(calls, 3);
});

test("a card keeps the focus on its control when it is drawn again", () => {
  const card = Object.create(cards.FritzboxNetworkVpnCard.prototype);
  const focused = [];
  const old = { dataset: { switch: "vpn1", on: "0" } };
  card.shadowRoot = { activeElement: old };
  const list = {
    contains: (node) => node === old,
    set innerHTML(html) { this.html = html; },
    get innerHTML() { return this.html ?? ""; },
    querySelector: (sel) => ({ focus: () => focused.push(sel) }),
  };
  card._draw(list, "<b>new</b>");
  assert.deepEqual(focused, ['[data-switch="vpn1"]']);
});

test("Escape closes the search palette also after the field lost the focus", () => {
  let closed = 0;
  const self = fake({}, { _pal: {}, _closePalette: () => { closed += 1; } });
  self._escapePalette({ key: "Escape", composedPath: () => [], preventDefault() {} });
  assert.equal(closed, 1);
  self._escapePalette({ key: "Escape", composedPath: () => [self.shadowRoot], preventDefault() {} });
  assert.equal(closed, 1, "a key from inside is the business of the palette itself");
});

test("back from a settings page of a narrow screen shows the list again", () => {
  assert.equal(panel.settingsListAfter({ clicked: undefined, changed: true, marked: true, open: false }), true);
  assert.equal(panel.settingsListAfter({ clicked: undefined, changed: true, marked: false, open: true }), false);
  assert.equal(panel.settingsListAfter({ clicked: true, changed: true, marked: false, open: false }), true);
  assert.equal(panel.settingsListAfter({ clicked: false, changed: false, marked: true, open: true }), false);
  // one change of the address that arrives twice leaves the list as the first set it
  assert.equal(panel.settingsListAfter({ clicked: undefined, changed: false, marked: false, open: false }), false);
});

test("the switches and modes of the filter are found again after a redraw", () => {
  const html = filter.renderFilterControls({ draft: { filter_mode: "all", ignore_guests: true, ignore_private_macs: false } }, de);
  for (const key of ["ft-ignore_guests", "ft-ignore_private_macs", "mode-include"]) assert.ok(html.includes(`data-k="${key}"`), key);
});

test("the column menu of a narrow table ticks what is visible", () => {
  const on = (width) => columns.defaultColumns(width).filter((c) => c.on).map((c) => c.id);
  assert.deepEqual(on(390), ["rate"]);
  assert.deepEqual(on(700), ["rate", "history"]);
  assert.deepEqual(on(900), ["ip", "link", "rate", "history"]);
  assert.deepEqual(on(1200), on(undefined));
  const narrow = columns.defaultColumns(390);
  assert.equal(columns.readColumns(narrow, narrow), null, "what is shown anyway is no choice");
  const all = columns.defaultColumns();
  assert.ok(columns.readColumns(all, narrow), "all columns on a phone is a choice");
  assert.ok(columns.readColumns(all, null), "and stays one when it is read back");
});

test("German says 2,4 GHz and one device", async () => {
  const table = await import(`${base}panel-table.js`);
  const state = { data: { nodes: [] }, language: "de", columns: [{ id: "link", on: true }], sort: "name", page: 0 };
  const html = table.renderTable(state, de, 0, [{ id: "1", mac: "a", name: "x", online: true, link_type: "wlan", band: "2_4ghz" }]);
  assert.ok(html.includes("2,4 GHz") && !html.includes("2.4 GHz"));
  const radio = await import(`${base}panel-radio.js`);
  assert.ok(radio.radioLine({ devices: 1, weak: 0, channel: null, noise: null }, de).includes("1 Gerät"));
  assert.ok(!radio.radioLine({ devices: 1, weak: 0, channel: null, noise: null }, de).includes("1 Geräte"));
  const log = await import(`${base}panel-log.js`);
  const event = { msg: "Internetverbindung wurde getrennt.", date: "01.11.26", time: "10:00:00" };
  const drawn = log.renderLog({ events: [event] }, { t: de, group: "", now: new Date(2026, 10, 1, 11).getTime() });
  assert.ok(!drawn.includes("1 Meldungen"), "one message is not plural");
});

test("the list of the settings also says when there is nothing to clean up", () => {
  assert.equal(panel.sideSummaries(de, { stale: 0 }).cleanup, de.manageNoStale);
  assert.equal(panel.sideSummaries(de).cleanup, "");
});

test("Tab in a form dialog leaves out what is reached by the arrow keys", async () => {
  const listeners = [];
  const saved = globalThis.document;
  globalThis.document = { addEventListener: (type, fn) => listeners.push(fn), removeEventListener() {} };
  const root = { activeElement: null };
  const stop = (name, tabindex = null) => ({ name, getAttribute: () => tabindex, focus() { root.activeElement = this; } });
  const stops = [stop("select"), stop("off", "-1"), stop("on", "0"), stop("no"), stop("yes")];
  const part = () => ({ focus() {}, classList: { add() {}, remove() {} } });
  const dialog = { ...part(), querySelector: part, querySelectorAll: () => stops };
  root.querySelector = (sel) => (sel === "#dialog" ? dialog : part());
  const answer = dialogs.openFormDialog(root, de, { title: "x", ok: "ok" });
  root.activeElement = stops[0];
  listeners[0]({ key: "Tab", shiftKey: false, preventDefault() {} });
  assert.equal(root.activeElement.name, "on");
  dialogs.closeDialogs(root);
  await answer;
  globalThis.document = saved;
});
