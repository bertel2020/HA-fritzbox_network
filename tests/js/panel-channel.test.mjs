/* The card "radio channel and environment" of the Wi-Fi page: what it draws, and when it reads. */

import assert from "node:assert/strict";
import test from "node:test";

/** A stand-in for an element: finds a stand-in for every selector and notes what the page asks of it. */
function fakeEl() {
  const kids = {};
  return {
    innerHTML: "",
    textContent: "",
    dataset: {},
    parentElement: {},
    clientWidth: 0,
    scrolled: 0,
    focused: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    style: { setProperty() {} },
    focus() {
      this.focused += 1;
    },
    scrollIntoView() {
      this.scrolled += 1;
    },
    setAttribute() {},
    getAttribute: () => null,
    removeAttribute() {},
    querySelector: (sel) => (kids[sel] ??= fakeEl()),
    querySelectorAll: () => [],
    contains: () => false,
    addEventListener() {},
  };
}

globalThis.HTMLElement = class {
  attachShadow() {
    const els = {};
    this.shadowRoot = { els, activeElement: null, innerHTML: "", querySelector: (sel) => (els[sel] ??= fakeEl()), querySelectorAll: () => [], addEventListener() {} };
    return this.shadowRoot;
  }
};
globalThis.CSS = { escape: (s) => String(s) };
globalThis.document = { addEventListener() {}, removeEventListener() {} };

const base = "../../custom_components/fritzbox_network/frontend/";
const { overlapping, radarCheck, renderChannel } = await import(`${base}panel-channel.js`);
const { renderRadio } = await import(`${base}panel-radio.js`);
const palette = await import(`${base}panel-palette.js`);
const { panelTexts } = await import(`${base}texts.js`);
const { PANEL_CSS } = await import(`${base}panel-styles.js`);
const { FritzboxNetworkPanel } = await import(`${base}fritzbox-network-panel.js`);

const t = panelTexts("de");
const en = panelTexts("en");

const range = (from, to, step = 1) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
const band24 = {
  key: "2_4ghz", channel: 11, auto: true, width: 40, own: range(5, 13), channels: range(1, 13), noise: [],
  last_scan: "11.12.2026, 19:10", load: Array.from({ length: 20 }, () => [3, 1.5]),
  networks: [
    { name: "Garten", channel: 1, signal: 1 },
    { name: "", channel: 6, signal: 1 },
    { name: "<img onerror=x>", channel: 6, signal: 2 },
    { name: "Nachbar", channel: 6, signal: 4 },
  ],
};
const band5 = {
  key: "5ghz", channel: 36, auto: false, width: 160, own: range(36, 64, 4), channels: [...range(36, 64, 4), ...range(100, 140, 4)], noise: [],
  last_scan: null, load: [[0.4, 0.1], [0, 0]], networks: [{ name: "Fern", channel: 104, signal: 2 }],
};
const env = { supported: true, ready: true, bands: [band24, band5] };
const ctx = { t, open: "2_4ghz", all: false, width: 800, boxUrl: "http://fritz.box" };
const count = (html, re) => (html.match(re) ?? []).length;

test("a network overlaps when its at least 20 MHz reach into the block of the box", () => {
  assert.equal(overlapping(band24), 3);
  assert.equal(overlapping(band5), 0);
  assert.equal(overlapping({ ...band24, own: [], width: null }), 0);
  // side by side is not over each other: 5330 is the end of the block and the start of channel 68
  assert.equal(overlapping({ ...band5, networks: [{ channel: 68 }, { channel: 64 }] }), 1);
  assert.equal(overlapping({ key: "6ghz", own: [1, 5], width: 40, networks: [{ channel: 5 }, { channel: 9 }] }), 1);
});

test("the row of a band names channel, width and overlap; the open one draws chart, networks and load", () => {
  const html = renderChannel(env, ctx);
  assert.match(html, /Funkkanal und Umgebung/);
  assert.match(html, /Kanal 11<span class="cn-tag">automatisch<\/span><span class="cn-tag">40 MHz<\/span>/);
  assert.match(html, /Kanal 36<span class="cn-tag">fest<\/span><span class="cn-tag">160 MHz<\/span>/);
  assert.match(html, /Mindestens 3 Netze überlappen/);
  assert.match(html, /<span class="chip ">Keine Überlappung erkannt</);
  assert.match(renderChannel({ ...env, bands: [{ ...band24, networks: band24.networks.slice(1, 2) }] }, ctx), /Mindestens 1 Netz überlappt/);
  assert.equal(count(html, /aria-expanded="true"/g), 1);
  assert.match(html, /data-act="chan-band" data-key="2_4ghz" data-k="chan-2_4ghz"/);
  assert.match(html, /Breite der Nachbarn unbekannt · letzte Suche 11\.12\.2026, 19:10/);
  assert.match(html, /Dein WLAN · 40 MHz/);
  assert.equal(count(html, /class="nb"/g), 4);
  assert.match(html, /von der Box gesendet[\s\S]*empfangen und Fremdfunk/);
  assert.doesNotMatch(html, /undefined|NaN|\bnull\b/);
  // only reading: nothing here searches or sets
  assert.doesNotMatch(html, /Neue Suche|chan-scan|chan-set/);
});

test("the name of a foreign network is text: escaped, and named where it is hidden", () => {
  const html = renderChannel(env, ctx);
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img onerror=x&gt;/);
  assert.match(html, /\(verborgen\)/);
  const scan = renderChannel({ ...env, bands: [{ ...band24, last_scan: "<b>x" }] }, ctx);
  assert.ok(!scan.includes("<b>x"));
});

