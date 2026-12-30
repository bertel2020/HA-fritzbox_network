/**
 * The address page of the panel: the network of the box, the fixed addresses, the notes and blocks of the user.
 *
 * Methods of the panel element, kept apart from the rest of the class: they are added to its
 * prototype by `mixin()` and run with `this` as the panel.
 */
import { BLOCK_COLORS, ENTRY_KINDS, addressClients, addressModel, checkBlock, fixedTodo, checkEntry, emptyOwn, entryPreview, groupPreview, intToIp, layoutOf, normalizeOwn, otherBlock, ownOfBlock, parseRange, poolChange, poolDraftOf, renderAddresses } from "./panel-addresses.js";
import { openDialog, showToast } from "./panel-dialogs.js";
import { addressRows, fileName, printSheet, toCsv, toJson } from "./panel-export.js";
import { tooltipHtml } from "./panel-address-map.js";
import { pageHash } from "./shared.js";
import { fill } from "./texts.js";

export class AddressMethods {
  /** `typing`: a field that changes what is shown is being typed in, so the page is drawn although it has the focus. */
  _renderAddresses(typing = false) {
    const root = this.shadowRoot;
    const active = root.activeElement;
    // typing a note or a name: the page is drawn again when the field is left, not under the fingers
    if (!typing && active && root.querySelector("#addresses-view")?.contains(active) && active.matches("textarea, [data-aown], #a-bn, #a-br, #a-en, #a-er, #a-eno, #a-pf, #a-pt")) return;
    const width = this.clientWidth || undefined;
    this._addressLayout = JSON.stringify(layoutOf(width, this._state.addr.view));
    this._set(
      "addresses-view",
      renderAddresses({
        t: this._t,
        language: this._hass?.language,
        now: Date.now(),
        width,
        addr: this._state.addr,
        clients: this._addressClients(),
        nodes: this._state.data?.nodes ?? [],
        canWrite: Boolean(this._state.data?.can_write),
        older: this._state.oldAddr?.rows,
        vpn: this._state.data?.vpn,
        subTabs: this._subTabs("addresses"),
      })
    );
    this._restoreAddressHover();
  }

  /** The mouse on the page: a cell has its tooltip, a zone or group dims every address outside it. A finger shows neither. */
  _onAddressHover(event) {
    if (this._state.tab !== "addresses") return;
    const mouse = event.pointerType !== "touch";
    this._hl = (mouse && event.target?.closest?.("[data-hl]")?.dataset.hl) || null;
    this._applyHighlight();
    const cell = mouse ? event.target?.closest?.(".nc") : null;
    if (cell) this._showTip(cell);
    else this._hideTip();
  }

  /** The pointer left the panel. */
  _onAddressOut(event) {
    if (this._state.tab !== "addresses" || (event.relatedTarget && this.shadowRoot.contains?.(event.relatedTarget))) return;
    this._hideTip();
    if (!this._hl) return;
    this._hl = null;
    this._applyHighlight();
  }

  /** The keyboard came to a cell. A tap or a click shows nothing here, nor the focus a redraw gives back. */
  _onAddressFocus(event) {
    if (this._state.tab !== "addresses" || this._drawing) return;
    if (event.target?.matches?.(".nc:focus-visible")) this._showTip(event.target);
    else this._hideTip();
  }

  _applyHighlight() {
    // while a new DHCP range is tried out the map shows that one
    const range = this._hl && !this._state.addr.poolOpen ? this._hl.split("-").map(Number) : null;
    for (const cell of this.shadowRoot.querySelectorAll("#addresses-view .nc")) {
      const n = Number(cell.dataset.aip);
      cell.classList.toggle("away", Boolean(range) && (n < range[0] || n > range[1]));
    }
  }

