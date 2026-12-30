import assert from "node:assert/strict";
import test from "node:test";

const base = "../../custom_components/fritzbox_network/frontend/";
const orbit = await import(`${base}map-orbit-layout.js`);

const measure = (s, size = 12) => s.length * size * 0.56;
const scaled = (factor) => (s, size = 12) => measure(s, size) * factor;

const NAMES = ["Shelly-Plug-S-Wohnzimmer", "iPad", "amazon-echo-show-kueche", "Hue-Lampe-Flur", "NAS", "Kamera_Hof.links", "esp-garten", "Philips TV Schlafzimmer oben", "Notebook"];
const LINKS = [["lan", null], ["wlan", "5ghz"], ["wlan", "2_4ghz"], ["wlan", "2_4ghz"], ["wlan", "6ghz"], ["wlan", "5ghz"], ["wlan", null], ["wlan", "2_4ghz"], [null, null]];

/** The box with about half of the devices, the repeaters with the rest. */
function sample(devices, repeaters, name = (i) => `${NAMES[i % NAMES.length]}-${i}`) {
  const hubs = Array.from({ length: repeaters + 1 }, (_, i) => ({ id: i ? `rep${i}` : "box", devices: [] }));
  for (let i = 0; i < devices; i++) {
    const [link_type, band] = LINKS[i % LINKS.length];
    const at = repeaters && i % 2 ? 1 + ((i >> 1) % repeaters) : 0;
    hubs[at].devices.push({ id: `d${i}`, name: name(i), online: true, link_type, band, signal_dbm: link_type === "wlan" ? -45 - ((i * 7) % 40) : null, wan_access: true });
  }
  return hubs;
}

/** What is drawn, each as [what, x0, y0, x1, y1]: the discs, the names with the line for a state, the cores, the internet. */
function boxes({ pos, net }, width = measure, scale = 1) {
  const out = [["internet", net.x - net.w / 2, net.y - net.h / 2, net.x + net.w / 2, net.y + net.h / 2]];
  for (const { hub, layout, x, y } of pos) {
    const c = layout.core;
    out.push([`core ${hub.id}`, x - c, y - c, x + c, y + c]);
    for (const n of layout.nodes) {
      const [cx, cy, r] = [x + n.x, y + n.y, layout.nr];
      const half = Math.max(...n.label.lines.map((line) => width(line)), width("gesperrt", 11.5)) / 2;
      out.push([`disc ${n.id}`, cx - r, cy - r, cx + r, cy + r]);
      out.push([`name ${n.id}`, cx - half, cy + r + 4, cx + half, cy + r + 4 + (n.label.lines.length + 1) * 14 * scale]);
    }
  }
  return out;
}

/** Whether two of them touch; a core is round, all others are boxes. */
function touch(a, b) {
  if (b[0].startsWith("core")) [a, b] = [b, a];
  if (!a[0].startsWith("core") || b[0].startsWith("core")) return a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4];
  const [x, y] = [(a[1] + a[3]) / 2, (a[2] + a[4]) / 2];
  return Math.hypot(Math.max(b[1] - x, 0, x - b[3]), Math.max(b[2] - y, 0, y - b[4])) < (a[3] - a[1]) / 2;
}

/** Every pair of them that touches. */
function overlaps(result, width, scale) {
  const all = boxes(result, width, scale);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => touch(a, b)).map((b) => `${a[0]} / ${b[0]}`));
}

const arrange = (hubs, width = 1400, more = {}) => orbit.arrange(hubs, { width, height: 800, measure, ...more });
const placed = (result) => result.pos.flatMap((p) => p.layout.nodes.map((n) => n.id));

test("the check for overlaps finds one", () => {
  const result = structuredClone(arrange(sample(36, 1)));
  const [a, b] = result.pos[0].layout.nodes;
  Object.assign(b, { x: a.x, y: a.y });
  assert.ok(overlaps(result).includes(`disc ${a.id} / disc ${b.id}`));
  Object.assign(b, { x: 0, y: 0 });
  assert.ok(overlaps(result).includes(`core box / disc ${b.id}`));
  Object.assign(b, { x: 0, y: result.net.y });
  assert.ok(overlaps(result).includes(`internet / disc ${b.id}`));
});

