import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Scan, X } from 'lucide-react';
import type { ModelInfo } from './inspect';

export type ImageView = 'uv' | 'texture';
type Part = ModelInfo['parts'][number];
function uvPlot(parts: Part[], layer: string) {
  const path = new Path2D();
  let minU = 0,
    minV = 0,
    maxU = 1,
    maxV = 1;
  for (const part of parts) {
    const geom = part.geometry,
      uv = geom.getAttribute(layer);
    if (!uv) continue;
    const index = geom.index,
      count = index?.count ?? uv.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let corner = 0; corner < 3; corner++) {
        const v = index ? index.getX(i + corner) : i + corner,
          u = uv.getX(v),
          y = uv.getY(v);
        if (!Number.isFinite(u) || !Number.isFinite(y)) continue;
        minU = Math.min(minU, u);
        minV = Math.min(minV, y);
        maxU = Math.max(maxU, u);
        maxV = Math.max(maxV, y);
        if (corner === 0) path.moveTo(u, y);
        else path.lineTo(u, y);
      }
      path.closePath();
    }
  }
  return { path, minU, minV, maxU, maxV };
}
export function ImageViewer({
  info,
  initial,
  selected,
  initialTexture,
  close,
}: {
  info: ModelInfo;
  initial: ImageView;
  selected: string;
  initialTexture?: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(initial),
    [mesh, setMesh] = useState(selected),
    [layer, setLayer] = useState('uv'),
    [texture, setTexture] = useState(
      initialTexture ?? info.textures[0]?.texture.uuid,
    ),
    [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const parts = useMemo(
    () =>
      info.parts.filter((p) => p.uvLayers.length && (!mesh || p.uuid === mesh)),
    [info, mesh],
  );
  const layers = useMemo(
    () => Array.from(new Set(parts.flatMap((p) => p.uvLayers))).sort(),
    [parts],
  );
  const channel = layers.includes(layer) ? layer : layers[0];
  const uv = useMemo(
    () => (view === 'uv' && channel ? uvPlot(parts, channel) : null),
    [view, parts, channel],
  );
  const tex = info.textures.find((t) => t.texture.uuid === texture);
  const image = tex?.texture.image;
  const drawable =
    image instanceof HTMLImageElement ||
    image instanceof ImageBitmap ||
    image instanceof HTMLCanvasElement ||
    image instanceof OffscreenCanvas;
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const scale = (factor: number) =>
    setZoom((z) => Math.min(32, Math.max(0.125, z * factor)));
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
    };
  }, []);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const render = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(2, devicePixelRatio);
      if (!w || !h) return;
      const width = Math.max(1, Math.round(w * d)),
        height = Math.max(1, Math.round(h * d));
      if (el.width !== width) el.width = width;
      if (el.height !== height) el.height = height;
      const ctx = el.getContext('2d')!;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
      if (view === 'texture' && drawable) {
        const s =
          Math.min((w - 32) / image.width, (h - 32) / image.height) * zoom;
        ctx.scale(s, s);
        ctx.imageSmoothingEnabled = s <= 1;
        ctx.drawImage(image, -image.width / 2, -image.height / 2);
      } else if (uv) {
        const s =
          Math.min(
            (w - 36) / (uv.maxU - uv.minU),
            (h - 36) / (uv.maxV - uv.minV),
          ) * zoom;
        ctx.scale(s, -s);
        ctx.translate(-(uv.maxU + uv.minU) / 2, -(uv.maxV + uv.minV) / 2);
        ctx.fillStyle = '#394354';
        ctx.fillRect(0, 0, 1, 1);
        ctx.strokeStyle = '#8796aa';
        ctx.lineWidth = 1 / s;
        ctx.strokeRect(0, 0, 1, 1);
        ctx.strokeStyle = '#92d0ff';
        ctx.lineWidth = 0.75 / s;
        ctx.stroke(uv.path);
      }
    };
    const observer = new ResizeObserver(render);
    observer.observe(el);
    render();
    return () => observer.disconnect();
  }, [uv, view, image, drawable, zoom, pan]);
  const empty = view === 'uv' ? !uv : !drawable;
  return (
    <dialog
      ref={dialog}
      className="image-viewer card"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label="UV 与贴图查看器"
    >
      <header>
        <div className="segments">
          {(['uv', 'texture'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={v === view}
              onClick={() => {
                setView(v);
                reset();
              }}
            >
              {v === 'uv' ? 'UV 视图' : '贴图'}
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
        {view === 'uv' ? (
          <>
            <select
              aria-label="UV 物体"
              value={mesh}
              onChange={(e) => {
                setMesh(e.target.value);
                reset();
              }}
            >
              <option value="">全部物体</option>
              {info.parts.map((p) => (
                <option value={p.uuid} key={p.uuid}>
                  {p.name}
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
                {layers.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            )}
          </>
        ) : (
          tex && (
            <>
              <select
                aria-label="模型贴图"
                value={texture}
                onChange={(e) => {
                  setTexture(e.target.value);
                  reset();
                }}
              >
                {info.textures.map((t) => (
                  <option key={t.texture.uuid} value={t.texture.uuid}>
                    {t.name}
                  </option>
                ))}
              </select>
              <small>
                {tex.width} × {tex.height}
              </small>
            </>
          )
        )}
      </div>
      <div className="image-area">
        <canvas
          ref={canvas}
          aria-label={view === 'uv' ? 'UV 三角网格' : '贴图像素'}
          onWheel={(e) => scale(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setPan((p) => ({ x: p.x + e.movementX, y: p.y + e.movementY }));
          }}
        />
        {empty && (
          <span>
            {view === 'uv'
              ? '当前物体没有 UV 坐标'
              : tex
                ? '此贴图没有可预览的图像'
                : '模型没有贴图'}
          </span>
        )}
      </div>
      <footer>
        <small>
          {view === 'texture'
            ? tex?.uses.join(' / ')
            : channel
              ? 'UV 空间 · 0–1 参考框'
              : ''}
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
    </dialog>
  );
}