  /** The tooltip over a cell, or under it where there is no room above. */
  _showTip(cell) {
    const tip = this.shadowRoot.querySelector("#ntip");
    if (!tip || (cell === this._tipCell && !tip.hidden)) return;
    const m = this._addressModel();
    if (!m) return;
    const n = Number(cell.dataset.aip);
    this._tipCell = cell;
    this._tipAt = n;
    tip.innerHTML = tooltipHtml(m, this._blockOwn(m), n, this._t, Date.now());
    tip.hidden = false;
    // measured at the left edge: near the right one the text would wrap narrower than it has to
    tip.style.left = tip.style.top = "0px";
    const at = cell.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const above = at.top - size.height - 6;
    tip.style.left = `${Math.max(8, Math.min((globalThis.innerWidth ?? Infinity) - size.width - 8, at.left + at.width / 2 - size.width / 2))}px`;
    tip.style.top = `${above < 60 ? at.bottom + 6 : above}px`;
  }

  /** Something scrolled. The focus may just have brought its cell into view: that tooltip goes along. */
  _onAddressScroll() {
    const cell = this._tipCell;
    if (cell && cell === this.shadowRoot.activeElement && cell.matches(".nc:focus-visible")) {
      this._tipCell = null;
      this._showTip(cell);
    } else this._hideTip();
  }

  _hideTip() {
    if (this._tipAt === undefined || this._tipAt === null) return;
    this._tipAt = this._tipCell = null;
    const tip = this.shadowRoot.querySelector("#ntip");
    if (tip) tip.hidden = true;
  }

  /** The page was drawn anew: the highlight and the tooltip go on to the new cells, or go with their cell. */
  _restoreAddressHover() {
    if (this._hl) this._applyHighlight();
    if (this._tipAt === undefined || this._tipAt === null) return;
    const cell = this.shadowRoot.querySelector(`#addresses-view .nc[data-aip="${this._tipAt}"]`);
    this._tipCell = null;
    if (cell) this._showTip(cell);
    else this._hideTip();
  }

  /** The panel has another width: the page is drawn anew only where that changes its layout. */
  _addressResized() {
    if (this._state.tab !== "addresses" || !this.clientWidth || !this._addressLayout) return;
    if (JSON.stringify(layoutOf(this.clientWidth, this._state.addr.view)) !== this._addressLayout) this._renderAddresses();
  }

