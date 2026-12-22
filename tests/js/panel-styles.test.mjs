import assert from "node:assert/strict";
import test from "node:test";

const base = "../../custom_components/fritzbox_network/frontend/";
const { PANEL_CSS } = await import(`${base}panel-styles.js`);
const cleanup = await import(`${base}panel-cleanup.js`);
const texts = await import(`${base}texts.js`);

const t = texts.panelTexts("de");

test("the red of a destructive button leaves out a locked one", () => {
  const selectors = [...PANEL_CSS.matchAll(/^\s*([^{}\n]*\.btn\.p\.danger[^{}\n]*)\{/gm)].flatMap((m) =>
    m[1].split(",").map((s) => s.trim()).filter((s) => s.includes(".btn.p.danger"))
  );
  assert.ok(selectors.length);
  for (const selector of selectors) assert.match(selector, /:not\(\[disabled\]\)/);
});

test("the arrow of the sorting does not hide the arrows between two ports or names", () => {
  assert.doesNotMatch(PANEL_CSS, /^\s*\.arrow[\s.{]/m);
  assert.match(PANEL_CSS, /\.devtable \.arrow \{[^}]*opacity: 0/);
});

test("the focus ring is dark enough in the light look", () => {
  const light = PANEL_CSS.match(/--focus: light-dark\((#[0-9a-f]{6}),/)?.[1];
  assert.ok(light, "--focus has a value of its own for the light look");
  const channel = (i) => {
    const c = parseInt(light.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const page = PANEL_CSS.match(/--bg: light-dark\(#f4f6f9,/);
  assert.ok(page);
  // against the page (#f4f6f9, the darker of the two light grounds), WCAG asks for 3:1
  assert.ok((0.9185 + 0.05) / (luminance + 0.05) >= 3);
});

test("after a failed load the removed devices do not go on loading", () => {
  assert.equal(cleanup.renderHidden({ cleanup: null, cleanupFailed: true }, t), "");
  assert.match(cleanup.renderHidden({ cleanup: null, cleanupFailed: false }, t), /class="empty"/);
  assert.match(PANEL_CSS, /#hidden:empty \{ display: none; \}/);
});
