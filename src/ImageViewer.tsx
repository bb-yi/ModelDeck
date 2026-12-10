import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Columns2, Maximize2, Minus, Plus, Scan, X } from "lucide-react";
import type { ModelInfo } from "./inspect";
import {
  drawUvCheckerTile,
  uvCheckerCanvas,
  type UvCheckerConfig,
  type UvCheckerScale,
} from "./uvChecker";
import { WireColorControls } from "./WireColorControls";
import {
  imageCanvasTransform,
  unitUvBounds,
  type ImageCamera,
  type UvBounds,
} from "./imageTransform";
import {
  formatObjectLabels,
  formatTextureLabel,
  resolveImageTexture,
  resolveUvLayer,
  shouldShowUvLayerSelect,
  uvCheckerTextureId,
  type ImageView,
} from "./workspaceState";

export type { ImageView };
type Part = ModelInfo["parts"][number];
type PreviewImage =
  | HTMLImageElement
  | ImageBitmap
  | HTMLCanvasElement
  | OffscreenCanvas;
type UvRaster = { canvas: HTMLCanvasElement; bounds: UvBounds };
const fitCamera: ImageCamera = { x: 0, y: 0, zoom: 1 };
const rasterSize = 1024;
const checkerLabel = "内置 UV 检查格子图";

