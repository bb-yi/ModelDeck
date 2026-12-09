import { environments, type Environment } from './stage';
export interface Lighting {
  environment: Environment;
  azimuth: number;
  elevation: number;
}
export function LightControls({
  lighting,
  change,
  error,
}: {
  lighting: Lighting;
  change: (next: Lighting) => void;
  error: string;
}) {
  return (
    <div className="lights">
      <label className="environment-select">
        环境 HDR
        <select
          value={lighting.environment}
          aria-label="环境 HDR"
          onChange={(e) =>
            change({ ...lighting, environment: e.target.value as Environment })
          }
        >
          {Object.entries(environments).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {(['azimuth', 'elevation'] as const).map((key) => (
        <label key={key} className="range-row">
          <span>{key === 'azimuth' ? '主光方位' : '主光仰角'}</span>
          <output>{lighting[key]}°</output>
          <input
            aria-label={key === 'azimuth' ? '主光方位' : '主光仰角'}
            type="range"
            min={key === 'azimuth' ? -180 : -90}
            max={key === 'azimuth' ? 180 : 90}
            value={lighting[key]}
            onChange={(e) => change({ ...lighting, [key]: +e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
