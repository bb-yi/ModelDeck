const presets = [
  ["黑色", "#000000"],
  ["白色", "#ffffff"],
  ["青蓝", "#38bdf8"],
  ["荧光绿", "#22c55e"],
  ["琥珀橙", "#f59e0b"],
  ["洋红", "#ec4899"],
] as const;

export function WireColorControls({
  color,
  onChange,
  compact = false,
}: {
  color: string;
  onChange: (color: string) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "wire-color compact" : "wire-color"}>
      {!compact && (
        <>
          <span className="field-label">线框颜色</span>
          <div className="wire-presets" role="group" aria-label="线框预设颜色">
            {presets.map(([name, value]) => (
              <button
                key={value}
                type="button"
                aria-label={name}
                aria-pressed={color === value}
                title={`${name} ${value}`}
                style={{ backgroundColor: value }}
                onClick={() => onChange(value)}
              />
            ))}
          </div>
        </>
      )}
      <label className="wire-picker" title={`线框颜色 ${color}`}>
        <input
          type="color"
          aria-label={compact ? "UV 线框颜色" : "自定义线框颜色"}
          value={color}
          onInput={(event) => onChange(event.currentTarget.value)}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        {!compact && <output>{color}</output>}
      </label>
    </div>
  );
}