for (const [devices, repeaters] of [[36, 1], [100, 3], [100, 0], [200, 0], [200, 3]]) {
  test(`no name or disc touches another with ${devices} devices and ${repeaters} repeaters`, () => {
    const hubs = sample(devices, repeaters);
    for (const width of [700, 900, 1400]) {
      const result = arrange(hubs, width);
      assert.equal(new Set(placed(result)).size, devices);
      assert.equal(placed(result).length, devices);
      assert.deepEqual(overlaps(result), []);
    }
  });
}

test("no mix of access points, names and widths makes anything touch", () => {
  for (let k = 0; k < 60; k++) {
    const hubs = sample(1 + ((k * 37) % 140), k % 5, (i) => `${"n".repeat(1 + ((i * k) % 30))}-${"b".repeat((i * 7 + k) % 25)}`);
    const result = arrange(hubs, [500, 700, 900, 1149, 1400, 2200][k % 6]);
    assert.equal(placed(result).length, 1 + ((k * 37) % 140));
    assert.deepEqual(overlaps(result), [], `mix ${k}`);
  }
});

test("the systems keep clear of each other and inside the bounds", () => {
  for (const width of [700, 1400]) {
    const { pos, net, bounds } = arrange([...sample(100, 3), { id: orbit.UNASSIGNED, devices: sample(5, 0)[0].devices.map((d) => ({ ...d, id: `x${d.id}` })) }], width);
    pos.forEach((a, i) => {
      for (const b of pos.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.layout.R + b.layout.R, `${a.hub.id} / ${b.hub.id}`);
      assert.ok(a.x - a.layout.R >= bounds[0] && a.x + a.layout.R <= bounds[2] && a.y - a.layout.R >= bounds[1] && a.y + a.layout.R <= bounds[3]);
      for (const n of a.layout.nodes) assert.ok(Math.hypot(n.x, n.y) < a.layout.R);
    });
    assert.ok(net.y - net.h / 2 >= bounds[1]);
  }
});

test("the internet sits above the box and one repeater hangs on a straight line", () => {
  const seen = new Set();
  for (const width of [700, 900, 1400]) {
    const { pos, net, vertical } = arrange(sample(36, 1), width);
    const [box, rep] = pos;
    seen.add(vertical);
    assert.equal(net.x, box.x);
    assert.ok(net.y + net.h / 2 < box.y - box.layout.R);
    assert.ok(vertical ? rep.x === box.x : rep.y === box.y);
    for (const [trunk, axis] of [[net.trunk, 0], [rep.trunk, vertical ? 0 : 1]]) {
      const across = trunk.match(/-?[\d.]+/g).filter((_, i) => i % 2 === axis);
      assert.deepEqual([...new Set(across.map(Number))], [0], trunk);
    }
  }
  assert.equal(seen.size, 2, "both directions are covered");
});

test("no name lies on the line to the internet or to the repeater", () => {
  for (const width of [700, 1400]) {
    const result = arrange(sample(36, 1), width);
    const [box, rep] = result.pos;
    const lines = [
      ["to the internet", box.x - 5, result.net.y, box.x + 5, box.y],
      ["to the repeater", Math.min(box.x, rep.x) - 5, Math.min(box.y, rep.y) - 5, Math.max(box.x, rep.x) + 5, Math.max(box.y, rep.y) + 5],
    ];
    for (const [what, x0, y0, x1, y1] of boxes(result).filter(([name]) => /^(disc|name)/.test(name)))
      for (const line of lines) assert.ok(x1 <= line[1] || x0 >= line[3] || y1 <= line[2] || y0 >= line[4], `${what} ${line[0]}`);
  }
});

