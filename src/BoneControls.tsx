import { useRef, useState } from 'react';
import { Bone, Diamond, FolderOpen, Move3D, Rotate3D, RotateCcw, Save, Undo2 } from 'lucide-react';
import type { BoneField } from './boneAnimation';
import type { ModelFile } from './assets';
import type { Rig } from './rig';
import type { Stage } from './stage';

const fields = [
  { id: 'position', label: '局部位移', step: 0.01 },
  { id: 'rotation', label: '局部旋转', step: 1 },
  { id: 'scale', label: '局部缩放', step: 0.01 },
] as const;

function ComponentInput({ label, value, step, disabled, edit }: {
  label: string;
  value: number;
  step: number;
  disabled: boolean;
  edit: (value: number, gesture: object) => void;
}) {
  const gesture = useRef<object>({});
  const [text, setText] = useState<string | null>(null);
  return (
    <input type="number" aria-label={label} title={label} disabled={disabled} step={step}
      value={text ?? Number(value.toFixed(4))}
      onFocus={() => { gesture.current = {}; }}
      onChange={(event) => {
        setText(event.target.value);
        const next = event.target.valueAsNumber;
        if (Number.isFinite(next)) edit(next, gesture.current);
      }}
      onBlur={() => setText(null)}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    />
  );
}

export function BoneControls({ rig, selected, file, stage, playing, time, pause, save, refresh, transformMode, setTransformMode }: {
  rig: Rig;
  selected: string;
  file: ModelFile;
  stage: Stage;
  playing: boolean;
  time: number;
  pause: () => void;
  save: (text: string, name: string) => Promise<boolean>;
  refresh: () => void;
  transformMode: 'translate' | 'rotate';
  setTransformMode: (mode: 'translate' | 'rotate') => void;
}) {
  const [notice, setNotice] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const animation = stage.boneAnimation;
  const bone = rig.bones.get(selected);
  const group = rig.roots.find(({ id }) => id === selected);
  const components = bone && animation?.components(selected);
  const keyed = animation?.hasKey(selected);
  const preview = animation?.hasPreview(selected);
  const edit = (field: BoneField, axis: number, value: number, gesture: object) => {
    pause();
    stage.editBone(selected, field, axis, value, gesture);
    refresh();
  };
  const command = (action: Parameters<Stage['boneCommand']>[1]) => {
    pause();
    stage.boneCommand(selected, action);
    setNotice('');
    refresh();
  };

  return (
    <section className="inspector-section bone-editor" aria-label="骨骼编辑">
      <h3><Bone size={14} /> 骨骼编辑</h3>
      {components && bone ? (
        <>
          <b className="bone-title" title={bone.name}>{bone.name}</b>
          <div className="bone-transform-tools" role="group" aria-label="视口骨骼变换">
            <button type="button" className={transformMode === 'translate' ? 'active' : ''}
              aria-label="移动骨骼" aria-pressed={transformMode === 'translate'}
              disabled={playing} onClick={() => setTransformMode('translate')}>
              <Move3D size={13} />移动
            </button>
            <button type="button" className={transformMode === 'rotate' ? 'active' : ''}
              aria-label="旋转骨骼" aria-pressed={transformMode === 'rotate'}
              disabled={playing} onClick={() => setTransformMode('rotate')}>
              <Rotate3D size={13} />旋转
            </button>
          </div>
          <div role="group" aria-label="局部变换">
            {fields.map(({ id, label, step }) => (
              <div className="bone-field" key={`${selected}:${id}`}>
                <small>{label}{id === 'rotation' ? ' · °' : ''}</small>
                <div className="bone-axes">
                  {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                    <label key={axis}><span>{axis}</span>
                      <ComponentInput label={`${label} ${axis}`} value={components[id][index]} step={step}
                        disabled={playing} edit={(value, gesture) => edit(id, index, value, gesture)} />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="bone-actions">
            <button type="button" disabled={!preview || playing} onClick={() => command('reset')}><RotateCcw size={12} />重置预览</button>
            <button type="button" disabled={!animation?.canUndo || playing} onClick={() => command('undo')}><Undo2 size={12} />撤销</button>
          </div>
          {animation?.hasClip ? (
            <>
              <div className="bone-actions">
                <button type="button" disabled={playing} onClick={() => command('insert')}>
                  <Diamond size={11} fill={keyed ? 'currentColor' : 'none'} />{keyed ? '更新关键帧' : '插入关键帧'}
                </button>
                <button type="button" disabled={!keyed || playing} onClick={() => command('delete')}>删除关键帧</button>
              </div>
              <p className="quiet compact-quiet">{time.toFixed(3)} s{preview ? ' · 预览姿势待插帧，拖动或播放时清除' : keyed ? ' · 当前有关键帧' : ''}</p>
            </>
          ) : <p className="quiet compact-quiet">当前模型无动作片段，姿势仅供预览。</p>}
        </>
      ) : <p className="quiet compact-quiet">{group ? `${group.name} · ` : ''}在「物体」大纲或视口选择骨骼。</p>}
      {animation?.hasClip && (
        <>
          <div className="bone-actions bone-drafts">
            <button type="button" disabled={!animation.hasChanges || playing} onClick={async () => {
              try {
                if (await save(animation.save(file), file.name)) setNotice('编辑稿已保存');
              } catch (error) { setNotice(`保存失败 · ${error instanceof Error ? error.message : String(error)}`); }
            }}><Save size={12} />另存编辑稿</button>
            <button type="button" disabled={playing} onClick={() => picker.current?.click()}><FolderOpen size={12} />读取编辑稿</button>
            <input ref={picker} type="file" accept=".json" hidden onChange={async (event) => {
              const draft = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!draft) return;
              try {
                const text = await draft.text();
                if (!picker.current) return;
                pause();
                stage.loadMotion(text, file);
                setNotice('编辑稿已载入，替换本模型当前编辑');
                refresh();
              } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
            }} />
          </div>
          <p className="quiet compact-quiet">编辑稿保存已插入的关键帧。切换模型或关闭窗口前可另存，重开原模型后读取。</p>
        </>
      )}
      {notice && <p className="quiet compact-quiet" role="status">{notice}</p>}
    </section>
  );
}
