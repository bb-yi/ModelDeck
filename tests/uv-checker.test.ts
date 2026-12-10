import test from "node:test";
import assert from "node:assert/strict";
import {
  createUvCheckerCanvas,
  defaultUvChecker,
  drawUvCheckerTile,
  uvCheckerScales,
} from "../src/uvChecker.ts";

function recordCanvas() {
  const labels: string[] = [];
  const fills = new Set<string>();
  const circles: number[] = [];
  const ctx = {
    fillStyle: "",
    fillRect() { fills.add(this.fillStyle); },
    fillText(text: string) { labels.push(text); },
    arc(_x: number, _y: number, radius: number) { circles.push(radius); },
    beginPath() {}, stroke() {}, moveTo() {}, lineTo() {}, strokeText() {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  return { canvas, labels, fills, circles };
}

test("checker canvases have 64 unique coordinate labels and equal-radius reference circles", () => {
  for (const style of ["color", "gray"] as const) {
    const { canvas, labels, fills, circles } = recordCanvas();
    createUvCheckerCanvas(style, () => canvas as unknown as HTMLCanvasElement);
    assert.equal(canvas.width, 1024);
    assert.equal(canvas.height, 1024);
    assert.deepEqual(new Set(labels), new Set(
      Array.from({ length: 64 }, (_, i) => `${"ABCDEFGH"[i % 8]}${Math.floor(i / 8) + 1}`),
    ));
    assert.equal(labels.length, 64);
    assert.equal(circles.length, 64);
    assert.equal(new Set(circles).size, 1);
    assert.ok(style === "color" ? fills.size > 8 : fills.size === 2);
  }
});

test("2D tiling uses the selected scale and matches both UV origins", (t) => {
  assert.deepEqual(uvCheckerScales, [0.5, 1, 2, 4, 8, 16]);
  assert.deepEqual(defaultUvChecker, { style: "color", scale: 1, lighting: "lit", layer: "uv" });
  const canvas = { width: 1024, height: 1024 } as HTMLCanvasElement;
  const tile = { left: 10, top: 20, width: 200, height: 200 };
  Object.defineProperty(globalThis, "DOMMatrix", {
    configurable: true,
    value: class {
      readonly values: number[];
      constructor(values: number[]) { this.values = values; }
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, "DOMMatrix"));
  for (const topOrigin of [true, false]) {
    const transforms: number[][] = [];
    const fills: number[][] = [];
    const ctx = {
      createPattern(source: HTMLCanvasElement, mode: string) {
        assert.equal(source, canvas);
        assert.equal(mode, "repeat");
        return { setTransform: (transform: { values: number[] }) => transforms.push(transform.values) };
      },
      fillRect(...args: number[]) { fills.push(args); },
    } as unknown as CanvasRenderingContext2D;
    drawUvCheckerTile(ctx, canvas, tile, 0.5, topOrigin);
    drawUvCheckerTile(ctx, canvas, tile, 4, topOrigin, { ...tile, width: 300 });
    assert.deepEqual(transforms, [
      [400 / 1024, 0, 0, 400 / 1024, 10, topOrigin ? 20 : -180],
      [50 / 1024, 0, 0, 50 / 1024, 10, topOrigin ? 20 : 170],
    ]);
    assert.deepEqual(fills, [[10, 20, 200, 200], [10, 20, 300, 200]]);
  }
});