test("devices without a known access point are a circle without a line, and the repeater stays straight", () => {
  const lost = { id: orbit.UNASSIGNED, devices: sample(4, 0)[0].devices.map((d) => ({ ...d, id: `x${d.id}` })) };
  for (const width of [700, 1400]) {
    const result = arrange([...sample(36, 1), lost], width);
    const at = (id) => result.pos.find((p) => p.hub.id === id);
    assert.equal(at(orbit.UNASSIGNED).trunk, null);
    assert.equal(at("box").trunk, null);
    assert.ok(at("rep1").trunk);
    assert.ok(at("rep1").x === 0 || at("rep1").y === 0);
    assert.equal(at(orbit.UNASSIGNED).layout.nodes.length, 4);
    assert.deepEqual(overlaps(result), []);
  }
});

test("nothing breaks without a box, without devices and without a band", () => {
  assert.deepEqual(arrange([]).pos, []);
  const only = arrange([{ id: orbit.UNASSIGNED, devices: sample(3, 0)[0].devices }]);
  assert.equal(only.pos[0].layout.nodes.length, 3);
  assert.equal(only.net.trunk, null);
  assert.deepEqual(arrange(sample(0, 2)).pos.map((p) => p.layout.nodes.length), [0, 0, 0]);
  for (const result of [arrange([]), only]) assert.ok(result.bounds.every(Number.isFinite));
});

test("long names without a joint, empty ones and emoji take their place too", () => {
  const names = ["x".repeat(60), "", "a-b-c-d-e-f-g-h-i-j-k-l-m-n-o-p-q-r-s-t-u-v-w-x-y-z", "😀".repeat(40), '<b>"Tom" & Co</b>', null];
  const result = arrange(sample(60, 1, (i) => names[i % names.length]));
  assert.equal(placed(result).length, 60);
  assert.deepEqual(overlaps(result), []);
  for (const n of result.pos.flatMap((p) => p.layout.nodes)) {
    assert.ok(n.label.lines.length >= 1 && n.label.lines.length <= 3);
    for (const line of n.label.lines) assert.ok(measure(line) <= 104 && line.isWellFormed(), line);
  }
});

test("a name breaks at its joints and is not cut without need", () => {
  const lines = orbit.wrap("Philips TV Schlafzimmer", 104, 3, measure);
  assert.deepEqual(lines, ["Philips TV", "Schlafzimmer"]);
  assert.equal(orbit.wrap("i", 1, 3, measure)[0].length, 1);
});

test("the sectors follow the lines of the layers view, the stronger signal lies further in", () => {
  const devices = Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, name: `Gerät ${i}`, link_type: "wlan", band: i % 2 ? "6ghz" : "5ghz", signal_dbm: -40 - i }));
  const { sectors, nodes, rings } = arrange([{ id: "box", devices }]).pos[0].layout;
  assert.deepEqual(sectors.map((s) => [s.key, s.count]), [["5ghz", 15], ["6ghz", 15]]);
  assert.ok(sectors.every((s) => s.pieces.length));
  assert.ok(rings.length > 1);
  const far = (id) => { const n = nodes.find((x) => x.id === id); return Math.hypot(n.x, n.y); };
  assert.ok(far("w0") < far("w28"));
});

test("a phone gets one circle without names", () => {
  const hub = sample(60, 0)[0];
  const layout = orbit.layoutHub(hub, { label: false, nr: 13, core: 34, cw: 23, strip: 7, r0: 61, dr: 31, step: 3, pad: 3.5, rim: 7, corridors: [Math.PI * 1.5] });
  assert.equal(layout.nodes.length, 60);
  assert.ok(layout.nodes.every((n) => n.label === null));
  layout.nodes.forEach((a, i) => {
    for (const b of layout.nodes.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 26);
  });
});

