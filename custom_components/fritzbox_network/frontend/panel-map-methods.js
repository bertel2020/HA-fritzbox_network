/**
 * Pointing at the network map: the short info, the way to the internet and the arrow keys; and the
 * zoom and the moving of the orbit.
 *
 * Methods of the panel element, kept apart from the rest of the class: they are added to its
 * prototype by `mixin()` and run with `this` as the panel.
 */
import { mapKindFor } from "./panel-map.js";
import { tipHtml } from "./panel-map-node.js";
import { traceWay } from "./panel-map-layers.js";
import { clampView, drawPhoneLines, fitView, isZoomed, nextPlace, placesOf, traceOrbit, viewLook, zoomView } from "./panel-map-orbit.js";
import { SIZES } from "./theme.js";

// a pointer that went further than this moves the map and opens nothing
const DRAG_FROM = 4;
// on a map that shows everything a finger mostly wants to scroll the page: it has to go further, and sideways
const SWIPE_FROM = 12;
// the click that ends a move comes at once, a later one is another
const CLICK_WITHIN = 50;
const ZOOM_STEP = 1.35;
// near enough for the names: where a device is shown from further out
const NEAR = 0.95;
// a scrollbar that comes or goes is no new width
const SCROLLBAR = 20;

/** The device, or the head of the box or a repeater, an element of the map belongs to. */
const targetOf = (el) => el?.closest?.("#mapcanvas [data-dev], #mapcanvas .hh[tabindex], #mapcanvas .hb[tabindex]") ?? null;