function ImageCanvas({
  parts,
  layer,
  image,
  checkerScale,
  view,
  wireColor,
  topOrigin,
  camera,
  zoomBy,
  panBy,
}: {
  parts: Part[];
  layer: string;
  image: PreviewImage | null;
  checkerScale?: UvCheckerScale;
  view: ImageView;
  wireColor: string;
  topOrigin: boolean;
  camera: ImageCamera;
  zoomBy: (factor: number) => void;
  panBy: (x: number, y: number) => void;
}) {
  const output = useRef<HTMLCanvasElement>(null);
  const uv = useRef<UvRaster | null>(null);
  const lineMask = useRef<CanvasRenderingContext2D | null>(null);
  const redraw = useRef<(() => void) | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const showUv = view !== "texture";

  useLayoutEffect(() => {
    if (!showUv || !layer) {
      setProgress(null);
      return;
    }
    const meshes = parts.flatMap(({ geometry }) => {
      const coordinates = geometry.getAttribute(layer);
      if (!coordinates) return [];
      const { index, drawRange } = geometry;
      const count = Math.min(
        drawRange.count,
        (index?.count ?? coordinates.count) - drawRange.start,
      );
      const triangles = Math.floor(count / 3);
      return triangles > 0
        ? [{ coordinates, index, start: drawRange.start, triangles }]
        : [];
    });
    const totalTriangles = meshes.reduce((sum, mesh) => sum + mesh.triangles, 0);
    if (!totalTriangles) {
      setProgress(null);
      return;
    }

    const raster = document.createElement("canvas");
    raster.width = rasterSize;
    raster.height = rasterSize;
    const ctx = raster.getContext("2d")!;
    ctx.lineWidth = 1.5;
    const bounds = { ...unitUvBounds };
    let boundsReady = false;
    let meshIndex = 0;
    let vertexIndex = 0;
    let triangleIndex = 0;
    let completed = 0;
    let lastReport = 0;
    let frame = 0;
    let scaleU = 0;
    let scaleV = 0;

    const step = () => {
      const deadline = performance.now() + 5;
      // Bound the scan as well as the strokes so opening a dense mesh can paint promptly.
      if (!boundsReady) {
        while (meshIndex < meshes.length && performance.now() < deadline) {
          const { coordinates } = meshes[meshIndex];
          const end = Math.min(coordinates.count, vertexIndex + 2048);
          for (; vertexIndex < end; vertexIndex++) {
            const u = coordinates.getX(vertexIndex);
            const v = coordinates.getY(vertexIndex);
            if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
            bounds.minU = Math.min(bounds.minU, u);
            bounds.minV = Math.min(bounds.minV, v);
            bounds.maxU = Math.max(bounds.maxU, u);
            bounds.maxV = Math.max(bounds.maxV, v);
          }
          if (vertexIndex === coordinates.count) {
            meshIndex++;
            vertexIndex = 0;
          }
        }
        if (meshIndex < meshes.length) {
          frame = requestAnimationFrame(step);
          return;
        }
        meshIndex = 0;
        boundsReady = true;
        scaleU = rasterSize / (bounds.maxU - bounds.minU);
        scaleV = rasterSize / (bounds.maxV - bounds.minV);
        uv.current = { canvas: raster, bounds };
      }

      const path = new Path2D();
      let drawn = 0;
      while (
        meshIndex < meshes.length &&
        drawn < 2500 &&
        performance.now() < deadline
      ) {
        const { coordinates, index, start, triangles } = meshes[meshIndex];
        const offset = start + triangleIndex * 3;
        const a = index ? index.getX(offset) : offset;
        const b = index ? index.getX(offset + 1) : offset + 1;
        const c = index ? index.getX(offset + 2) : offset + 2;
        const u0 = coordinates.getX(a),
          v0 = coordinates.getY(a),
          u1 = coordinates.getX(b),
          v1 = coordinates.getY(b),
          u2 = coordinates.getX(c),
          v2 = coordinates.getY(c);
        if ([u0, v0, u1, v1, u2, v2].every(Number.isFinite)) {
          path.moveTo((u0 - bounds.minU) * scaleU, (v0 - bounds.minV) * scaleV);
          path.lineTo((u1 - bounds.minU) * scaleU, (v1 - bounds.minV) * scaleV);
          path.lineTo((u2 - bounds.minU) * scaleU, (v2 - bounds.minV) * scaleV);
          path.closePath();
        }
        triangleIndex++;
        if (triangleIndex === triangles) {
          meshIndex++;
          triangleIndex = 0;
        }
        completed++;
        drawn++;
      }
      ctx.stroke(path);

      if (meshIndex === meshes.length) {
        redraw.current?.();
        setProgress(null);
        return;
      }
      const now = performance.now();
      if (now - lastReport > 80) {
        lastReport = now;
        redraw.current?.();
        setProgress(Math.floor((completed / totalTriangles) * 100));
      }
      frame = requestAnimationFrame(step);
    };
    setProgress(0);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      uv.current = null;
    };
  }, [parts, layer, showUv]);

  useLayoutEffect(() => {
    const el = output.current;
    if (!el) return;
    const ctx = el.getContext("2d")!;
    if (showUv && !lineMask.current) {
      const tinted = document.createElement("canvas");
      tinted.width = tinted.height = rasterSize;
      lineMask.current = tinted.getContext("2d");
    }
    const tint = lineMask.current;
    const render = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(2, devicePixelRatio);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (el.width !== pixelWidth) el.width = pixelWidth;
      if (el.height !== pixelHeight) el.height = pixelHeight;
      ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const raster = showUv ? uv.current : null;
      const imageSize = image ?? { width: 1, height: 1 };
      const { tile, uv: area } = imageCanvasTransform(
        { width, height },
        imageSize,
        raster?.bounds ?? unitUvBounds,
        topOrigin,
        camera,
      );
      if (image && view !== "uv") {
        ctx.imageSmoothingEnabled = tile.width <= image.width;
        if (checkerScale && image instanceof HTMLCanvasElement) {
          drawUvCheckerTile(ctx, image, tile, checkerScale, topOrigin, area);
        } else {
          ctx.drawImage(image, tile.left, tile.top, tile.width, tile.height);
        }
      }
      if (showUv && layer) {
        ctx.strokeStyle = "#78818d";
        ctx.lineWidth = 1;
        ctx.strokeRect(tile.left, tile.top, tile.width, tile.height);
      }
      if (raster && tint) {
        // Color the cached alpha mask without rescanning the geometry.
        tint.clearRect(0, 0, rasterSize, rasterSize);
        tint.drawImage(raster.canvas, 0, 0);
        tint.globalCompositeOperation = "source-in";
        tint.fillStyle = wireColor;
        tint.fillRect(0, 0, rasterSize, rasterSize);
        tint.globalCompositeOperation = "source-over";
        // The cached linework increases downward with V. Reflect it for bottom-origin UVs.
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.translate(area.left, area.top + (topOrigin ? 0 : area.height));
        ctx.scale(1, topOrigin ? 1 : -1);
        ctx.drawImage(tint.canvas, 0, 0, area.width, area.height);
        ctx.restore();
      }
    };
    redraw.current = render;
    const observer = new ResizeObserver(render);
    observer.observe(el);
    render();
    return () => observer.disconnect();
  }, [image, checkerScale, view, wireColor, showUv, topOrigin, camera, parts, layer]);

  let missing = "";
  if (showUv && !layer) missing = "所选物体没有 UV 坐标";
  if (view !== "uv" && !image) {
    const notice = "没有可预览的贴图";
    missing = missing ? `${missing} · ${notice}` : notice;
  }

  return (
    <div className="image-area">
      <canvas
        ref={output}
        aria-label="UV 与贴图预览"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            panBy(e.movementX, e.movementY);
        }}
      />
      {missing && <small className="image-notice">{missing}</small>}
      {progress !== null && (
        <small className="uv-progress">正在绘制 UV · {progress}%</small>
      )}
    </div>
  );
}