test("the strongest networks come first; four of them, then all on request", () => {
  const networks = [...band24.networks, { name: "Fünf", channel: 3, signal: 0 }, { name: "Sechs", channel: 3, signal: 5 }];
  const six = { ...env, bands: [{ ...band24, networks }] };
  const html = renderChannel(six, ctx);
  assert.equal(count(html, /<li>/g), 4);
  assert.match(html, /Alle 6 anzeigen/);
  assert.match(html, /<li>(?:(?!<li>)[\s\S])*Sechs/);
  assert.match(html, /Signal 5 von 5/);
  const all = renderChannel(six, { ...ctx, all: true });
  assert.equal(count(all, /<li>/g), 6);
  assert.match(all, /Weniger anzeigen/);
  assert.doesNotMatch(renderChannel(env, ctx), /chan-all/);
});

test("closed rows draw no chart", () => {
  const html = renderChannel(env, { ...ctx, open: null });
  assert.doesNotMatch(html, /<svg class="chart"/);
  assert.match(html, /Kanal 11/);
});

test("a box without the page keeps its channel and says that it tells no environment", () => {
  const plain = { supported: false, ready: true, bands: [{ key: "2_4ghz", channel: 11, auto: true }, { key: "5ghz", channel: null, auto: null }] };
  const html = renderChannel(plain, ctx);
  assert.match(html, /keine WLAN-Umgebung/);
  assert.match(html, /Kanal 11/);
  assert.match(html, /Kanal unbekannt/);
  assert.doesNotMatch(html, /überlapp|<svg class="chart"|Keine Störung|undefined|null/);
  assert.match(renderChannel({ supported: false, ready: true, bands: [] }, ctx), /keine WLAN-Umgebung/);
});

test("waiting, searching and failing each show their own state", () => {
  assert.match(renderChannel(null, ctx), /aria-busy="true"/);
  assert.match(renderChannel({ supported: true, ready: false, bands: [] }, ctx), /aria-busy="true"[\s\S]*Die Box sucht/);
  const failed = renderChannel("failed", { ...ctx, error: "<timeout>" });
  assert.match(failed, /role="alert"[\s\S]*&lt;timeout&gt;[\s\S]*data-act="chan-retry"/);
});

test("a band that is off has no width, no block and no verdict", () => {
  const off = renderChannel({ ...env, bands: [{ ...band24, own: [], width: null, load: [], channel: null, auto: null }] }, ctx);
  assert.match(off, /<svg class="chart"/);
  assert.doesNotMatch(off, /class="own"|class="pill"|MHz<\/span>|überlapp|NaN|undefined/);
  assert.match(off, /keine Auslastung/);
  // nothing at all: no channels, no networks
  const bare = renderChannel({ ...env, bands: [{ ...band24, own: [], width: null, channels: [], networks: [], load: [] }] }, ctx);
  assert.doesNotMatch(bare, /<svg class="chart"|NaN/);
  assert.match(bare, /Keine fremden Netze/);
});

test("a band switched off says so: no channel, no verdict, no block, whatever the read told", () => {
  const networks = [{ key: "2_4ghz", enabled: false }, { key: "5ghz", enabled: true }];
  const html = renderChannel({ ...env, bands: [band24] }, { ...ctx, networks });
  assert.match(html, /<b>WLAN aus<\/b>/);
  assert.match(html, /<svg class="chart"/);
  assert.doesNotMatch(html, /class="own"|class="pill"|cn-over|cn-tag|Kanal 11<|NaN|undefined/);
  const both = renderChannel(env, { ...ctx, networks });
  assert.match(both, /Kanal 36/);
  assert.match(renderChannel(env, { ...ctx, t: en, networks }), /Wi-Fi off/);
});

test("channel 0 is none: it gets no place in the chart", () => {
  const html = renderChannel({ ...env, bands: [{ ...band24, channel: 0 }] }, ctx);
  assert.doesNotMatch(html, />0<\/text>|class="pill"|Kanal 0/);
});

test("a box user without the right is told so where the environment is missing", () => {
  const plain = { supported: false, ready: true, bands: [{ key: "2_4ghz", channel: 11, auto: true }] };
  for (const bands of [plain.bands, []]) {
    const html = renderChannel({ ...plain, bands }, { ...ctx, canWrite: false });
    assert.match(html, /fehlt das Recht „FRITZ!Box Einstellungen“/);
    assert.doesNotMatch(html, /Diese Box liefert/);
  }
  assert.match(renderChannel(plain, { ...ctx, canWrite: true }), /Diese Box liefert/);
  assert.match(renderChannel(plain, { ...ctx, t: en, canWrite: false }), /lacks the right “FRITZ!Box settings”/);
});

test("noise is named in the row and marked in the chart, each run of channels on its own", () => {
  const html = renderChannel({ ...env, bands: [{ ...band24, noise: [3, 4, 11] }] }, ctx);
  assert.match(html, /Störung auf Kanal 3, 4 und 11/);
  assert.equal(count(html, /class="ifz"/g), 3);
  assert.equal(count(html, /class="ifb"/g), 2);
  assert.match(renderChannel(env, ctx), /Keine Störung gemeldet/);
});

