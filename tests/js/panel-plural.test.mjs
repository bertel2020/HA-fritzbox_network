/* One of something is written in the singular: every counted text has a "…One" form, and the callers use it. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const base = "../../custom_components/fritzbox_network/frontend/";
const { panelTexts, fillCount } = await import(`${base}texts.js`);

const de = panelTexts("de");
const en = panelTexts("en");

/** [path of the text, German for one, English for one, file that uses it, how that file names the group] */
const SINGULAR = [
  ["timed.bulkTitle", "1 Gerät bis {when} sperren?", "Block 1 device until {when}?", "fritzbox-network-panel.js", "t.timed"],
  ["timed.toastMany", "1 Gerät bis {when} gesperrt", "1 device blocked until {when}", "fritzbox-network-panel.js", "t.timed"],
  ["ents.summaryOff", "1 Entität, noch aus", "1 entity, still off", "panel-entities.js", "e"],
  ["ents.summaryAll", "1 Entität, aktiv", "1 entity, active", "panel-entities.js", "e"],
  ["ents.offBodyUsed", "Die Entität verschwindet aus Home Assistant. Sie wird an 1 Stelle benutzt, die dann nicht mehr funktioniert:", "The entity disappears from Home Assistant. It is used in 1 place, which then stops working:", "fritzbox-network-panel.js", "t.ents"],
  ["bulkBlockTitle", "1 Gerät sperren?", "Block 1 device?", "fritzbox-network-panel.js", "t"],
  ["bulkAllowTitle", "1 Gerät freigeben?", "Allow 1 device?", "fritzbox-network-panel.js", "t"],
  ["toastBulkBlocked", "1 Gerät gesperrt", "1 device blocked", "fritzbox-network-panel.js", "t"],
  ["toastBulkAllowed", "1 Gerät freigegeben", "1 device allowed", "fritzbox-network-panel.js", "t"],
  ["map.island", "{name}, 1 Gerät", "{name}, 1 device", "panel-map-layers.js", "m"],
  ["map.bus", "{name}, 1 Gerät", "{name}, 1 device", "panel-map-layers.js", "m"],
  ["diag.radio.issues", "1 Sache fällt auf:", "1 thing stands out:", "panel-radio.js", "r"],
  ["diag.radio.issuesShort", "Auf den Funkmodulen fällt 1 Sache auf.", "1 thing stands out on the radios.", "panel-radio.js", "r"],
  ["wlan.channel.overlaps", "Mindestens 1 Netz überlappt", "At least 1 network overlaps", "panel-channel.js", "c"],
  ["inet.trafficSinceDays", "seit {date} (1 Tag)", "since {date} (1 day)", "panel-internet.js", "i"],
  ["inet.topMore", "und 1 weiteres Gerät mit {size}", "and 1 more device with {size}", "panel-internet.js", "i"],
  ["inet.capture.packets", "1 Paket", "1 packet", "panel-capture.js", "c"],
  ["migrate.runTitle", "Einstellungen von 1 Entität übernehmen?", "Carry over the settings of 1 entity?", "fritzbox-network-panel.js", "m"],
  ["migrate.toastDone", "Einstellungen von 1 Entität übernommen.", "Settings of 1 entity carried over.", "fritzbox-network-panel.js", "m"],
  ["migrate.toastFailed", "1 davon ließ sich nicht übernehmen.", "1 of them could not be carried over.", "fritzbox-network-panel.js", "m"],
  ["migrate.toastUndoFailed", "1 davon ließ sich nicht zurücksetzen.", "1 of them could not be put back.", "fritzbox-network-panel.js", "m"],
  ["migrate.failedTitle", "1 ließ sich nicht übernehmen", "1 could not be carried over", "panel-migrate.js", "m"],
  ["migrate.failedUndoTitle", "1 ließ sich nicht zurücksetzen", "1 could not be put back", "panel-migrate.js", "m"],
  ["migrate.doneTitle", "Übernommen: 1 Entität", "Carried over: 1 entity", "panel-migrate.js", "m"],
  ["migrate.toastUndone", "Einstellungen von 1 Entität zurückgesetzt.", "Settings of 1 entity put back.", "fritzbox-network-panel.js", "m"],
  ["migrate.entities", "1 Entität", "1 entity", "panel-migrate.js", "m"],
  ["migrate.usedBy", "In 1 Automation benutzt: {names}", "Used in 1 automation: {names}", "panel-migrate.js", "m"],
  ["overview.today.newMore", "1 weiteres neues Gerät", "1 more new device", "panel-overview.js", "o"],
  ["phone.unread", "1 neue Nachricht", "1 new message", "fritzbox-network-panel.js", "t.phone"],
  ["phone.tam.details.seconds", "1 Sekunde", "1 second", "panel-phone.js", "a"],
  ["phone.book.count", "1 Kontakt", "1 contact", "panel-phone.js", "b"],
  ["phone.book.found", "1 Kontakt gefunden", "1 contact found", "panel-phone.js", "b"],
  ["phone.book.calls", "1 Anruf", "1 call", "panel-phone.js", "b"],
  ["phone.block.listCount", "1 Nummer", "1 number", "panel-phone.js", "k"],
  ["phone.timer.hoursN", "1 Stunde", "1 hour", "panel-phone-methods.js", "tm"],
  ["phone.calls.hint", "Die Liste hält 1 Anruf – so viele, wie FRITZ!Box Telefon lädt (Optionen: Zeitraum und Höchstzahl). Ältere stehen im Logbuch.", "The list holds 1 call – as many as FRITZ!Box Telefon loads (options: period and maximum). Older ones are in the logbook.", "panel-phone.js", "t.phone.calls"],
  ["phone.calls.windowHint", "1 Anruf aus der Anrufliste der letzten {days} Tage, höchstens {max} – so viel lädt FRITZ!Box Telefon (Optionen: Zeitraum und Höchstzahl).", "1 call of the call list of the last {days} days, at most {max} – the window FRITZ!Box Telefon loads (options: period and maximum).", "panel-phone.js", "t.phone.calls"],
  ["phone.calls.windowHistory", "1 Anruf aus dem Anrufverlauf von FRITZ!Box Telefon (letzte {days} Tage).", "1 call from the call history of FRITZ!Box Telefon (last {days} days).", "panel-phone.js", "t.phone.calls"],
  ["phone.stats.wsBasis", "Zeitraum: 1 Anruf vom {from} bis {to}", "Period: 1 call from {from} to {to}", "panel-phone.js", "s"],
  ["phone.stats.basis", "Zeitraum: der letzte Anruf, seit {date}", "Period: the last call, since {date}", "panel-phone.js", "s"],
  ["phone.stats.sameAsAll", "Die Liste reicht nur 1 Tag zurück: Woche, Monat und „Alles“ zeigen dasselbe. Mehr Tage brauchen einen längeren Zeitraum in den Optionen von FRITZ!Box Telefon.", "The list reaches back only 1 day: week, month and “All” show the same. More days need a longer period in the options of FRITZ!Box Telefon.", "panel-phone.js", "s"],
  ["phone.stats.undated", "1 Anruf ohne lesbares Datum zählt nicht mit.", "1 call without a readable date does not count.", "panel-phone.js", "s"],
  ["phone.stats.tamBoxSub", "1 Nachricht auf der Box", "1 message on the box", "panel-phone.js", "s"],
  ["phone.stats.barLabel", "{when}: 1 Anruf – {parts}", "{when}: 1 call – {parts}", "panel-phone.js", "s"],
  ["phone.stats.heatLabel", "{day} {slot} Uhr: 1 Anruf", "{day} {slot} h: 1 call", "panel-phone.js", "s"],
  ["phone.stats.callsN", "{n} Anruf", "{n} call", "panel-phone.js", "s"],
  ["cleanup.hideTitle", "1 Gerät entfernen?", "Remove 1 device?", "fritzbox-network-panel.js", "t.cleanup"],
  ["cleanup.toastHidden", "1 Gerät entfernt", "1 device removed", "fritzbox-network-panel.js", "t.cleanup"],
  ["cleanup.toastRefused", "1 konnte nicht entfernt werden (online oder die Box selbst)", "1 could not be removed (online, or the box itself)", "fritzbox-network-panel.js", "t.cleanup"],
];

