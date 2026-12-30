/* The card "radio channel and environment" of the Wi-Fi page: per band the channel of the box, the foreign networks around it and how busy the channel is. Where the box allows it, the channel is chosen here and a new search started; this draws the controls, the panel writes. */

import { errorCard, escapeHtml, plotAttrs } from "./shared.js";
import { ic } from "./icons.js";
import { fill, fillCount } from "./texts.js";

/** Networks of a band shown before "show all". */
const SHOWN = 4;
/** The box does not tell the width of a foreign network: it is drawn and counted with the least there is. */
const LEAST_WIDTH = 20;
/** From this many networks over the own block on, the chip warns. */
const CROWDED = 3;
/** The load comes in steps of half a minute, ten minutes at most. */
const LOAD_STEPS = 20;
/** Up to this inner width the card is laid out for a phone; the container query in panel-styles.js has the same. */
const NARROW = 600;

const BASE = { "2_4ghz": 2407, "5ghz": 5000, "6ghz": 5950 };

/** The middle of a channel in MHz. */
const freq = (key, channel) => (BASE[key] ?? BASE["5ghz"]) + 5 * channel;
const round = (n) => Math.round(n * 10) / 10;

/** The block the box sends on: { mid, width } in MHz, or null where it tells none (the band is off). */
function ownBlock(band) {
  if (!band.own?.length || !band.width) return null;
  return { mid: (freq(band.key, Math.min(...band.own)) + freq(band.key, Math.max(...band.own))) / 2, width: band.width };
}

/** How many foreign networks reach into the block of the box, each taken as 20 MHz wide: "at least" that many. */
export function overlapping(band) {
  const own = ownBlock(band);
  if (!own) return 0;
  return (band.networks ?? []).filter((n) => Math.abs(freq(band.key, n.channel) - own.mid) < (LEAST_WIDTH + own.width) / 2).length;
}

/** The first channels of the 5 GHz blocks of a width. */
const BLOCKS = { 160: [36, 100], 80: [36, 52, 100, 116, 132], 40: [36, 44, 52, 60, 100, 108, 116, 124, 132] };

/** The channels the box would send on from a channel with the width of the band: the widest block the box
 * offers up to its end, else the channel alone. An unknown width counts as the widest: better one warning too many. */
function blockOf(band, channel) {
  if (band.key !== "5ghz") return [channel];
  for (const width of [160, 80, 40]) {
    if (width > (band.width ?? 160)) continue;
    const size = width / 5;
    const start = BLOCKS[width].find((s) => channel >= s && channel < s + size && band.channels?.includes(s + size - 4));
    if (start !== undefined) return Array.from({ length: size / 4 }, (_, i) => start + 4 * i);
  }
  return [channel];
}

/** What a channel has to be checked for before the box sends there: null, "radar" or "weather" (radar, but longer). */
export function radarCheck(band, channel) {
  // 0 is the choice of the box
  if (!channel) return null;
  const block = blockOf(band, channel);
  if (block.some((c) => band.weather?.includes(c))) return "weather";
  return block.some((c) => band.radar?.includes(c)) ? "radar" : null;
}

