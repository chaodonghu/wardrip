import assert from "node:assert/strict";
import test from "node:test";
import { matchesSearch } from "../src/gallery-search.mjs";

const types = { lowerbody: { label: "Bottoms" }, wholebody_up: { label: "Jackets" } };
const pants = {
  name: "Model 42", part: "lowerbody", color: "#141512", secondaryColor: "#B9A54F",
  tags: ["cargo pants", "textured", "compass badge"],
};
const jacket = { name: "Arc’teryx Gamma", part: "wholebody_up", color: "#1c253e", tags: ["hooded"] };

test("both swatches and generated details are searchable without color words in the title", () => {
  for (const query of ["black cargo", "gold badge", "black gold bottoms", "#b9a54f", "141512"]) {
    assert.ok(matchesSearch(query, [pants], types), query);
  }
  for (const query of ["red", "green cargo", "#b9a54e"]) {
    assert.equal(matchesSearch(query, [pants], types), false, query);
  }
});

test("outfit searches combine the outfit name and the pieces' colors, tags and categories", () => {
  const outfit = [{ name: "Weekend" }, jacket, pants];
  assert.ok(matchesSearch("weekend navy jackets gold cargo", outfit, types));
  assert.ok(matchesSearch("arcteryx gamna blue", outfit, types));
  assert.equal(matchesSearch("weekend orange", outfit, types), false);
});

test("older pieces with only a palette or missing colors remain searchable", () => {
  const pieces = [{ name: "Hoodie", palette: ["#888888", null, "invalid"] }, { name: "Sneakers" }];
  assert.ok(matchesSearch("grey hoodie", pieces, types));
  assert.ok(matchesSearch("gray", pieces, types));
  assert.ok(matchesSearch("sneakers", pieces, types));
  assert.ok(matchesSearch("", pieces, types));
  assert.equal(matchesSearch("black", pieces, types), false);
});
