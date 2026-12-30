import assert from "node:assert/strict";
import test from "node:test";

const { patch } = await import("../../custom_components/fritzbox_network/frontend/patch.js");

/* Just enough of the DOM for patch(): the real one is not there in node. */
class Node {
  parentNode = null;
  get nextSibling() {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
}

class Text extends Node {
  nodeType = 3;
  nodeName = "#text";
  childNodes = [];
  constructor(value) {
    super();
    this.nodeValue = value;
  }
  isEqualNode(other) {
    return other.nodeType === 3 && other.nodeValue === this.nodeValue;
  }
}

class Element extends Node {
  nodeType = 1;
  childNodes = [];
  constructor(tag, attrs = {}, ...children) {
    super();
    this.nodeName = tag.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    for (const child of children) this.insertBefore(typeof child === "string" ? new Text(child) : child, null);
  }
  get attributes() {
    return [...this.attrs].map(([name, value]) => ({ name, value }));
  }
  getAttribute(name) {
    return this.attrs.get(name) ?? null;
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  setAttribute(name, value) {
    this.attrs.set(name, value);
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  insertBefore(node, before) {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    return node;
  }
  isEqualNode(other) {
    return (
      other.nodeName === this.nodeName &&
      other.attrs.size === this.attrs.size &&
      [...this.attrs].every(([name, value]) => other.attrs.get(name) === value) &&
      other.childNodes.length === this.childNodes.length &&
      this.childNodes.every((child, i) => child.isEqualNode(other.childNodes[i]))
    );
  }
}

const h = (tag, attrs, ...children) => new Element(tag, attrs, ...children);
const row = (key, rate, attrs = {}) => h("tr", { "data-key": key, ...attrs }, h("td", {}, key), h("td", {}, rate));
const table = (...rows) => h("div", {}, h("table", {}, h("tbody", {}, ...rows)));
const rows = (root) => root.childNodes[0].childNodes[0].childNodes;

test("a changed value leaves every node in place", () => {
  const live = table(row("a", "1"), row("b", "2"));
  const [a, b] = rows(live);
  const cell = b.childNodes[1];
  const text = cell.childNodes[0];
  patch(live, table(row("a", "1"), row("b", "3")));
  assert.deepEqual(rows(live), [a, b]);
  assert.equal(b.childNodes[1], cell);
  assert.equal(cell.childNodes[0], text);
  assert.equal(text.nodeValue, "3");
});

test("rows are moved by their key when the order changes, new ones come, gone ones go", () => {
  const live = table(row("a", "1"), row("b", "2"), row("c", "3"));
  const [a, , c] = rows(live);
  patch(live, table(row("c", "3"), row("d", "4"), row("a", "1")));
  assert.equal(rows(live).length, 3);
  assert.equal(rows(live)[0], c);
  assert.equal(rows(live)[2], a);
  assert.equal(rows(live)[1].getAttribute("data-key"), "d");
});

test("a row that goes does not move the ones behind it", () => {
  const live = table(row("a", "1"), row("b", "2"), row("c", "3"));
  const body = live.childNodes[0].childNodes[0];
  let moved = 0;
  const insert = body.insertBefore.bind(body);
  body.insertBefore = (node, before) => (moved++, insert(node, before));
  patch(live, table(row("b", "2"), row("c", "3")));
  assert.equal(moved, 0);
  assert.equal(rows(live).length, 2);
});

test("attributes follow, also those that fall away", () => {
  const live = table(row("a", "1", { class: "off", "aria-current": "true" }));
  const [a] = rows(live);
  patch(live, table(row("a", "1", { class: "" })));
  assert.equal(rows(live)[0], a);
  assert.equal(a.getAttribute("class"), "");
  assert.equal(a.hasAttribute("aria-current"), false);
});

test("a select shows the chosen option of the new drawing", () => {
  const options = (chosen) => ["10", "50"].map((value) => h("option", value === chosen ? { value, selected: "" } : { value }, value));
  const live = h("div", {}, h("select", {}, ...options("10")));
  const select = live.childNodes[0];
  select.value = "10";
  patch(live, h("div", {}, h("select", {}, ...options("50"))));
  assert.equal(live.childNodes[0], select);
  assert.equal(select.value, "50");
});

test("what the panel put on the drawing itself stays: the lit way and the measured lines", () => {
  const lines = h("svg", { "data-drawn": "" }, h("g", { "data-lit": "" }));
  const live = h("div", {}, lines, h("button", { "data-key": "a", class: "nd", "data-lit": "end" }, "1"));
  const [svg, button] = live.childNodes;
  const [line] = svg.childNodes;
  patch(live, h("div", {}, h("svg", { "data-drawn": "" }), h("button", { "data-key": "a", class: "nd weak" }, "2")));
  assert.deepEqual(live.childNodes, [svg, button]);
  assert.deepEqual(svg.childNodes, [line]);
  assert.equal(button.getAttribute("data-lit"), "end");
  assert.equal(button.getAttribute("class"), "nd weak");
  assert.equal(button.childNodes[0].nodeValue, "2");
});

test("a mark set while the reader does something stays through a poll, a class does not", () => {
  const live = h("div", {}, h("svg", { class: "far old", "data-intro": "", "data-drag": "" }), h("div", { "data-drawn": "", "data-show": "" }, "hint"));
  const [svg, hint] = live.childNodes;
  patch(live, h("div", {}, h("svg", { class: "far" }), h("div", { "data-drawn": "" })));
  assert.deepEqual([svg.hasAttribute("data-intro"), svg.hasAttribute("data-drag"), svg.getAttribute("class")], [true, true, "far"]);
  assert.equal(hint.hasAttribute("data-show"), true);
  assert.equal(hint.childNodes[0].nodeValue, "hint");
});
