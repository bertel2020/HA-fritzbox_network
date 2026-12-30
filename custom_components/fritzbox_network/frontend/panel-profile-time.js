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
  // keeping writes nothing to the box, so it needs no right
  const ends = `${button("profile-back", p.back, data.can_write === false)}${button("profile-keep", p.keep, false)}`;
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
  if (!time) return "";
  if (time.pending) return `<span class="chip warn">${escapeHtml(time.text)}</span>`;
  // the name apart from the rest of the text: the compact table shortens the name, never the time
  const [before, after] = t.profileTime.chip.split("{profile}");
  const when = untilLabel(client.profile_time.until, now, t, timeZone);
  const rest = (part) => (part ? `<span class="pmr">${escapeHtml(fill(part, { when }))}</span>` : "");
  return `<span class="chip info pmark" title="${escapeHtml(time.text)}">${rest(before)}<span class="pmn">${escapeHtml(client.profile_time.profile)}</span>${rest(after)}</span>`;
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
  const then = fill(client.filter_profile ? p.thenBack : p.thenBackUnknown, { length, profile: client.filter_profile });
  return `<div class="ptresult">${ic("clock")}<div><b>${escapeHtml(title)}</b><small>${escapeHtml(then)}</small></div></div>`;
}

/** The body of the dialog: the profile, how long and what that means. */
export function profileDialogHtml(client, data, t, now, timeZone, choice, clock) {
  const p = t.profileTime;
  const options = otherProfiles(client, data)
    .map((o) => `<option value="${escapeHtml(o.name)}">${escapeHtml(o.name)}</option>`)
    .join("");
  const choices = CHOICES.map(
    (c) => `<button type="button" role="radio" data-choice="${c}" aria-checked="${c === choice}" tabindex="${c === choice ? 0 : -1}">${escapeHtml(p.choices[c])}</button>`
  ).join("");
  const who = client.filter_profile ? fill(p.who, { name: client.name, profile: client.filter_profile }) : client.name;
  return `<div class="ptbox"><p class="hint ptwho">${escapeHtml(who)}</p>
    <label class="pfield"><span class="pl2">${escapeHtml(p.profile)}</span><select id="pt-profile">${options}</select></label>
    <div class="pfield"><span class="pl2">${escapeHtml(p.length)}</span><div class="seg dur" role="radiogroup" aria-label="${escapeHtml(p.length)}">${choices}</div></div>
    <div data-slot="clock">${profileClockHtml(t, choice, clock)}</div>
    <div data-slot="result" aria-live="polite">${profileResultHtml(client, t, now, timeZone, choice, clock)}</div></div>`;
}

/**
 * Wires the open dialog: the choice of the length by click and arrow keys, the time of day, and the
 * end it gives, which moves on while the dialog is open. pick ({ choice, clock }) follows what is
 * chosen; the function returned ends the updates.
 */
export function wireProfileDialog(dialog, client, t, timeZone, pick, now) {
  const box = dialog.querySelector(".ptbox");
  const slot = (name) => box.querySelector(`[data-slot="${name}"]`);
  const radios = () => [...box.querySelectorAll("[data-choice]")];
  let shown = "";
  const result = () => {
    const html = profileResultHtml(client, t, now(), timeZone, pick.choice, pick.clock);
    // unchanged it is not written again: the region would be read out once more
    if (html !== shown) slot("result").innerHTML = shown = html;
  };
  const choose = (picked) => {
    pick.choice = picked.dataset.choice;
    for (const radio of radios()) {
      radio.setAttribute("aria-checked", String(radio === picked));
      radio.setAttribute("tabindex", radio === picked ? "0" : "-1");
    }
    slot("clock").innerHTML = profileClockHtml(t, pick.choice, pick.clock);
    result();
  };
  box.onclick = (event) => {
    const picked = event.target.closest("[data-choice]");
    if (picked) choose(picked);
  };
  box.onkeydown = (event) => {
    const all = radios();
    const at = all.indexOf(event.target);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    const next = all[(to + all.length) % all.length];
    choose(next);
    next.focus();
  };
  box.oninput = (event) => {
    if (event.target.id !== "pt-clock") return;
    pick.clock = event.target.value;
    result();
  };
  const timer = setInterval(result, 15000);
  return () => clearInterval(timer);
}