const at = (texts, path) => path.split(".").reduce((o, k) => o?.[k], texts);
const group = (texts, path) => [at(texts, path.split(".").slice(0, -1).join(".")) ?? texts, path.split(".").at(-1)];

test("fillCount takes the singular for one and the plural else", () => {
  const texts = { n: "{n} Geräte von {who}", nOne: "1 Gerät von {who}", plain: "{n} Stück" };
  assert.equal(fillCount(texts, "n", 1, { who: "A" }), "1 Gerät von A");
  assert.equal(fillCount(texts, "n", 2, { who: "A" }), "2 Geräte von A");
  assert.equal(fillCount(texts, "n", 0, { who: "A" }), "0 Geräte von A");
  assert.equal(fillCount(texts, "plain", 1), "1 Stück");
});

test("every counted text has a singular in both languages", () => {
  const missing = [];
  for (const [path, oneDe, oneEn] of SINGULAR) {
    for (const [texts, want, language] of [[de, oneDe, "de"], [en, oneEn, "en"]]) {
      const [g, key] = group(texts, path);
      const got = g[`${key}One`];
      if (got !== want) missing.push(`${language} ${path}: ${got}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("no caller fills a counted text past its singular", () => {
  const past = [];
  for (const [path, , , file, name] of SINGULAR) {
    if (!file) continue;
    const key = path.split(".").at(-1);
    const source = readFileSync(new URL(base + file, import.meta.url), "utf8");
    const direct = new RegExp(`fill\\([^()]*(?<![\\w.])${name.replaceAll(".", "\\.")}\\.${key}(?![\\w])`);
    if (direct.test(source)) past.push(`${file}: ${name}.${key}`);
  }
  assert.deepEqual(past, []);
});
