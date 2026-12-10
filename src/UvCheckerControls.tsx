import { AlertCircle } from "lucide-react";
import {
  uvCheckerLighting,
  uvCheckerScales,
  uvCheckerStyles,
  type UvCheckerConfig,
} from "./uvChecker";
import { shouldShowUvLayerSelect } from "./workspaceState";

export function UvCheckerControls({
  config,
  onChange,
  layers,
  missing,
}: {
  config: UvCheckerConfig;
  onChange: (value: UvCheckerConfig) => void;
  layers: readonly string[];
  missing: number;
}) {
  return (
    <div className="contextual-shading-group">
      <span className="field-label">平铺缩放倍率</span>
      <div className="segments uv-scale-segments" role="group" aria-label="平铺缩放倍率">
        {uvCheckerScales.map((scale) => (
          <button
            key={scale}
            aria-pressed={config.scale === scale}
            onClick={() => onChange({ ...config, scale })}
          >
            {scale}×
          </button>
        ))}
      </div>
      <label className="attr-select-row">
        <span>格子图样式</span>
        <select
          value={config.style}
          onChange={(event) => onChange({ ...config, style: event.target.value as UvCheckerConfig["style"] })}
        >
          {uvCheckerStyles.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="attr-select-row">
        <span>表面明暗</span>
        <select
          value={config.lighting}
          onChange={(event) => onChange({ ...config, lighting: event.target.value as UvCheckerConfig["lighting"] })}
        >
          {uvCheckerLighting.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {shouldShowUvLayerSelect(layers) ? (
        <label className="attr-select-row">
          <span>UV 通道</span>
          <select value={config.layer} onChange={(event) => onChange({ ...config, layer: event.target.value })}>
            {layers.map((layer) => <option key={layer} value={layer}>{layer}</option>)}
          </select>
        </label>
      ) : layers[0] && (
        <div className="attr-select-row">
          <span>UV 通道</span>
          <span className="uv-layer-badge">{layers[0]}</span>
        </div>
      )}
      {missing > 0 && (
        <p className="attr-warning" role="status">
          <AlertCircle size={13} />
          <span>{config.layer ? `${missing} 个网格缺少 ${config.layer} 通道` : "当前模型没有 UV 坐标"}，已在视口标记。</span>
        </p>
      )}
    </div>
  );
}
