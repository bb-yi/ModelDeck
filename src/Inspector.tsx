import {
  Activity,
  Box,
  Camera,
  Eye,
  Film,
  Palette,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type { ModelInfo } from './inspect';
import type { Appearance } from './assets';
import { SurfacePicker } from './SurfacePicker';
import { AttributeControls } from './AttributeControls';
import { UvCheckerControls } from './UvCheckerControls';
import { WireColorControls } from './WireColorControls';
import type { UvCheckerConfig } from './uvChecker';
import { MorphControls } from './MorphControls';
import { BoneControls } from './BoneControls';
import { MaterialInspection } from './MaterialInspection';
import type { ModelFile } from './assets';
import { LightControls, type Lighting } from './LightControls';
import type { ImageView } from './ImageViewer';
import type { Backdrop, CameraView, Stage } from './stage';
import { supportsScreenEffects, type ViewportOptions } from './viewportOptions';
import {
  formatTextureLabel,
  hasContextualShadingControls,
  type AttributeConfig,
} from './workspaceState';

export type InspectorTab = 'display' | 'summary' | 'rig';

export function Inspector({
  info,
  file,
  stage,
  tab,
  setTab,
  close,
  mode,
  setMode,
  attributeConfig,
  setAttributeConfig,
  inspectAttribute,
  uvChecker,
  setUvChecker,
  uvLayers,
  missingUv,
  wire,
  wireColor,
  setWireColor,
  opacity,
  setOpacity,
  viewportOptions,
  setViewportOptions,
  show3d,
  lighting,
  changeLighting,
  environmentError,
  openImage,
  back,
  setBack,
  strength,
  setStrength,
  view,
  setView,
  multi,
  clip,
  setClip,
  bones,
  setBones,
  selectedBone,
  boneTransformMode,
  setBoneTransformMode,
  playing,
  time,
  refreshPose,
  saveMotion,
  pause,
}: {
  info: ModelInfo | null;
  file?: ModelFile;
  stage: Stage | null;
  tab: InspectorTab;
  setTab: (tab: InspectorTab) => void;
  close: () => void;
  mode: Appearance;
  setMode: (mode: Appearance) => void;
  attributeConfig: AttributeConfig;
  setAttributeConfig: (config: AttributeConfig) => void;
  inspectAttribute: (attributeName: string) => void;
  uvChecker: UvCheckerConfig;
  setUvChecker: (config: UvCheckerConfig) => void;
  uvLayers: readonly string[];
  missingUv: number;
  wire: boolean;
  wireColor: string;
  setWireColor: (color: string) => void;
  opacity: number;
  setOpacity: (value: number) => void;
  viewportOptions: ViewportOptions;
  setViewportOptions: (value: ViewportOptions) => void;
  show3d: boolean;
  lighting: Lighting;
  changeLighting: (value: Lighting) => void;
  environmentError: string;
  openImage: (view: ImageView, texture?: string) => void;
  back: Backdrop;
  setBack: (value: Backdrop) => void;
  strength: number;
  setStrength: (value: number) => void;
  view: CameraView;
  setView: (view: CameraView) => void;
  multi: boolean;
  clip: number;
  setClip: (index: number) => void;
  bones: boolean;
  setBones: (value: boolean) => void;
  selectedBone: string;
  boneTransformMode: 'translate' | 'rotate';
  setBoneTransformMode: (mode: 'translate' | 'rotate') => void;
  playing: boolean;
  time: number;
  refreshPose: () => void;
  saveMotion: (text: string, name: string) => Promise<boolean>;
  pause: () => void;
}) {
  const showShadingOptions = hasContextualShadingControls(mode, wire);
  const screenEffectsAvailable = supportsScreenEffects(mode);
  const rigBadge =
    (info?.morphGroups.length ?? 0) + (info?.clips.length ?? 0) + (info?.rig.roots.length ?? 0);
  const modelName = file?.name;

  return (
    <aside className="inspector" aria-label="模型检查面板">
      <header className="pane-heading inspector-heading">
        <h2>模型检查</h2>
        <button
          className="icon-button"
          aria-label="关闭检查面板"
          title="收起检查面板"
          onClick={close}
        >
          <X size={15} />
        </button>
      </header>
      <nav className="inspect-tabs" aria-label="检查面板">
        {(['display', 'summary', 'rig'] as const).map((item) => (
          <button
            key={item}
            aria-pressed={tab === item}
            onClick={() => setTab(item)}
          >
            {item === 'display'
              ? '视口'
              : item === 'summary'
                ? '属性'
                : (
                    <>
                      动画 / 形态键
                      {rigBadge > 0 && (
                        <small className="tab-badge">{rigBadge}</small>
                      )}
                    </>
                  )}
          </button>
        ))}
      </nav>
      <div className="inspect-body" onScroll={() => stage?.setHoveredMaterial('')}>
        {tab === 'display' && (
          <>
            {showShadingOptions && (
              <section className="inspector-section">
                <h3>
                  <Palette size={14} />
                  {mode === 'uv-checker' ? 'UV 检查设置' : mode === 'attribute' ? '属性可视化' : '着色参数'}
                </h3>
                {mode === 'uv-checker' ? (
                  <UvCheckerControls config={uvChecker} onChange={setUvChecker} layers={uvLayers} missing={missingUv} />
                ) : mode === 'attribute' ? (
                  <AttributeControls
                    info={info}
                    config={attributeConfig}
                    onChange={setAttributeConfig}
                  />
                ) : (
                  <SurfacePicker mode={mode} choose={setMode} />
                )}
                {wire && (
                  <label className="range-row">
                    <span>线框不透明度</span>
                    <output>{Math.round(opacity * 100)}%</output>
                    <input
                      aria-label="线框不透明度"
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={opacity}
                      onChange={(e) => setOpacity(+e.target.value)}
                    />
                  </label>
                )}
                {wire && <WireColorControls color={wireColor} onChange={setWireColor} />}
              </section>
            )}
            {show3d && (
              <section className="inspector-section viewport-options" aria-label="视口选项">
                <h3><SlidersHorizontal size={14} />视口选项</h3>
                <label className="switch-row">
                  <span>背面剔除</span>
                  <input
                    type="checkbox"
                    checked={viewportOptions.cullBackfaces}
                    onChange={(e) => setViewportOptions({ ...viewportOptions, cullBackfaces: e.target.checked })}
                  />
                  <i aria-hidden="true" />
                </label>
                <div className="outline-row">
                  <label className="switch-row">
                    <span>轮廓</span>
                    <input
                      type="checkbox"
                      checked={viewportOptions.outline}
                      disabled={!screenEffectsAvailable}
                      onChange={(e) => setViewportOptions({ ...viewportOptions, outline: e.target.checked })}
                    />
                    <i aria-hidden="true" />
                  </label>
                  <label className="wire-picker" title={`轮廓颜色 ${viewportOptions.outlineColor}`}>
                    <input
                      type="color"
                      aria-label="轮廓颜色"
                      value={viewportOptions.outlineColor}
                      disabled={!screenEffectsAvailable || !viewportOptions.outline}
                      onChange={(e) => setViewportOptions({ ...viewportOptions, outlineColor: e.target.value })}
                    />
                  </label>
                </div>
                <label className="switch-row">
                  <span>Cavity <small>屏幕空间</small></span>
                  <input
                    type="checkbox"
                    aria-label="Cavity"
                    checked={viewportOptions.cavity}
                    disabled={!screenEffectsAvailable}
                    onChange={(e) => setViewportOptions({ ...viewportOptions, cavity: e.target.checked })}
                  />
                  <i aria-hidden="true" />
                </label>
                {viewportOptions.cavity && screenEffectsAvailable && (
                  <div className="cavity-ranges">
                    {(['ridge', 'valley'] as const).map((key) => {
                      const label = key === 'ridge' ? '脊线' : '谷线';
                      return (
                        <label className="range-row" key={key}>
                          <span>{label}</span>
                          <output>{viewportOptions[key].toFixed(2)}</output>
                          <input
                            aria-label={label}
                            type="range"
                            min="0"
                            max="2"
                            step="0.05"
                            value={viewportOptions[key]}
                            onChange={(e) => setViewportOptions({ ...viewportOptions, [key]: e.target.valueAsNumber })}
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
                {!screenEffectsAvailable && (
                  <div className="field-label">属性可视化中暂停轮廓和 Cavity。</div>
                )}
              </section>
            )}
            <section className="inspector-section">
              <h3>
                <Sun size={14} />
                工作室环境
              </h3>
              <div
                className="backdrop-options"
                role="group"
                aria-label="画布背景"
              >
                {(['studio', 'light', 'mid', 'dark'] as Backdrop[]).map(
                  (color) => (
                    <button
                      key={color}
                      aria-label={
                        color === 'studio'
                          ? '工作室'
                          : color === 'light'
                            ? '浅灰'
                            : color === 'mid'
                              ? '中灰'
                              : '深灰'
                      }
                      title={
                        color === 'studio'
                          ? '工作室背景'
                          : color === 'light'
                            ? '浅灰背景'
                            : color === 'mid'
                              ? '中灰背景'
                              : '深灰背景'
                      }
                      aria-pressed={back === color}
                      onClick={() => setBack(color)}
                    >
                      <span className={'backdrop-dot ' + color} />
                    </button>
                  ),
                )}
              </div>
              <label className="range-row">
                <span>环境光强度</span>
                <output>{Math.round(strength * 100)}%</output>
                <input
                  aria-label="环境光强度"
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={strength}
                  onChange={(event) => setStrength(+event.target.value)}
                />
              </label>
              <LightControls
                lighting={lighting}
                change={changeLighting}
                error={environmentError}
              />
            </section>
            <section className="inspector-section inspector-section-last">
              <h3>
                <Camera size={14} />
                相机视图
              </h3>
              <div className="view-presets" role="group" aria-label="相机预设">
                {(['perspective', 'front', 'right', 'top'] as CameraView[]).map(
                  (preset) => (
                    <button
                      key={preset}
                      aria-pressed={!multi && view === preset}
                      onClick={() => setView(preset)}
                    >
                      {preset === 'perspective'
                        ? '透视'
                        : preset === 'front'
                          ? '正视'
                          : preset === 'right'
                            ? '右视'
                            : '顶视'}
                    </button>
                  ),
                )}
              </div>
            </section>
          </>
        )}

        {tab === 'summary' && (
          <>
            {info ? (
              <>
                <section className="inspector-section model-overview">
                  <div className="model-icon">
                    <Box size={18} />
                  </div>
                  <div>
                    <b title={modelName || info.parts[0]?.name}>
                      {modelName || info.parts[0]?.name || '当前模型'}
                    </b>
                    <small>
                      {info.meshes.toLocaleString()} 个网格 ·{' '}
                      {info.materials.length.toLocaleString()} 个材质
                    </small>
                  </div>
                </section>
                <section className="inspector-section">
                  <h3>
                    <Activity size={14} />
                    几何信息
                  </h3>
                  <dl className="property-grid">
                    {[
                      ['顶点', info.vertices],
                      ['三角面', info.triangles],
                      ['网格', info.meshes],
                      ['点云', info.points],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{Number(value).toLocaleString()}</dd>
                      </div>
                    ))}
                    <div className="wide">
                      <dt>包围盒尺寸</dt>
                      <dd>
                        {info.dimensions
                          .map((value) => Number(value.toPrecision(4)))
                          .join(' × ')}
                      </dd>
                    </div>
                    <div>
                      <dt>材质</dt>
                      <dd>{info.materials.length}</dd>
                    </div>
                    <div>
                      <dt>纹理</dt>
                      <dd>{info.textures.length}</dd>
                    </div>
                  </dl>
                </section>
                <details className="data-group" open={info.vertexAttributes.length > 0}>
                  <summary>
                    网格属性 <span>{info.parts.length}</span>
                  </summary>
                  {info.vertexAttributes.length > 0 && (
                    <div className="attr-summary-block">
                      <span className="field-label">
                        已检测顶点属性（点击可在 3D 视口查看）
                      </span>
                      <div className="attr-chip-list">
                        {info.vertexAttributes.map((attr) => (
                          <button
                            key={attr.name}
                            type="button"
                            className="attr-chip"
                            title={`在 3D 视口查看 ${attr.name}（${attr.vectorType} · ${attr.dataType}${attr.normalized ? ' · normalized' : ''}，${attr.meshCount}/${attr.totalMeshes} 网格）`}
                            onClick={() => inspectAttribute(attr.name)}
                          >
                            <Eye size={11} />
                            <b>{attr.name}</b>
                            <small>
                              {attr.vectorType} · {attr.dataType}
                            </small>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {info.parts.map((part) => (
                    <div className="property" key={part.uuid}>
                      <b title={part.name}>{part.name}</b>
                      <small>
                        {part.vertices.toLocaleString()} 顶点 ·{' '}
                        {part.attributeDetails.length
                          ? part.attributeDetails
                              .map((a) => `${a.name}(${a.vectorType})`)
                              .join(' · ')
                          : '无顶点属性'}
                      </small>
                    </div>
                  ))}
                </details>
                <MaterialInspection info={info} stage={stage} preview={(texture) => openImage('texture', texture)} />
                <details className="data-group" open={info.textures.length > 0}>
                  <summary>
                    纹理 <span>{info.textures.length}</span>
                  </summary>
                  {info.textures.map((texture, index) => {
                    const label = formatTextureLabel(texture.name);
                    const fullTitle = `${texture.name}${texture.uses.length ? `\n${texture.uses.join(' / ')}` : ''}`;
                    return (
                      <div className="property" key={index}>
                        <button
                          className="texture-link"
                          title={fullTitle}
                          data-full-name={texture.name}
                          onClick={() =>
                            openImage('texture', texture.texture.uuid)
                          }
                        >
                          {label}
                        </button>
                        <small title={fullTitle}>
                          {texture.width} × {texture.height}
                          {texture.uses[0] ? ` · ${texture.uses[0]}` : ''}
                        </small>
                      </div>
                    );
                  })}
                </details>
              </>
            ) : (
              <p className="quiet panel-empty">
                打开模型后，这里会显示几何、材质和纹理属性。
              </p>
            )}
          </>
        )}

        {tab === 'rig' && (
          <>
            {!info ? (
              <p className="quiet panel-empty">
                打开模型后可以检查形态键、动作片段与骨架。
              </p>
            ) : (
              <>
                {info.rig.bones.size > 0 && (
                  <>
                    <section className="inspector-section">
                      <label className="switch-row">
                        <span>
                          <Activity size={14} />
                          显示骨架 <small>{info.rig.bones.size}</small>
                        </span>
                        <input type="checkbox" checked={bones} onChange={(event) => setBones(event.target.checked)} />
                        <i />
                      </label>
                    </section>
                    {file && stage && <BoneControls key={info.rig.roots[0].id} rig={info.rig} selected={selectedBone}
                      file={file} stage={stage} playing={playing} time={time} pause={pause} save={saveMotion} refresh={refreshPose}
                      transformMode={boneTransformMode} setTransformMode={setBoneTransformMode} />}
                  </>
                )}
                {info.morphGroups.length > 0 && info.clips.length === 0 && (
                  <MorphControls info={info} stage={stage} pause={pause} />
                )}
                <section className="inspector-section">
                  <h3>
                    <Film size={14} />
                    动作片段{' '}
                    <span className="section-count">{info.clips.length}</span>
                  </h3>
                  {info.clips.length ? (
                    <div className="clip-list" role="listbox" aria-label="动作片段列表">
                      {info.clips.map((item, index) => (
                        <button
                          key={index}
                          className={
                            'clip-row ' + (clip === index ? 'selected' : '')
                          }
                          aria-pressed={clip === index}
                          onClick={() => setClip(index)}
                        >
                          <span title={item.name}>
                            {item.name || '动作 ' + (index + 1)}
                          </span>
                          <small>{item.duration.toFixed(2)} s</small>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="quiet compact-quiet">文件中没有动作片段</p>
                  )}
                </section>
                {(info.morphGroups.length === 0 || info.clips.length > 0) && (
                  <MorphControls info={info} stage={stage} pause={pause} />
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
