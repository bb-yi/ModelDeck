import { useLayoutEffect } from 'react';
import type { ModelInfo } from './inspect';
import type { Stage } from './stage';
import { formatTextureLabel } from './workspaceState';

export function MaterialInspection({ info, stage, preview }: {
  info: ModelInfo;
  stage: Stage | null;
  preview: (texture: string) => void;
}) {
  const textures = new Map(info.textures.map((entry) => [entry.texture.uuid, entry]));
  const clear = () => stage?.setHoveredMaterial('');
  useLayoutEffect(() => () => stage?.setHoveredMaterial(''), [stage, info]);
  return (
    <details className="data-group" onToggle={(event) => { if (!event.currentTarget.open) clear(); }}>
      <summary>材质 <span>{info.materials.length}</span></summary>
      {info.materials.map((material) => (
        <div className="property material-row" key={material.id}
          onPointerEnter={() => stage?.setHoveredMaterial(material.id)} onPointerLeave={clear} onPointerDown={clear}>
          <b>{material.name}</b>
          <small>{material.type}</small>
          {material.textures.length ? material.textures.map(({ slot, label, textureId }) => {
            const texture = textures.get(textureId)!;
            return (
              <button type="button" className="texture-link material-texture" key={slot}
                title={`${label} · ${texture.name}`} onClick={() => { clear(); preview(textureId); }}>
                <span>{label}</span><span>{formatTextureLabel(texture.name, 20)}</span>
              </button>
            );
          }) : <small>无纹理</small>}
        </div>
      ))}
    </details>
  );
}
