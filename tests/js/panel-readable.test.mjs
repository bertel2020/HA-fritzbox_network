import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const { PANEL_CSS } = await import(`${base}panel-styles.js`);
const cleanup = await import(`${base}panel-cleanup.js`);
const texts = await import(`${base}texts.js`);
const cards = await import(`${base}fritzbox-network-topology-card.js`);
const cardSource = readFileSync(new URL(`${base}fritzbox-network-topology-card.js`, import.meta.url), "utf8");

const rule = (css, selector) => css.match(new RegExp(`^\\s*${selector.replace(/[.[\]*+?^$()|\\]/g, "\\$&")} \\{([^}]*)\\}`, "m"))?.[1] ?? "";

test("the warnings and switched off lines of the cards are written in a readable colour", () => {
  for (const selector of [".alert", ".sum .warn"]) assert.match(rule(cardSource, selector), /[^-]color: var\(--primary-text-color\)/, selector);
  assert.doesNotMatch(rule(cardSource, ".line.off .text"), /opacity/);
});

test("switched off routes, networks and forwardings are muted, not faded", () => {
  for (const selector of [".routerow.off .routenet", ".pfrule.closed .pfname, .pfrule.closed .pfports", ".net.off .n"]) {
    assert.match(rule(PANEL_CSS, selector), /color: var\(--muted\)/, selector);
    assert.doesNotMatch(rule(PANEL_CSS, selector), /opacity/, selector);
  }
});

const row = (client) =>
  cards.FritzboxNetworkTopologyCard.prototype._row.call(
    { _t: { online: "online", offline: "offline", blocked: "Gesperrt", guest: "Gast", weakTitle: "{dbm}" }, _threshold: -75 },
    client
  );

test("the card names the state of a device in words, not only by the colour of its dot", () => {
  assert.match(row({ name: "tv", online: true }), /class="dot on" role="img" aria-label="online"/);
  assert.match(row({ name: "tv", online: false }), /<small>offline<\/small>/);
});

test("the card marks a blocked device", () => {
  assert.match(row({ name: "tv", online: true, wan_access: false }), /icon="mdi:lock"[^>]*aria-label="Gesperrt"|aria-label="Gesperrt"[^>]*icon="mdi:lock"/);
  assert.doesNotMatch(row({ name: "tv", online: true }), /mdi:lock/);
});

test("narrow, a connection of the VPN shows its state under the name", () => {
  assert.match(PANEL_CSS, /\.vpnrow > \.chip \{ grid-column: 2; grid-row: 2;/);
});

test("narrow, an event of the overview may take two lines", () => {
  assert.match(PANEL_CSS, /\.timeline \.tev \.tx \{ white-space: normal;[^}]*-webkit-line-clamp: 2/);
});

test("six entries of the bottom bar get a label that follows the width, not the chosen size", () => {
  assert.match(PANEL_CSS, /#bnav:has\(> button:nth-child\(6\)\) button \{ font-size: clamp\(10px, 2\.9vw, 12px\)/);
});

test("one device to remove is named in the singular", () => {
  for (const [language, one, two] of [["de", "1 Gerät entfernen", "2 Geräte entfernen"], ["en", "Remove 1 device", "Remove 2 devices"]]) {
    const t = texts.panelTexts(language);
    const devices = [1, 2].map((n) => ({ mac: String(n), name: `d${n}`, days: 90, last_online: new Date(Date.now() - 90 * 86400000).toISOString() }));
    const state = (picked) => ({ cleanup: { devices }, cleanupDays: 30, picked: new Set(picked), cleanupQuery: "" });
    assert.ok(cleanup.renderStale(state(["1"]), t).includes(`>${one}</button>`), one);
    assert.ok(cleanup.renderStale(state(["1", "2"]), t).includes(`>${two}</button>`), two);
  }
});

test("on a phone the row of pages is tighter, after the rule that spaces it elsewhere", () => {
  const base = PANEL_CSS.indexOf(".seg.subtabs button { min-height: 36px; padding: 0 12px;");
  const tight = PANEL_CSS.indexOf(".seg.subtabs button { padding: 0 6px; }");
  assert.ok(base > 0 && tight > base);
});
