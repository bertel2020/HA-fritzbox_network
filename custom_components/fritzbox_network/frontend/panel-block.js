/* Blocking the internet for a while: the choices, the end in words, the menu and the marks. */

import { escapeHtml, isBlocked, noteOpen } from "./shared.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";

export const CHOICES = ["30m", "1h", "2h", "tomorrow7", "clock"];

const MINUTE = 60000;
const LENGTHS = { "30m": 30 * MINUTE, "1h": 60 * MINUTE, "2h": 120 * MINUTE };

/** Date and time on the clock of a time zone; without one that of the browser. */
function wall(time, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(time);
  return Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
}

/** The moment a clock of the time zone shows this; days past the end of the month count on. */
function fromWall(year, month, day, hour, minute, timeZone) {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (time) => {
    const w = wall(time, timeZone);
    return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - time;
  };
  // twice: the offset at the first guess may be the one of the other side of a clock change
  return asUtc - offset(asUtc - offset(asUtc));
}

/** When a block chosen now ends. clock is "HH:MM", the next such time, on the clock of Home Assistant. */
export function blockEnd(choice, now, clock, timeZone) {
  if (choice in LENGTHS) return new Date(now + LENGTHS[choice]);
  const today = wall(now, timeZone);
  const [hour, minute] = choice === "tomorrow7" ? [7, 0] : clock.split(":").map(Number);
  const on = (days) => fromWall(today.year, today.month, today.day + days, hour, minute, timeZone);
  return new Date(choice === "tomorrow7" || on(0) <= now ? on(1) : on(0));
}

/** "18:30", "morgen 07:00", or with the date where it is further off. */
export function untilLabel(until, now, t, timeZone) {
  const end = wall(new Date(until), timeZone);
  const today = wall(now, timeZone);
  const pad = (n) => String(n).padStart(2, "0");
  const time = `${pad(end.hour)}:${pad(end.minute)}`;
  const days = (Date.UTC(end.year, end.month - 1, end.day) - Date.UTC(today.year, today.month - 1, today.day)) / 86400000;
  if (days <= 0) return time;
  if (days === 1) return fill(t.timed.tomorrowAt, { time });
  return fill(t.timed.dateAt, { day: pad(end.day), month: pad(end.month), time });
}

/** "noch 42 Minuten": how long until the end, rounded up to the minute. */
export function remainingText(until, now, t) {
  const minutes = Math.max(1, Math.ceil((new Date(until) - now) / MINUTE));
  const r = t.timed;
  if (minutes === 1) return r.leftMinute;
  if (minutes < 60) return fill(r.leftMinutes, { m: minutes });
  if (minutes < 1440) return fill(r.leftHours, { h: Math.floor(minutes / 60), m: minutes % 60 });
  return fill(r.leftDays, { d: Math.floor(minutes / 1440), h: Math.floor((minutes % 1440) / 60) });
}

/** Whether the end has come and the device is still blocked: the box could not be reached to lift it. */
export function isPending(client, now) {
  return Boolean(client.release_pending || (client.blocked_until && Date.parse(client.blocked_until) <= now));
}

/** The mark of a blocked device; long where nothing around it says what "until" means. */
export function blockMark(client, t, now, timeZone, { long = false } = {}) {
  if (isPending(client, now)) return `<span class="chip warn">${escapeHtml(t.timed.pending)}</span>`;
  if (client.blocked_until) {
    const text = fill(long ? t.timed.blockedUntil : t.timed.until, { when: untilLabel(client.blocked_until, now, t, timeZone) });
    return `<span class="chip bad">${escapeHtml(text)}</span>`;
  }
  return isBlocked(client) ? `<span class="chip bad">${escapeHtml(t.blockedChip)}</span>` : "";
}

/** The button "Block for …" with its durations; scope is "device" or "group". */
export function renderBlockMenu(t, scope) {
  const key = `block-${scope}`;
  const items = CHOICES.map(
    (choice) =>
      `<button type="button" class="mitem" data-act="block-for" data-choice="${choice}" data-scope="${scope}" data-k="${key}-${choice}"><span class="t">${escapeHtml(t.timed.choices[choice])}</span></button>`
  ).join("");
  return `<details class="moremenu blockmenu" data-note="${key}"${noteOpen(key) ? " open" : ""}><summary class="btn sm" data-k="${key}">${ic("clock")}${escapeHtml(t.timed.buttons[scope])}</summary>
    <div class="fmenu mlist">${items}</div></details>`;
}

/**
 * The row of the device page below the switch: the menu while the device is free, the end and what
 * can be done with it while a timed block runs, nothing for a block without an end. reason is why
 * the switch cannot be used, or "".
 */
export function blockRow(client, t, now, reason) {
  const r = t.timed;
  const row = (title, hint, control) =>
    `<div class="action blockrow"><div>${escapeHtml(title)}<small>${escapeHtml(hint)}</small></div><div class="ctl">${control}</div></div>`;
  const button = (act, label, off) =>
    `<button type="button" class="btn sm" data-act="${act}" data-k="${act}"${off ? " disabled" : ""}>${escapeHtml(label)}</button>`;
  // the action goes by the device of Home Assistant
  const noDevice = !client.device_id;
  if (client.blocked_until || client.release_pending) {
    const pending = isPending(client, now);
    const more = pending ? "" : button("block-more", r.more, reason || noDevice);
    const buttons = `${more}${button("block-lift", r.lift, reason)}${button("block-forever", r.forever, reason)}`;
    return pending
      ? row(r.pending, r.pendingHint, buttons)
      : row(r.timed, fill(r.thenFree, { left: remainingText(client.blocked_until, now, t) }), buttons);
  }
  if (isBlocked(client)) return "";
  const dead = reason || (noDevice ? r.noDevice : "");
  const control = dead
    ? `<button type="button" class="btn sm" data-k="block-device" disabled>${ic("clock")}${escapeHtml(r.buttons.device)}</button>`
    : renderBlockMenu(t, "device");
  return row(r.timed, noDevice && !reason ? r.noDevice : r.hint, control);
}
