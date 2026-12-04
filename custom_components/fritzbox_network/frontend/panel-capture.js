/* The packet capture of the internet page: choose an interface and a time, record, download the pcap. */

import { errorCard, escapeHtml, loadingCard, formatBytes, hintNote, noteHtml, twinTags } from "./shared.js";
import { fill } from "./texts.js";

/** The form of the ring buffer of the box (`source` "") or of a repeater, with its settings as Home Assistant keeps them. */
export function ringDefaults(capture, source = "") {
  const chosen = captureSource(capture, source);
  const c = (chosen.source ? chosen.ring_config : capture?.ring_config) ?? {};
  const l = capture?.limits ?? {};
  return {
    source: chosen.source,
    interface: c.interface ?? (chosen.source ? defaultInterface(chosen.interfaces) : "1-lan"),
    minutes: c.minutes ?? l.ring_minutes ?? 5,
    mb: c.mb ?? l.ring_mb ?? 100,
    mac: c.device ?? "",
    bpf: c.filter ?? "",
  };
}

/** The form of the trigger that saves the ring buffers. */
export function triggerDefaults(capture) {
  const t = capture?.ring_trigger ?? {};
  return { entity: t.entity ?? "", state: t.state ?? "", after: t.after ?? 30 };
}

/** Whether the numbers of the ring buffer form are ones that can be kept. */
export function ringValid(form, limits) {
  const within = (value, min, max) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
  return within(form.minutes, limits?.ring_min_minutes ?? 1, limits?.ring_max_minutes ?? 30) && within(form.mb, 1, limits?.ring_max_mb ?? 500) && !(filterAllowed(form.interface) && checkBpfShape(form.bpf));
}

/** The settings of a ring buffer as a command takes them. `mac` is "" for all devices. */
export function ringCommand(form, mac) {
  return { interface: form.interface, minutes: Number(form.minutes), mb: Number(form.mb), mac: mac ?? "", bpf: filterToSend(form), ...(form.source ? { source: form.source } : {}) };
}

export const CAPTURE_FORMS_KEY = "fritzbox_network_capture_forms";

/**
 * The settings of a capture chosen last in this browser, over the defaults (those of the ring
 * buffers are kept by Home Assistant). `interfaces` are the ones the box offers and `macs` the known devices (null = not known yet);
 * what is no longer there falls back to the default. A device already chosen (a link, the palette) stays.
 * `repeaters` are those that can record; the interface of a capture is one of the source chosen.
 */
export function rememberedForms(storage, forms, interfaces, macs, repeaters = []) {
  let saved = {};
  try {
    saved = JSON.parse(storage?.getItem(CAPTURE_FORMS_KEY) ?? "{}") ?? {};
  } catch {
    saved = {};
  }
  const merge = (form, kept, fields, offered = interfaces) => {
    const out = { ...form };
    if (!kept || typeof kept !== "object") return out;
    for (const field of fields) {
      if (field === "mac") {
        if (!form.mac && typeof kept.mac === "string" && (!macs || macs.includes(kept.mac))) out.mac = kept.mac;
      } else if (field === "interface") {
        if (typeof kept.interface === "string" && offered.some((i) => i.id === kept.interface)) out.interface = kept.interface;
      } else if (field === "bpf") {
        if (typeof kept.bpf === "string") out.bpf = kept.bpf;
      } else if (Number.isFinite(kept[field]) && kept[field] > 0) out[field] = kept[field];
    }
    return out;
  };
  const restore = (form, kept, fields) => {
    const repeater = repeaters.find((r) => r.source === kept?.source);
    const base = repeater ? { ...form, source: repeater.source, interface: defaultInterface(repeater.interfaces) } : form;
    return merge(base, kept, fields, repeater?.interfaces ?? interfaces);
  };
  return { capture: restore(forms.capture, saved.capture, ["interface", "seconds", "mb", "mac", "bpf"]) };
}

/** Keeps the form of a capture in this browser (nothing happens where the storage is blocked). */
export function rememberForms(storage, captureForm) {
  try {
    storage?.setItem(CAPTURE_FORMS_KEY, JSON.stringify({ capture: captureForm }));
  } catch {
    /* private window or blocked storage: the settings are just not kept */
  }
}

