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

const { PANEL_CSS } = await import(`${base}panel-styles.js`);
const menu = (columns, t = TEXTS.de) => c.renderColumnMenu({ colMenu: true, columns }, t);
const items = (out) => [...out.matchAll(/<li data-col="(\w+)">(.*?)<\/li>/gs)].map((m) => ({ id: m[1], html: m[2] }));

test("the column menu is only there while it is open", () => {
  assert.equal(c.renderColumnMenu({ colMenu: false, columns: null }, TEXTS.de), "");
  assert.match(menu(null), /<div class="fmenu" id="colmenu" role="dialog" aria-label="Spalten">/);
  assert.match(menu(null), /Gerätename <small>\(immer\)<\/small>/);
  assert.match(menu(null, TEXTS.en), /Device name <small>\(always\)<\/small>/);
  assert.match(menu(null), /data-act="col-reset"[^>]*>.*Standard wiederherstellen</);
});

test("the column menu lists the columns in their order, each with its tick, grip and arrows", () => {
  assert.deepEqual(items(menu(null)).map((x) => x.id), c.defaultColumns().map((x) => x.id));
  const list = items(menu(c.moveColumn(pick("mac"), "mac", 0)));
  assert.deepEqual(list.map((x) => x.id), ["mac", "ip", "link", "rate", "history", "traffic", "last", "vendor"]);
  assert.deepEqual(list.filter((x) => /data-colon="\w+"[^>]* checked/.test(x.html)).map((x) => x.id), ["mac"]);
  for (const { id, html: row } of list) {
    assert.match(row, new RegExp(`data-coldrag="${id}"`));
    for (const key of ["on", "drag", "up", "down"]) assert.ok(row.includes(`data-k="col-${key}-${id}"`), `${key} ${id}`);
  }
  assert.match(list[1].html, /aria-label="Adresse nach oben"/);
  assert.match(list[1].html, /aria-label="Adresse nach unten"/);
  assert.match(list[1].html, /title="Adresse ziehen"/);
});

