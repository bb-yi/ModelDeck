import {
  AlertTriangle,
  Crosshair,
  Diamond,
  Grid2X2,
  PanelsTopLeft,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { AxisGizmo } from "./AxisGizmo";
import { NavigationTool } from "./NavigationTool";
import { Tip } from "./ui";
import type { ModelInfo } from "./inspect";
import type { CameraView, Stage } from "./stage";
import { shouldShowAnimationBar } from "./workspaceState";

function HudButton({
  label,
  onClick,
  children,
  active,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tip label={label} side="left" passive>
      <button
        aria-label={label}
        disabled={disabled}
        aria-pressed={active}
        className={"icon-button " + (active ? "active" : "")}
        onClick={onClick}
      >
        {children}
      </button>
    </Tip>
  );
}

const viewLabels: Record<CameraView, string> = {
  perspective: "透视",
  front: "正视",
  back: "后视",
  right: "右视",
  left: "左视",
  top: "顶视",
  bottom: "底视",
};

export function ViewportOverlayHud({
  stage,
  stats,
  phase,
  view,
  multi,
  grid,
  missing,
  warnings,
  directFbx,
  detail,
  setDetail,
  camera,
  toggleMulti,
  toggleGrid,
}: {
  stage: Stage | null;
  stats: ModelInfo | null;
  phase: string;
  view: CameraView;
  multi: boolean;
  grid: boolean;
  missing: string[];
  warnings: string[];
  directFbx: boolean;
  detail: boolean;
  setDetail: (v: boolean) => void;
  camera: (v: CameraView) => void;
  toggleMulti: () => void;
  toggleGrid: () => void;
}) {
  const isOrtho = !multi && view !== "perspective";

  return (
    <>
      {stage && <AxisGizmo stage={stage} choose={camera} />}
      <div className="view-tools">
        {stage && (
          <>
            <NavigationTool stage={stage} tool="zoom" />
            <NavigationTool stage={stage} tool="pan" />
          </>
        )}
        <HudButton
          label="适应视图 (F)"
          onClick={() => stage?.focus()}
        >
          <Crosshair size={15} />
        </HudButton>
        <HudButton
          label={isOrtho ? "切换回透视投影" : "切换为正交正视"}
          active={isOrtho}
          onClick={() => camera(isOrtho ? "perspective" : "front")}
        >
          <RotateCcw size={14} />
        </HudButton>
        <HudButton label="四视图" active={multi} onClick={toggleMulti}>
          <PanelsTopLeft size={15} />
        </HudButton>
        <HudButton label="地面网格" active={grid} onClick={toggleGrid}>
          <Grid2X2 size={15} />
        </HudButton>
      </div>

      <div className="viewport-status">
        {!multi && (
          <button
            className="projection-pill"
            title={isOrtho ? "点击返回透视视角" : "点击切换为正交正视"}
            onClick={() => camera(isOrtho ? "perspective" : "front")}
          >
            {viewLabels[view]}
          </button>
        )}
        <span className="geometry">
          {stats
            ? stats.points
              ? stats.points.toLocaleString() + " 点"
              : stats.triangles.toLocaleString() + " 三角面"
            : phase}
        </span>
        {directFbx && <span className="geometry">ufbx 实验导入</span>}
        {!!(missing.length || warnings.length) && (
          <button className="warning" onClick={() => setDetail(!detail)}>
            <AlertTriangle size={12} />
            {warnings.length ? `${warnings.length + missing.length} 项导入提示` : `缺少 ${missing.length} 项资源`}
          </button>
        )}
        {detail && (
          <div className="missing">
            {missing.map((m) => (
              <div key={m}>{warnings.length ? `缺少资源 · ${m}` : m}</div>
            ))}
            {warnings.map((m) => <div key={m}>{m}</div>)}
          </div>
        )}
      </div>
    </>
  );
}

export function AnimationBar({
  clips,
  clip,
  setClip,
  playing,
  play,
  time,
  seek,
  keyed,
}: {
  clips: ModelInfo["clips"];
  clip: number;
  setClip: (index: number) => void;
  playing: boolean;
  play: () => void;
  time: number;
  seek: (seconds: number) => void;
  keyed: boolean;
}) {
  if (!shouldShowAnimationBar(clips.length)) return null;
  const currentClip = clips[clip];
  const duration = currentClip?.duration ?? 0;

  return (
    <footer className="anim-bar" aria-label="动画播放控制">
      <button
        className="icon-button anim-play"
        aria-label={playing ? "暂停" : "播放"}
        title={playing ? "暂停动画" : "播放动画"}
        onClick={play}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      {clips.length > 1 ? (
        <select
          className="anim-clip-select"
          aria-label="动作片段"
          value={clip}
          onChange={(e) => setClip(+e.target.value)}
        >
          {clips.map((item, idx) => (
            <option key={idx} value={idx}>
              {item.name || "动作 " + (idx + 1)}
            </option>
          ))}
        </select>
      ) : (
        <span className="anim-clip-name" title={currentClip?.name}>
          {currentClip?.name || "动作 1"}
        </span>
      )}
      <input
        className="anim-range"
        aria-label="动画时间"
        type="range"
        min="0"
        max={duration || 1}
        step="0.001"
        value={time}
        onChange={(e) => seek(+e.target.value)}
      />
      {keyed && <span className="bone-key-status" title="所选骨骼在当前时间有关键帧" aria-label="当前骨骼关键帧"><Diamond size={10} fill="currentColor" /></span>}
      <output className="anim-time">
        {time.toFixed(2)} / {duration.toFixed(2)} s
      </output>
    </footer>
  );
}
