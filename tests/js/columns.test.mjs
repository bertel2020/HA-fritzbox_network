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