test("the load is stacked with the box below, on a scale that keeps small values readable", () => {
  const html = renderChannel(env, ctx);
  assert.match(html, />5 %<\/text>/);
  const heights = (cls) => [...html.matchAll(new RegExp(`class="${cls}"[^>]* height="([\\d.]+)"`, "g"))].map((m) => Number(m[1]));
  assert.equal(heights("tx").length, 20);
  // rx 3 is what the box received, tx 1.5 what it sent
  assert.ok(Math.abs(heights("rx")[0] / heights("tx")[0] - 2) < 0.05);
  const low = renderChannel(env, { ...ctx, open: "5ghz" });
  assert.match(low, />1 %<\/text>/);
  // two steps of half a minute stand at the right end, now
  const xs = [...low.matchAll(/class="tx" x="([\d.]+)"/g)].map((m) => Number(m[1]));
  const width = Number(low.match(/class="chart cn-air" viewBox="0 0 ([\d.]+)/)[1]);
  assert.ok(xs[0] > width * 0.85);
});

test("the charts are drawn as wide as the card is, side by side only where there is room", () => {
  const widths = (width) => [...renderChannel(env, { ...ctx, width }).matchAll(/class="chart[^"]*" viewBox="0 0 ([\d.]+)/g)].map((m) => Number(m[1]));
  const [wide, load] = widths(1000);
  assert.equal(wide, 1000 - 2 - 36 - 16);
  assert.ok(load < wide / 2);
  const [phone, below] = widths(360);
  assert.equal(phone, 360 - 2 - 28 - 16);
  assert.equal(below, phone);
});

test("the labels of the channels keep apart on a phone, the own channel is always there", () => {
  for (const channel of [36, 40, 140]) {
    const html = renderChannel({ ...env, bands: [{ ...band5, channel }] }, { ...ctx, open: "5ghz", width: 340 });
    const at = [...html.matchAll(/<text class="(?:pillt|tick)" x="([\d.]+)"[^>]*>(\d+)<\/text>/g)].map((m) => [Number(m[1]), Number(m[2])]);
    assert.ok(at.some(([, c]) => c === channel));
    assert.ok(at.length >= 3);
    at.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < at.length; i += 1) assert.ok(at[i][0] - at[i - 1][0] >= 22, `${at[i - 1]} and ${at[i]}`);
  }
});

test("a network on a channel the box does not list still has its place in the chart", () => {
  const html = renderChannel({ ...env, bands: [{ ...band5, networks: [{ name: "Weit", channel: 165, signal: 3 }] }] }, { ...ctx, open: "5ghz" });
  const [, from, to] = html.match(/class="nb" d="M([\d.]+) [^"]* ([\d.]+) [\d.]+"/);
  assert.ok(Number(to) - Number(from) > 10);
});

test("the way to the box is a link only where its address is known and one of the web", () => {
  assert.match(renderChannel(env, ctx), /<a data-k="chan-box" href="http:\/\/fritz\.box" target="_blank" rel="noopener noreferrer">Oberfläche der FRITZ!Box<\/a>/);
  for (const boxUrl of [null, "javascript:alert(1)"]) {
    const html = renderChannel(env, { ...ctx, boxUrl });
    assert.doesNotMatch(html, /<a |javascript:/);
    assert.match(html, /Den Funkkanal änderst du in der Oberfläche der FRITZ!Box\./);
  }
});

test("the texts of the card are there in both languages", () => {
  assert.deepEqual(Object.keys(t.wlan.channel).sort(), Object.keys(en.wlan.channel).sort());
  assert.match(renderChannel(env, { ...ctx, t: en }), /At least 3 networks overlap/);
});

test("the card does not use the classes the other pages have rules or handlers for", () => {
  const html = renderChannel(env, ctx);
  // .plot is the one shared name: its pointer handler reads the charts of the card too (see below)
  for (const name of ["load", "bars", "badge", "meter", "net", "list"]) assert.doesNotMatch(html, new RegExp(`class="(?:[^"]* )?${name}[ "]`), name);
  assert.match(PANEL_CSS, /\.chan \{[^}]*container: chan \/ inline-size/);
});

// ---------- radio check and palette ----------

test("a busy radio of the box leads to its band, one of a repeater does not", () => {
  const node = (role, mac) => ({ mac, name: role, role, radios: { "5ghz": { utilization: 90, channel: 36 } } });
  const html = renderRadio({ clients: [], nodes: [node("master", "a"), node("slave", "b")] }, { t, language: "de" });
  assert.equal(count(html, /data-act="chan-open"/g), 1);
  assert.match(html, /data-act="chan-open" data-key="5ghz"/);
});

test("the palette finds the card in both languages and leads to the Wi-Fi page", () => {
  const entries = palette.paletteEntries({ pages: [{ id: "net", group: "net" }, { id: "wlan", group: "net" }] }, t);
  for (const query of ["funkkanal", "umgebung", "radio channel"]) {
    const [pages] = palette.searchPalette(query, entries);
    assert.equal(pages.items[0].label, "Funkkanal und Umgebung", query);
    assert.equal(pages.items[0].hash, "#/wlan");
  }
  const none = palette.paletteEntries({ pages: [{ id: "net", group: "net" }] }, t);
  assert.equal(none.some((e) => e.label === "Funkkanal und Umgebung"), false);
});

// ---------- the panel ----------

const wlan = { can_write: true, networks: [], guest: null };
const tick = () => new Promise((resolve) => setImmediate(resolve));
const searching = { supported: true, ready: false, bands: [] };

