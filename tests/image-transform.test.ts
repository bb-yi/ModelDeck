import test from "node:test";
import assert from "node:assert/strict";
import { imageCanvasTransform, unitUvBounds } from "../src/imageTransform.ts";

const viewport = { width: 1000, height: 700 };
const origin = { x: 0, y: 0, zoom: 1 };

test("fits a landscape texture without stretching its aspect ratio", () => {
  const rect = imageCanvasTransform(
    viewport,
    { width: 2048, height: 1024 },
    unitUvBounds,
    false,
    origin,
  );
  const expected = { left: 12, top: 106, width: 976, height: 488 };
  assert.deepEqual(rect, { tile: expected, uv: expected });
});

test("fits a portrait texture and applies zoom from the viewport center before pan", () => {
  const rect = imageCanvasTransform(
    viewport,
    { width: 512, height: 1024 },
    unitUvBounds,
    false,
    { x: 31, y: -17, zoom: 2 },
  );
  const expected = { left: 193, top: -343, width: 676, height: 1352 };
  assert.deepEqual(rect, { tile: expected, uv: expected });
});

test("fits out-of-tile UVs on the side implied by the model's V origin", () => {
  const bounds = { minU: -1, minV: -0.25, maxU: 1, maxV: 2 };
  const image = { width: 2, height: 1 };
  const uv = { left: 12, top: 75.5, width: 976, height: 549 };
  assert.deepEqual(
    imageCanvasTransform(viewport, image, bounds, true, origin),
    { uv, tile: { left: 500, top: 136.5, width: 488, height: 244 } },
  );
  assert.deepEqual(
    imageCanvasTransform(viewport, image, bounds, false, origin),
    { uv, tile: { left: 500, top: 319.5, width: 488, height: 244 } },
  );
});