/** How soon the capture page reads again: every second while one records, every 3 s with the ring buffer, else every 15 s. */
export function captureRefreshMs(capture) {
  if ([capture?.job, ...(capture?.repeaters ?? []).map((r) => r.job)].some((job) => job?.state === "running")) return 1000;
  if ([capture?.ring, ...(capture?.repeaters ?? []).map((r) => r.ring)].some((ring) => ring?.active)) return 3000;
  return 15000;
}

/** The form values to start with. */
export function captureDefaults(limits) {
  return { source: "", interface: "", seconds: limits?.seconds ?? 60, mb: limits?.mb ?? 50, mac: "", bpf: "" };
}

/** What records a capture: the box (`source` ""), or the repeater the form names while it is there. */
export function captureSource(capture, source) {
  const repeater = (capture?.repeaters ?? []).find((r) => r.source === source);
  if (repeater) return repeater;
  return { source: "", name: "", interfaces: capture?.interfaces ?? [], job: capture?.job ?? null, ring: capture?.ring ?? null };
}

/** The interface to start with: the LAN when the box has one, else the first; of a repeater the first
 * (its access points come first). */
export function defaultInterface(interfaces) {
  if (interfaces[0]?.repeater) return interfaces[0].id;
  return (interfaces.find((i) => i.id === "1-lan") ?? interfaces[0])?.id ?? "";
}

/**
 * The form with one device chosen (from its page, the command palette or a link "#/capture?mac=…").
 * The traffic of one device is only on the interfaces of the home network: an interface of the
 * internet side ("2-…") gives way to the usual one, as far as the interfaces are known.
 */
export function captureForDevice(form, mac, interfaces) {
  const wan = String(form.interface ?? "").startsWith("2-");
  const iface = mac && wan && interfaces?.length ? defaultInterface(interfaces) : form.interface;
  return { ...form, interface: iface, mac: String(mac ?? "").toLowerCase() };
}

export const BPF_MAX = 512;
const BPF_EXAMPLES = ["host 192.168.178.21", "tcp port 443", "udp port 53", "icmp or arp", "host 192.168.178.21 and not port 22"];
const BPF_SHOWN = 40; // characters of a filter in a chip of the list