function makePanel(environment, language = "de", list = () => structuredClone(wlan)) {
  const p = new FritzboxNetworkPanel();
  const calls = [];
  p._entryId = "e1";
  p._hass = {
    language,
    callWS: async (msg) => {
      const type = msg.type.replace("fritzbox_network/", "");
      if (type === "wlan/list") return list(msg);
      if (type === "wlan/switch") return { ...wlan, networks: [{ key: msg.key, band: "5", ssid: "Heim", enabled: msg.enabled }] };
      if (type !== "wlan/environment") return {};
      calls.push(msg);
      return environment(calls.length);
    },
  };
  p._state.tab = "wlan";
  p._state.data = { can_write: true, nodes: [], clients: [] };
  return { p, calls, root: p.shadowRoot, html: () => p._html["wlan-view"] };
}

test("opening the page reads the environment once, in the language of the panel, and draws it closed", async () => {
  const { p, calls, html } = makePanel(() => env);
  p._state.channelOpen = "5ghz";
  await p._loadWlan();
  assert.deepEqual(calls, [{ type: "fritzbox_network/wlan/environment", entry_id: "e1", language: "de" }]);
  assert.match(html(), /Kanal 11/);
  assert.equal(p._state.channelOpen, null);
  p._update();
  assert.equal(calls.length, 1);
  const other = makePanel(() => env, "fr");
  await other.p._loadWlan();
  assert.equal(other.calls[0].language, "en");
});

test("one band is open at a time; a click on the open one closes it", async () => {
  const { p, html } = makePanel(() => env);
  await p._loadWlan();
  const open = () => [...html().matchAll(/aria-expanded="true"[^>]*data-key="(\w+)"/g)].map((m) => m[1]);
  p._onChannelClick({ act: "chan-band", key: "2_4ghz" });
  assert.deepEqual(open(), ["2_4ghz"]);
  p._onChannelClick({ act: "chan-all" });
  assert.equal(p._state.channelAll, true);
  p._onChannelClick({ act: "chan-band", key: "5ghz" });
  assert.deepEqual(open(), ["5ghz"]);
  assert.equal(p._state.channelAll, false);
  p._onChannelClick({ act: "chan-band", key: "5ghz" });
  assert.deepEqual(open(), []);
});

test("the button of the radio check opens the band and goes there", async () => {
  const { p, root, html } = makePanel(() => env);
  await p._loadWlan();
  p._onChannelClick({ act: "chan-open", key: "5ghz" });
  assert.match(html(), /aria-expanded="true"[^>]*data-key="5ghz"/);
  assert.equal(root.els['[data-k="chan-5ghz"]'].scrolled, 1);
  assert.equal(root.els['[data-k="chan-5ghz"]'].focused, 1);
});

test("while the box searches the card asks again every 3 s, ten times at most", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { p, calls, html } = makePanel(() => searching);
  await p._loadWlan();
  assert.match(html(), /Die Box sucht/);
  for (let i = 0; i < 15; i += 1) {
    context.mock.timers.tick(2999);
    await tick();
    assert.equal(calls.length, Math.min(11, i + 1));
    context.mock.timers.tick(1);
    await tick();
  }
  assert.equal(calls.length, 11);
  assert.equal(p._state.channel, "failed");
  assert.match(html(), /data-act="chan-retry"/);
});

test("the search ends: the card shows what came; a refused call shows the error, Try again reads anew", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { p, html } = makePanel((n) => (n === 1 ? searching : env));
  await p._loadWlan();
  context.mock.timers.tick(3000);
  await tick();
  assert.match(html(), /Kanal 11/);
  const refused = makePanel((n) => (n === 1 ? Promise.reject(new Error("box away")) : env));
  await refused.p._loadWlan();
  assert.match(refused.html(), /box away/);
  await refused.p._onChannelClick({ act: "chan-retry" });
  assert.match(refused.html(), /Kanal 11/);
});

test("the card follows the switch of the band on the same page without a new read", async () => {
  const on = { ...wlan, networks: [{ key: "5ghz", band: "5", ssid: "Heim", enabled: false }] };
  const { p, calls, html } = makePanel(() => env, "de", () => on);
  await p._loadWlan();
  const title = () => html().match(/data-k="chan-5ghz"[\s\S]*?<span class="cn-t"><b>([^<]*)/)[1];
  assert.equal(title(), "WLAN aus");
  await p._switchWlan("5ghz", true);
  assert.equal(title(), "Kanal 36");
  assert.equal(calls.length, 1);
});

test("the missing right comes from what the page knows of the box user", async () => {
  const { p, html } = makePanel(() => ({ supported: false, ready: true, bands: [] }), "de", () => ({ ...wlan, can_write: false }));
  await p._loadWlan();
  assert.match(html(), /Ohne dieses Recht liefert die Box keine WLAN-Umgebung/);
});

test("where the Wi-Fi settings failed the environment is not read; Try again reads it", async () => {
  const { p, calls, html } = makePanel(() => env, "de", () => Promise.reject(new Error("box away")));
  await p._loadWlan();
  assert.equal(calls.length, 0);
  assert.equal(p._state.channel, "failed");
  assert.match(html(), /data-act="chan-retry"/);
  await p._onChannelClick({ act: "chan-retry" });
  assert.equal(calls.length, 1);
  assert.match(html(), /Kanal 11/);
});

