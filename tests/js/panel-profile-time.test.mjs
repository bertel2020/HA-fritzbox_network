import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritzbox_network/frontend/";
const pt = await import(`${base}panel-profile-time.js`);
const device = await import(`${base}panel-device.js`);
const network = await import(`${base}panel-network.js`);
const table = await import(`${base}panel-table.js`);
const hints = await import(`${base}panel-hints.js`);
const overview = await import(`${base}panel-overview.js`);
const texts = await import(`${base}texts.js`);
const { fill } = texts;
const { FritzboxNetworkPanel } = await import(`${base}fritzbox-network-panel.js`);

const t = texts.panelTexts("de");
const ZONE = "Europe/Berlin";
const at = (day, time) => new Date(`2026-12-${day}T${time}:00+01:00`);
const NOW = at("30", "17:48").getTime();
const END = at("30", "18:30").toISOString();

const free = {
  mac: "01", id: "000000000001", name: "Tablet", ip: "192.0.2.1", online: true, link_type: "lan", device_id: "d1",
  wan_access: true, blocked_until: null, release_pending: false, labels: [], actions: {},
  filter_profile: "Standard", filter_profile_id: "f1", profile_time_allowed: true, profile_time: null,
};
const run_ = { profile: "TEST", profile_id: "f2", previous: "Standard", until: END, pending: false };
const running = { ...free, filter_profile: "TEST", filter_profile_id: "f2", profile_time: run_ };
const pending = { ...running, profile_time: { ...run_, pending: true } };