/** The packet filter as it is sent: one line, single spaces. */
export function cleanBpf(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function checkBpfShape(text) {
  return checkBpf(text, { filter: { errors: { long: "x", char: "x", brackets: "x", end: "x" } } });
}

/** What is wrong with the shape of a packet filter, as a sentence; "" if nothing (the box judges the rest). The same rules as clean_bpf in capture.py. */
export function checkBpf(text, c) {
  const e = c.filter.errors;
  const bpf = cleanBpf(text);
  if (bpf.length > BPF_MAX) return fill(e.long, { max: BPF_MAX, n: bpf.length });
  const bad = bpf.match(/[^A-Za-z0-9 .:/()\[\]!&|<>=+*_-]/);
  if (bad) return fill(e.char, { char: bad[0] });
  let depth = 0;
  for (const char of bpf) {
    depth += (char === "(") - (char === ")");
    if (depth < 0) break;
  }
  if (depth) return e.brackets;
  const end = bpf.match(/(?:^| )(and|or|not)$/);
  return end ? fill(e.end, { word: end[1] }) : "";
}

/** The box applies a filter on the interfaces of the home network only; on the internet connection it records everything. */
export function filterAllowed(interfaceId) {
  return !interfaceId || String(interfaceId).startsWith("1-");
}

/** The filter of a form as it goes with a start: none where the interface takes none. */
export function filterToSend(form) {
  return filterAllowed(form.interface) ? cleanBpf(form.bpf) : "";
}

/** The filter with one more device: "host a or host b"; a device already named stays once. */
export function addHost(text, ip) {
  const bpf = cleanBpf(text);
  const host = `host ${ip}`;
  if (!ip || bpf.split(/ or /).includes(host)) return bpf;
  return bpf ? `${bpf} or ${host}` : host;
}

/** The field of the packet filter with the helper that adds a device, what is wrong with it and examples. */
function filterField(prefix, form, clients, c, t, disabled) {
  const f = c.filter;
  const allowed = filterAllowed(form.interface);
  const off = disabled || !allowed ? " disabled" : "";
  const error = allowed ? checkBpf(form.bpf, c) : "";
  const tags = twinTags(clients, t);
  const hosts = clients.filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d.ip ?? ""));
  const add = hosts.length
    ? `<select id="${prefix}-bpf-add" data-k="${prefix}-bpf-add" aria-label="${escapeHtml(f.add)}"${off}>${option("", f.add, "")}${hosts.map((d) => option(d.ip, `${tags[d.mac] ? `${d.name} (${tags[d.mac]})` : d.name} · ${d.ip}`, "")).join("")}</select>`
    : "";
  const clear = form.bpf && !off ? `<button class="btn sm" data-act="cap-bpf-clear" data-form="${prefix}">${escapeHtml(f.clear)}</button>` : "";
  const note = !allowed ? f.notHere : error || (prefix === "rg" ? f.ringHint : f.hint);
  return `<div class="capbpf"><label class="label" for="${prefix}-bpf">${escapeHtml(prefix === "rg" ? f.ringLabel : f.label)}</label>
    <div class="bpfrow"><input id="${prefix}-bpf" data-k="${prefix}-bpf" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="${escapeHtml(f.placeholder)}" value="${escapeHtml(form.bpf ?? "")}" aria-describedby="${prefix}-bpf-note"${error ? ' aria-invalid="true"' : ""}${off} />${add}${clear}</div>
    <small id="${prefix}-bpf-note"${error ? ' class="bad" role="alert"' : ""}>${escapeHtml(note)}</small>
    ${allowed ? `<small>${escapeHtml(f.examples)} ${BPF_EXAMPLES.map((x) => `<code>${x}</code>`).join(" · ")}</small>` : ""}</div>`;
}

/** What the box and Home Assistant say about a filter, in the words of the panel; other errors stay as they are. */
function errorText(error, c) {
  if (error === "the box refused the packet filter") return c.filter.refused;
  if (error === "no packet matched the filter") return c.filter.noMatch;
  return error ?? "";
}

/** The filter of a running recording. */
function filterLine(bpf, c) {
  return bpf ? `<small class="capfilter">${escapeHtml(c.filter.shown)} <code>${escapeHtml(bpf)}</code></small>` : "";
}

// The usual order of the boxes (the 7590 AX measured): the first access point is 2.4 GHz, the second 5 GHz.
// Used until the detection has measured it.
const USUAL_BANDS = { "1-vap0": "2_4ghz", "1-vap1": "5ghz" };

/** The name of an interface: a plain one made from its id, the box's own name where the id says nothing. */
export function interfaceName(i, t) {
  const c = t.inet.capture;
  const n = c.names;
  const known = i.band ?? null;
  const usual = known ? null : (USUAL_BANDS[i.id] ?? null);
  const band = known || usual ? (t.bandGroups[known ?? usual] ?? known ?? usual) : "";
  let match;
  let name = i.label;
  if (i.repeater && i.id === "1-lan") name = n.repeaterLan;
  else if (i.id === "1-lan") name = n.lan;
  else if (/^1-ath\d+$/.test(i.id)) name = band ? fill(n.apBand, { band }) : i.label;
  else if ((match = /^1-eth(\d+)$/.exec(i.id))) name = fill(n.eth, { n: Number(match[1]) + 1 });
  else if ((match = /^1-vap(\d+)$/.exec(i.id))) name = band ? fill(usual ? n.apUsual : n.apBand, { band }) : fill(n.ap, { n: Number(match[1]) + 1 });
  else if ((match = /^1-guest(\d?)$/.exec(i.id)))
    name = match[1] === "4" ? fill(n.guestBand, { band: t.bandGroups["2_4ghz"] }) : match[1] === "5" ? fill(n.guestBand, { band: t.bandGroups["5ghz"] }) : n.guest;
  else if ((match = /^1-wg(\d+)$/.exec(i.id))) name = fill(n.wg, { n: match[1] });
  else if (i.id === "3-0") name = n.routingAll;
  else if (/^3-\d+$/.test(i.id)) name = fill(n.routing, { name: i.label });
  return name;
}

