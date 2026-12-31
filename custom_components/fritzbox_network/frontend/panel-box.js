/* The box page: the FRITZ!Box itself, how long it runs, how warm it is, its line in short and its restart. */

import { errorCard, escapeHtml, formatBytes, formatDuration, hintNote, loadingCard } from "./shared.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";
import { accessLabel } from "./panel-internet.js";
import { renderHistory } from "./panel-box-history.js";

/** After this long without an answer the restart counts as failed and the panel stops asking. */
export const RESTART_GIVE_UP_MS = 600000;
/** How often the panel asks the box during a restart. */
export const RESTART_POLL_MS = 5000;
/** How often the panel asks whether WPS still runs. */
export const WPS_POLL_MS = 3000;
/** How long the box keeps WPS open. */
export const WPS_MS = 120000;

/** A span of milliseconds as "3:18". */
export function minSec(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Whether an answer of box/info shows that the box restarted after the request: it runs for less
 * time than has passed, its last restart lies after the request, or (where it tells neither) it
 * was away in between. Right after the request the box may still answer with its old uptime.
 */
export function restarted(info, restart, now) {
  const slack = 30000;
  if (typeof info?.uptime_seconds === "number") return info.uptime_seconds * 1000 <= now - restart.requestedAt + slack;
  const last = Date.parse(info?.last_restart ?? "");
  if (!Number.isNaN(last)) return last >= restart.requestedAt - slack;
  return Boolean(restart.unreachableAt);
}

/** The restart after one more question to the box: info is its answer, null where it did not answer. */
export function nextRestart(restart, info, now) {
  if (!restart || restart.phase !== "down") return restart;
  const late = now - restart.requestedAt > RESTART_GIVE_UP_MS;
  if (!info) {
    const away = { ...restart, unreachableAt: restart.unreachableAt ?? now };
    return late ? { ...away, phase: "late" } : away;
  }
  if (restarted(info, restart, now)) return { ...restart, phase: "back", backAt: now };
  return late ? { ...restart, phase: "late" } : restart;
}

const when = (ms, language) => new Date(ms).toLocaleString(language || "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function tile(label, value, small = "", cls = "") {
  return `<div class="tile${cls ? ` ${cls}` : ""}"><span class="label">${escapeHtml(label)}</span>${value}${small ? `<small>${escapeHtml(small)}</small>` : ""}</div>`;
}

function hero(info, ctx) {
  const { t, language, now, restart } = ctx;
  const b = t.boxPage;
  const down = restart && restart.phase !== "back";
  const back = restart?.phase === "back";
  let uptime = typeof info.uptime_seconds === "number" ? info.uptime_seconds : null;
  const lastMs = Date.parse(info.last_restart ?? "");
  if (uptime === null && !Number.isNaN(lastMs)) uptime = Math.max(0, (now - lastMs) / 1000);
  const last = back
    ? fill(b.lastRestartHere, { time: when(restart.requestedAt, language) })
    : Number.isNaN(lastMs)
      ? b.unknown
      : when(lastMs, language);
  const temp =
    typeof info.cpu_temperature === "number"
      ? tile(b.cpuTemp, `<b>${escapeHtml(down ? "–" : `${info.cpu_temperature.toLocaleString(language || "en", { maximumFractionDigits: 1 })} °C`)}</b>`, down ? b.unreachable : "", down ? "" : `gv${info.cpu_temperature >= 95 ? " bad" : info.cpu_temperature >= 85 ? " warn" : ""}`)
      : tile(b.cpuTemp, `<b class="na">${escapeHtml(b.notReported)}</b>`, b.notReportedHint);
  const level = (value, warn, bad) => (value >= bad ? " bad" : value >= warn ? " warn" : "");
  const usage = (label, value) =>
    typeof value === "number"
      ? tile(
          label,
          `<b>${escapeHtml(down ? "–" : `${value.toLocaleString(language || "en")} %`)}</b>${down ? "" : `<span class="gauge" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, value))}%"></i></span>`}`,
          down ? b.unreachable : "",
          down ? "" : `gv${level(value, 80, 95)}`,
        )
      : tile(label, `<b class="na">${escapeHtml(b.notReported)}</b>`, b.notReportedUsage);
  const stat = down
    ? `<span class="chip warn"><i class="dot warn" aria-hidden="true"></i>${escapeHtml(b.restarting)}</span>`
    : `<span class="chip ok"><i class="dot on" aria-hidden="true"></i>${escapeHtml(b.running)}</span>`;
  return `<section class="card sec boxhero facts">
    <div class="ihead"><span class="ico">${ic("router")}</span>
      <span class="who"><b>${escapeHtml(info.model ?? t.box)}</b></span>${stat}</div>
    <div class="tiles tiles3">
      ${tile(b.uptime, `<b>${escapeHtml(down ? "–" : formatDuration(uptime, t.inet.units))}</b>`, b.noRestart)}
      ${tile(b.lastRestart, `<b>${escapeHtml(last)}</b>`, back && restart.backAt ? fill(b.lastRestartTook, { time: minSec(restart.backAt - restart.requestedAt) }) : b.noReason, "neutral")}
      ${tile(b.firmware, `<b>${escapeHtml(info.firmware ?? "–")}</b>`, "", "neutral")}
      ${usage(b.cpuLoad, info.cpu_load)}
      ${temp}
      ${usage(b.ramUsage, info.ram_usage)}
    </div></section>`;
}

