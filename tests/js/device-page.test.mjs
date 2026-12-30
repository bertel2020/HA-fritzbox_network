import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const device = await import(`${base}panel-device.js`);
const shared = await import(`${base}shared.js`);
const texts = await import(`${base}texts.js`);

const t = texts.panelTexts("de");
const client = { mac: "02:00:00:00:00:04", id: "020000000004", name: "nas", ip: "192.168.178.31", online: true };
const page = (over = {}) =>
  device.renderDevice({ ...client, ...over }, { t, now: 0, data: { clients: [], can_write: true }, hass: { states: {} }, threshold: -75 });

test("MAC and IP address can be copied", () => {
  const html = page();
  assert.match(html, /data-act="copy-value" data-value="02:00:00:00:00:04"/);
  assert.match(html, /data-act="copy-value" data-value="192\.168\.178\.31"/);
  assert.doesNotMatch(page({ ip: null }), /data-value="192/);
});

test("the web page of an online device opens in a new tab", () => {
  assert.match(page(), /<a [^>]*href="http:\/\/192\.168\.178\.31" target="_blank" rel="noopener noreferrer"[^>]*>Weboberfläche öffnen/);
  assert.match(page({ web_url: "https://nas.fritz.box/ui" }), /href="https:\/\/nas\.fritz\.box\/ui"/);
  assert.doesNotMatch(page({ online: false }), /Weboberfläche öffnen/);
  assert.doesNotMatch(page({ ip: null }), /Weboberfläche öffnen/);
  assert.doesNotMatch(page({ ip: "<x>" }), /Weboberfläche öffnen/);
});

test("a device with a firmware update says so", () => {
  assert.match(page({ update_available: true }), /class="chip warn">Firmware-Update verfügbar</);
  assert.doesNotMatch(page(), /Firmware-Update verfügbar/);
});

test("the devices with a firmware update can be filtered", () => {
  assert.ok(shared.PANEL_FILTERS.includes("update"));
  assert.equal(shared.panelMatches({ update_available: true }, "update"), true);
  assert.equal(shared.panelMatches({}, "update"), false);
  assert.equal(t.filters.update, "Firmware-Update");
  assert.equal(texts.panelTexts("en").filters.update, "Firmware update");
});

test("the data volume can be reset only where there is one", () => {
  const withTrend = (traffic) =>
    device.renderDevice(client, { t, now: 0, data: { clients: [], can_write: true }, hass: { states: {} }, threshold: -75, trend: { mac: client.mac, data: { day: [], week: [], traffic } } });
  assert.match(withTrend({ "2026-11-01": [5, 5] }), /data-act="traffic-reset"[^>]*>.*Datenvolumen zurücksetzen/);
  assert.doesNotMatch(withTrend({}), /traffic-reset/);
  assert.doesNotMatch(page(), /traffic-reset/);
});

test("a strong signal keeps its shape on the trend chart", () => {
  const client = { mac: "3C:00:00:00:00:01", name: "Near", online: true, link_type: "wlan", actions: {}, labels: [] };
  const points = [[0, 1, -38, 100], [60, 1, -46, 200]];
  const html = device.renderDevice(client, { t, now: 0, data: { clients: [], can_write: true }, hass: { states: {} }, threshold: -75, trend: { mac: client.mac, data: { day: points, week: [] } } });
  const line = html.match(/<path d="M[\d.]+ ([\d.]+) L[\d.]+ ([\d.]+)" style="stroke:url\(#tone-day\)"/);
  assert.ok(line, "signal line");
  assert.ok(Number(line[1]) > 2 && Number(line[1]) < Number(line[2]), `${line[1]} above ${line[2]}, below the edge`);
});