/** How a target is found again after the map was drawn anew. */
const selectorOf = (el) =>
  el.dataset.dev
    // the circle of the phone orbit has every device of the list a second time, as a symbol
    ? `#mapcanvas ${el.tagName === "BUTTON" ? "button" : ""}[data-dev="${CSS.escape(el.dataset.dev)}"]`
    : `#mapcanvas [data-node="${CSS.escape(el.closest("[data-node]").dataset.node)}"] > [tabindex]`;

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

  /** Whether the map is on show as an orbit. */
  _onOrbit() {
    return this._onMap() && mapKindFor(this._state) === "orbit";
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
      if (shows && this._onOrbit()) this._revealInOrbit(el);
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
    if (this._onOrbit()) traceOrbit(root, el, this._state);
    else traceWay(root, el);
    if (el && !this._mapMuted) this._showMapTip(el);
    else this._hideMapTip();
  }

  /** The short info below its element, or above where there is no room. */
  _showMapTip(el) {
    const tip = this.shadowRoot.querySelector("#maptip");
    if (!tip) return;
    const state = this._state;
    const client = el.dataset.dev ? state.data.clients.find((c) => c.id === el.dataset.dev) : null;
    // still drawn, but gone with the last reading
    if (el.dataset.dev && !client) return this._hideMapTip();
    const mac = client ? client.ap_mac : el.closest("[data-node]").dataset.node;
    const node = state.data.nodes?.find((n) => n.mac === mac) ?? null;
    if (!client && !node) return this._hideMapTip();
    const html = tipHtml(client, node, this._t, Date.now(), state.threshold, this._hass?.config?.time_zone, this._hass?.language);
    if (this._mapTipHtml !== html || !tip.innerHTML) tip.innerHTML = this._mapTipHtml = html;
    tip.hidden = false;
    const inOrbit = el.closest(".stage");
    // the names are not on show when the orbit is far away
    const at = ((inOrbit?.querySelector("#orbit.far") && el.querySelector(".body")) || el).getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const [width, height] = [globalThis.innerWidth ?? Infinity, globalThis.innerHeight ?? Infinity];
    const left = inOrbit ? (at.left + at.right - size.width) / 2 : at.left;
    // in the orbit away from the middle, so that the way to it stays in sight
    const places = inOrbit && client ? placesOf(state.orbit.layout) : null;
    const hub = places?.get(el.closest("[data-hub]")?.dataset.hub);
    const above = hub ? places.get(client.id)[1] < hub[1] : false;
    const [over, under] = [at.top - size.height - 8, at.bottom + 8];
    const fits = under + size.height + 6 <= height;
    tip.style.left = `${Math.max(8, Math.min(left, width - size.width - 8))}px`;
    tip.style.top = `${over > 0 && (above || !fits) ? over : under}px`;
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
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.target?.dataset?.maphub) return this._onHubKey(event);
    if (this._onOrbit() && event.target?.closest?.(".stage")) return this._onOrbitKey(event);
    if (event.shiftKey || !event.target?.classList?.contains("nd")) return false;
    // on the phone a long line hides some of its devices
    const tiles = [...root.querySelectorAll("#mapcanvas button.nd")].filter((el) => el.getClientRects().length);
    const to = nextTile(tiles.map((el) => el.getBoundingClientRect()), tiles.indexOf(event.target), event.key);
    if (to < 0) return false;
    event.preventDefault();
    tiles[to].focus();
    return true;
  }

  /** The arrow keys, Home and End choose among the tabs of the phone orbit. */
  _onHubKey(event) {
    const tabs = [...this.shadowRoot.querySelectorAll("#mapcanvas [data-maphub]")];
    const at = tabs.indexOf(event.target);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return false;
    event.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length];
    this._state.mapHub = tab.dataset.maphub;
    this._update();
    tab.focus();
    return true;
  }

  /** The keys of the orbit: + - 0 zoom, the arrows go to the next device, Enter and Space open what has the focus. */
  _onOrbitKey(event) {
    const { key, target } = event;
    if (key === "+" || key === "=") this._zoomMap(ZOOM_STEP, undefined, undefined, 220);
    else if (key === "-") this._zoomMap(1 / ZOOM_STEP, undefined, undefined, 220);
    else if (key === "0") this._fitMap();
    else if (key === "Enter" || key === " ") {
      // a part of a drawing is no button that the browser itself presses
      const el = target.closest('#orbit [role="button"]');
      if (!el) return false;
      this._orbitMoved = false;
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    } else {
      const places = placesOf(this._state.orbit.layout);
      const from = places.get(target.closest("[data-dev]")?.dataset.dev ?? target.closest("[data-node]")?.dataset.node ?? target.closest("[data-act]")?.dataset.act);
      if (!from) return false;
      const nodes = new Map([...this.shadowRoot.querySelectorAll("#orbit .nd:not(.dim)")].map((el) => [el.dataset.dev, el]));
      const to = nextPlace(from, [...places].filter(([id]) => nodes.has(id)), key);
      if (to === null) return false;
      nodes.get(to).focus();
    }
    event.preventDefault();
    return true;
  }

  /** Takes over the width and the size of the type for the orbit; true where it has to be arranged anew. */
  _measureOrbit() {
    const { orbit } = this._state;
    const scale = (SIZES[this._look?.size] ?? SIZES.m).scale;
    const width = (this.shadowRoot.querySelector("#body")?.clientWidth ?? 0) - 2; // the border of the card
    const wider = width > 0 && (!orbit.width || Math.abs(width - orbit.width) > SCROLLBAR);
    if (!wider && scale === orbit.scale) return false;
    if (wider) {
      // everything stands elsewhere now
      orbit.width = width;
      orbit.view = null;
    }
    orbit.scale = scale;
    return true;
  }

  /** The width changed: the orbit is arranged anew once it has come to rest. */
  _orbitResized() {
    if (!this._onOrbit()) return;
    clearTimeout(this._orbitTimer);
    this._orbitTimer = setTimeout(() => {
      if (this._onOrbit() && this._measureOrbit()) this._update();
    }, 80);
  }

  /** The view as it was left, or the one that shows everything. */
  _orbitView() {
    const { orbit } = this._state;
    return orbit.view ?? fitView(orbit.layout, orbit.width);
  }

  /** Zooms by a factor around a point of the stage, its middle by default. */
  _zoomMap(factor, cx, cy, ms = 0) {
    const { orbit } = this._state;
    if (!orbit?.layout) return;
    this._moveOrbit(zoomView(this._orbitView(), factor, cx ?? orbit.width / 2, cy ?? orbit.layout.height / 2, orbit.layout, orbit.width), ms);
  }

  /** Shows everything again. */
  _fitMap() {
    if (this._state.orbit?.layout) this._moveOrbit(null, 320);
  }

  /** Goes to a view, null for the one that shows everything; the state has it at once, the drawing glides there. */
  _moveOrbit(view, ms = 0) {
    const { orbit } = this._state;
    const from = this._orbitDrawn ?? this._orbitView();
    orbit.view = view;
    cancelAnimationFrame(this._orbitFrame);
    if (!ms || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches || globalThis.document?.hidden) return this._drawOrbitView(this._orbitView());
    this._hideMapTip();
    // a second step before the first frame starts from what is on show too
    this._orbitDrawn = from;
    let start = null;
    const step = (now) => {
      start ??= now;
      const part = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - part) ** 3;
      const to = this._orbitView();
      if (part === 1) return this._drawOrbitView(to);
      const between = Object.fromEntries(["k", "x", "y"].map((c) => [c, from[c] + (to[c] - from[c]) * eased]));
      this._drawOrbitView(between, true);
      this._orbitFrame = requestAnimationFrame(step);
    };
    this._orbitFrame = requestAnimationFrame(step);
  }

  /** Puts a view into the drawing without drawing the map anew. */
  _drawOrbitView(view, gliding = false) {
    const svg = this.shadowRoot.querySelector("#orbit");
    if (!svg) return;
    this._orbitDrawn = gliding ? view : null;
    const { transform, far, zoomed } = viewLook(view, isZoomed(this._state.orbit));
    svg.querySelector("#world").setAttribute("transform", transform);
    svg.classList.toggle("far", far);
    svg.classList.toggle("zoomed", zoomed);
    if (!gliding) this._onMapScroll();
  }

  /** Brings what the keyboard reached back onto the stage. */
  _revealInOrbit(el) {
    const { orbit } = this._state;
    const place = orbit.view && el.closest(".stage") ? placesOf(orbit.layout).get(el.dataset.dev ?? el.closest("[data-node]")?.dataset.node) : null;
    if (!place) return;
    const { k, x, y } = orbit.view;
    const [sx, sy] = [place[0] * k + x, place[1] * k + y];
    const [mx, my] = [90, 60];
    const [w, h] = [orbit.width, orbit.layout.height];
    if (sx >= mx && sx <= w - mx && sy >= my && sy <= h - my) return;
    this._moveOrbit(clampView({ k, x: x + Math.min(w - mx, Math.max(mx, sx)) - sx, y: y + Math.min(h - my, Math.max(my, sy)) - sy }, orbit.layout, orbit.width), 320);
  }

  /** Puts a device into the middle of the stage; from so far out that the names are gone it comes closer. */
  _centerInOrbit(id) {
    const { orbit } = this._state;
    const place = orbit.layout && placesOf(orbit.layout).get(id);
    if (!place) return;
    const view = this._orbitView();
    const k = viewLook(view).far ? NEAR : view.k;
    // no devices flying out of the middle while one is being shown
    this.shadowRoot.querySelector("#orbit")?.removeAttribute("data-intro");
    this._moveOrbit(clampView({ k, x: orbit.width / 2 - place[0] * k, y: orbit.layout.height / 2 - place[1] * k }, orbit.layout, orbit.width));
  }

  /** Binds the pointer and the wheel to a newly drawn orbit. */
  _bindOrbit(root) {
    const svg = root.querySelector("#orbit");
    if (svg === this._orbitSvg) return;
    this._orbitSvg = svg;
    this._orbitDrawn = null;
    cancelAnimationFrame(this._orbitFrame);
    if (!svg) return;
    // the devices come out of the middle once, when the orbit is opened
    svg.setAttribute("data-intro", "");
    setTimeout(() => svg.removeAttribute("data-intro"), 1400);

    const pointers = new Map();
    const place = (event) => {
      const box = svg.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    let before = null; // the view and the width when the first pointer came down
    const release = (event) => {
      if (!pointers.delete(event.pointerId) || pointers.size) return;
      svg.removeAttribute("data-drag");
      clearTimeout(this._orbitClickTimer);
      this._orbitClickTimer = setTimeout(() => (this._orbitMoved = false), CLICK_WITHIN);
    };
    const starts = (event, p, x, y) => {
      const [dx, dy] = [Math.abs(x - p.fromX), Math.abs(y - p.fromY)];
      if (event.pointerType === "touch" && pointers.size === 1 && !isZoomed(this._state.orbit)) return dx > SWIPE_FROM && dx > dy * 1.5;
      return Math.hypot(dx, dy) > DRAG_FROM;
    };
    this._orbitMoved = false;
    svg.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      if (!pointers.size) {
        clearTimeout(this._orbitClickTimer);
        this._orbitMoved = false;
        before = { view: this._state.orbit.view, width: this._state.orbit.width };
      }
      const [x, y] = place(event);
      pointers.set(event.pointerId, { x, y, fromX: x, fromY: y });
    });
    svg.addEventListener("pointermove", (event) => {
      const p = pointers.get(event.pointerId);
      if (!p) return;
      // the button was let go outside of the window
      if (event.pointerType === "mouse" && !event.buttons) return release(event);
      const [x, y] = place(event);
      if (!this._orbitMoved && starts(event, p, x, y)) {
        this._orbitMoved = true;
        svg.setAttribute("data-drag", "");
        this._mapOver = null;
        this._syncMapHover();
      }
      if (!this._orbitMoved) return;
      if (!svg.hasPointerCapture(event.pointerId)) svg.setPointerCapture(event.pointerId);
      const { orbit } = this._state;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const [apart, mx, my] = [Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2];
        Object.assign(p, { x, y });
        const [cx, cy] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        const view = this._orbitView();
        // two fingers also move the map along
        this._moveOrbit(zoomView({ ...view, x: view.x + cx - mx, y: view.y + cy - my }, Math.hypot(a.x - b.x, a.y - b.y) / (apart || 1), cx, cy, orbit.layout, orbit.width));
        return;
      }
      const view = this._orbitView();
      this._moveOrbit(clampView({ k: view.k, x: view.x + x - p.x, y: view.y + y - p.y }, orbit.layout, orbit.width));
      Object.assign(p, { x, y });
    });
    svg.addEventListener("pointerup", release);
    // the browser took the finger to scroll the page: what it moved until then does not count
    svg.addEventListener("pointercancel", () => {
      if (!pointers.size) return;
      pointers.clear();
      svg.removeAttribute("data-drag");
      if (this._orbitMoved && before.width === this._state.orbit.width) this._moveOrbit(before.view);
      this._orbitMoved = false;
    });
    // a finger belongs to the device it came down on until the svg takes it over: that loss is none
    svg.addEventListener("lostpointercapture", (event) => {
      if (event.target === svg) release(event);
    });
    svg.addEventListener("pointerleave", (event) => {
      if (!svg.hasPointerCapture(event.pointerId)) release(event);
    });
    // the click at the end of a move opens nothing
    svg.addEventListener("click", (event) => {
      if (!this._orbitMoved) return;
      this._orbitMoved = false;
      event.stopPropagation();
    }, true);
    svg.addEventListener("dblclick", (event) => {
      if (!event.target.closest('[role="button"], .hb')) this._zoomMap(1.7, ...place(event), 260);
    });
    svg.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return this._showOrbitHint();
      event.preventDefault();
      const by = Math.max(-40, Math.min(40, event.deltaY * (event.deltaMode ? 16 : 1)));
      this._zoomMap(Math.exp(-by * 0.007), ...place(event));
    }, { passive: false });
  }

  /** Ends what is under way in the orbit when the panel is taken away; a zoom goes to its end at once. */
  _stopOrbit() {
    for (const timer of [this._orbitTimer, this._orbitHintTimer, this._orbitClickTimer]) clearTimeout(timer);
    this.shadowRoot.querySelector("#orbithint")?.removeAttribute("data-show");
    this._orbitMoved = false;
    if (!this._orbitDrawn) return;
    cancelAnimationFrame(this._orbitFrame);
    this._drawOrbitView(this._orbitView());
  }

  /** Says for a moment how to zoom: the wheel alone scrolls the page. */
  _showOrbitHint() {
    const hint = this.shadowRoot.querySelector("#orbithint");
    if (!hint) return;
    const m = this._t.map.orbit;
    hint.textContent = /Mac|iP/.test(globalThis.navigator?.platform ?? "") ? m.hintMac : m.hint;
    hint.setAttribute("data-show", "");
    clearTimeout(this._orbitHintTimer);
    this._orbitHintTimer = setTimeout(() => hint.removeAttribute("data-show"), 1600);
  }
}
