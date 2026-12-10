import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Scan, X } from "lucide-react";
import type { ModelInfo } from "./inspect";

export type ImageView = "both" | "uv" | "texture";
type Part = ModelInfo["parts"][number];
const rasterSize = 1024;

function uvBounds(parts: Part[], layer: string) {
  let minU = 0,
    minV = 0,
    maxU = 1,
    maxV = 1;
  for (const part of parts) {
    const uv = part.geometry.getAttribute(layer);
    if (!uv) continue;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      minU = Math.min(minU, u);
      minV = Math.min(minV, v);
      maxU = Math.max(maxU, u);
      maxV = Math.max(maxV, v);
    }
  }
  return { minU, minV, maxU, maxV };
}

function UvPane({
  parts,
  layer,
  zoom,
  zoomBy,
}: {
  parts: Part[];
  layer: string;
  zoom: number;
  zoomBy: (factor: number) => void;
}) {
  const output = useRef<HTMLCanvasElement>(null),
    raster = useRef<HTMLCanvasElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 }),
    [progress, setProgress] = useState<number | null>(null);
  const bounds = useMemo(() => uvBounds(parts, layer), [parts, layer]);
  const totalTriangles = useMemo(
    () =>
      parts.reduce((total, part) => {
        const geometry = part.geometry,
          uv = geometry.getAttribute(layer),
          count = Math.min(
            geometry.drawRange.count,
            geometry.index?.count ?? uv?.count ?? 0,
          );
        return total + Math.floor(count / 3);
      }, 0),
    [parts, layer],
  );

  useEffect(() => {
    const target = raster.current;
    if (!target || !totalTriangles) {
      setProgress(null);
      return;
    }
    let cancelled = false,
      frame = 0,
      completed = 0,
      partIndex = 0,
      triangleIndex = 0,
      lastReport = 0;
    const size = rasterSize,
      spanU = Math.max(bounds.maxU - bounds.minU, 1),
      spanV = Math.max(bounds.maxV - bounds.minV, 1),
      scale = Math.min((size - 48) / spanU, (size - 48) / spanV),
      ctx = target.getContext("2d")!;
    target.width = size;
    target.height = size;
    ctx.fillStyle = "#252b34";
    ctx.fillRect(0, 0, size, size);
    const offsetX = (size - spanU * scale) / 2,
      offsetY = (size - spanV * scale) / 2,
      point = (u: number, v: number) => [
        offsetX + (u - bounds.minU) * scale,
        size - offsetY - (v - bounds.minV) * scale,
      ];
    ctx.strokeStyle = "#b7c4d4";
    ctx.lineWidth = 1.5;
    const [left, top] = point(0, 1);
    ctx.strokeRect(left, top, scale, scale);
    ctx.strokeStyle = "#92d0ff";
    const step = () => {
      if (cancelled) return;
      const path = new Path2D(),
        deadline = performance.now() + 7;
      let drawn = 0;
      while (
        partIndex < parts.length &&
        drawn < 5000 &&
        performance.now() < deadline
      ) {
        const geometry = parts[partIndex].geometry,
          uv = geometry.getAttribute(layer),
          index = geometry.index,
          count = Math.min(
            geometry.drawRange.count,
            index?.count ?? uv?.count ?? 0,
          );
        if (!uv || triangleIndex + 2 >= count) {
          partIndex++;
          triangleIndex = 0;
          continue;
        }
        const first = index ? index.getX(triangleIndex) : triangleIndex,
          second = index ? index.getX(triangleIndex + 1) : triangleIndex + 1,
          third = index ? index.getX(triangleIndex + 2) : triangleIndex + 2,
          u0 = uv.getX(first),
          v0 = uv.getY(first),
          u1 = uv.getX(second),
          v1 = uv.getY(second),
          u2 = uv.getX(third),
          v2 = uv.getY(third);
        if ([u0, v0, u1, v1, u2, v2].every(Number.isFinite)) {
          const p0 = point(u0, v0),
            p1 = point(u1, v1),
            p2 = point(u2, v2);
          path.moveTo(p0[0], p0[1]);
          path.lineTo(p1[0], p1[1]);
          path.lineTo(p2[0], p2[1]);
          path.closePath();
        }
        triangleIndex += 3;
        completed++;
        drawn++;
      }
      ctx.stroke(path);
      const now = performance.now();
      if (now - lastReport > 80) {
        lastReport = now;
        setProgress(
          Math.min(100, Math.round((completed / totalTriangles) * 100)),
        );
      }
      if (partIndex < parts.length) frame = requestAnimationFrame(step);
      else setProgress(null);
    };
    setProgress(0);
    frame = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [parts, layer, bounds, totalTriangles]);

  useEffect(() => {
    const el = output.current;
    if (!el) return;
    const render = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(2, devicePixelRatio);
      if (!w || !h) return;
      el.width = Math.max(1, Math.round(w * d));
      el.height = Math.max(1, Math.round(h * d));
      const ctx = el.getContext("2d")!;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.fillStyle = "#252b34";
      ctx.fillRect(0, 0, w, h);
      if (!raster.current) return;
      const fit = Math.min((w - 24) / rasterSize, (h - 24) / rasterSize) * zoom;
      ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
      ctx.drawImage(
        raster.current,
        (-rasterSize * fit) / 2,
        (-rasterSize * fit) / 2,
        rasterSize * fit,
        rasterSize * fit,
      );
    };
    const observer = new ResizeObserver(render);
    observer.observe(el);
    render();
    return () => observer.disconnect();
  }, [zoom, pan, progress, parts, layer]);

  return (
    <div className="uv-canvas-wrap">
      <canvas ref={raster} className="uv-raster" aria-hidden="true" />
      <canvas
        ref={output}
        aria-label="UV 三角网格"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            setPan((p) => ({ x: p.x + e.movementX, y: p.y + e.movementY }));
        }}
      />
      {progress !== null && (
        <small className="uv-progress">正在绘制 UV · {progress}%</small>
      )}
    </div>
  );
}

