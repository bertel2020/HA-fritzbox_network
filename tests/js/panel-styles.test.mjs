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

test("the line of a group on the address map leaves the labels of the live rates alone", () => {
  // both are called .gl: the rules of the map only count inside the map
  assert.match(PANEL_CSS, /\.nmap \.gl \{ position: absolute/);
  assert.doesNotMatch(PANEL_CSS, /^\s*\.gl\b/m);
});

test("the focus ring is dark enough in the light look", () => {
  const light = PANEL_CSS.match(/--focus: light-dark\((#[0-9a-f]{6}),/)?.[1];
  assert.ok(light, "--focus has a value of its own for the light look");
  const channel = (i) => {
    const c = parseInt(light.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const page = PANEL_CSS.match(/--bg: light-dark\(#ebeef3,/);
  assert.ok(page);
  // against the page (#ebeef3, the darker of the two light grounds), WCAG asks for 3:1
  assert.ok((0.8531 + 0.05) / (luminance + 0.05) >= 3);
});

test("after a failed load the removed devices do not go on loading", () => {
  assert.equal(cleanup.renderHidden({ cleanup: null, cleanupFailed: true }, t), "");
  assert.match(cleanup.renderHidden({ cleanup: null, cleanupFailed: false }, t), /class="empty"/);
  assert.match(PANEL_CSS, /#hidden:empty \{ display: none; \}/);
});

test("the header is as high as the header of Home Assistant, its line included", () => {
  const height = "min-height: calc(var(--header-height, 56px) - 1px)";
  assert.ok(PANEL_CSS.match(/^\s*\.brand \{[^}]*\}/m)[0].includes(height));
  // title and line below it are about 40px: with more than 4px around them the header grows past that
  assert.match(PANEL_CSS.match(/^\s*\.brand \{[^}]*\}/m)[0], /padding: 4px 0;/);
  assert.ok(PANEL_CSS.match(/^\s*nav button \{[^}]*\}/m)[0].includes(height));
  assert.doesNotMatch(PANEL_CSS, /\.brand \{ min-height: 5/);
});

test("the two cards of the overview end where the tiles above them end: three and two of five", () => {
  assert.match(PANEL_CSS, /\.ovcols \{ grid-template-columns: repeat\(5, minmax\(0, 1fr\)\); column-gap: 12px; \}/);
  assert.match(PANEL_CSS, /\.ovcols > :first-child \{ grid-column: span 3; \} \.ovcols > :last-child \{ grid-column: span 2; \}/);
  assert.match(PANEL_CSS.match(/^\s*\.tiles5 \{[^}]*\}/m)[0], /gap: 12px/);
});

test("every page starts the same short way below the header", () => {
  const paddings = [...PANEL_CSS.matchAll(/(?:^|\{)\s*main \{ padding: ([^;}]+)/gm)].map((m) => m[1].split(" ")[0]);
  assert.deepEqual(paddings, ["12px", "12px"]);
  // the title for screen readers takes no room, so what follows it takes no gap either
  assert.match(PANEL_CSS, /#overview-view > \.sr \+ \* \{ margin-top: 0; \}/);
});

test("Manage is a sidebar beside the page from 700px, on a narrow screen a list and then one page", () => {
  assert.match(PANEL_CSS, /@container app \(min-width: 700px\) \{\s*\.layout\.manage \{ display: grid;/);
  assert.match(PANEL_CSS, /\.side button\[aria-selected="true"\] \{ color: var\(--on-accent\); background: var\(--accent\);/);
  assert.match(PANEL_CSS, /\.layout\.manage:not\(\.index\) \.side \{ display: none; \}/);
  assert.match(PANEL_CSS, /\.layout\.manage\.index \.content \{ display: none; \}/);
});

test("a column the address list drops stays sortable and in sight, the hint mark does not shrink away", () => {
  const drop = /@container nlist \(max-width: 820px\) \{([\s\S]*?)\n  \}/.exec(PANEL_CSS)[1];
  assert.match(drop, /\.nsort \{ display: flex/);
  assert.match(drop, /\.nlist \.only-m \{ display: block/);
  assert.match(PANEL_CSS, /\.nline b \{[^}]*min-width: 0[^}]*text-overflow: ellipsis/);
  assert.match(PANEL_CSS, /\.nflag \{[^}]*flex: none/);
});

test("an address outside the group under the pointer dims with its marks", () => {
  for (const part of ["nb", "mw", "mo", "mn"]) assert.match(PANEL_CSS, new RegExp(`\\.nc\\.away \\.${part}[ ,{]`));
});

test("the column beside the address map stays under the header at the end of the page", () => {
  // a sticky box that with the page's bottom padding does not fit is pushed up, under the header
  const bottom = Number(PANEL_CSS.match(/^\s*main \{ padding: \d+px \d+px (\d+)px/m)[1]);
  const sides = [...PANEL_CSS.matchAll(/\.nside \{[^}]*?top: (\d+)px; max-height: calc\(100vh - (\d+)px\)/g)];
  assert.equal(sides.length, 2);
  for (const [, top, less] of sides) assert.equal(Number(less), Number(top) + bottom);
});

test("the block buttons of a large network stand in two columns on a phone", () => {
  assert.match(PANEL_CSS, /@container app \(max-width: 600px\) \{ \.nblocks > div \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); flex-basis: 100%; \}/);
});

test("the number of a free address is not faded", () => {
  assert.doesNotMatch(PANEL_CSS.match(/^\s*\.nb\[data-s="free"\] b \{[^}]*\}/m)[0], /opacity/);
});

test("the number on a tab of the header does not cover the name of the tab", () => {
  const gap = Number(PANEL_CSS.match(/^\s*nav button \{[^}]*\bgap: (\d+)px/m)[1]);
  const over = Number(PANEL_CSS.match(/^\s*#nav \.ni em \{[^}]*\bright: -(\d+)px/m)[1]);
  const room = Number(PANEL_CSS.match(/^\s*#nav \.ni:has\(em\) \{[^}]*\bmargin-right: (\d+)px/m)?.[1] ?? 0);
  assert.ok(gap + room > over, `${over}px beyond the icon, ${gap + room}px up to the name`);
});

test("the icon box of the layers does not size the squares of the orbit", () => {
  // the svg shapes of the orbit are called .disc too, and a size in CSS wins over their attributes
  for (const [, selector] of PANEL_CSS.matchAll(/^\s*([^{}\n]*\.disc\b[^{}\n]*)\{[^}]*(?<![-\w])(?:width|height):/gm)) {
    for (const one of selector.split(",")) assert.match(one, /span\.disc|\.dhead \.disc|svg\.i/, one);
  }
  assert.match(PANEL_CSS, /\.mapcard span\.disc \{[^}]*width: 44px/);
});