/** The name with the id of the box behind it, for the choice. */
export function interfaceLabel(i, t) {
  return `${interfaceName(i, t)} (${i.id})`;
}

/** The select of the interfaces, in groups; the name is the one the box gives, with its id. */
function interfaceOptions(interfaces, chosen, c, t) {
  const groups = [...new Set(interfaces.map((i) => i.group))];
  return groups
    .map(
      (group) =>
        `<optgroup label="${escapeHtml(c.groups[group] ?? group)}">${interfaces
          .filter((i) => i.group === group)
          .map((i) => option(i.id, interfaceLabel(i, t), chosen))
          .join("")}</optgroup>`
    )
    .join("");
}

/** The options of a device choice: the name, with the link where two devices share a name. */
function deviceOptions(clients, chosen, t) {
  const tags = twinTags(clients, t);
  return clients.map((d) => option(d.mac, tags[d.mac] ? `${d.name} (${tags[d.mac]})` : d.name, chosen)).join("");
}

function option(value, label, chosen) {
  return `<option value="${escapeHtml(value)}"${value === chosen ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function running(job, t, language, source = "", name = "") {
  const c = t.inet.capture;
  const percent = Math.min(100, Math.round(((job.elapsed ?? 0) / job.seconds) * 100));
  return `<div class="caprun">${name ? `<span class="label">${escapeHtml(name)}</span><span></span>` : ""}<span class="meter" role="progressbar" aria-label="${escapeHtml(c.running)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></span>
    <small>${escapeHtml(fill(c.progress, { elapsed: Math.round(job.elapsed ?? 0), seconds: job.seconds, size: formatBytes(job.bytes, language) }))}</small>
    <button class="btn" data-act="cap-stop" data-source="${escapeHtml(source)}">${escapeHtml(c.stop)}</button>${filterLine(job.bpf, c)}</div>`;
}

function result(job, t, language) {
  const c = t.inet.capture;
  if (!job || job.state === "running") return "";
  if (job.state === "failed") return `<p class="hint">${escapeHtml(fill(c.failed, { error: errorText(job.reason, c) }))}</p>`;
  return `<p class="hint">${escapeHtml(fill(c.done, { size: formatBytes(job.bytes, language), reason: c.reasons[job.reason] ?? "" }))}</p>`;
}

/** A summary of one capture: the volume, the protocols, the biggest conversations and the DNS names. */
function summaryBlock(summary, t, language) {
  const c = t.inet.capture.summary;
  const who = (ip, name) => (name ? `${name} (${ip})` : ip);
  const protocols = Object.entries(summary.data.protocols)
    .map(([name, n]) => `${name.toUpperCase()} ${n}`)
    .join(" · ");
  const flows = summary.data.flows
    .map(
      (f) =>
        `<li><span class="pdesc">${escapeHtml(who(f.a, f.a_name))} ↔ ${escapeHtml(who(f.b, f.b_name))}<small> ${escapeHtml(f.protocol.toUpperCase())}${f.port ? ` ${f.port}` : ""}</small></span><span class="pmap">${escapeHtml(formatBytes(f.bytes, language))}</span></li>`
    )
    .join("");
  const dns = summary.data.dns.map((d) => `<li><span class="pdesc">${escapeHtml(d.name)}</span><span class="pmap">${d.count}×</span></li>`).join("");
  return `<div class="capsum"><span class="label">${escapeHtml(fill(c.title, { name: summary.name }))}</span>
    <p class="hint">${escapeHtml(fill(c.totals, { packets: summary.data.packets, size: formatBytes(summary.data.bytes, language), seconds: summary.data.seconds }))} · ${escapeHtml(protocols)}</p>
    <span class="label">${escapeHtml(c.flows)}</span>${flows ? `<ul class="ports">${flows}</ul>` : `<p class="hint">${escapeHtml(c.none)}</p>`}
    <span class="label">${escapeHtml(c.dns)}</span>${dns ? `<ul class="ports">${dns}</ul>` : `<p class="hint">${escapeHtml(c.noDns)}</p>`}
    <p class="hint">${escapeHtml(c.hint)}</p></div>`;
}

/** A span of a capture: "12 s", "2 min 5 s". */
export function captureSpan(seconds, c) {
  if (typeof seconds !== "number" || seconds < 0) return "";
  const whole = Math.round(seconds);
  return whole < 60 ? fill(c.span.s, { s: whole }) : fill(c.span.ms, { m: Math.floor(whole / 60), s: whole % 60 });
}

/** The interfaces of what recorded a kept or failed capture; none for a repeater that is gone. */
function interfacesOf(item, capture) {
  if (!item.source) return capture.interfaces;
  return (capture.repeaters ?? []).find((r) => r.source === item.source)?.interfaces ?? [];
}

/** The interface of a kept capture: by the id of the box where the file tells it, else by the part of its name. */
function fileInterface(file, interfaces) {
  return (file.interface_id && interfaces.find((i) => i.id === file.interface_id)) || interfaces.find((i) => i.slug === file.interface) || null;
}

/** The chips of a capture: where it came from (ring buffer, trigger) and the device it is narrowed to. */
function originChips(item, c, clients) {
  const device = item.device ? clients.find((d) => d.id === item.device) : null;
  const how = item.trigger ? fill(c.ring.savedBy, { entity: item.trigger }) : (c.ring.causes[item.cause] ?? c.ring.saved);
  const ring = item.ring ? `<span class="chip">${escapeHtml(how)}</span>` : "";
  const only = item.device ? `<span class="chip">${escapeHtml(device?.name ?? item.device_name ?? item.device)}</span>` : "";
  const from = item.source ? `<span class="chip info">${escapeHtml(item.source_name ?? item.source)}</span>` : "";
  const bpf = item.bpf ?? "";
  const cut = bpf.length > BPF_SHOWN ? `${bpf.slice(0, BPF_SHOWN)}…` : bpf;
  const filtered = bpf ? `<span class="chip proto" title="${escapeHtml(bpf)}">${escapeHtml(c.filter.shown)} ${escapeHtml(cut)}</span>` : "";
  return from + ring + only + filtered;
}

function when(time, language) {
  return new Date(time).toLocaleString(language || "en", { dateStyle: "medium", timeStyle: "short" });
}

function fileLine(file, t, language, clients, interfaces) {
  const c = t.inet.capture;
  const known = fileInterface(file, interfaces);
  const name = escapeHtml(file.name);
  const facts = [when(file.time, language), formatBytes(file.bytes, language)];
  if (typeof file.packets === "number") facts.push(fill(c.packets, { n: file.packets.toLocaleString(language || "en") }));
  const span = captureSpan(file.seconds, c);
  if (span && file.packets > 1) facts.push(span);
  const ended = file.reason ? c.ended[file.reason] : "";
  if (ended) facts.push(ended);
  const meta = facts.map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  const title = known ? interfaceName(known, t) : (file.interface_id ?? file.interface);
  const id = known?.id ?? file.interface_id;
  const live = file.recording ? `<span class="chip info">${escapeHtml(c.recording)}</span>` : "";
  const warn = file.reason === "error" ? `<span class="chip warn">${escapeHtml(c.ended.error)}</span>` : "";
  const buttons = file.recording
    ? ""
    : `<span class="capbtns"><button class="btn sm" data-act="cap-sum" data-name="${name}">${escapeHtml(c.analyse)}</button><button class="btn sm" data-act="cap-dl" data-name="${name}">${escapeHtml(c.download)}</button>
    <button class="btn sm d" data-act="cap-del" data-name="${name}" aria-label="${escapeHtml(fill(c.deleteLabel, { name: file.name }))}">${escapeHtml(c.delete)}</button></span>`;
  return `<li class="capfile"><div class="capmain"><b>${escapeHtml(title)}</b>${id ? `<code>${escapeHtml(id)}</code>` : ""}${live}${warn}${originChips(file, c, clients)}
      <div class="capmeta">${meta}</div></div>
    ${buttons}</li>`;
}

/** A capture that failed or kept nothing: it stays in the list with the reason until it is dismissed. */
function failureLine(failure, t, language, clients, interfaces) {
  const c = t.inet.capture;
  const known = interfaces.find((i) => i.id === failure.interface);
  const title = known ? interfaceName(known, t) : failure.interface;
  const meta = [when(failure.time, language), errorText(failure.error, c)].map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  return `<li class="capfile"><div class="capmain"><b>${escapeHtml(title)}</b><code>${escapeHtml(failure.interface)}</code><span class="chip bad">${escapeHtml(c.failedChip)}</span>${originChips(failure, c, clients)}
      <div class="capmeta">${meta}</div></div>
    <span class="capbtns"><button class="btn sm" data-act="cap-dismiss" data-id="${escapeHtml(failure.id)}">${escapeHtml(c.dismiss)}</button></span></li>`;
}

/** The kept captures and the failed ones, newest first. */
export function captureItems(capture) {
  const files = (capture.files ?? []).map((f) => ({ kind: "file", time: f.time, item: f }));
  const failures = (capture.failures ?? []).map((f) => ({ kind: "failure", time: f.time, item: f }));
  return [...files, ...failures].sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
}

/** What a running ring buffer holds, with the buttons that save and end it. `name` tells whose it is, where it is not the one chosen. */
function ringRunning(ring, source, name, t, language) {
  const r = t.inet.capture.ring;
  const percent = Math.min(100, Math.round((ring.seconds / (ring.minutes * 60)) * 100));
  const from = source ? ` data-source="${escapeHtml(source)}"` : "";
  const title = name ? `<p><span class="chip info">${escapeHtml(name)}</span></p>` : "";
  return `<div class="ringrun">${title}<span class="meter" role="progressbar" aria-label="${escapeHtml(name ? `${r.title}: ${name}` : r.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></span>
      <small>${escapeHtml(fill(r.held, { seconds: Math.round(ring.seconds), minutes: ring.minutes, size: formatBytes(ring.bytes, language) }))}</small>
      ${filterLine(ring.bpf, t.inet.capture)}
      ${ring.bpf && !ring.bytes && !ring.error ? `<p class="hint">${escapeHtml(t.inet.capture.filter.waiting)}</p>` : ""}
      ${ring.error ? `<p class="hint">${escapeHtml(fill(source ? r.errorRepeater : r.error, { error: ring.error }))}</p>` : ""}
      ${ring.outdated ? `<p class="hint">${escapeHtml(r.outdated)} <button class="btn sm" data-act="cap-ring-restart"${from}>${escapeHtml(r.restart)}</button></p>` : ""}
      <div class="capbtns"><button class="btn p" data-act="cap-ring-save"${from}>${escapeHtml(r.save)}</button><button class="btn" data-act="cap-ring-stop"${from}>${escapeHtml(r.stop)}</button></div></div>`;
}

/** The block of the trigger that saves the ring buffers, one for all of them. */
function renderTrigger(capture, ctx) {
  const { t } = ctx;
  const r = t.inet.capture.ring;
  const form = ctx.triggerForm ?? triggerDefaults(capture);
  const saved = capture.ring_trigger ?? {};
  const running = [capture, ...(capture.repeaters ?? [])].some((x) => x.ring?.active);
  const entities = (ctx.entities ?? []).map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
  const field = (id, label, value, extra = "") => `<label class="field"><span class="label">${escapeHtml(label)}</span><input type="text" id="${id}" data-k="${id}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(value)}"${extra} /></label>`;
  return `<div class="ringset"><span class="label">${escapeHtml(r.triggerTitle)}</span>
      <div class="capform">${field("rg-trig", r.triggerEntity, form.entity, ' list="rg-entities" placeholder="binary_sensor.…"')}${field("rg-trig-state", r.triggerState, form.state, ' placeholder="off"')}${field("rg-trig-after", r.triggerAfter, form.after, ' inputmode="numeric"')}
      ${form.dirty ? `<button class="btn" data-act="cap-ring-trigger">${escapeHtml(r.triggerSave)}</button>` : ""}</div>
      <datalist id="rg-entities">${entities}</datalist>
      <small>${escapeHtml(r.triggerHint)}</small>
      ${saved.entity && !running ? `<p class="hint"><b>${escapeHtml(r.triggerIdle)}</b></p>` : ""}</div>`;
}

/** The card of the ring buffer: what it holds, the way to start, stop and save it, its settings and what saves it by itself. */
function renderRing(capture, ctx) {
  const { t, language, form } = ctx;
  const clients = ctx.clients ?? [];
  const c = t.inet.capture;
  const r = c.ring;
  const repeaters = capture.repeaters ?? [];
  const chosen = captureSource(capture, form.source);
  const ring = chosen.ring ?? { active: false };
  const lim = capture.limits;
  const other = chosen.job?.state === "running" || (!chosen.source && Boolean(ctx.detecting || capture.detecting));
  const status = ring.active
    ? `<span class="chip ok">${escapeHtml(r.on)}</span>`
    : `<span class="chip">${escapeHtml(r.off)}</span>`;
  const sources = repeaters.length
    ? `<label class="field"><span class="label">${escapeHtml(c.source)}</span><select id="rg-src">${option("", c.box, chosen.source)}${repeaters.map((x) => option(x.source, x.name ?? x.source, chosen.source)).join("")}</select></label>`
    : "";
  // a setting made elsewhere may name an interface the list does not have: it stays chosen
  const interfaces = !form.interface || chosen.interfaces.some((i) => i.id === form.interface) ? chosen.interfaces : [...chosen.interfaces, { id: form.interface, label: form.interface, group: "lan" }];
  const valid = ringValid(form, lim);
  const number = (id, label, value) => `<label class="field"><span class="label">${escapeHtml(label)}</span><input type="text" inputmode="numeric" id="${id}" data-k="${id}" value="${escapeHtml(value)}" /></label>`;
  const start = ring.active ? "" : `<button class="btn p" data-act="cap-ring-start"${other || !valid ? " disabled" : ""}>${escapeHtml(r.start)}</button>`;
  const settings = `<div class="ringset"><span class="label">${escapeHtml(r.settings)}</span>
      <div class="capform">
      <label class="field"><span class="label">${escapeHtml(r.interface)}</span><select id="rg-if">${interfaceOptions(interfaces, form.interface, c, t)}</select></label>
      <label class="field"><span class="label">${escapeHtml(r.device)}</span><select id="rg-dev">${option("", c.allDevices, form.mac)}${deviceOptions(clients, form.mac, t)}</select></label>
      ${number("rg-min", r.minutes, form.minutes)}${number("rg-mb", r.size, form.mb)}</div>
      ${filterField("rg", form, clients, c, t, false)}
      <div class="capbtns">${start}${form.dirty ? `<button class="btn" data-act="cap-ring-config"${valid ? "" : " disabled"}>${escapeHtml(r.saveSettings)}</button>` : ""}</div>
      <small>${escapeHtml(r.settingsHint)}</small></div>`;
  const elsewhere = [captureSource(capture, ""), ...repeaters]
    .filter((x) => x.source !== chosen.source && x.ring?.active)
    .map((x) => ringRunning(x.ring, x.source, x.name || c.box, t, language))
    .join("");
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(r.title)}</span>${status}</div>
    <p class="hint">${escapeHtml(r.lead)}</p>
    ${sources ? `<div class="capform">${sources}</div>` : ""}
    ${ring.active ? ringRunning(ring, chosen.source, "", t, language) : ""}
    ${!ring.active && other ? `<p class="hint">${escapeHtml(r.busyHint)}</p>` : ""}
    ${elsewhere}
    ${settings}
    ${renderTrigger(capture, ctx)}
    ${repeaters.length ? `<p class="hint">${escapeHtml(fill(r.several, { mb: lim.ring_max_mb ?? 500 }))}</p>` : ""}
    ${noteHtml(t.diag.note, r.hint)}</section>`;
}