const data = { can_write: true, nodes: [], profiles: [{ id: "f1", name: "Standard" }, { id: "f2", name: "TEST" }] };
const row = (client, reason = "", d = data) => pt.profileTimeRow(client, d, t, NOW, ZONE, reason);
const button = (html, act) => html.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`))?.[0];

test("a free device offers another profile for a while", () => {
  const html = row(free);
  assert.match(html, /Profil auf Zeit<small>Danach wieder das jetzige Profil</);
  assert.match(html, /Für eine Weile …/);
  assert.doesNotMatch(button(html, "profile-time"), /disabled/);
});

test("no row where it is not offered, a dead button without an address", () => {
  assert.equal(row({ ...free, profile_time_allowed: false }), "");
  assert.equal(row(free, "", { ...data, profiles: [] }), "");
  assert.equal(row(free, "", { ...data, profiles: [{ id: "f1", name: "Standard" }] }), "");
  assert.match(button(row({ ...free, ip: null }, t.noIp), "profile-time"), /disabled/);
  assert.match(button(row({ ...free, device_id: null }), "profile-time"), /disabled/);
});

test("a running time says its end and what can be done with it", () => {
  const html = row(running);
  assert.match(html, /TEST bis 18:30, danach Standard · noch 42 Minuten/);
  for (const act of ["profile-more", "profile-back", "profile-keep"]) assert.doesNotMatch(button(html, act), /disabled/);
  assert.equal(button(html, "profile-time"), undefined);
});

test("without an address the way back and keeping stay usable", () => {
  const html = row(running, t.noIp);
  assert.match(button(html, "profile-more"), /disabled/);
  assert.doesNotMatch(button(html, "profile-back"), /disabled/);
  assert.doesNotMatch(button(html, "profile-keep"), /disabled/);
});

test("without the write right only keeping is left, whatever the reason says", () => {
  const html = row(running, "Some other words", { ...data, can_write: false });
  assert.match(button(html, "profile-more"), /disabled/);
  assert.match(button(html, "profile-back"), /disabled/);
  assert.doesNotMatch(button(html, "profile-keep"), /disabled/);
});

test("a pending way back has no more time to add", () => {
  for (const client of [pending, { ...running, profile_time: { ...run_, until: at("30", "17:00").toISOString() } }]) {
    const html = row(client);
    assert.match(html, /Zurückstellen steht aus/);
    assert.match(html, /Die Zeit ist um\. Standard wird gesetzt, sobald es möglich ist; versucht wird es nach jeder gelungenen Abfrage\./);
    assert.equal(button(html, "profile-more"), undefined);
    assert.ok(button(html, "profile-back") && button(html, "profile-keep"));
  }
});

test("the row stands on the device page below the access profile", () => {
  const html = device.renderDevice(free, {
    t, now: NOW, timeZone: ZONE, data: { ...data, clients: [free] }, hass: { states: {} }, threshold: -75, view: "list", language: "de",
  });
  assert.match(html, /data-profile [\s\S]*data-act="profile-time"[\s\S]*data-sw="priority"/);
});

test("the dialog offers five lengths, the other profiles and the result", () => {
  const html = pt.profileDialogHtml(free, data, t, NOW, ZONE, "1h", "18:48");
  const radios = [...html.matchAll(/role="radio" data-choice="(\w+)" aria-checked="(\w+)"[^>]*>([^<]*)</g)];
  assert.deepEqual(radios.map((m) => m[3]), ["30 Min.", "1 Std.", "2 Std.", "Bis 07:00", "Uhrzeit"]);
  assert.deepEqual(radios.filter((m) => m[2] === "true").map((m) => m[1]), ["1h"]);
  assert.match(html, /Tablet · jetzt Standard/);
  assert.match(html, /<option value="TEST">TEST<\/option>/);
  assert.doesNotMatch(html, /<option[^>]*>Standard</);
  assert.match(html, /<b>Bis heute 18:48<\/b><small>1 Stunde, danach wieder Standard</);
  assert.doesNotMatch(html, /type="time"/);
});

test("a clock time shows the field, and the time left", () => {
  const html = pt.profileDialogHtml(free, data, t, NOW, ZONE, "clock", "20:15");
  assert.match(html, /<input type="time" id="pt-clock" class="until-in" value="20:15">/);
  assert.match(html, /<b>Bis heute 20:15<\/b><small>noch 2 Std\. 27 Min\., danach wieder Standard</);
  assert.match(pt.profileResultHtml(free, t, NOW, ZONE, "tomorrow7"), /<b>Bis morgen 07:00</);
  assert.equal(pt.profileResultHtml(free, t, NOW, ZONE, "clock", ""), "");
});

test("the list says the running time", () => {
  assert.equal(pt.profileMark(free, t, NOW, ZONE), "");
  // the name and the time apart, so the compact table can shorten the name and keep the time
  assert.equal(pt.profileMark(running, t, NOW, ZONE), '<span class="chip info pmark" title="TEST bis 18:30"><span class="pmn">TEST</span><span class="pmr"> bis 18:30</span></span>');
  assert.match(pt.profileMark(pending, t, NOW, ZONE), /<span class="chip warn">Zurückstellen steht aus<\/span>/);
  const state = { data: { clients: [running] }, filter: "all", query: "", sort: "name", group: "flat", pageSize: 25, page: 0, columns: null, timeZone: ZONE, picked: new Set() };
  assert.match(table.renderTable(state, t, NOW, [running]), /TEST bis 18:30/);
  assert.match(network.renderGroups({ ...state, group: "ap", closed: new Set(), data: { clients: [running], nodes: [] } }, t, NOW), /TEST bis 18:30/);
});

const elsewhere = [
  { mac: "0A", name: "Laptop <1>", ...run_ },
  { mac: "0B", name: "TV", ...run_, pending: true },
];

test("devices that are not listed have their line in the hints, with the way to keep the profile", () => {
  const d = { can_write: true, nodes: [], profile_times_elsewhere: elsewhere };
  const html = hints.renderHints(d, t, NOW, ZONE);
  assert.match(html, /Laptop &lt;1&gt;: TEST bis 18:30/);
  assert.match(html, /TV: Zurückstellen auf Standard steht aus/);
  assert.match(html, /data-act="profile-keep" data-mac="0A"[^>]*>So lassen</);
  assert.match(html, /data-act="profile-keep" data-mac="0B"/);
  // keeping writes nothing to the box
  assert.match(hints.renderHints({ ...d, can_write: false }, t, NOW, ZONE), /data-act="profile-keep"/);
  const en = hints.renderHints(d, texts.panelTexts("en"), NOW, ZONE);
  assert.match(en, /TEST until 18:30/);
  assert.match(en, /Going back to Standard is pending/);
});

test("the overview leaves those lines to the hints card", () => {
  const d = { nodes: [], clients: [], profile_times_elsewhere: elsewhere };
  assert.doesNotMatch(JSON.stringify(overview.collectIssues({ data: d }, t, NOW)), /profileElsewhere|Laptop/);
});

test("both languages have the same texts", () => {
  const de = texts.panelTexts("de").profileTime;
  const en = texts.panelTexts("en").profileTime;
  assert.deepEqual(Object.keys(de), Object.keys(en));
  assert.deepEqual(Object.keys(de.choices), Object.keys(en.choices));
});

function fakePanel(client, { fail, answer } = {}) {
  const calls = [];
  const toasts = [];
  const panel = {
    _t: t,
    _state: { data: { ...data, clients: [client], profile_times_elsewhere: elsewhere } },
    _hass: {
      config: { time_zone: ZONE },
      callService: async (domain, service, d) => {
        calls.push([domain, service, d]);
        if (fail) throw new Error(fail);
      },
    },
    _ws: async (command, d) => calls.push([command, d]),
    _selected: () => client,
    _toast: (message) => toasts.push(message),
    _askProfile: async () => answer,
    _now: () => NOW,
    _setProfile: FritzboxNetworkPanel.prototype._setProfile,
  };
  return { panel, calls, toasts };
}
const call = (name, fake, ...args) => FritzboxNetworkPanel.prototype[name].apply(fake.panel, args);
const SERVICE = "set_temporary_access_profile";

test("the chosen profile is set until the chosen time", async () => {
  const fake = fakePanel(free, { answer: { profile: "TEST", choice: "1h", clock: "" } });
  await call("_profileFor", fake);
  assert.deepEqual(fake.calls, [["fritzbox_network", SERVICE, { device_id: "d1", profile: "TEST", until: at("30", "18:48").toISOString() }]]);
  assert.deepEqual(fake.toasts, ["Tablet: TEST bis 18:48"]);
});

test("a cancelled dialog sets nothing; a refusal is said", async () => {
  const none = fakePanel(free, { answer: null });
  await call("_profileFor", none);
  assert.equal(none.calls.length, 0);
  const refused = fakePanel(free, { answer: { profile: "TEST", choice: "30m" }, fail: "no" });
  await call("_profileFor", refused);
  assert.match(refused.toasts[0], /no/);
});

test("30 minutes more is added to the old end", async () => {
  const fake = fakePanel(running);
  await call("_profileMore", fake);
  assert.deepEqual(fake.calls, [["fritzbox_network", SERVICE, { device_id: "d1", profile: "TEST", until: at("30", "19:00").toISOString() }]]);
});

test("back and keep go to the box by the MAC, also for an unlisted device", async () => {
  const fake = fakePanel(running);
  await call("_profileEnd", fake, "profile_back");
  await call("_profileEnd", fake, "profile_keep");
  await call("_profileEnd", fake, "profile_keep", "0B");
  assert.deepEqual(fake.calls, [
    ["device/action", { mac: "01", action: "profile_back" }],
    ["device/action", { mac: "01", action: "profile_keep" }],
    ["device/action", { mac: "0B", action: "profile_keep" }],
  ]);
  assert.deepEqual(fake.toasts, ["Tablet: Zurückstellen auf Standard", "Tablet: Das Profil bleibt", "TV: Das Profil bleibt"]);
});

test("the tick moves the time left on", () => {
  let drawn = 0;
  FritzboxNetworkPanel.prototype._tickBlock.apply({
    _state: { tab: "net", sel: "1" }, _selected: () => running, _inUse: () => false, _renderDetail: () => drawn++,
  });
  assert.equal(drawn, 1);
});

const { PANEL_CSS } = await import(`${base}panel-styles.js`);

test("the profile select of the dialog is as high as the time input", () => {
  assert.match(PANEL_CSS, /\.dialog \.pfield select \{[^}]*height: 44px/);
  assert.match(PANEL_CSS, /\.dialog input\[type="time"\]\.until-in \{[^}]*min-height: 44px/);
});

test("the lengths of the dialog are never cut: room for large type, else a second line", () => {
  assert.match(PANEL_CSS, /\.dialog:has\(\.ptbox\) \{ width: min\(480px, 100%\); \}/);
  assert.match(PANEL_CSS, /\.dialog \.seg\.dur button \{[^}]*white-space: normal/);
});

test("narrow, a long mark under the name wraps instead of being cut", () => {
  assert.match(PANEL_CSS, /\.devtable:not\(\.custom\):not\(\.dense\) \.chips1 \.chip \{ white-space: normal;/);
});

test("the compact table keeps its low marks on a narrow screen", () => {
  assert.doesNotMatch(PANEL_CSS, /\.devtable:not\(\.custom\) \.chips1 \.chip \{/);
});

test("narrow and grouped, long marks go to a second line instead of squeezing the name away", () => {
  assert.match(PANEL_CSS, /@container app \(max-width: 480px\) \{ \.dev \{ flex-wrap: wrap; row-gap: 6px; \} \.dev \.who \{ flex: 1 1 130px; \} \.dev \.end \{ flex-wrap: wrap; justify-content: flex-end; margin-left: auto; max-width: 100%; \} \}/);
});

test("a pending way back says in both languages that it is tried after every successful poll", () => {
  assert.equal(
    fill(texts.panelTexts("en").profileTime.pendingHint, { previous: "Standard" }),
    "The time is up. Standard is set as soon as possible; it is tried after every successful poll."
  );
  assert.equal(
    fill(t.profileTime.pendingHint, { previous: "Standard" }),
    "Die Zeit ist um. Standard wird gesetzt, sobald es möglich ist; versucht wird es nach jeder gelungenen Abfrage."
  );
});

test("back now says what happened", async () => {
  const toast = async (result) => {
    const fake = fakePanel(running);
    fake.panel._ws = async () => ({ result });
    await call("_profileEnd", fake, "profile_back");
    return fake.toasts[0];
  };
  assert.equal(await toast("set"), "Tablet: Zurückstellen auf Standard");
  assert.equal(await toast("pending"), "Tablet: Standard wird gesetzt, sobald es möglich ist");
  assert.equal(await toast("dropped"), "Tablet: Nichts zurückzustellen, die Zeit ist beendet");
  const en = texts.panelTexts("en").profileTime;
  assert.equal(fill(en.toastBackPending, { name: "Tablet", previous: "Standard" }), "Tablet: Standard is set as soon as possible");
  assert.equal(fill(en.toastBackDropped, { name: "Tablet" }), "Tablet: nothing to go back to, the time has ended");
});

test("the map tells of a profile for a while, and of one still to be put back", async () => {
  const map = await import(`${base}panel-map-node.js`);
  const label = (client) => map.nodeLabel(client, t, NOW, -75, ZONE);
  const tip = (client) => map.tipText(client, null, t, NOW, -75, ZONE);
  const tile = (client) => map.deviceButton(client, { threshold: -75, timeZone: ZONE }, t, NOW).match(/class="stx">([^<]*)/)[1];
  assert.match(label(running), /, Profil: TEST bis 18:30$/);
  assert.ok(tip(running).includes("Profil: TEST bis 18:30"));
  assert.doesNotMatch(tile(running), /TEST/);
  assert.match(label(pending), /, Profil: Zurückstellen steht aus$/);
  assert.ok(tip(pending).includes("Profil: Zurückstellen steht aus"));
  assert.equal(tile(pending), "Zurückstellen steht aus");
  assert.equal(tile({ ...pending, wan_access: false }), "Internet gesperrt, Zurückstellen steht aus");
  assert.match(tile({ ...pending, online: false, last_online: null }), /^Zurückstellen steht aus, /);
  assert.doesNotMatch(label(free), /Profil/);
});

test("a device with no current profile is named without an empty one", () => {
  const client = { ...free, filter_profile: null, filter_profile_id: "x" };
  const html = pt.profileDialogHtml(client, data, t, NOW, ZONE, "1h", "18:48");
  assert.match(html, /class="hint ptwho">Tablet</);
  assert.match(html, /<small>1 Stunde, danach wieder das jetzige Profil</);
  assert.match(pt.profileResultHtml(client, texts.panelTexts("en"), NOW, ZONE, "1h", ""), /then the current profile again</);
});

test("only the chosen length is a tab stop", () => {
  const html = pt.profileDialogHtml(free, data, t, NOW, ZONE, "2h", "18:48");
  const stops = [...html.matchAll(/data-choice="(\w+)" aria-checked="\w+" tabindex="(-?\d)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(stops, [["30m", "-1"], ["1h", "-1"], ["2h", "0"], ["tomorrow7", "-1"], ["clock", "-1"]]);
});

/** Just enough of the open dialog for its wiring. */
function fakeDialog(choice) {
  const slots = { clock: { innerHTML: "" }, result: { innerHTML: "" } };
  const radios = ["30m", "1h", "2h", "tomorrow7", "clock"].map((c) => {
    const radio = {
      dataset: { choice: c }, tabIndex: c === choice ? 0 : -1, checked: String(c === choice), focused: 0,
      setAttribute(name, value) { if (name === "aria-checked") this.checked = value; else if (name === "tabindex") this.tabIndex = Number(value); },
      focus() { this.focused++; },
      closest: () => radio,
    };
    return radio;
  });
  const box = {
    querySelector: (selector) => slots[selector.match(/data-slot="(\w+)"/)[1]],
    querySelectorAll: () => radios,
  };
  const dialog = { querySelector: () => box };
  const key = (from, name) => {
    let prevented = false;
    box.onkeydown({ key: name, target: radios[from], preventDefault: () => (prevented = true) });
    return prevented;
  };
  return { dialog, box, slots, radios, key };
}
const chosen = (fake) => fake.radios.filter((r) => r.checked === "true").map((r) => r.dataset.choice);

test("the arrow keys walk the lengths, around the ends", () => {
  const fake = fakeDialog("1h");
  const pick = { choice: "1h", clock: "18:48" };
  const stop = pt.wireProfileDialog(fake.dialog, free, t, ZONE, pick, () => NOW);
  assert.equal(fake.key(1, "ArrowRight"), true);
  assert.deepEqual(chosen(fake), ["2h"]);
  assert.equal(pick.choice, "2h");
  assert.deepEqual(fake.radios.map((r) => r.tabIndex), [-1, -1, 0, -1, -1]);
  assert.equal(fake.radios[2].focused, 1);
  assert.match(fake.slots.result.innerHTML, /Bis heute 19:48/);
  fake.key(2, "ArrowLeft");
  fake.key(1, "ArrowUp");
  fake.key(0, "ArrowUp");
  assert.deepEqual(chosen(fake), ["clock"]);
  assert.match(fake.slots.clock.innerHTML, /type="time"/);
  fake.key(4, "ArrowDown");
  assert.deepEqual(chosen(fake), ["30m"]);
  fake.key(0, "End");
  assert.deepEqual(chosen(fake), ["clock"]);
  fake.key(4, "Home");
  assert.deepEqual(chosen(fake), ["30m"]);
  assert.equal(fake.key(0, "a"), false);
  fake.box.onclick({ target: fake.radios[1] });
  assert.equal(pick.choice, "1h");
  stop();
});

test("the result moves on while the dialog is open, and no longer after it", (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  let now = NOW;
  const fake = fakeDialog("1h");
  const stop = pt.wireProfileDialog(fake.dialog, free, t, ZONE, { choice: "1h", clock: "" }, () => now);
  now += 60000;
  context.mock.timers.tick(15000);
  assert.match(fake.slots.result.innerHTML, /Bis heute 18:49/);
  stop();
  now += 60000;
  context.mock.timers.tick(60000);
  assert.match(fake.slots.result.innerHTML, /Bis heute 18:49/);
});

test("narrow and compact, a mark longer than the room wraps instead of being cut", () => {
  assert.match(PANEL_CSS, /@container app \(max-width: 520px\) \{ \.devtable\.dense \.who \{[^}]*\} \.devtable\.dense \.who \.chips1:not\(:empty\) \{[^}]*min-width: 0;[^}]*\} \.devtable\.dense \.who \.chips1 \.chip \{ white-space: normal; overflow-wrap: anywhere; \} \}/);
});

test("in the compact table a long profile name is cut, never the time", () => {
  assert.match(PANEL_CSS, /@container app \(min-width: 521px\) \{[^\n]*\.devtable\.dense \.chip\.pmark \{ display: inline-flex;[^}]*\}[^\n]*\.devtable\.dense \.pmn \{[^}]*max-width: [\d.]+em;[^}]*text-overflow: ellipsis;[^}]*\}[^\n]*\.devtable\.dense \.pmr \{ white-space: pre; \}/);
});

test("the compact table shortens a long connection and keeps its full text", () => {
  const state = { data: { clients: [running] }, filter: "all", query: "", sort: "name", group: "flat", pageSize: 25, page: 0, columns: null, timeZone: ZONE, picked: new Set() };
  assert.match(table.renderTable(state, t, NOW, [running]), /<td class="wide"><span class="conn" title="([^"]+)">\1<\/span><\/td>/);
  assert.match(PANEL_CSS, /\.devtable\.dense:not\(\.custom\) \.conn \{[^}]*max-width: [\d.]+em;[^}]*text-overflow: ellipsis;[^}]*\}/);
});
