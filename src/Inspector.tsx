import { useReducer } from 'react';
import {
  Activity,
  Box,
  Camera,
  ChevronDown,
  Grid2X2,
  Layers3,
  Palette,
  Sun,
  X,
} from 'lucide-react';
import type { ModelInfo } from './inspect';
import type { Appearance } from './assets';
import { surfaceNames } from './matcap';
import type { Backdrop, CameraView, Stage } from './stage';

export type InspectorTab = 'display' | 'summary' | 'rig';

export function Inspector({
  info,
  stage,
  tab,
  setTab,
  close,
  mode,
  setMode,
  grid,
  setGrid,
  wire,
  setWire,
  back,
  setBack,
  strength,
  setStrength,
  view,
  setView,
  multi,
  setMulti,
  clip,
  setClip,
  time,
  bones,
  setBones,
  pause,
}: {
  info: ModelInfo | null;
  stage: Stage | null;
  tab: InspectorTab;
  setTab: (tab: InspectorTab) => void;
  close: () => void;
  mode: Appearance;
  setMode: (mode: Appearance) => void;
  grid: boolean;
  setGrid: (value: boolean) => void;
  wire: boolean;
  setWire: (value: boolean) => void;
  back: Backdrop;
  setBack: (value: Backdrop) => void;
  strength: number;
  setStrength: (value: number) => void;
  view: CameraView;
  setView: (view: CameraView) => void;
  multi: boolean;
  setMulti: (value: boolean) => void;
  clip: number;
  setClip: (index: number) => void;
  time: number;
  bones: boolean;
  setBones: (value: boolean) => void;
  pause: () => void;
}) {
  const [, refresh] = useReducer((value) => value + 1, 0);
  const chooseView = (next: CameraView) => {
    setView(next);
    setMulti(false);
  };

  return (
    <aside className="inspector card">
      <header className="card-heading inspector-heading">
        <div>
          <h2>模型检查</h2>
          <small>{info ? '属性与视口控制' : '打开模型以查看属性'}</small>
        </div>
        <button
          className="icon-button"
          aria-label="关闭检查面板"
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
            <section className="inspector-section">
              <h3>
                <Palette size={14} />
                视口着色
              </h3>
              <div className="material-preview-row">
                <div
                  className={'material-preview preview-' + mode}
                  aria-hidden="true"
                />
                <div className="material-summary">
                  <b>{surfaceNames[mode]}</b>
                  <small>{info?.materials.length ?? 0} 个材质 · 预览方式</small>
                </div>
              </div>
              <label className="field-label" htmlFor="appearance">
                着色方式
              </label>
              <div className="select-wrap">
                <select
                  id="appearance"
                  value={mode}
                  onChange={(event) =>
                    setMode(event.target.value as Appearance)
                  }
                >
                  {Object.entries(surfaceNames).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </div>
              {!['material', 'solid'].includes(mode) && (
                <small className="field-hint">
                  MatCap 使用屏幕空间光照检查表面形体。
                </small>
              )}
              <label className="switch-row">
                <span>
                  <Layers3 size={14} />
                  叠加线框
                </span>
                <input
                  type="checkbox"
                  checked={wire}
                  onChange={(event) => setWire(event.target.checked)}
                />
                <i />
              </label>
            </section>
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
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={strength}
                  onChange={(event) => setStrength(+event.target.value)}
                />
              </label>
              <label className="switch-row">
                <span>
                  <Grid2X2 size={14} />
                  地面网格
                </span>
                <input
                  type="checkbox"
                  checked={grid}
                  onChange={(event) => setGrid(event.target.checked)}
                />
                <i />
              </label>
            </section>
            <section className="inspector-section">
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
                      onClick={() => chooseView(preset)}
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
              <label className="switch-row">
                <span>
                  <Box size={14} />
                  三视图布局
                </span>
                <input
                  type="checkbox"
                  checked={multi}
                  onChange={(event) => setMulti(event.target.checked)}
                />
                <i />
              </label>
            </section>
          </>
        )}

        {tab === 'summary' && (
          <>
            {info ? (
              <>
                <section className="inspector-section model-overview">
                  <div className="model-icon">
                    <Box size={19} />
                  </div>
                  <div>
                    <b title={info.parts[0]?.name}>
                      {info.parts[0]?.name || '当前模型'}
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
                <details className="data-group">
                  <summary>
                    纹理 <span>{info.textures.length}</span>
                  </summary>
                  {info.textures.map((texture, index) => (
                    <div className="property" key={index}>
                      <b>{texture.name}</b>
                      <small>
                        {texture.width} × {texture.height}
                      </small>
                    </div>
                  ))}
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
            {info ? (
              <>
                <section className="inspector-section">
                  <h3>
                    <Activity size={14} />
                    动作片段{' '}
                    <span className="section-count">{info.clips.length}</span>
                  </h3>
                  {info.clips.length ? (
                    <>
                      <div className="select-wrap">
                        <select
                          aria-label="动作片段"
                          value={clip}
                          onChange={(event) => setClip(+event.target.value)}
                        >
                          {info.clips.map((item, index) => (
                            <option key={index} value={index}>
                              {item.name || '动作 ' + (index + 1)}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={14} />
                      </div>
                      <div className="animation-times">
                        <span>{info.clips[clip]?.name}</span>
                        <output>
                          {time.toFixed(2)} <i>/</i>{' '}
                          {(info.clips[clip]?.duration ?? 0).toFixed(2)} s
                        </output>
                      </div>
                      <input
                        className="wide-range"
                        aria-label="动作时间"
                        type="range"
                        min="0"
                        max={info.clips[clip]?.duration || 1}
                        step="0.001"
                        value={time}
                        onChange={(event) => {
                          pause();
                          stage?.seek(+event.target.value);
                        }}
                      />
                    </>
                  ) : (
                    <p className="quiet">文件中没有动作片段</p>
                  )}
                  <label className="switch-row">
                    <span>
                      <Activity size={14} />
                      显示骨架 <small>{info.bones.length}</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={bones}
                      disabled={!info.bones.length}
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
                <section className="inspector-section morph-section">
                  <h3>
                    <Activity size={14} />
                    形态键{' '}
                    <span className="section-count">{info.morphs.length}</span>
                  </h3>
                  {info.morphs.length ? (
                    info.morphs.map((morph) => {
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
                    })
                  ) : (
                    <p className="quiet">文件中没有形态键</p>
                  )}
                </section>
              </>
            ) : (
              <p className="quiet panel-empty">
                打开模型后可以检查骨架、动作片段与形态键。
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