function chip(on, yes, no, unknown) {
  if (on === true) return `<span class="chip ok"><i class="dot on" aria-hidden="true"></i>${escapeHtml(yes)}</span>`;
  if (on === false) return `<span class="chip"><i class="dot" aria-hidden="true"></i>${escapeHtml(no)}</span>`;
  return `<span class="chip">${escapeHtml(unknown)}</span>`;
}

/**
 * The line in short: whether the box is in sync, and its counters since the restart. Its quality,
 * the addresses and the reconnect live on Internet › Connection, which this card links to.
 */
function lineCard(info, ctx) {
  const { t, language, restart } = ctx;
  const b = t.boxPage;
  const down = restart && restart.phase !== "back";
  const line = info.line ?? {};
  const access = accessLabel(line.access_type, t);
  const bytes = (n) => escapeHtml(down ? "–" : formatBytes(n, language));
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(b.line)}</span></div>
    <dl class="kv"><dt>${escapeHtml(b.lineTitle)}${access ? `<br><small class="muted mono">${escapeHtml(access)}</small>` : ""}</dt><dd>${chip(down ? false : line.linked ?? null, b.linked, b.notLinked, b.linkUnknown)}</dd></dl>
    <div class="tiles counter">
      ${tile(b.received, `<b>${bytes(info.bytes_received)}</b>`, b.sinceRestart)}
      ${tile(b.sent, `<b>${bytes(info.bytes_sent)}</b>`, b.sinceRestart)}
    </div>
    <p class="hint"><button class="tlink" data-tab="internet" data-k="box-line-more">${escapeHtml(b.lineMore)} ›</button></p>
    ${hintNote(b.lineNote, t)}</section>`;
}

function restartBlock(restart, ctx) {
  const { t, now } = ctx;
  const r = t.boxPage.restart;
  const { phase } = restart;
  const away = restart.unreachableAt ? (phase === "down" ? now : restart.backAt ?? now) - restart.unreachableAt : null;
  const steps = [
    [r.requested, new Date(restart.requestedAt).toLocaleTimeString(ctx.language || "en"), true],
    [r.unreachable, away === null ? "" : fill(r.unreachableFor, { time: minSec(away) }), Boolean(restart.unreachableAt) || phase === "back"],
    [r.answers, phase === "back" && restart.backAt ? new Date(restart.backAt).toLocaleTimeString(ctx.language || "en") : "", phase === "back"],
  ];
  const at = steps.findIndex(([, , done]) => !done);
  const tone = phase === "back" ? "ok" : phase === "late" ? "bad" : "";
  const title = phase === "back" ? fill(r.back, { time: minSec(restart.backAt - restart.requestedAt) }) : phase === "late" ? r.late : r.inProgress;
  const share = Math.min(100, ((now - restart.requestedAt) / 240000) * 100);
  const buttons = [
    phase === "late" ? `<button class="btn sm" data-act="box-check" data-k="box-check">${escapeHtml(r.check)}</button>` : "",
    phase !== "down" ? `<button class="btn sm" data-act="box-restart-clear" data-k="box-restart-clear">${escapeHtml(r.hide)}</button>` : "",
  ].join("");
  return `<div class="progress ${tone}" role="status" aria-live="polite"><b>${escapeHtml(title)}</b>
    ${phase === "back" ? "" : `<div class="bar" aria-hidden="true"><i style="width:${phase === "late" ? 100 : share.toFixed(0)}%"></i></div>`}
    <ol>${steps.map(([name, detail, done], i) => `<li class="${done ? "done" : i === at ? "now" : ""}"><i class="dot" aria-hidden="true"></i><span>${escapeHtml(name)}${detail ? ` <span class="muted">· ${escapeHtml(detail)}</span>` : ""}</span></li>`).join("")}</ol>
    ${phase === "down" ? `<small>${escapeHtml(r.leaveOk)}</small>` : ""}
    ${buttons ? `<div class="btn-row tight">${buttons}</div>` : ""}</div>`;
}

/** The LED display with its brightness; nothing for a box that has no such setting. */
function ledRows(info, locked, ctx) {
  const l = ctx.t.boxPage.led;
  const led = info.led;
  if (!led) return "";
  const off = locked || ctx.ledBusy ? " disabled" : "";
  const steps = [20, 50, 100].map((percent, i) =>
    `<button aria-pressed="${led.step === i + 1}" data-act="box-led-step" data-k="box-led-step-${i + 1}" data-step="${i + 1}"${off}>${percent} %</button>`).join("");
  const row = `<div class="act led"><span class="ico">${ic("bulb")}</span><div><b>${escapeHtml(l.name)}</b><small>${escapeHtml(l.sub)}</small></div>
      <button class="switch" role="switch" aria-checked="${led.on}" aria-label="${escapeHtml(l.name)}" data-act="box-led" data-k="box-led" data-on="${led.on ? "0" : "1"}"${off}></button></div>`;
  if (!led.can_dim) return row;
  return `${row}<div class="act ledstep"><span></span><div><b>${escapeHtml(l.brightness)}</b></div>
      <div class="seg" role="group" aria-label="${escapeHtml(l.brightness)}">${steps}</div></div>`;
}

function wpsRow(info, locked, ctx) {
  if (!info.wps) return "";
  const w = ctx.t.boxPage.wps;
  const off = locked || ctx.wpsBusy ? " disabled" : "";
  const running = info.wps.state === "active";
  // the two minutes of the box; how long it has run is known only for a start from here
  const left = running && ctx.wpsSince ? Math.max(0, ctx.wpsSince + WPS_MS - ctx.now) : null;
  const sub = running ? `${w.press}${left === null ? "" : ` · ${fill(w.left, { time: minSec(left) })}`}` : w.sub;
  const button = running
    ? `<button class="btn" data-act="box-wps-stop" data-k="box-wps"${off}>${escapeHtml(w.stop)}</button>`
    : `<button class="btn" data-act="box-wps-start" data-k="box-wps" aria-haspopup="dialog"${off}>${escapeHtml(w.start)}</button>`;
  return `<div class="act wps${running ? " running" : ""}"><span class="ico">${ic("wifi")}</span><div><b>${escapeHtml(running ? w.running : w.name)}</b><small>${escapeHtml(sub)}</small></div>
      ${button}</div>`;
}

function lockRow(info, locked, ctx) {
  if (typeof info.button_lock !== "boolean") return "";
  const l = ctx.t.boxPage.lock;
  const off = locked || ctx.lockBusy ? " disabled" : "";
  return `<div class="act led"><span class="ico">${ic("lock")}</span><div><b>${escapeHtml(l.name)}</b><small>${escapeHtml(l.sub)}</small></div>
      <button class="switch" role="switch" aria-checked="${info.button_lock}" aria-label="${escapeHtml(l.name)}" data-act="box-lock" data-k="box-lock" data-on="${info.button_lock ? "0" : "1"}"${off}></button></div>`;
}

/** Why the actions are locked: no right to change settings, or the box restarts. */
function lockedBy(info, ctx) {
  const a = ctx.t.boxPage.actions;
  if (!info.can_write) return a.noRights;
  return ctx.restart && ctx.restart.phase === "down" ? a.busy : "";
}

/** The settings of the box that stay; empty where it tells none of them. */
function controlsCard(info, ctx) {
  const locked = Boolean(lockedBy(info, ctx));
  const rows = `${ledRows(info, locked, ctx)}${lockRow(info, locked, ctx)}`;
  if (!rows) return "";
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(ctx.t.boxPage.controlsTitle)}</span></div>
    ${rows}</section>`;
}

