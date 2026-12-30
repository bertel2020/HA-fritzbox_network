/**
 * Pointing at the network map: the short info, the way to the internet and the arrow keys.
 *
 * Methods of the panel element, kept apart from the rest of the class: they are added to its
 * prototype by `mixin()` and run with `this` as the panel.
 */
import { tipHtml } from "./panel-map-node.js";
import { traceWay } from "./panel-map-layers.js";

/** The device, or the head of the box or a repeater, an element of the map belongs to. */
const targetOf = (el) => el?.closest?.("#mapcanvas [data-dev], #mapcanvas .hh[tabindex]") ?? null;

/** How a target is found again after the map was drawn anew. */
const selectorOf = (el) =>
  el.dataset.dev
    ? `#mapcanvas [data-dev="${CSS.escape(el.dataset.dev)}"]`
    : `#mapcanvas [data-node="${CSS.escape(el.closest("[data-node]").dataset.node)}"] > .hh`;

/** The tile an arrow key leads to: the nearest in that direction, for left and right in the same row; -1 for none. */
export function nextTile(rects, from, key) {
  const sign = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[key];
  if (!sign) return -1;
  const upright = key === "ArrowUp" || key === "ArrowDown";
  const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const at = rects[from];
  const [x, y] = middle(at);
  let best = -1;
  let least = Infinity;
  rects.forEach((r, i) => {
    if (i === from) return;
    const [cx, cy] = middle(r);
    const ahead = (upright ? cy - y : cx - x) * sign;
    const aside = Math.abs(upright ? cx - x : cy - y);
    if (ahead < 8 || (!upright && (r.top >= at.bottom || r.bottom <= at.top))) return;
    const way = ahead + aside * (upright ? 0.5 : 2);
    if (way < least) {
      least = way;
      best = i;
    }
  });
  return best;
}

export class MapMethods {
  _onMap() {
    const state = this._state;
    return state.tab === "net" && state.view === "map" && !state.sel && Boolean(state.data) && !this._error;
  }

  /** The pointer or the focus came to a part of the map or left it. The pointer goes first, unless the keyboard moved last. */
  _onMapHover(event) {
    if (event.type === "pointermove") {
      this._mapAt = [event.clientX, event.clientY];
      return;
    }
    if (!this._onMap()) return;
    if (event.type === "focusin" || event.type === "focusout") {
      // the focus a redraw takes away and gives back is no move of the reader
      if (this._drawing) return;
      const el = event.type === "focusin" ? targetOf(event.target) : null;
      // a tap opens a device; on the box or a repeater it is the only way to the short info
      const shows = el && (el.matches(":focus-visible") || (this._mapTouch && !el.dataset.dev));
      this._mapFocus = shows ? selectorOf(el) : null;
      if (shows) this._mapOver = null;
    } else {
      this._mapTouch = event.pointerType === "touch";
      if (this._mapTouch) return;
      if (event.type === "pointerout") {
        if (event.relatedTarget && this.shadowRoot.contains(event.relatedTarget)) return;
        this._mapOver = null;
      } else {
        // the arrow keys scrolled the map under a resting pointer
        const rests = this._mapAt?.[0] === event.clientX && this._mapAt?.[1] === event.clientY;
        if (rests && this._mapFocus && !this._mapOver) return;
        const el = targetOf(event.target);
        const over = el ? selectorOf(el) : null;
        // from one part of a tile to the next
        if (over === (this._mapOver ?? null)) return;
        this._mapOver = over;
      }
    }
    this._syncMapHover();
  }

  /** Brings the short info and the way to the internet in line with what is pointed at, also after a redraw. */
  _syncMapHover() {
    const root = this.shadowRoot;
    if (!this._onMap()) this._mapOver = this._mapFocus = null;
    let el = null;
    for (const by of ["_mapOver", "_mapFocus"]) {
      if (el || !this[by]) continue;
      const found = root.querySelector(this[by]);
      if (found?.getClientRects().length) el = found;
      else this[by] = null;
    }
    const shown = el ? (this._mapOver ?? this._mapFocus) : null;
    if (shown !== this._mapShown) this._mapMuted = false;
    this._mapShown = shown;
    traceWay(root, el);
    if (el && !this._mapMuted) this._showMapTip(el);
    else this._hideMapTip();
  }

  /** The short info below its element, or above where there is no room. */
  _showMapTip(el) {
    const tip = this.shadowRoot.querySelector("#maptip");
    if (!tip) return;
    const state = this._state;
    const client = el.dataset.dev ? state.data.clients.find((c) => c.id === el.dataset.dev) : null;
    const mac = client ? client.ap_mac : el.closest("[data-node]").dataset.node;
    const node = state.data.nodes?.find((n) => n.mac === mac) ?? null;
    const html = tipHtml(client, node, this._t, Date.now(), state.threshold, this._hass?.config?.time_zone, this._hass?.language);
    if (this._mapTipHtml !== html || !tip.innerHTML) tip.innerHTML = this._mapTipHtml = html;
    tip.hidden = false;
    const at = el.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const [width, height] = [globalThis.innerWidth ?? Infinity, globalThis.innerHeight ?? Infinity];
    tip.style.left = `${Math.max(8, Math.min(at.left, width - size.width - 8))}px`;
    tip.style.top = `${at.bottom + size.height + 14 > height && at.top > size.height + 8 ? at.top - size.height - 8 : at.bottom + 8}px`;
  }

  _hideMapTip() {
    const tip = this.shadowRoot.querySelector("#maptip");
    if (tip) tip.hidden = true;
  }

  /** The info stands in the window: after a scroll it goes to what is under the pointer now, or goes along with the focus. */
  _onMapScroll() {
    if (!this._mapShown) return;
    if (this._mapOver) {
      const el = this._mapAt ? targetOf(this.shadowRoot.elementFromPoint(...this._mapAt)) : null;
      this._mapOver = el ? selectorOf(el) : null;
    }
    this._syncMapHover();
  }

  /** The arrow keys go from device to device, Escape closes the short info. True where the key was used. */
  _onMapKey(event) {
    if (!this._onMap()) return false;
    const root = this.shadowRoot;
    if (event.key === "Escape") {
      if (!this._mapShown || this._mapMuted) return false;
      this._mapMuted = true;
      this._hideMapTip();
      return true;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.target?.classList?.contains("nd")) return false;
    // on the phone a long line hides some of its devices
    const tiles = [...root.querySelectorAll("#mapcanvas .nd")].filter((el) => el.getClientRects().length);
    const to = nextTile(tiles.map((el) => el.getBoundingClientRect()), tiles.indexOf(event.target), event.key);
    if (to < 0) return false;
    event.preventDefault();
    tiles[to].focus();
    return true;
  }
}
