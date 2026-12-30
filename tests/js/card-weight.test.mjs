// The card is registered on every page of Home Assistant: what it imports, everyone loads.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const base = new URL("../../custom_components/fritzbox_network/frontend/", import.meta.url);

function imported(name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  const source = readFileSync(new URL(name, base), "utf8");
  for (const [, next] of source.matchAll(/^(?:import|export)\b[^;]*?from\s+"\.\/([^"]+)"/gms)) {
    imported(next, seen);
  }
  return seen;
}

test("the card does not load the texts of the panel", () => {
  const files = imported("fritzbox-network-topology-card.js");
  assert.ok(files.has("shared.js"), "the walk follows the imports");
  assert.ok(!files.has("texts.js"), [...files].join(", "));
});
