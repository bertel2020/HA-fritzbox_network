import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const c = await import(`${base}panel-columns.js`);
const panel = await import(`${base}fritzbox-network-panel.js`);

test("the usual columns are all there, MAC and vendor switched off", () => {
  assert.deepEqual(c.defaultColumns().map((x) => [x.id, x.on]), [
    ["ip", true], ["link", true], ["rate", true], ["history", true], ["traffic", true], ["last", true], ["mac", false], ["vendor", false],
  ]);
});

test("a stored column list is cleaned up", () => {
  for (const raw of [null, 7, "x", {}, [], [{ id: "x", on: true }], c.defaultColumns()]) assert.equal(c.readColumns(raw), null);
  const got = c.readColumns([{ id: "mac", on: true }, { id: "toString", on: true }, { id: "mac", on: false }, null]);
  assert.deepEqual(got[0], { id: "mac", on: true });
  assert.equal(got.length, 8);
  assert.ok(got.slice(1).every((x) => x.on === false));
});

test("a column moves and stays inside the list", () => {
  const d = c.defaultColumns();
  assert.equal(c.moveColumn(d, "mac", 0)[0].id, "mac");
  assert.equal(c.moveColumn(d, "ip", 99).at(-1).id, "ip");
  assert.equal(c.moveColumn(d, "ip", -1)[0].id, "ip");
  assert.equal(d[0].id, "ip");
});

test("a column is switched on and off without touching the list it came from", () => {
  const d = c.defaultColumns();
  assert.deepEqual(c.toggleColumn(d, "mac", true).find((x) => x.id === "mac"), { id: "mac", on: true });
  assert.deepEqual(c.toggleColumn(d, "ip", false)[0], { id: "ip", on: false });
  assert.deepEqual(d, c.defaultColumns());
});

test("the chosen columns are remembered in this browser", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  try {
    assert.equal(panel.rememberedColumns(), null);
    const cols = c.moveColumn(c.toggleColumn(c.defaultColumns(), "mac", true), "mac", 0);
    panel.rememberColumns(cols);
    assert.deepEqual([...store.keys()], ["fritzbox_network_panel_columns"]);
    assert.deepEqual(panel.rememberedColumns(), cols);
    panel.rememberColumns(null);
    assert.equal(store.size, 0);
    store.set("fritzbox_network_panel_columns", "{broken");
    assert.equal(panel.rememberedColumns(), null);
  } finally {
    delete globalThis.localStorage;
  }
  assert.equal(panel.rememberedColumns(), null);
  assert.doesNotThrow(() => panel.rememberColumns(c.defaultColumns()));
  assert.doesNotThrow(() => panel.rememberColumns(null));
});

const table = await import(`${base}panel-table.js`);
const { TEXTS } = await import(`${base}texts.js`);

const NOW = new Date(2026, 10, 1, 12, 0).getTime();
const client = { mac: "02:00:00:00:00:01", id: "a", name: "tv", ip: "192.168.178.20", online: true, guest: true, link_type: "lan", actions: {} };
const html = (columns, one = client, extra = {}) =>
  table.renderTable({ data: { nodes: [], clients: [one] }, filter: "all", query: "", sort: "name", threshold: -75, language: "de", columns, ...extra }, TEXTS.de, NOW, [one]);
const heads = (out) => [...out.matchAll(/<th\b[^>]*>(.*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]*>/g, ""));
const pick = (...ids) => c.defaultColumns().map((x) => ({ ...x, on: ids.includes(x.id) }));
const sub = (out) => out.match(/<small>(.*?)<\/small>/)[1];

test("without a choice the table is as before", () => {
  assert.doesNotMatch(html(null), /devtable custom|chips1 keep|MAC-Adresse|Hersteller/);
  assert.deepEqual(heads(html(null)), ["Gerät", "Adresse", "Verbindung", "Rate / Signal", "Letzte 24 h", "Volumen (7 T)", "Zuletzt online"]);
});

test("head and rows follow the chosen columns, the name always first", () => {
  const out = html(c.moveColumn(pick("mac", "ip"), "mac", 0));
  assert.match(out, /<table class="devtable custom">/);
  assert.deepEqual(heads(out), ["Gerät", "MAC-Adresse", "Adresse"]);
  const cells = [...out.split("<tbody>")[1].matchAll(/<td\b[^>]*>(.*?)<\/td>/g)].map((m) => m[1]);
  assert.deepEqual(cells, ["02:00:00:00:00:01", "192.168.178.20"]);
  assert.deepEqual(heads(html(pick())), ["Gerät"]);
});

test("MAC and vendor have no sorting, the other columns keep theirs", () => {
  const out = html(pick("ip", "mac", "vendor"));
  assert.deepEqual([...out.matchAll(/data-sort="(\w+)"/g)].map((m) => m[1]), ["name", "ip"]);
});

test("a chosen table hides no cell on narrow screens", () => {
  assert.doesNotMatch(html(pick("ip", "history", "traffic", "last")), /class="[^"]*\b(wide|hist)\b/);
});

test("without the rate column the marks stay under the name", () => {
  const out = html(pick("ip"));
  assert.match(out, new RegExp(`<span class="chips1 keep"><span class="chip info">${TEXTS.de.guestChip}</span></span>`));
  assert.doesNotMatch(out, /chips2/);
  const withRate = html(pick("rate"));
  assert.match(withRate, /class="chips2"/);
  assert.doesNotMatch(withRate, /chips1 keep/);
});

test("a missing vendor or MAC is a dash, never undefined", () => {
  assert.match(html(pick("vendor")), /<td[^>]*>–<\/td>/);
  const box = { id: "b", name: "Box", node: "box", online: true, actions: {} };
  const out = html(pick("mac", "vendor"), box);
  assert.equal(out.match(/<td class="">–<\/td>/g).length, 2);
  assert.doesNotMatch(out, /undefined/);
});

test("with the vendor column on, the line under the name leaves out only the vendor", () => {
  const acme = { ...client, vendor: "Acme <co>" };
  assert.equal(sub(html(null, acme)), "Acme &lt;co&gt;");
  const on = html(pick("vendor"), acme);
  assert.equal(sub(on), "");
  assert.match(on, /<td class="">Acme &lt;co&gt;<\/td>/);
  assert.match(sub(html(pick("vendor"), { ...acme, online: false })), /^zuletzt online /);
  const node = { id: "r", name: "Rep", node: "repeater", online: true, actions: {} };
  assert.match(sub(html(pick("vendor"), node)), /class="chip info">Repeater</);
  const moved = { ...acme, old: [{ ip: "192.168.178.99" }] };
  const former = sub(html(pick("vendor"), moved, { query: "178.99" }));
  assert.match(former, /192\.168\.178\.99/);
  assert.equal(former, sub(html(null, moved, { query: "178.99" })));
});