test("a larger type gets more room", () => {
  const hubs = sample(36, 1);
  const result = arrange(hubs, 1400, { measure: scaled(1.3), scale: 1.3 });
  assert.deepEqual(overlaps(result, scaled(1.3), 1.3), []);
  assert.notEqual(orbit.layoutKey(hubs, 900), orbit.layoutKey(hubs, 900, 1.3));
});

test("a changing signal, mark or order does not move anything", () => {
  const a = sample(36, 2), b = structuredClone(a);
  b[0].devices[0].signal_dbm = -90;
  b[0].devices[0].wan_access = false;
  b[0].devices[1].band = "2_4ghz";
  b[0].devices.reverse();
  assert.equal(orbit.layoutKey(a, 900), orbit.layoutKey(b, 900));
  const spots = (hubs) => arrange(hubs, 900).pos.map((p) => [p.x, p.y, p.layout.nodes]);
  assert.deepEqual(spots(b), spots(a));
  assert.equal(arrange(b, 900).pos[0].hub, b[0], "the view gets the fresh devices");
});

test("another device, access point or width is a new layout, and so is a new name", () => {
  const a = sample(36, 1), key = orbit.layoutKey(a, 900);
  assert.notEqual(orbit.layoutKey(a, 901), key);
  assert.notEqual(orbit.layoutKey(sample(37, 1), 900), key);
  const moved = structuredClone(a);
  moved[1].devices.push(moved[0].devices.pop());
  assert.notEqual(orbit.layoutKey(moved, 900), key);
  arrange(a, 900);
  const renamed = structuredClone(a);
  renamed[0].devices[0].name = "Neuer Name";
  const node = arrange(renamed, 900).pos[0].layout.nodes.find((n) => n.id === renamed[0].devices[0].id);
  assert.deepEqual(node.label.lines, ["Neuer Name"]);
});

/** Points along the trunk of a repeater, curves included. */
function pointsOf(d) {
  const out = [];
  let at = [0, 0];
  for (const [, command, rest] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = rest.trim().split(/\s+/).map(Number);
    const from = at;
    at = n.slice(-2);
    for (let i = 0; i <= 40; i++) {
      const s = i / 40, r = 1 - s;
      if (command === "M") out.push(at);
      else if (command === "L") out.push([0, 1].map((k) => from[k] * r + at[k] * s));
      else out.push([0, 1].map((k) => from[k] * r ** 3 + 3 * n[k] * r * r * s + 3 * n[k + 2] * r * s * s + at[k] * s ** 3));
    }
  }
  return out;
}

test("no trunk to a repeater runs through the internet, also when the box has no device of its own", () => {
  for (const repeaters of [2, 3, 4, 5, 7])
    for (const own of [0, 1, 6])
      for (const width of [700, 900, 1400, 2200])
        for (const scale of [0.9, 1, 1.3]) {
          const hubs = sample(repeaters * 8, repeaters);
          const [box, ...others] = hubs;
          others.forEach((h, i) => h.devices.push(...box.devices.splice(own, i === others.length - 1 ? Infinity : 4)));
          const { pos, net } = arrange(hubs, width, { measure: scaled(scale), scale });
          for (const p of pos.slice(1))
            for (const [x, y] of pointsOf(p.trunk))
              assert.ok(Math.abs(x) > net.w / 2 + 5 || Math.abs(y - net.y) > net.h / 2 + 5, `${p.hub.id}, ${repeaters} repeaters, ${own} at the box, ${width} px, scale ${scale}: ${x} ${y}`);
          assert.equal(pos.length, repeaters + 1);
        }
});

test("names are broken anew once the font has loaded", () => {
  const hubs = sample(36, 1, (i) => `Philips TV Schlafzimmer ${i}`);
  const lines = (measure) => arrange(hubs, 1000, { measure }).pos.flatMap((p) => p.layout.nodes.map((n) => n.label.lines));
  const fallback = lines(scaled(0.8));
  assert.notDeepEqual(lines(scaled(1.2)), fallback);
  assert.deepEqual(lines(scaled(0.8)), fallback);
});
