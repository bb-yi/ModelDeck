export type UvBounds = {
  minU: number;
  minV: number;
  maxU: number;
  maxV: number;
};

export type ImageCamera = { x: number; y: number; zoom: number };
type Size = { width: number; height: number };
export type ImageRect = Size & { left: number; top: number };

export const unitUvBounds: Readonly<UvBounds> = {
  minU: 0,
  minV: 0,
  maxU: 1,
  maxV: 1,
};

export function imageCanvasTransform(
  viewport: Size,
  image: Size,
  bounds: UvBounds,
  topOrigin: boolean,
  camera: ImageCamera,
): { tile: ImageRect; uv: ImageRect } {
  const spanU = bounds.maxU - bounds.minU;
  const spanV = bounds.maxV - bounds.minV;
  const scale =
    Math.min(
      Math.max(1, viewport.width - 24) / (spanU * image.width),
      Math.max(1, viewport.height - 24) / (spanV * image.height),
    ) * camera.zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  const uvWidth = spanU * width;
  const uvHeight = spanV * height;
  const uvLeft = (viewport.width - uvWidth) / 2 + camera.x;
  const uvTop = (viewport.height - uvHeight) / 2 + camera.y;

  return {
    tile: {
      left: uvLeft - bounds.minU * width,
      top: uvTop - (topOrigin ? bounds.minV : 1 - bounds.maxV) * height,
      width,
      height,
    },
    uv: { left: uvLeft, top: uvTop, width: uvWidth, height: uvHeight },
  };
}
