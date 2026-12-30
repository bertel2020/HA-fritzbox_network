// Its own module: the card needs it, but not the texts of the panel.

/** Fills the {name} placeholders of a text. */
export function fill(text, values = {}) {
  return String(text).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
}
