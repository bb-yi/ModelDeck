import { AlertCircle } from "lucide-react";
import type { ModelInfo } from "./inspect";
import type {
  AttributeConfig,
  AttributeMode,
  ColorChannel,
  CustomChannel,
  NormalSpace,
  PositionSpace,
  UvDisplayMode,
  VectorChannel,
} from "./workspaceState";

const modeButtons: { value: AttributeMode; label: string }[] = [
  { value: "color", label: "顶点色" },
  { value: "normal", label: "法线" },
  { value: "position", label: "位置" },
  { value: "uv", label: "UV" },
  { value: "custom", label: "其它" },
];

const colorChannels: { value: ColorChannel; label: string }[] = [
  { value: "rgb", label: "RGB" },
  { value: "r", label: "R" },
  { value: "g", label: "G" },
  { value: "b", label: "B" },
  { value: "a", label: "A" },
];

const vectorChannels: { value: VectorChannel; label: string }[] = [
  { value: "rgb", label: "RGB" },
  { value: "x", label: "X" },
  { value: "y", label: "Y" },
  { value: "z", label: "Z" },
];

const customChannels: { value: CustomChannel; label: string }[] = [
  { value: "rgb", label: "RGB" },
  { value: "x", label: "X(R)" },
  { value: "y", label: "Y(G)" },
  { value: "z", label: "Z(B)" },
  { value: "w", label: "W(A)" },
];

const normalSpaces: { value: NormalSpace; label: string }[] = [
  { value: "world", label: "世界" },
  { value: "local", label: "本地" },
  { value: "view", label: "视空间" },
  { value: "tangent", label: "切线" },
];

const positionSpaces: { value: PositionSpace; label: string }[] = [
  { value: "bounds", label: "归一化" },
  { value: "world", label: "世界" },
  { value: "local", label: "本地" },
];

const uvModes: { value: UvDisplayMode; label: string }[] = [
  { value: "rg", label: "RG 坐标" },
  { value: "checker", label: "棋盘格密度" },
];

export function AttributeControls({
  info,
  config,
  onChange,
}: {
  info: ModelInfo | null;
  config: AttributeConfig;
  onChange: (next: AttributeConfig) => void;
}) {
  const uvLayers = info
    ? Array.from(new Set(info.parts.flatMap((part) => part.uvLayers))).sort()
    : [];
  const hasTangent = Boolean(
    info?.vertexAttributes.some((attr) => attr.name === "tangent"),
  );
  const customCandidates = info
    ? info.vertexAttributes.filter(
        (attr) => attr.name !== "position" && attr.name !== "normal",
      )
    : [];
  const effectiveUvLayer = uvLayers.includes(config.uvLayer)
    ? config.uvLayer
    : (uvLayers[0] ?? "uv");
  const effectiveCustom = customCandidates.some(
    (attr) => attr.name === config.customAttribute,
  )
    ? config.customAttribute
    : (customCandidates[0]?.name ?? "");

  const update = (patch: Partial<AttributeConfig>) =>
    onChange({ ...config, ...patch });

  let statusWarning = "";
  if (info) {
    if (config.mode === "color") {
      if (!info.hasVertexColor) {
        statusWarning =
          "当前模型不含顶点色（color）属性，视口已使用斜纹棋盘标识缺失。";
      } else if (info.missingVertexColorMeshes > 0) {
        statusWarning = `${info.missingVertexColorMeshes} / ${info.meshes} 个网格不含顶点色属性（斜纹标识）。`;
      }
    } else if (
      config.mode === "normal" &&
      config.normalSpace === "tangent" &&
      !hasTangent
    ) {
      statusWarning = "当前模型不含切线（tangent）顶点属性。";
    } else if (config.mode === "uv" && uvLayers.length === 0) {
      statusWarning = "当前模型不含 UV 顶点属性。";
    } else if (config.mode === "custom" && customCandidates.length === 0) {
      statusWarning = "当前模型没有除位置/法线外的额外顶点属性。";
    }
  }

  return (
    <div className="contextual-shading-group attribute-controls">
      <span className="field-label">3D 顶点属性可视化</span>
      <div
        className="segments shading-sub-segments attr-mode-segments"
        role="group"
        aria-label="顶点属性类型"
      >
        {modeButtons.map((item) => (
          <button
            key={item.value}
            aria-pressed={config.mode === item.value}
            onClick={() => {
              if (item.value === "uv") {
                update({ mode: "uv", uvLayer: effectiveUvLayer });
              } else if (item.value === "custom") {
                update({ mode: "custom", customAttribute: effectiveCustom });
              } else {
                update({ mode: item.value });
              }
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {config.mode === "color" && (
        <div className="attr-sub-row">
          <span className="field-label">颜色通道</span>
          <div
            className="segments attr-channel-segments"
            role="group"
            aria-label="顶点色通道"
          >
            {colorChannels.map((item) => (
              <button
                key={item.value}
                aria-pressed={config.colorChannel === item.value}
                onClick={() => update({ colorChannel: item.value })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {config.mode === "normal" && (
        <>
          <div className="attr-sub-row">
            <span className="field-label">法线 / 切线空间</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="法线空间"
            >
              {normalSpaces.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.normalSpace === item.value}
                  onClick={() => update({ normalSpace: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="attr-sub-row">
            <span className="field-label">分量</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="法线分量"
            >
              {vectorChannels.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.normalChannel === item.value}
                  onClick={() => update({ normalChannel: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {config.mode === "position" && (
        <>
          <div className="attr-sub-row">
            <span className="field-label">坐标映射</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="位置映射空间"
            >
              {positionSpaces.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.positionSpace === item.value}
                  onClick={() => update({ positionSpace: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="attr-sub-row">
            <span className="field-label">坐标轴分量</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="位置分量"
            >
              {vectorChannels.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.positionChannel === item.value}
                  onClick={() => update({ positionChannel: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {config.mode === "uv" && (
        <>
          <div className="attr-sub-row">
            <span className="field-label">UV 显示方式</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="UV 3D 预览方式"
            >
              {uvModes.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.uvMode === item.value}
                  onClick={() => update({ uvMode: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {uvLayers.length > 1 && (
            <label className="attr-select-row">
              <span>UV 通道</span>
              <select
                aria-label="3D UV 通道"
                value={effectiveUvLayer}
                onChange={(event) => update({ uvLayer: event.target.value })}
              >
                {uvLayers.map((layer) => (
                  <option key={layer} value={layer}>
                    {layer}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}

      {config.mode === "custom" && customCandidates.length > 0 && (
        <>
          <label className="attr-select-row">
            <span>缓冲属性</span>
            <select
              aria-label="自定义顶点属性"
              value={effectiveCustom}
              onChange={(event) =>
                update({ customAttribute: event.target.value })
              }
            >
              {customCandidates.map((attr) => (
                <option key={attr.name} value={attr.name}>
                  {attr.name} ({attr.vectorType} · {attr.dataType})
                </option>
              ))}
            </select>
          </label>
          <div className="attr-sub-row">
            <span className="field-label">分量</span>
            <div
              className="segments attr-channel-segments"
              role="group"
              aria-label="自定义属性分量"
            >
              {customChannels.map((item) => (
                <button
                  key={item.value}
                  aria-pressed={config.customChannel === item.value}
                  onClick={() => update({ customChannel: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {statusWarning && (
        <p className="attr-warning" role="status">
          <AlertCircle size={13} />
          <span>{statusWarning}</span>
        </p>
      )}
    </div>
  );
}
