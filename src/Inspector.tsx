import { useEffect, useReducer, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import type { ModelInfo } from './inspect';
import type { Stage } from './stage';
export function Inspector({
  info,
  stage,
  name,
  close,
}: {
  info: ModelInfo;
  stage: Stage;
  name: string;
  close: () => void;
}) {
  const [tab, setTab] = useState<'summary' | 'rig'>('summary'),
    [clip, setClip] = useState(0),
    [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [bones, setBones] = useState(false);
  const [, refresh] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    stage.selectClip(0);
    stage.onTime = setTime;
    return () => {
      stage.onTime = undefined;
      stage.play(false);
      stage.setBones(false);
    };
  }, [stage]);
  const duration = info.clips[clip]?.duration ?? 0;
  return (
    <section className="inspector">
      <div className="inspector-head">
        <strong>模型信息</strong>
        <button aria-label="关闭模型信息" onClick={close}>
          <X size={15} />
        </button>
      </div>
      <div className="inspect-tabs">
        {(['summary', 'rig'] as const).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === 'summary' ? '几何与材质' : '骨骼与动画'}
          </button>
        ))}
      </div>
      <div className="inspect-body">
        {tab === 'summary' ? (
          <>
            <h4>{name}</h4>
            <dl>
              {Object.entries({
                网格: info.meshes,
                顶点: info.vertices,
                三角面: info.triangles,
                点云点数: info.points,
                材质: info.materials.length,
                纹理: info.textures.length,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v.toLocaleString()}</dd>
                </div>
              ))}
              <div>
                <dt>尺寸 XYZ</dt>
                <dd>
                  {info.dimensions
                    .map((v) => Number(v.toPrecision(4)))
                    .join(' × ')}
                </dd>
              </div>
            </dl>
            <details>
              <summary>网格属性 · {info.parts.length}</summary>
              {info.parts.map((g, i) => (
                <div className="property" key={i}>
                  <b>{g.name}</b>
                  <small>
                    {g.vertices.toLocaleString()} 顶点 · {g.attributes}
                  </small>
                </div>
              ))}
            </details>
            <details>
              <summary>材质 · {info.materials.length}</summary>
              {info.materials.map((m, i) => (
                <div className="property" key={i}>
                  <b>{m.name}</b>
                  <small>{m.type}</small>
                </div>
              ))}
            </details>
            <details>
              <summary>纹理 · {info.textures.length}</summary>
              {info.textures.map((t, i) => (
                <div className="property" key={i}>
                  <b>{t.name}</b>
                  <small>
                    {t.width} × {t.height}
                  </small>
                </div>
              ))}
            </details>
          </>
        ) : (
          <>
            <h4>动作片段 · {info.clips.length}</h4>
            {info.clips.length ? (
              <>
                <select
                  aria-label="动作片段"
                  value={clip}
                  onChange={(e) => {
                    const i = +e.target.value;
                    stage.selectClip(i);
                    setClip(i);
                    setTime(0);
                    setPlaying(false);
                  }}
                >
                  {info.clips.map((c, i) => (
                    <option key={i} value={i}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="transport">
                  <button
                    aria-label={playing ? '暂停' : '播放'}
                    onClick={() => {
                      stage.play(!playing);
                      setPlaying(!playing);
                    }}
                  >
                    {playing ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <span>
                    {time.toFixed(2)} / {duration.toFixed(2)} s
                  </span>
                </div>
                <input
                  aria-label="动画时间"
                  type="range"
                  min="0"
                  max={duration}
                  step="0.001"
                  value={time}
                  onChange={(e) => {
                    stage.play(false);
                    setPlaying(false);
                    stage.seek(+e.target.value);
                  }}
                />
              </>
            ) : (
              <p>文件中没有动画片段</p>
            )}
            <label className="check-row">
              <input
                type="checkbox"
                checked={bones}
                disabled={!info.bones.length}
                onChange={(e) => {
                  setBones(e.target.checked);
                  stage.setBones(e.target.checked);
                }}
              />
              显示骨架
            </label>
            <details>
              <summary>骨骼 · {info.bones.length}</summary>
              {info.bones.map((b, i) => (
                <div className="property" key={i}>
                  {b.name}
                  {b.parent && <small>父骨骼 · {b.parent}</small>}
                </div>
              ))}
            </details>
            <h4>形态键 · {info.morphs.length}</h4>
            {info.morphs.length ? (
              info.morphs.map((m) => {
                const v = stage.morphValue(m.uuid, m.index) ?? m.value;
                return (
                  <label className="morph" key={m.id}>
                    <span>
                      {m.name}
                      <small>{m.mesh}</small>
                    </span>
                    <output>{v.toFixed(2)}</output>
                    <input
                      aria-label={'形态键 ' + m.name}
                      type="range"
                      min={Math.min(0, v)}
                      max={Math.max(1, v)}
                      step="0.01"
                      value={v}
                      onChange={(e) => {
                        stage.play(false);
                        setPlaying(false);
                        stage.morph(m.uuid, m.index, +e.target.value);
                        refresh();
                      }}
                    />
                  </label>
                );
              })
            ) : (
              <p>文件中没有形态键</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
