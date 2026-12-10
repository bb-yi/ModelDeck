import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultWireColor,
  readWireColor,
  saveWireColor,
  wireColorKey,
} from "../src/wireSettings.ts";

test("wire color defaults to black for an existing profile and rejects invalid stored RGB values", () => {
  const storage = { getItem: (key: string) => key === "wire-color" ? "#92d0ff" : null };
  assert.equal(defaultWireColor, "#000000");
  assert.equal(readWireColor(storage), "#000000");
  for (const invalid of ["black", "#abc", "#12345678", "#g00000", "#123456\n"]) {
    assert.equal(readWireColor({ getItem: () => invalid }), "#000000");
  }
});

test("wire color saves normalized six-digit hex under its own key and round trips", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  saveWireColor(storage, "#EC4899");
  assert.equal(values.get(wireColorKey), "#ec4899");
  assert.equal(readWireColor(storage), "#ec4899");
  saveWireColor(storage, "#ec4899ff");
  assert.equal(readWireColor(storage), "#ec4899");
});
