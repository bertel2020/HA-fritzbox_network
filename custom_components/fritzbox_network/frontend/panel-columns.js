/* Which columns the device table shows, and in what order. The device name is not one of them: it is always first. */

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

export const defaultColumns = () => COLUMNS.map(([id, on]) => ({ id, on }));

/**
 * A stored list made usable: unknown and repeated entries dropped, missing columns added at the end, switched off.
 * null when nothing of it can be used or it says the usual, so the table stays as it is without a choice.
 */
export function readColumns(raw) {
  if (!Array.isArray(raw)) return null;
  const left = new Set(COLUMNS.map(([id]) => id));
  const cols = [];
  for (const entry of raw) {
    if (left.delete(entry?.id)) cols.push({ id: entry.id, on: entry.on === true });
  }
  if (!cols.length) return null;
  for (const id of left) cols.push({ id, on: false });
  const usual = cols.every((col, i) => col.id === COLUMNS[i][0] && col.on === COLUMNS[i][1]);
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

/** A new list with the column switched on or off. */
export const toggleColumn = (cols, id, on) => cols.map((col) => (col.id === id ? { ...col, on } : col));