function actionsCard(info, ctx) {
  const { t, restart } = ctx;
  const a = t.boxPage.actions;
  const why = lockedBy(info, ctx);
  const off = why ? " disabled" : "";
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(info.wps ? t.boxPage.actionsTitle : a.title)}</span></div>
    <div class="act"><span class="ico">${ic("restart")}</span><div><b>${escapeHtml(a.rebootName)}</b><small>${escapeHtml(a.rebootSub)}</small></div>
      <button class="btn dp" data-act="reboot" data-k="reboot" aria-haspopup="dialog"${off}>${escapeHtml(a.reboot)}</button></div>
    ${restart ? restartBlock(restart, ctx) : ""}
    ${wpsRow(info, Boolean(why), ctx)}
    ${why ? `<p class="hint">${escapeHtml(why)}</p>` : ""}</section>`;
}

/**
 * The page. info is what box/info answered: null while it is read, "failed" where the box did not
 * answer. ctx: t, language, now, the restart under way, history and historyRange.
 */
export function renderBoxPage(info, ctx) {
  const { t } = ctx;
  const b = t.boxPage;
  const head = `<div class="phead"><h1 id="dtitle" tabindex="-1" class="sr">${escapeHtml(b.title)}</h1></div>`;
  if (info === null || info === undefined) return `${head}${loadingCard(t)}`;
  if (info === "failed" || typeof info !== "object") return `${head}${errorCard(t, b.failed, { retry: "box-retry" })}`;
  const late = ctx.restart?.phase === "late"
    ? `<section class="card sec hints" aria-label="${escapeHtml(b.hintsLabel)}"><p class="hintline bad"><span aria-hidden="true">${ic("alert")}</span><span>${escapeHtml(b.restart.late)}</span></p></section>`
    : "";
  const controls = controlsCard(info, ctx);
  // with a second card of the box's own, the connection moves below the two
  const cards = controls
    ? `<div class="two">${actionsCard(info, ctx)}${controls}</div><div class="section">${lineCard(info, ctx)}</div>`
    : `<div class="two">${actionsCard(info, ctx)}${lineCard(info, ctx)}</div>`;
  return `${head}${late}${hero(info, ctx)}${renderHistory(ctx.history, ctx)}${cards}`;
}
