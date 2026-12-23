/* Which columns the device table shows, and in what order, and the menu to choose them. The device name is not one of them: it is always first. */

import { ic } from "./icons.js";
import { escapeHtml } from "./shared.js";
import { fill } from "./texts.js";

// the usual order; MAC and vendor start switched off
const COLUMNS = [
  ["ip", true],
  ["link", true],
  ["rate", true],
  ["history", true],
  ["traffic", true],
  ["last", true],
  ["mac", false],
  ["vendor", false],
];

// which of the usual columns a table without a choice shows up to this width; the same steps as in the styles
const NARROW = [
  [520, ["rate"]],
  [760, ["rate", "history"]],
  [1000, ["ip", "link", "rate", "history"]],
];

export function defaultColumns(width) {
  const shown = width > 0 ? NARROW.find(([upTo]) => width <= upTo)?.[1] : null;
  return COLUMNS.map(([id, on]) => ({ id, on: on && (!shown || shown.includes(id)) }));
}

/**
 * A stored list made usable: unknown and repeated entries dropped, missing columns added at the end, switched off.
 * null when nothing of it can be used or it says what `shown` shows without a choice, so the table stays
 * as it is. A stored choice is read back with `shown` null: it was one when it was made.
 */
export function readColumns(raw, shown = defaultColumns()) {
  if (!Array.isArray(raw)) return null;
  const left = new Set(COLUMNS.map(([id]) => id));
  const cols = [];
  for (const entry of raw) {
    if (left.delete(entry?.id)) cols.push({ id: entry.id, on: entry.on === true });
  }
  if (!cols.length) return null;
  for (const id of left) cols.push({ id, on: false });
  const usual = shown !== null && cols.every((col, i) => col.id === shown[i].id && col.on === shown[i].on);
  return usual ? null : cols;
}

/** A new list with the column at the given place; a place outside the list means its start or end. */
export function moveColumn(cols, id, to) {
  const next = [...cols];
  const from = next.findIndex((col) => col.id === id);
  if (from < 0) return next;
  const [col] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, col);
  return next;
}

/** The place for moveColumn when the row at `from` is dropped at y: how many of the other rows have their middle above it. */
export const dropIndex = (middles, from, y) => middles.filter((middle, i) => i !== from && middle < y).length;

/** A new list with the column switched on or off. */
export const toggleColumn = (cols, id, on) => cols.map((col) => (col.id === id ? { ...col, on } : col));

/** The menu behind "Columns": a tick, a grip and two arrows per column. It stays open while columns are changed. */
export function renderColumnMenu(state, t) {
  if (!state.colMenu) return "";
  const cols = state.columns ?? defaultColumns(state.tableWidth);
  const arrow = (id, way, icon, name, off) =>
    `<button type="button" class="iconbtn" data-act="col-${way}" data-colid="${id}" data-k="col-${way}-${id}" title="${escapeHtml(fill(t.cols[way], { name }))}" aria-label="${escapeHtml(fill(t.cols[way], { name }))}"${off ? " disabled" : ""}>${ic(icon)}</button>`;
  const items = cols
    .map(({ id, on }, i) => {
      const name = t.columns[id];
      // the grip is for the pointer only; keyboard and screen reader have the arrows
      return `<li data-col="${id}"><span class="grip" data-coldrag="${id}" data-k="col-drag-${id}" title="${escapeHtml(fill(t.cols.drag, { name }))}" aria-hidden="true">${ic("grip")}</span><label><input type="checkbox" data-colon="${id}" data-k="col-on-${id}"${on ? " checked" : ""}><span>${escapeHtml(name)}</span></label>${arrow(id, "up", "up", name, i === 0)}${arrow(id, "down", "chev", name, i === cols.length - 1)}</li>`;
    })
    .join("");
  return `<div class="sheet-scrim" data-act="columns-close"></div>
    <div class="fmenu" id="colmenu" role="dialog" aria-label="${escapeHtml(t.cols.button)}">
      <label class="colname"><input type="checkbox" data-dense data-k="col-dense"${state.dense ? " checked" : ""}><span>${escapeHtml(t.cols.dense)}</span></label>
      <label class="colname colfixed"><input type="checkbox" checked disabled><span>${escapeHtml(t.cols.name)} <small>(${escapeHtml(t.cols.always)})</small></span></label>
      <ul>${items}</ul>
      <button type="button" class="btn" data-act="col-reset" data-k="col-reset">${ic("restart")}${escapeHtml(t.cols.reset)}</button>
    </div>`;
}
