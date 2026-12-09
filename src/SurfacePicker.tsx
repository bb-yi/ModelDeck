import { useRef } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { surfaceNames, type Appearance } from './matcap';

export function SurfacePicker({
  mode,
  choose,
  count,
}: {
  mode: Appearance;
  choose: (value: Appearance) => void;
  count: number;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={trigger}
        className="material-preview-row palette-trigger"
        aria-label="切换视口材质"
        popoverTarget="surface-palette"
        aria-haspopup="dialog"
        onClick={() => {
          if (!menu.current || !trigger.current) return;
          const r = trigger.current.getBoundingClientRect(),
            width = Math.min(278, innerWidth - 16);
          menu.current.style.width = `${width}px`;
          menu.current.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, r.right - width))}px`;
          menu.current.style.top = `${Math.max(8, Math.min(innerHeight - 230, r.bottom + 4))}px`;
        }}
      >
        <span className={'material-preview preview-' + mode} />
        <span className="material-summary">
          <b>{surfaceNames[mode]}</b>
          <small>{count} 个模型材质</small>
        </span>
        <ChevronDown size={15} />
      </button>
      <div
        popover="auto"
        ref={menu}
        id="surface-palette"
        className="surface-palette card"
        role="dialog"
        aria-label="视口材质球"
      >
        <div className="palette-grid">
          {(Object.keys(surfaceNames) as Appearance[]).map((value) => (
            <button
              key={value}
              aria-pressed={value === mode}
              onClick={() => {
                choose(value);
                menu.current?.hidePopover();
                trigger.current?.focus();
              }}
            >
              <span className={'material-preview preview-' + value} />
              <span>{surfaceNames[value]}</span>
              {value === mode && <Check size={12} />}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