// some access points send a hidden name as NULs, which trim() leaves in place
const networkName = (network, c) => String(network.name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim() || c.hidden;

/** "3, 4 and 11" */
const joined = (list, c) => (list.length > 1 ? `${list.slice(0, -1).join(", ")}${c.and}${list[list.length - 1]}` : String(list[0]));

/** The channels that get a label: all where there is room, else the current one and the first of each block of 80 or 160 MHz. */
function labelled(axis, band, step) {
  if (step >= (axis.some((c) => c > 99) ? 26 : 20)) return axis;
  const starts = band.key === "6ghz" ? axis.filter((c) => c % 32 === 1) : band.key === "5ghz" ? axis.filter((c) => [36, 52, 100, 116, 132, 149].includes(c)) : axis.filter((c) => c % 2 === 1);
  const kept = axis.includes(band.channel) ? [band.channel] : [];
  for (const c of starts) {
    if (kept.every((k) => Math.abs(axis.indexOf(k) - axis.indexOf(c)) * step >= 26)) kept.push(c);
  }
  return kept;
}

/** The runs of neighbouring channels with noise, as [first, last] on the axis. */
function noiseRuns(axis, noise) {
  const runs = [];
  axis.forEach((channel, i) => {
    if (!noise.includes(channel)) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  });
  return runs;
}

/** A chart the pointer, a finger and the keys read like the other charts of the panel: points as [share of the width, text]. */
const readable = (svg, label, points) =>
  `<div class="plot" ${plotAttrs(label)} data-mode="slots" data-fmt="text" data-pts="${escapeHtml(JSON.stringify(points))}">${svg}<i class="cursor" hidden></i><b class="tip" hidden></b></div>`;

/** What is there on a channel: the own block, the foreign networks reaching it, noise. */
function onChannel(band, channel, c) {
  const f = freq(band.key, channel);
  const own = ownBlock(band);
  const lines = [fill(c.channel, { n: channel })];
  if (own && Math.abs(f - own.mid) <= own.width / 2) lines.push(fill(c.own, { w: own.width }));
  for (const net of band.networks ?? []) {
    if (Math.abs(f - freq(band.key, net.channel)) <= LEAST_WIDTH / 2) lines.push(fill(c.netTitle, { name: networkName(net, c), channel: net.channel, n: net.signal }));
  }
  if (lines.length === 1) lines.push(c.free);
  if (band.noise?.includes(channel)) lines.push(c.noiseMark);
  return lines.join("\n");
}

/** Who sends where: the own block, the foreign networks as high as their signal, the noise. Nothing where the box tells no channel at all. */
function channelChart(band, ctx, W) {
  const c = ctx.t.wlan.channel;
  const networks = band.networks ?? [];
  const known = [...(band.channels ?? []), ...(band.own ?? []), ...networks.map((n) => n.channel)];
  if (!known.length) return "";
  // a radio that is off or still looking for its channel may say 0
  if (band.channel > 0) known.push(band.channel);
  const axis = [...new Set(known)].sort((a, b) => a - b);
  const left = 8;
  const top = 30;
  const base = 170;
  const n = axis.length;
  const step = (W - 2 * left) / n;
  const unit = band.key === "2_4ghz" ? 5 : 20;
  const fs = axis.map((channel) => freq(band.key, channel));
  // between two channels of the axis by frequency, beyond its ends as if it went on
  const x = (f) => {
    let i;
    if (f <= fs[0]) i = (f - fs[0]) / unit;
    else if (f >= fs[n - 1]) i = n - 1 + (f - fs[n - 1]) / unit;
    else {
      const j = fs.findIndex((v) => v >= f);
      i = j - 1 + (f - fs[j - 1]) / (fs[j] - fs[j - 1]);
    }
    return round(Math.min(W - 1, Math.max(1, left + step * (i + 0.5))));
  };
  const at = (channel) => x(freq(band.key, channel));
  const shape = (mid, width, height, cls) => {
    const a = x(mid - width / 2);
    const z = x(mid + width / 2);
    const s = Math.min(10, (z - a) * 0.14);
    const y = round(base - (base - top) * height);
    return `<path class="${cls}" d="M${a} ${base}C${round(a + s * 0.6)} ${base} ${round(a + s * 0.4)} ${y} ${round(a + s * 1.4)} ${y}H${round(z - s * 1.4)}C${round(z - s * 0.4)} ${y} ${round(z - s * 0.6)} ${base} ${z} ${base}"/>`;
  };
  const own = ownBlock(band);
  const mine = own ? fill(c.own, { w: own.width }) : "";
  const middle = own ? (x(own.mid - own.width / 2) + x(own.mid + own.width / 2)) / 2 : 0;
  const runs = noiseRuns(axis, band.noise ?? []);
  const label = fill(own ? c.chartLabel : c.chartLabelOff, { band: ctx.t.bandGroups[band.key] ?? band.key, channel: band.channel || "–", w: own?.width, n: networks.length });
  let noted = -Infinity;
  const marks = runs.map(([from, to]) => {
    const start = left + step * from + 2;
    const width = step * (to - from + 1) - 4;
    const mid = Math.min(W - 26, Math.max(26, start + width / 2));
    const text = mid - noted >= 56;
    if (text) noted = mid;
    return `<rect class="ifb" x="${round(start)}" y="${base + 29}" width="${round(width)}" height="3" rx="1.5"/>${text ? `<text class="ift" x="${round(mid)}" y="${base + 46}" text-anchor="middle">${escapeHtml(c.noiseMark)}</text>` : ""}`;
  });
  const zones = runs.flatMap(([from, to]) => axis.slice(from, to + 1).map((_, i) => `<rect class="ifz" x="${round(left + step * (from + i))}" y="${top - 6}" width="${round(step)}" height="${base - top + 6}"/>`));
  const ticks = labelled(axis, band, step).map((channel) => `<text class="${channel === band.channel ? "pillt" : "tick"}" x="${at(channel)}" y="${base + 18.5}" text-anchor="middle">${channel}</text>`);
  const pill = band.channel > 99 ? 32 : 24;
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${runs.length ? 222 : 196}" role="img" aria-label="${escapeHtml(label)}">
    <defs><linearGradient id="chan-own" x1="0" y1="0" x2="0" y2="1"><stop class="og1" offset="0"/><stop class="og2" offset="1"/></linearGradient></defs>
    ${zones.join("")}
    ${own ? shape(own.mid, own.width, 1, "own") : ""}
    ${networks.map((net) => shape(freq(band.key, net.channel), LEAST_WIDTH, Math.max(net.signal, 0.4) / 5, "nb")).join("")}
    ${own ? `<text class="ownt" x="${round(Math.min(W - 70, Math.max(70, middle)))}" y="${top - 8}" text-anchor="middle">${escapeHtml(mine)}</text>` : ""}
    <line class="axis" x1="0" x2="${W}" y1="${base}" y2="${base}"/>
    ${axis.includes(band.channel) ? `<rect class="pill" x="${round(at(band.channel) - pill / 2)}" y="${base + 6}" width="${pill}" height="17" rx="8.5"/>` : ""}
    ${ticks.join("")}${marks.join("")}
  </svg>`;
  return readable(svg, label, axis.map((channel) => [round(at(channel) / W * 1000) / 1000, onChannel(band, channel, c)]));
}

/** The load of the last ten minutes, stacked: what the box sent, on it what it received. The scale follows the highest value. */
function loadChart(load, ctx, W) {
  const c = ctx.t.wlan.channel;
  const steps = load.slice(-LOAD_STEPS);
  const peak = Math.max(...steps.map(([rx, tx]) => rx + tx));
  const top = [1, 2, 5, 10, 20, 50].find((v) => v >= peak) ?? 100;
  const decimal = (v) => String(round(v)).replace(".", c.decimal);
  const w = W / LOAD_STEPS;
  const height = (v) => round((Math.min(v, top) * 56) / top);
  const bars = steps.map(([rx, tx], i) => {
    const x = round((LOAD_STEPS - steps.length + i) * w + 1);
    const sent = height(tx);
    const received = round(Math.min(height(rx), 56 - sent));
    const width = round(w - 2);
    return `<g><rect class="tx" x="${x}" y="${round(72 - sent)}" width="${width}" height="${sent}"/><rect class="rx" x="${x}" y="${round(72 - sent - received)}" width="${width}" height="${received}"/></g>`;
  });
  const points = steps.map(([rx, tx], i) => {
    const age = (steps.length - 1 - i) / 2;
    const when = age ? fill(c.loadAgo, { n: decimal(age) }) : c.loadTo;
    return [Math.round(((LOAD_STEPS - steps.length + i + 0.5) / LOAD_STEPS) * 1000) / 1000, `${when}\n${fill(c.loadTitle, { tx: decimal(tx), rx: decimal(rx) })}`];
  });
  const svg = `<svg class="chart cn-air" viewBox="0 0 ${W} 88" role="img" aria-label="${escapeHtml(fill(c.loadLabel, { n: decimal(peak) }))}">
    <text x="${W}" y="10" text-anchor="end">${top} %</text><line class="grid" x1="0" x2="${W}" y1="16" y2="16"/>
    ${bars.join("")}
    <line class="axis" x1="0" x2="${W}" y1="72" y2="72"/><text x="0" y="85">${escapeHtml(c.loadFrom)}</text><text x="${W}" y="85" text-anchor="end">${escapeHtml(c.loadTo)}</text></svg>`;
  return readable(svg, fill(c.loadLabel, { n: decimal(peak) }), points);
}

function signalBars(signal, c) {
  const label = escapeHtml(fill(c.signal, { n: signal }));
  return `<span class="cn-bars" role="img" aria-label="${label}" title="${label}">${[5, 8, 10, 13, 16].map((h, i) => `<i class="${i < signal ? "on" : ""}" style="height:${h}px"></i>`).join("")}</span>`;
}

function networkList(band, ctx) {
  const c = ctx.t.wlan.channel;
  const list = [...(band.networks ?? [])].sort((a, b) => b.signal - a.signal);
  if (!list.length) return `<div><h3>${escapeHtml(c.networks)}</h3><div class="cn-quiet">${escapeHtml(c.noNetworks)}</div></div>`;
  const rows = (ctx.all ? list : list.slice(0, SHOWN)).map((net) => {
    const name = escapeHtml(networkName(net, c));
    return `<li>${signalBars(net.signal, c)}<b title="${name}">${name}</b><span class="cn-ch${net.channel === band.channel ? " same" : ""}"><span class="sr">${escapeHtml(fill(c.channel, { n: "" }))}</span>${escapeHtml(net.channel)}</span></li>`;
  });
  const more = list.length > SHOWN
    ? `<button class="cn-more" data-act="chan-all" data-k="chan-all" aria-expanded="${Boolean(ctx.all)}">${escapeHtml(ctx.all ? c.fewer : fill(c.all, { n: list.length }))}</button>`
    : "";
  return `<div><h3>${escapeHtml(c.networks)}<span>${list.length}</span></h3><ul class="cn-list">${rows.join("")}</ul>${more}</div>`;
}

/** Where the channel is changed otherwise: the web interface of the box, as a link where its address is known. */
function boxNote(ctx, why = "") {
  const c = ctx.t.wlan.channel;
  const label = escapeHtml(c.changeLink);
  const link = /^https?:\/\//i.test(ctx.boxUrl ?? "") ? `<a data-k="chan-box" href="${escapeHtml(ctx.boxUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
  return `<div class="cn-quiet">${why ? `<p>${escapeHtml(why)}</p>` : ""}${fill(escapeHtml(c.change), { link })}</div>`;
}

/** Why no channel can be set here, as far as it is known; "" where nothing is to be said. */
function whyNot(env, ctx, off) {
  const c = ctx.t.wlan.channel;
  // the environment has no such thing to say where it is missing: that has its own note
  if (!env.supported) return "";
  if (ctx.canWrite === false) return c.noRightSet;
  if (env.change) return c.why[env.change] ?? c.why.unsupported;
  return off ? c.why.band_off : "";
}

/** A radio switched off after the environment was read: the box then takes no channel and no search. */
const someOff = (env, ctx) => (ctx.networks ?? []).some((n) => n.enabled === false && (env.bands ?? []).some((b) => b.key === n.key));

const canSet = (env, ctx) => env.supported && env.change === null && ctx.canWrite !== false && !someOff(env, ctx);

/** The channel of a band: the box chooses it, or one button each; the bar to apply once another one is picked. */
function channelPicker(band, ctx) {
  const c = ctx.t.wlan.channel;
  const locked = ctx.busy ? " disabled" : "";
  const sel = ctx.pick ?? band.set;
  const name = (n) => (n ? fill(c.channel, { n }) : c.pickAuto);
  const radar = band.radar ?? [];
  const noise = band.noise ?? [];
  const counts = band.counts ?? {};
  const counted = Object.keys(counts).length > 0;
  const buttons = (band.channels ?? []).map((ch) => {
    const n = counts[ch] ?? 0;
    const dfs = radarCheck(band, ch) !== null;
    const bad = noise.includes(ch);
    const now = ch === band.channel;
    const label = [fill(c.channel, { n: ch }), now ? c.current : "", counted ? fillCount(c, "onChannel", n) : "", bad ? c.disturbed : "", dfs ? c.withRadar : ""].filter(Boolean).join(", ");
    const cls = [now ? "now" : "", dfs ? "dfs" : "", bad ? "bad" : ""].filter(Boolean).join(" ");
    return `<button class="${cls}" data-act="chan-pick" data-ch="${escapeHtml(ch)}" data-k="chan-pick-${escapeHtml(ch)}" aria-pressed="${sel === ch}" aria-label="${escapeHtml(label)}"${locked}>${escapeHtml(ch)}${counted ? `<small class="${n >= CROWDED ? "hi" : ""}">${escapeHtml(n)}</small>` : ""}</button>`;
  });
  const key = [counted ? c.countKey : "", radar.length ? c.radarKey : ""].filter(Boolean);
  const bar = sel === band.set
    ? ""
    : `<div class="cn-apply"><span>${escapeHtml(name(band.set))} → <b>${escapeHtml(name(sel))}</b></span><div class="cn-actions"><button class="btn sm" data-act="chan-reset" data-k="chan-reset"${locked}>${escapeHtml(c.discard)}</button><button class="btn p sm" data-act="chan-apply" data-k="chan-apply"${locked}>${escapeHtml(c.apply)}</button></div></div>`;
  return `<div><div class="cn-set"><h3>${escapeHtml(c.pickTitle)}</h3><div class="cn-auto"><span aria-hidden="true">${escapeHtml(c.autoSwitch)}</span><button class="switch" role="switch" aria-checked="${sel === 0}" aria-label="${escapeHtml(c.autoSwitch)}" data-act="chan-auto" data-k="chan-auto"${locked}></button></div></div>
    <div class="cn-picker" role="group" aria-label="${escapeHtml(c.pickTitle)}">${buttons.join("")}</div>
    ${key.length ? `<div class="cn-key">${key.map((text) => `<span>${escapeHtml(text)}</span>`).join("")}</div>` : ""}</div>${bar}`;
}

/** The controls where the channel can be set here, else the way to the box, with the reason before it. */
function setter(band, env, ctx) {
  const why = whyNot(env, ctx, someOff(env, ctx));
  if (!why && canSet(env, ctx) && typeof band.set === "number") return channelPicker(band, ctx);
  return boxNote(ctx, why);
}

/** What stands in place of the environment: the box has none to tell, or refuses it to its user. */
const noEnvironment = (ctx) => escapeHtml(ctx.canWrite === false ? ctx.t.wlan.channel.noRight : ctx.t.wlan.channel.unsupported);

function bandBody(band, env, ctx) {
  const c = ctx.t.wlan.channel;
  if (!env.supported) return `<div class="cn-quiet">${noEnvironment(ctx)}</div>${boxNote(ctx)}`;
  // the card without its lines, less the padding of the page and of the plot
  const inner = ctx.width - 2;
  const narrow = inner <= NARROW;
  const room = Math.max(200, inner - (narrow ? 28 : 36));
  const chart = channelChart(band, ctx, room - 16);
  const load = band.load?.length
    ? `<div class="cn-plot">${loadChart(band.load, ctx, round(narrow ? room - 16 : (room - 22) * 0.4 - 16))}</div>
      <div class="cn-key"><span><i class="tx"></i>${escapeHtml(c.sent)}</span><span><i class="rx"></i>${escapeHtml(c.received)}</span></div>`
    : `<div class="cn-quiet">${escapeHtml(c.noLoad)}</div>`;
  const note = band.last_scan ? fill(c.scan, { when: band.last_scan }) : c.scanNone;
  return `<div><h3>${escapeHtml(c.usage)}<span>${escapeHtml(note)}</span></h3>${chart ? `<div class="cn-plot">${chart}</div>` : `<div class="cn-quiet">${escapeHtml(c.noChannels)}</div>`}</div>
    <div class="cn-split">${networkList(band, ctx)}<div><h3>${escapeHtml(c.load)}${band.channel ? `<span>${escapeHtml(fill(c.channel, { n: band.channel }))}</span>` : ""}</h3>${load}</div></div>
    ${setter(band, env, ctx)}`;
}

function bandRow(told, env, ctx) {
  // switched off after the read, or the box still tells the channel: it sends on none
  const off = (ctx.networks ?? []).some((n) => n.key === told.key && n.enabled === false);
  const band = off ? { ...told, channel: null, auto: null, width: null, own: [] } : told;
  const c = ctx.t.wlan.channel;
  const open = ctx.open === band.key;
  const [number, unit = ""] = (ctx.t.bandGroups[band.key] ?? band.key).split(" ");
  const tags = [
    typeof band.auto === "boolean" ? (band.auto ? c.auto : c.fixed) : "",
    band.width ? fill(c.width, { w: band.width }) : "",
  ].filter(Boolean);
  const noise = band.noise ?? [];
  const state = !env.supported ? c.unknown : noise.length ? fill(c.noise, { list: joined(noise, c) }) : c.noNoise;
  // without a block of its own (the band is off) there is nothing to overlap
  const n = overlapping(band);
  const chip = env.supported && ownBlock(band)
    ? `<span class="cn-over"><span class="chip ${n >= CROWDED ? "warn" : ""}">${escapeHtml(n ? fillCount(c, "overlaps", n) : c.overlapsNone)}</span></span>`
    : "";
  const id = escapeHtml(band.key);
  return `<div class="cn-band"><button aria-expanded="${open}"${open ? ` aria-controls="chan-body"` : ""} data-act="chan-band" data-key="${id}" data-k="chan-${id}">
      <span class="cn-badge"><b>${escapeHtml(number)}</b><span>${escapeHtml(unit)}</span></span>
      <span class="cn-t"><b>${escapeHtml(band.channel ? fill(c.channel, { n: band.channel }) : off ? c.off : c.noChannel)}${tags.map((tag) => `<span class="cn-tag">${escapeHtml(tag)}</span>`).join("")}</b><small${noise.length ? ' class="warn"' : ""}>${escapeHtml(state)}</small></span>
      ${chip}<span class="cn-chev">${ic("right")}</span></button>${open ? `<div class="cn-body" id="chan-body">${bandBody(band, env, ctx)}</div>` : ""}</div>`;
}

/**
 * The card. env is what wlan/environment answered: null while it is read, "failed" where that did
 * not work. ctx: t, open (the key of the open band), all (every network, not the first four), width
 * (of the card in px: the charts are drawn for it), networks and canWrite (of wlan/list: which bands
 * are switched off, and whether the box user has the right the environment needs), boxUrl (the web interface of the box), name (of
 * the box) and error (what the failed call said). pick (the channel chosen in the open band and not
 * applied yet, 0 for automatic, or null) and busy (null, "set" or "scan") belong to the controls.
 */
export function renderChannel(env, ctx) {
  const c = ctx.t.wlan.channel;
  if (env === "failed") return `<div id="chan">${errorCard(ctx.t, c.failed, { retry: "chan-retry", detail: ctx.error })}</div>`;
  const waiting = !env || !env.ready;
  const running = !waiting && ctx.busy ? (ctx.busy === "scan" ? c.busyScan : c.busySet) : "";
  const sub = waiting ? (env ? c.searching : c.reading) : running || ctx.name;
  const scan = !waiting && canSet(env, ctx)
    ? `<button class="btn sm" data-act="chan-scan" data-k="chan-scan"${ctx.busy ? " disabled" : ""}>${ctx.busy === "scan" ? `<i class="spin"></i>` : ""}${escapeHtml(ctx.busy === "scan" ? c.scanRunning : c.scanStart)}</button>`
    : "";
  const head = `<div class="cn-head"><span class="ico">${ic("ap")}</span><div><h2 tabindex="-1" data-k="chan-head">${escapeHtml(c.title)}</h2>${sub ? `<small${waiting || running ? ' role="status"' : ""}>${escapeHtml(sub)}</small>` : ""}</div>${scan}</div>`;
  const bands = waiting ? [] : env.bands ?? [];
  const body = waiting
    ? `<div class="cn-wait skel"><i></i><i></i><i></i></div>`
    : bands.map((band) => bandRow(band, env, ctx)).join("") || `<div class="cn-body"><div class="cn-quiet">${noEnvironment(ctx)}</div></div>`;
  return `<section class="card chan" id="chan"${waiting ? ' aria-busy="true"' : ""}>${head}${body}</section>`;
}
