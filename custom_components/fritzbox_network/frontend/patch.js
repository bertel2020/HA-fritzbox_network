/* Brings drawn DOM up to a new drawing without replacing what stayed the same, so a poll is not seen.
   A row that carries data-key is found again by it and moved where it now belongs. What the panel
   puts on a drawing itself stays: the attributes in KEPT and the content of an element with data-drawn. */

// set by the map while it is used: the way pointed at, the devices coming in, a move, the hint for the zoom
const KEPT = new Set(["data-lit", "data-intro", "data-drag", "data-show"]);

const keyOf = (node) => (node.nodeType === 1 ? node.getAttribute("data-key") : null);

function patchAttributes(live, next) {
  for (const { name } of [...live.attributes]) if (!KEPT.has(name) && !next.hasAttribute(name)) live.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (live.getAttribute(name) !== value) live.setAttribute(name, value);
}

function patchNode(live, next) {
  if (live.isEqualNode(next)) return;
  if (live.nodeType !== 1) {
    live.nodeValue = next.nodeValue;
    return;
  }
  patchAttributes(live, next);
  if (!next.hasAttribute("data-drawn")) patch(live, next);
  // once someone has chosen, the attribute no longer says what a select shows
  if (live.nodeName === "SELECT") {
    const chosen = [...next.childNodes].find((o) => o.nodeType === 1 && o.hasAttribute("selected"));
    if (chosen) live.value = chosen.getAttribute("value");
  }
}

/** Makes the children of live those of next; the nodes of next that are new are moved over. */
export function patch(live, next) {
  const keyed = new Map();
  for (const node of live.childNodes) {
    const key = keyOf(node);
    if (key !== null) keyed.set(key, node);
  }
  const wanted = [...next.childNodes];
  const keys = new Set(wanted.map(keyOf));
  let at = live.childNodes[0] ?? null;
  for (const node of wanted) {
    // a row that is gone goes now: otherwise every row behind it would be moved in front of it
    while (at && keyOf(at) !== null && !keys.has(keyOf(at))) {
      const gone = at;
      at = at.nextSibling;
      gone.remove();
    }
    const key = keyOf(node);
    let match = null;
    if (key !== null) {
      match = keyed.get(key) ?? null;
      keyed.delete(key);
    } else if (at && keyOf(at) === null && at.nodeName === node.nodeName) match = at;
    if (match && match.nodeName !== node.nodeName) match = null;
    if (!match) live.insertBefore(node, at);
    else {
      if (match === at) at = at.nextSibling;
      else live.insertBefore(match, at);
      patchNode(match, node);
    }
  }
  while (at) {
    const gone = at;
    at = at.nextSibling;
    gone.remove();
  }
}
