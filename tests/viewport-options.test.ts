import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultViewportOptions,
  getScreenEffects,
} from "../src/viewportOptions.ts";

test("viewport effects are off by default with independent unit strengths", () => {
  assert.deepEqual(defaultViewportOptions, {
    cullBackfaces: false,
    outline: false,
    outlineColor: "#000000",
    cavity: false,
    ridge: 1,
    valley: 1,
  });
  assert.equal(getScreenEffects(defaultViewportOptions, "material"), undefined);
});

test("screen effects skip diagnostic colors and treat zero cavity strength as off", () => {
  const enabled = { ...defaultViewportOptions, outline: true, cavity: true, ridge: 0, valley: 1.5 };
  assert.equal(getScreenEffects(enabled, "attribute"), undefined);
  for (const mode of ["material", "solid", "flat", "random", "clay", "pearl", "metal", "uv-checker"] as const) {
    assert.deepEqual(getScreenEffects(enabled, mode), {
      outlineColor: "#000000", ridge: 0, valley: 1.5,
    });
  }
  const zero = { ...enabled, ridge: 0, valley: 0 };
  assert.equal(getScreenEffects({ ...zero, outline: false }, "solid"), undefined);
  assert.deepEqual(getScreenEffects(zero, "solid"), {
    outlineColor: "#000000", ridge: 0, valley: 0,
  });
  assert.deepEqual(getScreenEffects({ ...enabled, cavity: false }, "material"),
    getScreenEffects(zero, "material"));
});