test("the first column cannot go up, the last not down", () => {
  const out = menu(null);
  const off = [...out.matchAll(/data-act="(col-\w+)" data-colid="(\w+)"[^>]* disabled/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(off, ["col-up ip", "col-down vendor"]);
});

test("what narrow screens hide or squeeze is left alone in a chosen table", () => {
  // every selector with its block, the container queries unpacked
  const rules = [...PANEL_CSS.replace(/\/\*.*?\*\//gs, "").matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.trim().split(/,\s*/), body }));
  const narrow = rules.flatMap(({ selectors, body }) =>
    selectors.filter((s) => /\.devtable/.test(s) && (/\.(wide|hist|chips2)\b/.test(s) || /table-layout: fixed/.test(body) || /nth-child\(4\)/.test(s) || (/td\.num/.test(s) && /width/.test(body)))));
  assert.ok(narrow.length >= 6, narrow.join("\n"));
  for (const selector of narrow) assert.match(selector, /^\.devtable:not\(\.custom\)/);
  for (const { selectors, body } of rules) if (/display: none/.test(body)) assert.ok(!selectors.includes(".chips2"));
  assert.match(PANEL_CSS, /\.devtable\.custom td \{[^}]*white-space: nowrap/);
  assert.match(PANEL_CSS, /\.devtable\.custom td:first-child[^{]*\{[^}]*min-width: 160px/);
});

test("marks kept under the name show at every width", () => {
  const outside = PANEL_CSS.split("\n").filter((line) => /^ {2}\.devtable \.chips1\.keep/.test(line));
  assert.equal(outside.length, 1);
  assert.match(outside[0], /:not\(:empty\) \{ display: flex/);
});

test("the place a dragged row is dropped at counts the other rows above the pointer", () => {
  assert.equal(c.dropIndex([10, 30, 50], 0, 0), 0);
  assert.equal(c.dropIndex([10, 30, 50], 0, 35), 1);
  assert.equal(c.dropIndex([10, 30, 50], 0, 99), 2);
  assert.equal(c.dropIndex([10, 30, 50], 2, 0), 0);
  assert.equal(c.dropIndex([10, 30, 50], 1, 30), 1);
});

test("the grip takes the touch, so that dragging does not scroll the sheet", () => {
  assert.match(PANEL_CSS, /#colmenu \.grip \{[^}]*touch-action: none/);
  assert.doesNotMatch(items(menu(null))[0].html, /data-coldrag[^>]*tabindex/);
});

test("compact gives one line per device, and only when it is chosen", () => {
  const tv = { ...client, vendor: "ACME", guest: false };
  assert.doesNotMatch(html(null, tv), /devtable[^"]*dense/);
  assert.match(html(null, tv), /<small>ACME<\/small>/);
  const out = html(null, tv, { dense: true });
  assert.match(out, /<table class="devtable dense">/);
  assert.doesNotMatch(out, /<small>/);
  assert.match(html(pick("ip"), tv, { dense: true }), /<table class="devtable custom dense">/);
  assert.doesNotMatch(html(null, { ...tv, online: false }, { dense: true }), /<small>/);
});

test("compact keeps what explains a row: the former address and box or repeater", () => {
  const moved = { ...client, vendor: "ACME", old: [{ ip: "192.168.178.99" }] };
  assert.match(sub(html(null, moved, { dense: true, query: "178.99" })), /192\.168\.178\.99/);
  const repeater = { ...client, node: "repeater", online: false, vendor: "AVM" };
  const out = html(null, repeater, { dense: true });
  assert.match(sub(out), /Repeater/);
  assert.doesNotMatch(sub(out), /AVM|online/i);
});

test("the menu offers compact above the columns", () => {
  const menu = (extra) => c.renderColumnMenu({ colMenu: true, columns: null, ...extra }, TEXTS.de);
  assert.match(menu({ dense: true }), /<input type="checkbox" data-dense data-k="col-dense" checked>/);
  assert.match(menu({}), /<input type="checkbox" data-dense data-k="col-dense">/);
  assert.ok(menu({}).indexOf("Kompakt") < menu({}).indexOf("<ul>"));
});

test("compact is remembered in this browser", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  try {
    assert.equal(panel.rememberedDense(), false);
    panel.rememberDense(true);
    assert.deepEqual([...store.keys()], ["fritzbox_network_panel_dense"]);
    assert.equal(panel.rememberedDense(), true);
    panel.rememberDense(false);
    assert.equal(store.size, 0);
  } finally {
    delete globalThis.localStorage;
  }
  assert.equal(panel.rememberedDense(), false);
  assert.doesNotThrow(() => panel.rememberDense(true));
});

test("compact: a mark never gets cut off on a phone, and it does not make a row taller", () => {
  assert.match(PANEL_CSS, /@container app \(max-width: 520px\) \{ \.devtable\.dense \.who \{ flex-wrap: wrap;/);
  assert.match(PANEL_CSS, /\.devtable\.dense \.chip \{[^}]*line-height: 18px/);
  assert.match(PANEL_CSS, /\.devtable\.dense svg\.spark \{[^}]*margin-top: 0/);
});

test("compact: three marks may break on a phone, and the focus ring of a name stays inside its cut", () => {
  assert.match(PANEL_CSS, /@container app \(max-width: 520px\) \{[^\n]*\.devtable\.dense \.who \.chips1:not\(:empty\) \{ flex: 0 1 auto; flex-wrap: wrap; \}/);
  assert.match(PANEL_CSS, /\.devtable\.dense \.tlink:focus-visible \{ outline-offset: -\d+px; \}/);
});

test("in the one-row header the search stands as close to the tabs as they stand to each other", () => {
  assert.match(PANEL_CSS, /@container app \(min-width: 1181px\) \{ \.header-end \{ margin-left: -24px; \} \}/);
});
