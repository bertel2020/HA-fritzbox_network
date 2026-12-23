import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const network = await import(`${base}panel-network.js`);
const table = await import(`${base}panel-table.js`);
const texts = await import(`${base}texts.js`);
const { PANEL_CSS } = await import(`${base}panel-styles.js`);

const t = texts.panelTexts("de");
const NOW = new Date(2026, 10, 1, 12, 0, 0).getTime();
const at = (day, hour, minute) => new Date(2026, 10, day, hour, minute).toISOString();

const client = { mac: "01", id: "01", name: "tv", online: true, guest: true, wan_access: false, link_type: "wlan", signal_dbm: -90, actions: {} };
const state = { data: { nodes: [], clients: [client] }, filter: "all", query: "", sort: "name", group: "flat", closed: new Set(), threshold: -75, language: "de" };

test("while the box answers, the header says how old the data are", () => {
  const fresh = network.freshness({ reachable: true }, NOW - 7000, NOW, t, "de");
  assert.deepEqual(fresh, { stale: false, text: "vor 7 s", title: "aktualisiert vor 7 s" });
});

test("a box that no longer answers is named with the time of its last answer", () => {
  const today = network.freshness({ reachable: false, fetched_at: at(1, 9, 5) }, NOW, NOW, t, "de");
  assert.equal(today.stale, true);
  assert.equal(today.text, "Keine Antwort seit 09:05");
  const before = network.freshness({ reachable: false, fetched_at: at(0, 9, 5) }, NOW, NOW, t, "de");
  assert.match(before.text, /^Keine Antwort seit 31\.10\., 09:05$/);
  assert.equal(network.freshness({ reachable: false, fetched_at: null }, NOW, NOW, t, "de").text, "Keine Antwort");
});

test("a row carries its marks under the name too, for the narrow list", () => {
  const html = table.renderTable(state, t, NOW, [client]);
  const name = html.slice(html.indexOf('class="who"'), html.indexOf('<td class="wide"'));
  for (const word of [t.blockedChip, t.guestChip, t.weakShort]) assert.ok(name.includes(`>${word}</span>`), word);
  assert.match(PANEL_CSS, /\.chips1 \{ display: none; \}/);
  assert.match(PANEL_CSS, /\.devtable:not\(\.custom\) \.chips1:not\(:empty\) \{ display: flex;/);
});

test("a search without a hit says so and offers the way back, instead of an empty table", () => {
  for (const html of [table.renderTable({ ...state, query: "zzz" }, t, NOW, []), network.renderGroups({ ...state, group: "ap", query: "zzz", data: { nodes: [], clients: [] } }, t, NOW)]) {
    assert.ok(html.includes(t.emptyTitle));
    assert.match(html, /data-act="reset-list"/);
    assert.doesNotMatch(html, /<table|id="pagesize"/);
  }
});

test("without any device there is nothing to reset", () => {
  const html = table.renderTable({ ...state, data: { nodes: [], clients: [] } }, t, NOW, []);
  assert.ok(html.includes(t.noDevicesYet));
  assert.doesNotMatch(html, /reset-list/);
});
