import { Check } from 'lucide-react';
import { type Appearance, type MatcapName } from './matcap';
import { getShadingGroup } from './workspaceState';

const solidChoices: { value: Appearance; label: string }[] = [
  { value: 'solid', label: '工作室灰' },
  { value: 'flat', label: '平面纹理' },
  { value: 'random', label: '物体随机色' },
];

const matcapChoices: { value: MatcapName; label: string }[] = [
  { value: 'clay', label: '红蜡' },
  { value: 'pearl', label: '瓷白' },
  { value: 'metal', label: '铬金属' },
];

export function SurfacePicker({
  mode,
  choose,
}: {
  mode: Appearance;
  choose: (value: Appearance) => void;
}) {
  const group = getShadingGroup(mode);

  if (group === 'solid') {
    return (
      <div className="contextual-shading-group">
        <span className="field-label">实体着色方式</span>
        <div className="segments shading-sub-segments" role="group" aria-label="实体着色方式">
          {solidChoices.map((item) => (
            <button
              key={item.value}
              aria-pressed={mode === item.value}
              onClick={() => choose(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (group === 'matcap') {
    return (
      <div className="contextual-shading-group">
        <span className="field-label">MatCap 材质球</span>
        <div className="matcap-swatches" role="group" aria-label="MatCap 材质球">
          {matcapChoices.map((item) => (
            <button
              key={item.value}
              aria-pressed={mode === item.value}
              onClick={() => choose(item.value)}
            >
              <span className={'material-preview preview-' + item.value} />
              <span>{item.label}</span>
              {mode === item.value && <Check size={12} />}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