test("staying on the filter page forgets the way to the card", async () => {
  const { p } = makePanel(() => env);
  p._toChannel = true;
  p._askLeave = async () => null;
  await p._askBeforeLeaving(() => assert.fail("left"));
  assert.ok(!p._toChannel);
});

test("an answer for a page that was left, or for another box, is dropped, and nothing is asked again", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  for (const leave of [
    (p) => {
      globalThis.location = { hash: "#/box" };
      p._onHash();
    },
    (p) => {
      p._entryId = "e2";
      p._dropChannel();
    },
  ]) {
    let answer;
    const { p, calls } = makePanel(() => new Promise((resolve) => (answer = resolve)));
    p._loadWlan();
    await tick();
    assert.equal(calls.length, 1);
    leave(p);
    answer(searching);
    await tick();
    assert.equal(p._state.channel, null);
    context.mock.timers.tick(60000);
    await tick();
    assert.equal(calls.length, 1);
  }
  delete globalThis.location;
});

test("a name of nothing but control characters is a hidden one", () => {
  const html = renderChannel({ ...env, bands: [{ ...band24, networks: [{ name: "\u0000\u0000 \u0007", channel: 6, signal: 1 }] }] }, ctx);
  assert.match(html, /\(verborgen\)/);
  assert.ok(!html.includes("\u0000"));
});

test("leaving the page takes the names nearby out of what is drawn there", async () => {
  const { p, html } = makePanel(() => env);
  await p._loadWlan();
  p._onChannelClick({ act: "chan-open", key: "2_4ghz" });
  assert.match(html(), /Nachbar/);
  globalThis.location = { hash: "#/box" };
  p._onHash();
  assert.ok(!html().includes("Nachbar"));
  delete globalThis.location;
});

test("coming back while the box still answers waits for that read instead of asking again", async () => {
  let answer;
  const { p, calls } = makePanel(() => new Promise((resolve) => (answer = resolve)));
  p._loadWlan();
  await tick();
  p._loadWlan();
  await tick();
  assert.equal(calls.length, 1);
  answer(env);
  await tick();
  assert.equal(p._state.channel, env);
  p._loadWlan();
  await tick();
  assert.equal(calls.length, 2);
});

test("a read that failed is not kept: the next one asks anew", async () => {
  const { p, calls } = makePanel((n) => (n === 1 ? Promise.reject(new Error("timeout")) : env));
  await p._loadWlan();
  assert.equal(p._state.channel, "failed");
  await p._loadWlan();
  assert.equal(calls.length, 2);
  assert.equal(p._state.channel, env);
});

test("the search entry goes to the card, also where the Wi-Fi page is open already", async () => {
  const { p, root } = makePanel(() => env);
  await p._loadWlan();
  globalThis.location = { hash: "#/wlan" };
  const items = palette.paletteEntries({ pages: [{ id: "wlan", group: "net" }] }, t).filter((e) => e.label === "Funkkanal und Umgebung");
  p._pal = { groups: [{ id: "pages", items }], sel: 0 };
  p._palRun(0);
  assert.equal(root.els["#chan"].scrolled, 1);
  delete globalThis.location;
});

test("the link to the box comes from its own device in Home Assistant", () => {
  const { p } = makePanel(() => env);
  const own = [["fritzbox_network", "S1"]];
  p._hass.devices = {
    plug: { config_entries: ["e1", "x"], identifiers: [["shelly", "1"]], configuration_url: "http://192.0.2.9" },
    repeater: { config_entries: ["e1"], identifiers: own, via_device_id: "box", configuration_url: "http://192.0.2.8" },
    other: { config_entries: ["e2"], identifiers: own, configuration_url: "http://192.0.2.7" },
    box: { config_entries: ["e1"], identifiers: own, via_device_id: null, configuration_url: "http://192.0.2.1" },
  };
  assert.equal(p._boxUrl(), "http://192.0.2.1");
  p._hass.devices = undefined;
  assert.equal(p._boxUrl(), null);
});

// ---------- setting the channel and searching anew ----------