export function ImageViewer({
  info,
  view,
  setView,
  selected: mesh,
  requestedTexture,
  requestId,
  topOrigin,
  checker,
  preferChecker,
  setCheckerLayer,
  wireColor,
  setWireColor,
  maximized,
  toggleMaximize,
  sidebarOpen,
  close,
  selectObject,
}: {
  info: ModelInfo;
  view: ImageView;
  setView: (view: ImageView) => void;
  selected: string;
  requestedTexture?: string;
  requestId: number;
  topOrigin: boolean;
  checker: UvCheckerConfig;
  preferChecker: boolean;
  setCheckerLayer: (layer: string) => void;
  wireColor: string;
  setWireColor: (color: string) => void;
  maximized: boolean;
  toggleMaximize: () => void;
  sidebarOpen: boolean;
  close: () => void;
  selectObject: (uuid: string) => void;
}) {
  const [layer, setLayer] = useState("uv");
  const [texture, setTexture] = useState({
    mesh,
    uuid: requestedTexture ?? "",
  });
  const [camera, setCamera] = useState(fitCamera);
  const lastRequest = useRef(requestId);
  const lastMesh = useRef(mesh);

  const parts = useMemo(
    () =>
      info.parts.filter((p) => p.uvLayers.length && (!mesh || p.uuid === mesh)),
    [info, mesh],
  );
  const selectedPart = info.parts.find((part) => part.uuid === mesh);
  const layers = selectedPart?.uvLayers ?? info.uvLayers;
  const channel = preferChecker ? checker.layer : resolveUvLayer(layers, layer);
  const hasChannel = layers.includes(channel);
  const objectLabels = useMemo(
    () => formatObjectLabels(info.parts.map((part) => part.name), 22),
    [info],
  );
  const selectedPartLabel = selectedPart
    ? (objectLabels[info.parts.indexOf(selectedPart)] ?? selectedPart.name)
    : "";
  const textures = useMemo(
    () =>
      info.textures
        .filter(
          (item) =>
            !selectedPart ||
            selectedPart.textureIds.includes(item.texture.uuid),
        )
        .sort(
          (first, second) => texturePriority(second) - texturePriority(first),
        ),
    [info, selectedPart],
  );
  const choice = resolveImageTexture(
    textures,
    preferChecker,
    texture.mesh === mesh ? texture.uuid : undefined,
  );
  const builtIn = choice === uvCheckerTextureId;
  const tex = builtIn ? undefined : choice;
  const source = builtIn ? uvCheckerCanvas(checker.style) : tex?.texture.image;
  const image =
    (source instanceof HTMLImageElement && source.complete && source.naturalWidth > 0) ||
    source instanceof ImageBitmap ||
    source instanceof HTMLCanvasElement ||
    source instanceof OffscreenCanvas
      ? source
      : null;

  const reset = () => setCamera(fitCamera);
  const scale = (factor: number) =>
    setCamera((current) => ({
      ...current,
      zoom: Math.min(16, Math.max(0.25, current.zoom * factor)),
    }));
  const pan = (x: number, y: number) =>
    setCamera((current) => ({
      ...current,
      x: current.x + x,
      y: current.y + y,
    }));

  useLayoutEffect(() => {
    const requestChanged = requestId !== lastRequest.current;
    const meshChanged = mesh !== lastMesh.current;
    if (requestChanged) {
      lastRequest.current = requestId;
      lastMesh.current = mesh;
      setCamera(fitCamera);
      setTexture({ mesh, uuid: requestedTexture ?? "" });
      return;
    }
    if (meshChanged) {
      lastMesh.current = mesh;
      setCamera(fitCamera);
      setTexture({ mesh, uuid: "" });
    }
  }, [mesh, requestId, requestedTexture]);

  const showObjectSelect = !sidebarOpen && info.parts.length > 0;
  const showScopeChip = sidebarOpen && Boolean(selectedPart);
  const showUvSelect = view !== "texture" && shouldShowUvLayerSelect(layers) && hasChannel;
  const showUvBadge = view !== "texture" && layers.length === 1 && hasChannel;
  const showTextureSelect = view !== "uv";

  const textureTooltip = builtIn ? checkerLabel : tex
    ? `${tex.name}${tex.uses.length ? `\n${tex.uses.join(" / ")}` : ""}`
    : undefined;

  return (
    <section
      className={"image-viewer " + (maximized ? "maximized" : "split")}
      aria-label="UV 与贴图查看器"
      tabIndex={-1}
    >
      <header className="image-header">
        <div className="image-title">
          <b>UV 与贴图</b>
        </div>
        <div className="segments image-mode-segments">
          {(["both", "uv", "texture"] as const).map((item) => (
            <button
              key={item}
              aria-pressed={view === item}
              onClick={() => {
                setView(item);
                reset();
              }}
            >
              {item === "both"
                ? "UV + 贴图"
                : item === "uv"
                  ? "仅 UV"
                  : "仅贴图"}
            </button>
          ))}
        </div>
        <div className="image-header-actions">
          <button
            className="icon-button"
            aria-label={maximized ? "恢复 3D 分屏" : "最大化为纯 2D 视图"}
            title={maximized ? "恢复 3D + UV 分屏" : "最大化为纯 2D 视图"}
            aria-pressed={maximized}
            onClick={toggleMaximize}
          >
            {maximized ? <Columns2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button
            className="icon-button"
            aria-label="关闭图像查看器"
            title="关闭 UV / 贴图 (Esc)"
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
      </header>
      <div className="image-options">
        {showScopeChip && selectedPart && (
          <span
            className="scope-chip"
            title={`当前物体：${selectedPart.name}（点击 × 查看全部物体）`}
            data-full-name={selectedPart.name}
          >
            <Box size={12} />
            <span>{selectedPartLabel}</span>
            <button
              type="button"
              aria-label="查看全部物体"
              title="返回全部物体"
              onClick={() => selectObject("")}
            >
              <X size={11} />
            </button>
          </span>
        )}
        {showObjectSelect && (
          <select
            className="object-select"
            aria-label="UV 物体"
            value={mesh}
            title={selectedPart?.name ?? "全部物体"}
            onChange={(e) => selectObject(e.target.value)}
          >
            <option value="">全部物体</option>
            {info.parts.map((part, partIndex) => (
              <option value={part.uuid} key={part.uuid} title={part.name}>
                {objectLabels[partIndex] ?? part.name}
              </option>
            ))}
          </select>
        )}
        {showUvSelect && (
          <select
            className="uv-layer-select"
            aria-label="UV 层"
            value={channel}
            onChange={(e) => {
              if (preferChecker) setCheckerLayer(e.target.value);
              else setLayer(e.target.value);
              reset();
            }}
          >
            {layers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        )}
        {showUvBadge && (
          <span className="uv-layer-badge" title={`当前 UV 通道：${channel}`}>
            {channel}
          </span>
        )}
        {showTextureSelect && (
          <select
            className="texture-select"
            aria-label="模型贴图"
            title={textureTooltip}
            value={builtIn ? uvCheckerTextureId : tex?.texture.uuid}
            onChange={(e) => setTexture({ mesh, uuid: e.target.value })}
          >
            <option value={uvCheckerTextureId}>{checkerLabel}</option>
            {textures.map((item) => (
              <option
                key={item.texture.uuid}
                value={item.texture.uuid}
                title={`${item.name}${item.uses.length ? ` · ${item.uses.join(" / ")}` : ""}`}
              >
                {formatTextureLabel(item.name)}
              </option>
            ))}
          </select>
        )}
        {view !== "texture" && (
          <WireColorControls color={wireColor} onChange={setWireColor} compact />
        )}
      </div>
      <ImageCanvas
        parts={parts}
        layer={hasChannel ? channel : ""}
        image={image}
        checkerScale={builtIn ? checker.scale : undefined}
        view={view}
        wireColor={wireColor}
        topOrigin={topOrigin}
        camera={camera}
        zoomBy={scale}
        panBy={pan}
      />
      <footer className="image-footer">
        <small className="image-meta" title={textureTooltip}>
          {view !== "uv" && image
            ? `${image.width} × ${image.height}`
            : "拖动平移 · 滚轮缩放"}
        </small>
        <div className="image-zoom-controls">
          <button
            className="icon-button"
            aria-label="缩小图像"
            title="缩小"
            onClick={() => scale(1 / 1.25)}
          >
            <Minus size={14} />
          </button>
          <output>{Math.round(camera.zoom * 100)}%</output>
          <button
            className="icon-button"
            aria-label="放大图像"
            title="放大"
            onClick={() => scale(1.25)}
          >
            <Plus size={14} />
          </button>
          <button
            className="icon-button"
            aria-label="图像适应窗口"
            title="适应画布"
            onClick={reset}
          >
            <Scan size={14} />
          </button>
        </div>
      </footer>
    </section>
  );
}

function texturePriority(texture: ModelInfo["textures"][number]) {
  if (/diffuse|albedo|base.?color/i.test(texture.name)) return 2;
  if (texture.uses.some((use) => use.endsWith(" · map"))) return 1;
  return 0;
}
