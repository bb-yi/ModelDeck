import type { ImageRect } from "./imageTransform";

export const uvCheckerScales = [0.5, 1, 2, 4, 8, 16] as const;
export const uvCheckerStyles = [
  { value: "color", label: "彩色坐标格" },
  { value: "gray", label: "灰阶棋盘格" },
] as const;
export const uvCheckerLighting = [
  { value: "lit", label: "带立体明暗" },
  { value: "flat", label: "纯平面无光照" },
] as const;

export type UvCheckerScale = (typeof uvCheckerScales)[number];
type UvCheckerStyle = (typeof uvCheckerStyles)[number]["value"];

export interface UvCheckerConfig {
  style: UvCheckerStyle;
  scale: UvCheckerScale;
  lighting: (typeof uvCheckerLighting)[number]["value"];
  layer: string;
}

export const defaultUvChecker: UvCheckerConfig = {
  style: "color",
  scale: 1,
  lighting: "lit",
  layer: "uv",
};

const checkerSize = 1024;
const gridSize = 8;
const cellSize = checkerSize / gridSize;
const subcellSize = cellSize / 4;
const rowHues = [347, 24, 49, 102, 158, 196, 228, 282];
const canvases = new Map<UvCheckerStyle, HTMLCanvasElement>();

export function createUvCheckerCanvas(
  style: UvCheckerStyle,
  createCanvas = () => document.createElement("canvas"),
) {
  const canvas = createCanvas();
  canvas.width = canvas.height = checkerSize;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 32px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const x = col * cellSize;
      const y = row * cellSize;
      const hue = rowHues[row] + (col - 3.5) * 4;
      for (let sub = 0; sub < 16; sub++) {
        const u = sub % 4;
        const v = Math.floor(sub / 4);
        const light = (u + v + row + col) % 2 === 0;
        ctx.fillStyle = style === "gray"
          ? (light ? "#ececec" : "#929292")
          : `hsl(${hue} 57% ${light ? 80 : 60}%)`;
        ctx.fillRect(x + u * subcellSize, y + v * subcellSize, subcellSize, subcellSize);
      }

      ctx.strokeStyle = "#263040";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + cellSize);
      ctx.lineTo(x + 1, y + 1);
      ctx.lineTo(x + cellSize, y + 1);
      ctx.stroke();

      const centerX = x + cellSize / 2;
      const centerY = y + cellSize / 2;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 43, 0, 2 * Math.PI);
      for (const direction of [-1, 1]) {
        ctx.moveTo(centerX + direction * 43, centerY);
        ctx.lineTo(centerX + direction * 53, centerY);
        ctx.moveTo(centerX, centerY + direction * 43);
        ctx.lineTo(centerX, centerY + direction * 53);
      }
      ctx.moveTo(centerX - 5, centerY - 49);
      ctx.lineTo(centerX, centerY - 54);
      ctx.lineTo(centerX + 5, centerY - 49);
      ctx.stroke();

      const label = `${"ABCDEFGH"[col]}${gridSize - row}`;
      ctx.strokeStyle = "#fcfcfc";
      ctx.lineWidth = 4;
      ctx.strokeText(label, centerX, centerY + 1);
      ctx.fillStyle = "#182130";
      ctx.fillText(label, centerX, centerY + 1);
    }
  }
  return canvas;
}

export function uvCheckerCanvas(style: UvCheckerStyle) {
  let canvas = canvases.get(style);
  if (!canvas) {
    canvas = createUvCheckerCanvas(style);
    canvases.set(style, canvas);
  }
  return canvas;
}

export function drawUvCheckerTile(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  tile: ImageRect,
  scale: UvCheckerScale,
  topOrigin: boolean,
  area: ImageRect = tile,
) {
  const pattern = ctx.createPattern(canvas, "repeat")!;
  const repeatHeight = tile.height / scale;
  const y = topOrigin ? tile.top : tile.top + tile.height - repeatHeight;
  pattern.setTransform(new DOMMatrix([
    tile.width / (scale * canvas.width), 0,
    0, repeatHeight / canvas.height,
    tile.left, y,
  ]));
  ctx.fillStyle = pattern;
  ctx.fillRect(area.left, area.top, area.width, area.height);
}