const settable = () => ({
  supported: true,
  ready: true,
  change: null,
  bands: [
    { ...band24, set: 0, radar: [], weather: [], counts: { 1: 2, 6: 4, 11: 0 } },
    { ...band5, set: 36, radar: range(52, 64, 4).concat(range(100, 140, 4)), weather: [120, 124, 128], counts: {} },
  ],
});
const sctx = { ...ctx, canWrite: true, pick: null, busy: null };
const tags = (html, act) => [...html.matchAll(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`, "g"))].map((m) => m[0]);
const picks = (html) => tags(html, "chan-pick");

test("a band that can be set draws switch and channels in place of the note", () => {
  const html = renderChannel(settable(), sctx);
  assert.match(html, /<h3[^>]*>Funkkanal<\/h3>/);
  assert.match(tags(html, "chan-auto")[0], /role="switch" aria-checked="true"/);
  assert.equal(picks(html).length, 13);
  assert.equal(picks(html).filter((b) => b.includes('aria-pressed="true"')).length, 0);
  assert.match(html, /data-ch="6"[^>]*>6<small class="hi">4<\/small>/);
  assert.match(html, /data-ch="1"[^>]*>1<small class="">2<\/small>/);
  assert.match(html, /data-ch="2"[^>]*>2<small class="">0<\/small>/);
  assert.doesNotMatch(html, /chan-apply|chan-reset|chan-box|undefined|NaN/);
  assert.equal(tags(html, "chan-scan").length, 1);
  assert.match(html, /Neue Suche/);
});

test("radar channels are marked, and only they", () => {
  const env = settable();
  env.bands[1].width = 80;
  const html = renderChannel(env, { ...sctx, open: "5ghz" });
  const marked = picks(html).filter((b) => /class="[^"]*\bdfs\b/.test(b)).map((b) => Number(b.match(/data-ch="(\d+)"/)[1]));
  assert.deepEqual(marked, [...range(52, 64, 4), ...range(100, 140, 4)]);
  assert.match(picks(html)[0], /aria-pressed="true"/);
});

test("the bar to apply shows only for another pick", () => {
  for (const pick of [null, 0]) assert.doesNotMatch(renderChannel(settable(), { ...sctx, pick }), /chan-apply/);
  const html = renderChannel(settable(), { ...sctx, pick: 6 });
  assert.match(html, /Automatisch → <b>Kanal 6<\/b>/);
  assert.equal(tags(html, "chan-apply").length, 1);
  assert.equal(tags(html, "chan-reset").length, 1);
  assert.match(tags(html, "chan-auto")[0], /aria-checked="false"/);
  assert.match(renderChannel(settable(), { ...sctx, open: "5ghz", pick: 0 }), /Kanal 36 → <b>Automatisch<\/b>/);
  assert.doesNotMatch(renderChannel(settable(), { ...sctx, open: "5ghz", pick: 36 }), /chan-apply/);
});

test("each reason shows its note and no controls, no search either", () => {
  const notes = {
    auto_mode: /In der FRITZ!Box ist die Kanalwahl ganz automatisch\. Wähle dort „Funkkanal-Einstellungen anpassen“, um hier zu setzen\./,
    repeater: /Repeater/,
    band_off: /ausgeschaltet/,
    unsupported: /Bei dieser Box lässt sich der Funkkanal hier nicht setzen/,
  };
  for (const [change, note] of Object.entries(notes)) {
    const env = settable();
    env.change = change;
    for (const band of env.bands) band.set = null;
    const html = renderChannel(env, sctx);
    assert.match(html, note, change);
    assert.match(html, /data-k="chan-box"/);
    assert.doesNotMatch(html, /chan-auto|chan-pick|chan-apply|chan-scan/, change);
  }
  const ro = settable();
  delete ro.change;
  for (const band of ro.bands) delete band.set;
  const html = renderChannel(ro, { ...sctx, canWrite: false });
  assert.match(html, /fehlt das Recht/);
  assert.doesNotMatch(html, /chan-auto|chan-pick|chan-scan/);
  // no change told is not by itself a missing right
  assert.doesNotMatch(renderChannel(ro, sctx), /fehlt das Recht|chan-pick|chan-scan/);
  const off = renderChannel(settable(), { ...sctx, networks: [{ key: "5ghz", enabled: false }] });
  assert.match(off, /ausgeschaltet/);
  assert.doesNotMatch(off, /chan-pick|chan-scan/);
});

test("busy locks all five controls and says what runs", () => {
  for (const [busy, said] of [["set", /role="status">Wird übernommen/], ["scan", /role="status">Umgebung wird gesucht/]]) {
    const html = renderChannel(settable(), { ...sctx, pick: 6, busy });
    for (const act of ["chan-auto", "chan-pick", "chan-reset", "chan-apply", "chan-scan"]) {
      const found = tags(html, act);
      assert.ok(found.length, act);
      assert.ok(found.every((b) => /\sdisabled[\s>]/.test(b)), `${busy} ${act}`);
    }
    assert.match(html, said);
  }
  assert.doesNotMatch(renderChannel(settable(), { ...sctx, pick: 6 }), /<button[^>]*data-act="chan-[^>]*\sdisabled/);
});

test("the radar check goes by the whole block the box would send on", () => {
  const band = settable().bands[1];
  const at = (width, channel) => radarCheck({ ...band, width }, channel);
  assert.equal(at(160, 36), "radar");
  assert.equal(at(80, 36), null);
  assert.equal(at(160, 100), "weather");
  assert.equal(at(80, 100), "radar");
  assert.equal(at(80, 116), "weather");
  assert.equal(at(20, 52), "radar");
  // a width the box does not tell: the widest block there could be
  assert.equal(at(null, 36), "radar");
  // no block whose end the box does not offer
  assert.equal(at(160, 140), "radar");
  assert.equal(radarCheck({ ...band, width: 160, channels: range(36, 48, 4) }, 36), null);
  assert.equal(at(160, 0), null);
  assert.equal(radarCheck(settable().bands[0], 6), null);
  const html = renderChannel(settable(), { ...sctx, open: "5ghz" });
  assert.match(picks(html)[0], /class="[^"]*\bdfs\b[^>]*aria-label="[^"]*mit Radarprüfung/);
});

// ---------- the panel writes ----------

function makeWriter(environment, write = () => ({})) {
  const made = makePanel(environment);
  const read = made.p._hass.callWS;
  made.sent = [];
  made.p._hass.callWS = async (msg) => {
    if (!/wlan\/(channel\/set|scan)$/.test(msg.type)) return read(msg);
    made.sent.push(msg);
    return write(msg);
  };
  made.asked = [];
  made.yes = true;
  made.p._ask = async (question) => (made.asked.push(question), made.yes);
  made.toasts = [];
  made.p._toast = (text) => made.toasts.push(text);
  return made;
}
const openBand = async (made, key = "5ghz") => {
  await made.p._loadWlan();
  made.p._onChannelClick({ act: "chan-band", key });
};
const click = (made, act, ch) => made.p._onChannelClick(ch === undefined ? { act } : { act, ch: String(ch) });
const locked = (made) => /<button[^>]*data-act="chan-pick"[^>]*\sdisabled/.test(made.html());

test("the switch and the channels only pick; discard takes it back", async () => {
  const made = makeWriter(settable);
  await openBand(made, "2_4ghz");
  click(made, "chan-auto");
  assert.equal(made.p._state.channelPick, 11);
  click(made, "chan-auto");
  assert.doesNotMatch(made.html(), /chan-apply/);
  click(made, "chan-pick", 6);
  assert.match(made.html(), /chan-apply/);
  click(made, "chan-reset");
  assert.doesNotMatch(made.html(), /chan-apply/);
  click(made, "chan-pick", 6);
  made.p._onChannelClick({ act: "chan-band", key: "5ghz" });
  assert.equal(made.p._state.channelPick, null);
  assert.equal(made.sent.length, 0);
  assert.equal(made.asked.length, 0);
});

test("apply asks first; cancel sends nothing", async () => {
  const made = makeWriter(settable);
  made.yes = false;
  await openBand(made);
  click(made, "chan-pick", 120);
  await click(made, "chan-apply");
  assert.equal(made.asked.length, 1);
  assert.match(made.asked[0].title, /5 GHz auf Kanal 120/);
  assert.ok(made.asked[0].list.some((l) => /10 Minuten/.test(l)));
  assert.equal(made.sent.length, 0);
  assert.equal(made.p._state.channelPick, 120);
});

test("apply sends the channel once, then reads anew and says where the box sends", async () => {
  const after = settable();
  after.bands[1] = { ...after.bands[1], set: 52, channel: 52 };
  const made = makeWriter((n) => (n === 1 ? settable() : after));
  await openBand(made);
  click(made, "chan-pick", 52);
  await click(made, "chan-apply");
  await tick();
  assert.match(made.asked[0].list.join(" "), /1 Minute/);
  assert.deepEqual(made.sent, [{ type: "fritzbox_network/wlan/channel/set", entry_id: "e1", band: "5ghz", channel: 52 }]);
  assert.deepEqual(made.toasts, ["Die FRITZ!Box funkt jetzt auf Kanal 52"]);
  assert.equal(made.calls.length, 2);
  assert.equal(made.p._state.channelOpen, "5ghz");
  assert.equal(made.p._state.channelPick, null);
  assert.match(made.html(), /data-k="chan-5ghz"[\s\S]*?Kanal 52/);
  assert.ok(!locked(made));
});

test("the question before applying names the time of the radar check of the whole block", async () => {
  const made = makeWriter(settable);
  made.yes = false;
  await openBand(made);
  for (const [channel, said] of [[100, /10 Minuten/], [44, /1 Minute/]]) {
    click(made, "chan-pick", channel);
    await click(made, "chan-apply");
    assert.match(made.asked.at(-1).list.join(" "), said, String(channel));
  }
});

test("an error code has its text and the environment is read anew", async () => {
  for (const [code, said] of [
    ["channel_not_changeable", /nicht zu/],
    ["channel_confirmation", /Oberfläche der FRITZ!Box/],
    ["channel_not_confirmed", /nicht bestätigt/],
    ["channel_busy", /läuft schon/],
    ["unknown_error", /Das hat nicht geklappt: boom/],
  ]) {
    const made = makeWriter(settable, () => Promise.reject({ code, message: "boom" }));
    await openBand(made);
    click(made, "chan-pick", 40);
    await click(made, "chan-apply");
    await tick();
    assert.equal(made.sent.length, 1);
    assert.match(made.toasts[0], said, code);
    assert.equal(made.calls.length, 2, code);
    assert.ok(!locked(made), code);
  }
});

test("a search asks first, then reads every 3 s until ready, through a failed read", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const away = () => Promise.reject(new Error("away"));
  const reads = [settable, away, () => searching, () => ({ supported: false, ready: true, bands: [] }), settable];
  const made = makeWriter((n) => reads[n - 1]());
  await openBand(made);
  await click(made, "chan-scan");
  await tick();
  assert.match(made.asked[0].body, /alle WLAN-Verbindungen/);
  assert.deepEqual(made.sent, [{ type: "fritzbox_network/wlan/scan", entry_id: "e1" }]);
  assert.equal(made.calls.length, 1);
  for (let n = 2; n <= 5; n += 1) {
    assert.ok(locked(made));
    assert.match(made.html(), /Umgebung wird gesucht/);
    assert.match(made.html(), /Kanal 36/);
    context.mock.timers.tick(3000);
    await tick();
    assert.equal(made.calls.length, n);
  }
  assert.ok(!locked(made));
  assert.deepEqual(made.toasts, ["Umgebung neu gesucht"]);
});

test("a search that never gets ready is given up after 60 reads", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const made = makeWriter((n) => (n === 1 ? settable() : searching));
  await openBand(made);
  await click(made, "chan-scan");
  await tick();
  for (let i = 0; i < 70; i += 1) {
    context.mock.timers.tick(3000);
    await tick();
  }
  assert.equal(made.calls.length, 61);
  assert.equal(made.p._state.channel, "failed");
  assert.equal(made.p._state.channelFollow, null);
});

test("a search not confirmed is unclear, not failed: said so, and read again", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const made = makeWriter(settable, () => Promise.reject({ code: "channel_not_confirmed", message: "x" }));
  await openBand(made);
  await click(made, "chan-scan");
  await tick();
  assert.match(made.toasts[0], /Unklar, ob die Suche gestartet ist/);
  context.mock.timers.tick(3000);
  await tick();
  assert.equal(made.calls.length, 2);
  assert.ok(!locked(made));
});

test("a lost connection unlocks and reads anew", async () => {
  // the socket of Home Assistant rejects with no code of its own
  const made = makeWriter(settable, () => Promise.reject({ type: "result", success: false, error: { code: 3 } }));
  await openBand(made);
  click(made, "chan-pick", 40);
  await click(made, "chan-apply");
  await tick();
  assert.ok(!locked(made));
  assert.match(made.toasts[0], /Verbindung/);
  assert.equal(made.calls.length, 2);
});

test("while a write runs nothing else is sent, also after leaving and coming back", async () => {
  let answer;
  const made = makeWriter(settable, () => new Promise((resolve) => (answer = resolve)));
  await openBand(made);
  click(made, "chan-pick", 40);
  click(made, "chan-apply");
  await tick();
  assert.ok(locked(made));
  await click(made, "chan-apply");
  await click(made, "chan-scan");
  assert.equal(made.sent.length, 1);
  made.p._dropChannel();
  await openBand(made);
  assert.ok(locked(made));
  await click(made, "chan-scan");
  assert.equal(made.sent.length, 1);
  const reads = made.calls.length;
  answer({});
  await tick();
  assert.ok(!locked(made));
  assert.deepEqual(made.toasts, []);
  assert.equal(made.calls.length, reads);
});

test("an answer for another box changes nothing in its view; the box it was for is free again", async () => {
  let answer;
  const made = makeWriter(settable, () => new Promise((resolve) => (answer = resolve)));
  await openBand(made);
  click(made, "chan-pick", 40);
  click(made, "chan-apply");
  await tick();
  made.p._entryId = "e2";
  made.p._dropChannel();
  await openBand(made);
  assert.ok(!locked(made));
  click(made, "chan-pick", 44);
  const reads = made.calls.length;
  answer({});
  await tick();
  assert.equal(made.p._state.channelPick, 44);
  assert.deepEqual(made.toasts, []);
  assert.equal(made.calls.length, reads);
  made.p._entryId = "e1";
  made.p._dropChannel();
  await openBand(made);
  assert.ok(!locked(made));
});

test("a search being followed stops when the page is left", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const made = makeWriter(settable);
  await openBand(made);
  await click(made, "chan-scan");
  await tick();
  made.p._dropChannel();
  context.mock.timers.tick(60000);
  await tick();
  assert.equal(made.calls.length, 1);
  assert.equal(made.p._state.channelFollow, null);
});

test("a question answered after the page was left sends nothing", async () => {
  const made = makeWriter(settable);
  await openBand(made);
  click(made, "chan-pick", 40);
  made.p._ask = async () => (made.p._dropChannel(), true);
  await click(made, "chan-apply");
  assert.equal(made.sent.length, 0);
});

const shared = await import(`${base}shared.js`);
/** The points of the two charts of the open band, as the panel reads them: [share of the width, text]. */
const chartPoints = (html) => [...html.matchAll(/class="plot" [^>]*data-mode="slots" data-fmt="text" data-pts="([^"]*)"/g)]
  .map((m) => JSON.parse(m[1].replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")));

test("the channel chart tells per channel who sends there, the load chart per step when and how much", () => {
  const html = renderChannel(env, ctx);
  const [channels, load] = chartPoints(html);
  assert.equal(channels.length, 13);
  assert.ok(channels.every(([at], i) => at > 0 && at < 1 && (!i || at > channels[i - 1][0])));
  // 20 MHz around channel 1 reach to channel 3; the hidden one and the two others sit on 6
  assert.equal(channels[0][1], "Kanal 1\nGarten · Kanal 1 · Signal 1 von 5");
  assert.equal(channels[2][1], "Kanal 3\nGarten · Kanal 1 · Signal 1 von 5");
  assert.equal(channels[10][1], "Kanal 11\nDein WLAN · 40 MHz");
  assert.ok(channels[5][1].startsWith("Kanal 6\nDein WLAN · 40 MHz\n(verborgen) · Kanal 6"));
  assert.ok(channels[5][1].includes("<img onerror=x> · Kanal 6"));
  assert.equal(chartPoints(renderChannel({ ...env, bands: [{ ...band24, noise: [1], networks: [] }] }, ctx))[0][0][1], "Kanal 1\nnichts erkannt\nStörung");
  assert.equal(load.length, 20);
  assert.equal(load[19][1], "jetzt\ngesendet 1,5 %, empfangen und Fremdfunk 3 %");
  assert.equal(load[0][1], "vor 9,5 min\ngesendet 1,5 %, empfangen und Fremdfunk 3 %");
  // the tip of the panel takes the place of the slow one of the browser
  assert.doesNotMatch(html, /<title>/);
  assert.equal(count(html, /<i class="cursor" hidden><\/i><b class="tip" hidden><\/b>/g), 2);
  assert.equal(shared.plotText(channels[0], { fmt: "text" }, "de"), channels[0][1]);
  assert.match(PANEL_CSS, /\.cn-plot \.tip \{[^}]*white-space: pre;/);
});