  /** The arrow keys on the map: one address on or back, one row up or down, over folded rows. True where the key was one of them. */
  _onAddressKey(cell, event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    const cols = Number(cell.closest(".nmap")?.style.getPropertyValue("--c")) || 10;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[event.key];
    if (!step) return false;
    event.preventDefault();
    let next = null;
    for (let n = Number(cell.dataset.aip) + step; !next && n >= 0 && n < 256; n += step) next = this.shadowRoot.querySelector(`.nc[data-aip="${n}"]`);
    if (next) {
      cell.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
    return true;
  }

  /** The network of the box and the notes of the user are read when the page opens; the fixed addresses follow. */
  async _loadAddresses() {
    const addr = this._state.addr;
    if (addr.network === null) addr.status = "loading";
    // what the box said about the fixed addresses is read again after a while, not at every visit
    if (Date.now() - (addr.fixedAt ?? 0) > 600000) {
      addr.fixed = {};
      addr.fixedAt = Date.now();
    }
    this._loadOldAddresses();
    this._update();
    try {
      const result = await this._ws("address/overview");
      addr.network = result.network;
      addr.own = normalizeOwn(result.own);
      addr.others = result.others ?? [];
      addr.status = "ready";
    } catch {
      addr.status = "failed";
    }
    this._update();
    if (addr.status === "ready") this._loadFixed();
  }

  /** Which addresses are fixed: the box says it per device, so a few at a time while the page is open. */
  async _loadFixed() {
    const addr = this._state.addr;
    if (this._fixedBusy) return;
    this._fixedBusy = true;
    try {
      while (this._state.tab === "addresses") {
        const todo = fixedTodo(this._addressClients(), this._state.data?.nodes, addr.fixed);
        const total = Object.keys(addr.fixed).length + todo.length;
        if (!todo.length) break;
        addr.progress = { done: Object.keys(addr.fixed).length, total };
        this._update();
        const { reservations } = await this._ws("address/fixed", { macs: todo.slice(0, 8) });
        for (const mac of todo.slice(0, 8)) addr.fixed[mac] = reservations[mac] ?? null;
      }
    } catch {
      // without the answers the devices show as dynamic and the hint says so
    } finally {
      addr.progress = null;
      this._fixedBusy = false;
      this._update();
    }
  }

  async _saveOwn() {
    const addr = this._state.addr;
    // the notes of a box are only sent once they are read from it
    if (addr.status !== "ready") return;
    try {
      await this._ws("address/save", { own: addr.own });
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** Closes the dialog of the address groups and gives the focus back to its button. */
  _closeGroups() {
    const addr = this._state.addr;
    addr.groupsOpen = false;
    addr.blockMessage = "";
    addr.groupDraft = null;
    this._leaveField();
    this._renderAddresses();
    this.shadowRoot.querySelector('[data-agroups="open"]')?.focus();
  }

  /** Closes the dialog of the manual entry and gives the focus back to the button that opened it. */
  _closeEntry() {
    const addr = this._state.addr;
    addr.entryOpen = false;
    addr.entryMessage = "";
    addr.entryDraft = null;
    this._leaveField();
    this._renderAddresses();
    this.shadowRoot.querySelector('[data-aentry="new"]')?.focus();
  }

  _openExport() {
    this._state.addr.exportOpen = true;
    this._renderAddresses();
    this.shadowRoot.querySelector('[data-k="x-close"]')?.focus();
  }

  /** Closes the dialog of the export and gives the focus back to its button. */
  _closeExport() {
    this._state.addr.exportOpen = false;
    this._renderAddresses();
    this.shadowRoot.querySelector('[data-aexport="open"]')?.focus();
  }

  /** The entry form as typed so far, kept so that a redraw does not lose it; the line under the fields follows. */
  _onEntryInput(el) {
    const addr = this._state.addr;
    const data = new FormData(el.closest("form"));
    addr.entryDraft = {
      id: data.get("id") ? Number(data.get("id")) : null,
      kind: data.get("kind") ?? "hold",
      name: String(data.get("name") ?? ""),
      range: String(data.get("range") ?? ""),
      note: String(data.get("note") ?? ""),
    };
    const m = this._addressModel();
    const line = this.shadowRoot.querySelector("#a-eprev");
    if (!m || !line) return;
    const preview = entryPreview(m, this._blockOwn(m), addr.entryDraft, this._t.addr);
    line.textContent = preview.text || this._t.addr.entries.rangeHint;
    line.classList.toggle("ok", preview.ok);
  }

  /** The entry form was sent: a new entry or the changes of one. */
  _onEntryForm(form) {
    const addr = this._state.addr;
    const own = addr.own ?? emptyOwn();
    const data = new FormData(form);
    const id = data.get("id") ? Number(data.get("id")) : null;
    const m = this._addressModel();
    const foreign = m !== null && otherBlock(data.get("range"), m.baseText);
    const range = parseRange(String(data.get("range") ?? ""));
    const entry = { id, kind: data.get("kind"), ...(range ?? { from: NaN, to: NaN }) };
    const problem = foreign ? null : checkEntry(this._blockOwn(m), entry);
    addr.entryDraft = { id, kind: entry.kind, name: String(data.get("name") ?? ""), range: String(data.get("range") ?? ""), note: String(data.get("note") ?? "") };
    if (foreign || problem) {
      addr.entryMessage = foreign ? fill(this._t.addr.otherBlock, { net: `${m.baseText}0` }) : fill(this._t.addr.entries[problem.key], problem.values ?? {});
      this._leaveField();
      this._renderAddresses();
      return;
    }
    const saved = { id: id ?? Date.now(), name: String(data.get("name") ?? "").trim(), from: entry.from, to: entry.to, kind: ENTRY_KINDS.includes(entry.kind) ? entry.kind : "hold", note: String(data.get("note") ?? "").trim(), ...this._blockMark(m) };
    own.entries = id ? own.entries.map((x) => (x.id === id ? saved : x)) : [...own.entries, saved];
    addr.own = own;
    this._saveOwn();
    addr.entryOpen = false;
    addr.entryDraft = null;
    addr.entryMessage = "";
    this._leaveField();
    this._update();
    this.shadowRoot.querySelector('[data-aentry="new"]')?.focus();
  }

  /** What is typed in the form of a group, kept so that a redraw does not lose it; the line under the fields follows. */
  _onGroupInput(el) {
    const addr = this._state.addr;
    const form = el.closest("form");
    const data = new FormData(form);
    addr.groupDraft = { id: data.get("id") ? Number(data.get("id")) : null, name: String(data.get("name") ?? ""), range: String(data.get("range") ?? ""), color: data.get("color") ?? BLOCK_COLORS[0] };
    const m = this._addressModel();
    const line = this.shadowRoot.querySelector("#a-bprev");
    if (!m || !line) return;
    const preview = groupPreview(this._blockOwn(m), m.baseText, addr.groupDraft, this._t.addr);
    line.textContent = preview.text || this._t.addr.groups.rangeHint;
    line.classList.toggle("ok", preview.ok);
  }

  /** The clicks of the address page; false where the click is none of its own. */
  _onAddressClick(ds) {
    const addr = this._state.addr;
    const own = addr.own ?? emptyOwn();
    if (ds.aip !== undefined) {
      const n = Number(ds.aip);
      if (addr.sel === n) return true;
      addr.sel = n;
      this._focusDetail = true;
    } else if (ds.ablock !== undefined) {
      // a hit of the search or of a hint in another block: go there and open the address
      addr.block = ds.ablock;
      addr.openRows = [];
      addr.query = "";
      addr.sel = Number(ds.an);
      this._focusDetail = true;
    } else if (ds.aopen !== undefined) {
      // a folded block of free addresses: all its rows stay open
      const from = Number(ds.aopen);
      const rows = Array.from({ length: Math.floor((Number(ds.ato) - from) / 10) + 1 }, (_, i) => from + i * 10);
      addr.openRows = [...(addr.openRows ?? []), ...rows];
      this._renderAddresses();
      this.shadowRoot.querySelector(`.nc[data-aip="${from}"]`)?.focus({ preventScroll: true });
      return true;
    } else if (ds.asort) {
      const same = addr.sort?.key === ds.asort;
      addr.sort = { key: ds.asort, dir: same ? -(addr.sort.dir ?? 1) : 1 };
    } else if (ds.adclose !== undefined) {
      this._closeDetail();
      return true;
    } else if (ds.adnav !== undefined) {
      this._stepAddress(Number(ds.adnav));
      return true;
    } else if (ds.afilter) addr.filter = ds.afilter;
    else if (ds.aview) addr.view = ds.aview;
    else if (ds.aexport) {
      if (ds.aexport === "open") this._openExport();
      else if (ds.aexport === "close") this._closeExport();
      else this._exportAddresses(ds.aexport);
      return true;
    }
    else if (ds.apool === "toggle") {
      this._togglePool();
      return true;
    } else if (ds.apool === "reset") {
      addr.poolDraft = null;
      this._renderAddresses();
      return true;
    } else if (ds.anet !== undefined) {
      this._onAddressBlock({ value: ds.anet });
      return true;
    }
    else if (ds.ahints) addr.hintsOpen = !addr.hintsOpen;
    else if (ds.amute) {
      own.muted.push(...ds.amute.split("|").filter((id) => !own.muted.includes(id)));
      this._saveOwn();
    } else if (ds.aunmute !== undefined) {
      own.muted = [];
      this._saveOwn();
    } else if (ds.agroups === "open") {
      addr.groupsOpen = true;
      addr.blockMessage = "";
      addr.own = own;
      this._renderAddresses();
      this.shadowRoot.querySelector("#a-bn")?.focus();
      return true;
    } else if (ds.agroups === "close") {
      this._closeGroups();
      return true;
    } else if (ds.agroups === "cancel") {
      addr.groupDraft = null;
      addr.blockMessage = "";
      this._renderAddresses();
      return true;
    } else if (ds.agedit) {
      const b = own.blocks.find((x) => String(x.id) === ds.agedit);
      if (b) {
        addr.groupDraft = { id: b.id, name: b.name, range: b.from === b.to ? `.${b.from}` : `.${b.from}-.${b.to}`, color: b.color };
        addr.blockMessage = "";
        this._leaveField();
        this._renderAddresses();
        this.shadowRoot.querySelector("#a-bn")?.focus();
      }
      return true;
    } else if (ds.aentry === "new" || ds.aentry === "edit") {
      const e = ds.aentry === "edit" ? own.entries.find((x) => String(x.id) === ds.aid) : null;
      const at = ds.an !== undefined ? `.${ds.an}` : "";
      addr.entryDraft = e
        ? { id: e.id, kind: e.kind, name: e.name, range: e.from === e.to ? `.${e.from}` : `.${e.from}-.${e.to}`, note: e.note ?? "" }
        : { id: null, kind: "hold", name: "", range: at, note: "" };
      addr.entryOpen = true;
      addr.entryMessage = "";
      addr.own = own;
      this._renderAddresses();
      this.shadowRoot.querySelector("#a-en")?.focus();
      return true;
    } else if (ds.avpn) {
      globalThis.location.hash = pageHash("vpn");
      return true;
    } else if (ds.aentry === "close") {
      this._closeEntry();
      return true;
    } else if (ds.aentry === "del") {
      own.entries = own.entries.filter((x) => String(x.id) !== ds.aid);
      this._saveOwn();
    } else if (ds.adel) {
      own.blocks = own.blocks.filter((b) => String(b.id) !== ds.adel);
      this._saveOwn();
    } else return false;
    addr.own = own;
    this._update();
    if (this._focusDetail) {
      this._focusDetail = false;
      this._focusChosen();
    }
    // the button that deleted is gone: without a focus inside, Escape would not reach the page any more
    const deleted = ds.adel ? '#a-groups button[data-agroups="close"]' : ds.aentry === "del" ? '[data-k="entry-new"], [data-k="ad-close"]' : null;
    if (deleted) this.shadowRoot.querySelector(deleted)?.focus({ preventScroll: true });
    return true;
  }

  /**
   * After an address was chosen: the popup takes the focus. Beside the map it stays where it is, unless what
   * had it is gone (a button of a hint): then it goes to the address, or to Close where the list does not show it.
   */
  _focusChosen() {
    const root = this.shadowRoot;
    const close = root.querySelector('#a-detail [data-k="ad-close"]');
    if (close) return close.focus({ preventScroll: true });
    const side = root.querySelector(".nside");
    if (side) side.scrollTop = 0;
    const active = root.activeElement;
    if (active && !active.closest?.(".nside")) return;
    const sel = this._state.addr.sel;
    (root.querySelector(`.nc[data-aip="${sel}"], .nrow[data-aip="${sel}"]`) ?? root.querySelector('[data-k="ad-close"]'))?.focus();
  }

  /** Opens or closes the form of the DHCP range under the head; a range only typed is dropped. */
  _togglePool() {
    const addr = this._state.addr;
    const open = !addr.poolOpen;
    addr.poolOpen = open;
    addr.poolDraft = null;
    this._leaveField();
    this._renderAddresses();
    this.shadowRoot.querySelector(open ? "#a-pf" : '[data-k="pool-toggle"]')?.focus({ preventScroll: true });
    // the form stands below the head: on a phone that is out of sight
    if (open) this.shadowRoot.querySelector(".npool")?.scrollIntoView({ block: "nearest" });
  }

  /** Closes the popup of an address and gives the focus back to its row or cell. */
  _closeDetail() {
    const addr = this._state.addr;
    const was = addr.sel;
    addr.sel = null;
    // the row of the address stays open: folded again it would take the cell and the focus with it
    if (addr.view === "names" && was !== null) addr.openRows = [...(addr.openRows ?? []), was - (was % 10)];
    // a note or a name being typed would hold the redraw back and leave the popup open
    this._leaveField();
    this._renderAddresses();
    this.shadowRoot.querySelector(`.nc[data-aip="${was}"], .nrow[data-aip="${was}"]`)?.focus({ preventScroll: true });
  }

  /**
   * The popup goes on to the address before or after in the list as drawn (rows, or the cells that match).
   * Folded rows are no gap: they only stand on a map that nothing is filtered out of, so every address counts.
   */
  _stepAddress(dir) {
    const addr = this._state.addr;
    const nodes = [...this.shadowRoot.querySelectorAll(".nrow[data-aip], .nc[data-aip]:not(.dim)")];
    const folded = Boolean(this.shadowRoot.querySelector(".nfold"));
    const at = nodes.findIndex((el) => Number(el.dataset.aip) === addr.sel);
    const next = folded ? addr.sel + dir : Number(nodes[at + dir]?.dataset.aip);
    if (!(next >= 0 && next < 256)) return;
    addr.sel = next;
    this._renderAddresses();
    this.shadowRoot.querySelector(`.nc[data-aip="${addr.sel}"], .nrow[data-aip="${addr.sel}"]`)?.scrollIntoView({ block: "nearest" });
  }

  /** The address space as a file or as the sheet; what is asked for is in the options of the dialog. */
  _exportAddresses(kind) {
    const m = this._addressModel();
    if (!m) return;
    const addr = this._state.addr;
    const own = addr.own ?? emptyOwn();
    const t = this._t;
    const opts = addr.exportOpts;
    const now = new Date();
    if (kind === "print") {
      this._openSheet(printSheet({ m, own, t, language: this._hass?.language, opts, now }));
      return;
    }
    const rows = addressRows(m, own, t, { free: opts.free });
    if (kind === "csv") this._download(fileName(m, "csv", now), "text/csv;charset=utf-8", toCsv(rows, t, { mac: opts.mac }));
    else this._download(fileName(m, "json", now), "application/json", toJson(m, own, rows, { mac: opts.mac, now }));
  }

  _download(name, type, text) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    this.shadowRoot.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  /** The sheet in a window of its own, where it can be looked at and printed; from a frame where a window is refused. */
  _openSheet(html) {
    const win = globalThis.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.document.getElementById("print")?.addEventListener("click", () => win.print());
      setTimeout(() => {
        win.focus();
        win.print();
      }, 500);
      return;
    }
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.append(frame);
    frame.contentDocument.open();
    frame.contentDocument.write(html);
    frame.contentDocument.close();
    setTimeout(() => {
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 60000);
    }, 500);
  }

  /** Leaves the field in the address page, so that the page is drawn again with what was entered. */
  _leaveField() {
    const active = this.shadowRoot.activeElement;
    if (active?.matches?.("input, textarea, select")) active.blur();
  }

  /** The devices of the page: those the panel lists and those the filters of the options leave out, which hold an address too. */
  _addressClients() {
    const clients = this._state.data?.clients ?? [];
    return addressClients(clients, this._state.addr.others);
  }

  /** The model of the page as the clients and the box say it now. */
  _addressModel() {
    const addr = this._state.addr;
    return addressModel({ network: addr.network, clients: this._addressClients(), nodes: this._state.data?.nodes ?? [], fixed: addr.fixed, own: addr.own ?? emptyOwn(), block: addr.block, older: this._state.oldAddr?.rows, vpn: this._state.data?.vpn });
  }

  /** The entries and groups of the block shown. */
  _blockOwn(m) {
    const own = this._state.addr.own ?? emptyOwn();
    return m ? ownOfBlock(own, m.base, m.home) : own;
  }

  /** What marks a new entry or group as one of another block than the box's. */
  _blockMark(m) {
    return m && m.base !== m.home ? { net: intToIp(m.base) } : {};
  }

  /** Another /24 block of a larger network: what was open on the one before is closed. */
  _onAddressBlock(el) {
    const addr = this._state.addr;
    addr.block = el.value;
    addr.sel = null;
    addr.openRows = [];
    this._update();
  }

  /** The range the box hands out now, as the fields take it. */
  _currentPool() {
    return poolDraftOf(this._addressModel());
  }

  /** The new DHCP range, after the user has seen which devices it touches. */
  async _applyPool() {
    const t = this._t;
    const addr = this._state.addr;
    const m = this._addressModel();
    const draft = addr.poolDraft;
    const change = m && draft ? poolChange(m, draft.first, draft.last) : null;
    if (!change || change.error || change.same || change.tooSmall) return;
    const ok = await openDialog(this.shadowRoot, t, {
      title: t.addr.pool.dialogTitle,
      body: fill(t.addr.pool.dialogBody, { from: change.from, to: change.to }),
      list: change.outside.map((d) => `${d.name} (${d.ip})`),
      ok: t.addr.pool.dialogOk,
      danger: change.outside.length > 0,
    });
    if (!ok) return;
    try {
      await this._ws("address/pool", { first: change.first, last: change.last });
      addr.poolDraft = null;
      showToast(this.shadowRoot, t.addr.pool.toastDone);
      this._leaveField();
      await this._loadAddresses();
    } catch (err) {
      const text = t.addr.pool.errors[err?.message] ?? err?.message ?? err;
      showToast(this.shadowRoot, fill(t.toastFailed, { error: text }));
    }
  }

  /** "192.168.79." of the network the page shows. */
  _addressBase() {
    const m = /^(\d+\.\d+\.\d+)\./.exec(this._state.addr.network?.gateway ?? "");
    return m ? `${m[1]}.` : "";
  }

  _onAddressOwn(el) {
    const addr = this._state.addr;
    const own = addr.own ?? emptyOwn();
    const value = el.value.trim();
    const [store, key] = el.dataset.aown === "note" ? [own.notes, el.dataset.ip] : [own.names, el.dataset.mac];
    if (value) store[key] = value;
    else delete store[key];
    addr.own = own;
    this._saveOwn();
    // the field is still focused while the change event runs: draw the page when the focus has left. A press
    // elsewhere has left it: drawing now would take the pressed button away before its click.
    setTimeout(() => {
      if (this._pressAt && Date.now() - this._pressAt < 5000) this._drawAfterPress = true;
      else this._update();
    }, 0);
  }

  _onAddressForm(form) {
    const addr = this._state.addr;
    const own = addr.own ?? emptyOwn();
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const range = parseRange(String(data.get("range") ?? ""));
    const id = data.get("id") ? Number(data.get("id")) : null;
    const block = { name, ...(range ?? { from: NaN, to: NaN }) };
    const m = this._addressModel();
    const foreign = m !== null && otherBlock(data.get("range"), m.baseText);
    const problem = foreign ? null : checkBlock(this._blockOwn(m), { ...block, id });
    if (foreign || problem) {
      addr.blockMessage = foreign ? fill(this._t.addr.otherBlock, { net: `${m.baseText}0` }) : fill(this._t.addr.groups[problem.key], problem.values ?? {});
      addr.groupDraft = { id, name: String(data.get("name") ?? ""), range: String(data.get("range") ?? ""), color: data.get("color") ?? BLOCK_COLORS[0] };
    } else {
      const color = BLOCK_COLORS.includes(data.get("color")) ? data.get("color") : BLOCK_COLORS[0];
      const saved = { id: id ?? Date.now(), ...block, color, ...this._blockMark(m) };
      if (id) own.blocks = own.blocks.map((b) => (b.id === id ? saved : b));
      else own.blocks.push(saved);
      addr.own = own;
      addr.blockMessage = "";
      addr.groupDraft = null;
      this._saveOwn();
    }
    // the form is drawn anew, empty after a group and with the message after a mistake
    this._leaveField();
    this._renderAddresses();
    this.shadowRoot.querySelector("#a-bn")?.focus();
  }
}