/** The card: the form, or the running capture, and the kept files. `capture` is null while loading. */
export function renderCapture(capture, ctx) {
  const { t, language, canWrite, form } = ctx;
  const clients = ctx.clients ?? [];
  const c = t.inet.capture;
  if (capture === "failed") return errorCard(t, c.unavailable, { retry: "cap-retry" });
  if (!capture) return loadingCard(t);
  const repeaters = capture.repeaters ?? [];
  const chosen = captureSource(capture, form.source);
  const job = chosen.job;
  const ringOn = Boolean(chosen.ring?.active);
  const busy = job?.state === "running";
  const blocked = busy || ringOn;
  const detecting = Boolean(ctx.detecting || capture.detecting);
  const hasAccessPoints = !chosen.source && capture.interfaces.some((i) => /^1-vap\d+$/.test(i.id));
  const sources = repeaters.length
    ? `<label class="field"><span class="label">${escapeHtml(c.source)}</span><select id="cap-src">${option("", c.box, chosen.source)}${repeaters.map((r) => option(r.source, r.name ?? r.source, chosen.source)).join("")}</select></label>`
    : "";
  const lim = capture.limits;
  const off = blocked ? " disabled" : "";
  const controls = `<div class="capstart"><div class="capform">${sources}
      <label class="field"><span class="label">${escapeHtml(c.interface)}</span><select id="cap-if"${off}>${interfaceOptions(chosen.interfaces, form.interface, c, t)}</select></label>
      <label class="field"><span class="label">${escapeHtml(c.device)}</span><select id="cap-dev"${off}>${option("", c.allDevices, form.mac)}${deviceOptions(clients, form.mac, t)}</select></label>
      <label class="field"><span class="label">${escapeHtml(c.seconds)}</span><input type="number" id="cap-sec" min="${lim.min_seconds}" max="${lim.max_seconds}" value="${escapeHtml(form.seconds)}"${off} /></label>
      <label class="field"><span class="label">${escapeHtml(c.size)}</span><input type="number" id="cap-mb" min="1" max="${lim.max_mb}" value="${escapeHtml(form.mb)}"${off} /></label>
      <button class="btn p" data-act="cap-start"${blocked || (detecting && !chosen.source) || (filterAllowed(form.interface) && checkBpf(form.bpf, c)) ? " disabled" : ""}>${escapeHtml(c.start)}</button></div>
      ${filterField("cap", form, clients, c, t, blocked)}
      ${form.mac && filterToSend(form) ? `<p class="hint">${escapeHtml(c.filter.both)}</p>` : ""}</div>
    ${hasAccessPoints ? `<div class="detectrow"><button class="btn sm" data-act="cap-detect"${blocked || detecting ? " disabled" : ""}>${escapeHtml(detecting ? c.detecting : c.detect)}</button><small>${escapeHtml(c.detectHint)}</small></div>` : ""}`;
  const items = captureItems(capture);
  const list = items.length
    ? `<ul class="capfiles">${items
        .map(({ kind, item }) => (kind === "file" ? fileLine(item, t, language, clients, interfacesOf(item, capture)) : failureLine(item, t, language, clients, interfacesOf(item, capture))))
        .join("")}</ul>`
    : `<p class="hint">${escapeHtml(c.none)}</p>`;
  const files = `<div class="capexisting"><span class="label">${escapeHtml(fill(c.existing, { n: capture.files.length }))}</span>${list}</div>`;
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(c.title)}</span></div>
    ${controls}
    ${busy ? running(job, t, language, chosen.source) : result(job, t, language)}
    ${[captureSource(capture, ""), ...repeaters]
      .filter((other) => other.source !== chosen.source && other.job?.state === "running")
      .map((other) => running(other.job, t, language, other.source, other.name || c.box))
      .join("")}
    ${files}
    ${ctx.summary ? summaryBlock(ctx.summary, t, language) : ""}
    ${noteHtml(t.diag.note, c.hint)}${form.mac ? `${hintNote(c.deviceHint, t)}` : ""}</section>
    ${renderRing(capture, { ...ctx, form: ctx.ringForm ?? ringDefaults(capture) })}`;
}