function TexturePane({
  image,
  zoom,
  zoomBy,
}: {
  image: CanvasImageSource | null;
  zoom: number;
  zoomBy: (factor: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const render = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(2, devicePixelRatio);
      if (!w || !h) return;
      el.width = Math.max(1, Math.round(w * d));
      el.height = Math.max(1, Math.round(h * d));
      const ctx = el.getContext("2d")!;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (!image) return;
      const { width, height } = image as CanvasImageSource & {
        width: number;
        height: number;
      };
      if (!width || !height) return;
      const scale = Math.min((w - 24) / width, (h - 24) / height) * zoom;
      ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
      ctx.scale(scale, scale);
      ctx.imageSmoothingEnabled = scale <= 1;
      ctx.drawImage(image, -width / 2, -height / 2);
    };
    const observer = new ResizeObserver(render);
    observer.observe(el);
    render();
    return () => observer.disconnect();
  }, [image, zoom, pan]);
  return (
    <div className="texture-canvas-wrap">
      <canvas
        ref={canvas}
        aria-label="模型贴图像素"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            setPan((p) => ({ x: p.x + e.movementX, y: p.y + e.movementY }));
        }}
      />
    </div>
  );
}

export function ImageViewer({
  info,
  initial,
  selected,
  initialTexture,
  close,
  selectObject,
}: {
  info: ModelInfo;
  initial: ImageView;
  selected: string;
  initialTexture?: string;
  close: () => void;
  selectObject: (uuid: string) => void;
}) {
  const [view, setView] = useState(initial),
    [layer, setLayer] = useState("uv"),
    [texture, setTexture] = useState(initialTexture ?? ""),
    [zoom, setZoom] = useState(1);
  const mesh = selected;
  useEffect(() => setZoom(1), [mesh]);
  const parts = useMemo(
    () =>
      info.parts.filter((p) => p.uvLayers.length && (!mesh || p.uuid === mesh)),
    [info, mesh],
  );
  const layers = useMemo(
    () => Array.from(new Set(parts.flatMap((p) => p.uvLayers))).sort(),
    [parts],
  );
  const channel = layers.includes(layer) ? layer : (layers[0] ?? "");
  const selectedPart = info.parts.find((part) => part.uuid === mesh);
  const textures = useMemo(
    () =>
      (selectedPart?.textureIds.length
        ? info.textures.filter((item) =>
            selectedPart.textureIds.includes(item.texture.uuid),
          )
        : selectedPart
          ? []
          : info.textures
      ).sort(
        (first, second) => texturePriority(second) - texturePriority(first),
      ),
    [info, mesh, selectedPart],
  );
  const tex =
    textures.find((item) => item.texture.uuid === texture) ?? textures[0];
  useEffect(() => {
    if (texture !== (tex?.texture.uuid ?? ""))
      setTexture(tex?.texture.uuid ?? "");
  }, [texture, tex]);
  const source = tex?.texture.image;
  const image =
    source instanceof HTMLImageElement ||
    source instanceof ImageBitmap ||
    source instanceof HTMLCanvasElement ||
    source instanceof OffscreenCanvas
      ? source
      : null;
  const reset = () => setZoom(1);
  const scale = (factor: number) =>
    setZoom((z) => Math.min(16, Math.max(0.25, z * factor)));
  useLayoutEffect(() => {
    const area = document.querySelector<HTMLElement>(".image-viewer");
    if (!area) return;
    area.focus();
  }, []);

  return (
    <section
      className="image-viewer card"
      role="dialog"
      aria-label="UV 与贴图查看器"
      tabIndex={-1}
    >
      <header>
        <div className="image-title">
          <b>UV 与贴图</b>
          <small>{mesh ? selectedPart?.name : "全部物体"}</small>
        </div>
        <div className="segments">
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
        <button
          className="icon-button"
          aria-label="关闭图像查看器"
          onClick={close}
        >
          <X size={17} />
        </button>
      </header>
      <div className="image-options">
        {view !== "texture" && (
          <>
            <select
              aria-label="UV 物体"
              value={mesh}
              onChange={(e) => {
                selectObject(e.target.value);
                reset();
              }}
            >
              <option value="">全部物体</option>
              {info.parts.map((part) => (
                <option value={part.uuid} key={part.uuid}>
                  {part.name}
                </option>
              ))}
            </select>
            {channel && (
              <select
                aria-label="UV 层"
                value={channel}
                onChange={(e) => {
                  setLayer(e.target.value);
                  reset();
                }}
              >
                {layers.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            )}
          </>
        )}
        {view !== "uv" && (
          <select
            aria-label="模型贴图"
            value={tex?.texture.uuid ?? ""}
            onChange={(e) => setTexture(e.target.value)}
            disabled={!textures.length}
          >
            {textures.map((item) => (
              <option key={item.texture.uuid} value={item.texture.uuid}>
                {item.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className={"image-panes " + (view === "both" ? "" : "single")}>
        {view !== "texture" && (
          <section className="image-pane" key={`uv-${mesh}`}>
            <header>
              <b>UV 展开</b>
              <span>{channel || "无 UV"}</span>
            </header>
            <div className="image-area uv-area">
              {channel ? (
                <UvPane
                  parts={parts}
                  layer={channel}
                  zoom={zoom}
                  zoomBy={scale}
                />
              ) : (
                <span>所选物体没有 UV 坐标</span>
              )}
            </div>
          </section>
        )}
        {view !== "uv" && (
          <section className="image-pane" key={`texture-${mesh}`}>
            <header>
              <b>贴图预览</b>
              <span>{tex ? `${tex.width} × ${tex.height}` : "无贴图"}</span>
            </header>
            <div className="image-area texture-area">
              {image ? (
                <TexturePane image={image} zoom={zoom} zoomBy={scale} />
              ) : (
                <span>
                  {mesh ? "所选物体没有贴图" : "此贴图没有可预览的图像"}
                </span>
              )}
            </div>
          </section>
        )}
      </div>
      <footer>
        <small>
          {view === "both"
            ? "拖动平移 · 滚轮缩放 · 贴图按物体关联筛选"
            : (tex?.uses.join(" / ") ?? "UV 空间 · 0–1 参考框")}
        </small>
        <button aria-label="缩小图像" onClick={() => scale(1 / 1.25)}>
          <Minus size={14} />
        </button>
        <output>{Math.round(zoom * 100)}%</output>
        <button aria-label="放大图像" onClick={() => scale(1.25)}>
          <Plus size={14} />
        </button>
        <button aria-label="图像适应窗口" onClick={reset}>
          <Scan size={15} />
        </button>
      </footer>
    </section>
  );
}

function texturePriority(texture: ModelInfo["textures"][number]) {
  if (/diffuse|albedo|base.?color/i.test(texture.name)) return 2;
  if (texture.uses.some((use) => use.endsWith(" · map"))) return 1;
  return 0;
}
