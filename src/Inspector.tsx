import { useReducer } from 'react';
import {
  Activity,
  Box,
  Camera,
  Film,
  Palette,
  Sun,
  X,
} from 'lucide-react';
import type { ModelInfo } from './inspect';
import type { Appearance } from './assets';
import { SurfacePicker } from './SurfacePicker';
import { LightControls, type Lighting } from './LightControls';
import type { ImageView } from './ImageViewer';
import type { Backdrop, CameraView, Stage } from './stage';
import {
  formatTextureLabel,
  hasContextualShadingControls,
} from './workspaceState';

export type InspectorTab = 'display' | 'summary' | 'rig';

export function Inspector({
  info,
  modelName,
  stage,
  tab,
  setTab,
  close,
  mode,
  setMode,
  wire,
  opacity,
  setOpacity,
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
  pause,
}: {
  info: ModelInfo | null;
  modelName?: string;
  stage: Stage | null;
  tab: InspectorTab;
  setTab: (tab: InspectorTab) => void;
  close: () => void;
  mode: Appearance;
  setMode: (mode: Appearance) => void;
  wire: boolean;
  opacity: number;
  setOpacity: (value: number) => void;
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
  pause: () => void;
}) {
  const [, refresh] = useReducer((value) => value + 1, 0);
  const showShadingOptions = hasContextualShadingControls(mode, wire);
  const hasRigData = Boolean(
    info && (info.clips.length || info.bones.length || info.morphs.length),
  );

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
                : '骨骼动画'}
          </button>
        ))}
      </nav>
      <div className="inspect-body">
        {tab === 'display' && (
          <>
            {showShadingOptions && (
              <section className="inspector-section">
                <h3>
                  <Palette size={14} />
                  着色参数
                </h3>
                <SurfacePicker mode={mode} choose={setMode} />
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
                <details className="data-group">
                  <summary>
                    网格属性 <span>{info.parts.length}</span>
                  </summary>
                  {info.parts.map((part) => (
                    <div className="property" key={part.uuid}>
                      <b>{part.name}</b>
                      <small>
                        {part.vertices.toLocaleString()} 顶点 ·{' '}
                        {part.attributes || '无顶点属性'}
                      </small>
                    </div>
                  ))}
                </details>
                <details className="data-group">
                  <summary>
                    材质 <span>{info.materials.length}</span>
                  </summary>
                  {info.materials.map((material, index) => (
                    <div className="property" key={index}>
                      <b>{material.name}</b>
                      <small>{material.type}</small>
                    </div>
                  ))}
                </details>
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
                打开模型后可以检查骨架、动作片段与形态键。
              </p>
            ) : !hasRigData ? (
              <p className="quiet panel-empty">
                当前模型不包含动作片段、骨骼或形态键。
              </p>
            ) : (
              <>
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
                {info.bones.length > 0 && (
                  <>
                    <section className="inspector-section">
                      <label className="switch-row">
                        <span>
                          <Activity size={14} />
                          显示骨架 <small>{info.bones.length}</small>
                        </span>
                        <input
                          type="checkbox"
                          checked={bones}
                          onChange={(event) => setBones(event.target.checked)}
                        />
                        <i />
                      </label>
                    </section>
                    <details className="data-group">
                      <summary>
                        骨骼层级 <span>{info.bones.length}</span>
                      </summary>
                      {info.bones.map((bone, index) => (
                        <div className="property bone-property" key={index}>
                          <b>{bone.name}</b>
                          {bone.parent && <small>父级 · {bone.parent}</small>}
                        </div>
                      ))}
                    </details>
                  </>
                )}
                {info.morphs.length > 0 && (
                  <section className="inspector-section morph-section">
                    <h3>
                      <Activity size={14} />
                      形态键{' '}
                      <span className="section-count">
                        {info.morphs.length}
                      </span>
                    </h3>
                    {info.morphs.map((morph) => {
                      const value =
                        stage?.morphValue(morph.uuid, morph.index) ??
                        morph.value;
                      return (
                        <label className="morph-row" key={morph.id}>
                          <span title={morph.name}>{morph.name}</span>
                          <output>{value.toFixed(2)}</output>
                          <input
                            type="range"
                            min={Math.min(0, value)}
                            max={Math.max(1, value)}
                            step="0.01"
                            value={value}
                            onChange={(event) => {
                              pause();
                              stage?.morph(
                                morph.uuid,
                                morph.index,
                                +event.target.value,
                              );
                              refresh();
                            }}
                          />
                          <small title={morph.mesh}>{morph.mesh}</small>
                        </label>
                      );
                    })}
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
