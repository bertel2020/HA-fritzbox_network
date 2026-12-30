/* An access profile for a while: the row of the device page, the dialog and the mark in the list. */

import { escapeHtml } from "./shared.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";
import { blockEnd, CHOICES, remainingText, untilLabel } from "./panel-block.js";

/** Whether the end has come and the previous profile is still to be set. */
function isPendingTime(time, now) {
  return Boolean(time.pending || Date.parse(time.until) <= now);
}

/** The profiles a device can be given for a while: all but the one it has. */
function otherProfiles(client, data) {
  return (data.profiles ?? []).filter((p) => p.id !== client.filter_profile_id);
}

/**
 * The row below the access profile: the way to the dialog, or the running time and what can be
 * done with it. reason is why the box cannot be changed, or "". Going back and keeping the profile
 * need no address of the device.
 */
export function profileTimeRow(client, data, t, now, timeZone, reason) {
  const p = t.profileTime;
  const time = client.profile_time;
  const noDevice = !client.device_id;
  const row = (title, hint, control) =>
    `<div class="action profilerow"><div>${escapeHtml(title)}<small>${escapeHtml(hint)}</small></div><div class="ctl">${control}</div></div>`;
  const button = (act, label, off, icon = "") =>
    `<button type="button" class="btn sm" data-act="${act}" data-k="${act}"${off ? " disabled" : ""}>${icon}${escapeHtml(label)}</button>`;
  // the action goes by the device of Home Assistant
  const dead = Boolean(reason) || noDevice;
  if (!time) {
    if (!client.profile_time_allowed || !otherProfiles(client, data).length) return "";
    return row(p.title, noDevice && !reason ? t.timed.noDevice : p.hint, button("profile-time", p.button, dead, ic("clock")));
  }
  const noRights = reason === t.noRights;
  const ends = `${button("profile-back", p.back, noRights)}${button("profile-keep", p.keep, noRights)}`;
  if (isPendingTime(time, now)) return row(p.pending, fill(p.pendingHint, { previous: time.previous }), ends);
  const hint = fill(p.running, {
    profile: time.profile,
    when: untilLabel(time.until, now, t, timeZone),
    previous: time.previous,
    left: remainingText(time.until, now, t),
  });
  return row(p.title, hint, `${button("profile-more", p.more, dead)}${ends}`);
}

/** What there is to say of a profile for a while, as {text, pending}; null without one. */
export function profileTimeText(client, t, now, timeZone) {
  const time = client.profile_time;
  if (!time) return null;
  if (isPendingTime(time, now)) return { text: t.profileTime.pending, pending: true };
  return { text: fill(t.profileTime.chip, { profile: time.profile, when: untilLabel(time.until, now, t, timeZone) }), pending: false };
}

/** The mark of a device in the list. */
export function profileMark(client, t, now, timeZone) {
  const time = profileTimeText(client, t, now, timeZone);
  return time ? `<span class="chip ${time.pending ? "warn" : "info"}">${escapeHtml(time.text)}</span>` : "";
}

/** The field for the end, only with the choice of a clock time. */
export function profileClockHtml(t, choice, clock) {
  if (choice !== "clock") return "";
  return `<label class="pfield"><span class="pl2">${escapeHtml(t.profileTime.clock)}</span><input type="time" id="pt-clock" class="until-in" value="${escapeHtml(clock)}"></label>`;
}

/** When the chosen length ends and what comes then; nothing while the time of day is empty. */
export function profileResultHtml(client, t, now, timeZone, choice, clock) {
  if (choice === "clock" && !clock) return "";
  const p = t.profileTime;
  const until = blockEnd(choice, now, clock, timeZone);
  const when = untilLabel(until, now, t, timeZone);
  // the label of today is the time alone
  const title = fill(/^\d\d:\d\d$/.test(when) ? p.untilToday : p.untilLater, { when });
  const length = choice === "clock" || choice === "tomorrow7" ? remainingText(until, now, t) : t.timed.choices[choice];
  return `<div class="ptresult">${ic("clock")}<div><b>${escapeHtml(title)}</b><small>${escapeHtml(fill(p.thenBack, { length, profile: client.filter_profile ?? "" }))}</small></div></div>`;
}

/** The body of the dialog: the profile, how long and what that means. */
export function profileDialogHtml(client, data, t, now, timeZone, choice, clock) {
  const p = t.profileTime;
  const options = otherProfiles(client, data)
    .map((o) => `<option value="${escapeHtml(o.name)}">${escapeHtml(o.name)}</option>`)
    .join("");
  const choices = CHOICES.map(
    (c) => `<button type="button" role="radio" data-choice="${c}" aria-checked="${c === choice}">${escapeHtml(p.choices[c])}</button>`
  ).join("");
  return `<div class="ptbox"><p class="hint ptwho">${escapeHtml(fill(p.who, { name: client.name, profile: client.filter_profile ?? "" }))}</p>
    <label class="pfield"><span class="pl2">${escapeHtml(p.profile)}</span><select id="pt-profile">${options}</select></label>
    <div class="pfield"><span class="pl2">${escapeHtml(p.length)}</span><div class="seg dur" role="radiogroup" aria-label="${escapeHtml(p.length)}">${choices}</div></div>
    <div data-slot="clock">${profileClockHtml(t, choice, clock)}</div>
    <div data-slot="result" aria-live="polite">${profileResultHtml(client, t, now, timeZone, choice, clock)}</div></div>`;
}
