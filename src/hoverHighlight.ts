import * as T from "three";

const highlightVertexShader = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>

varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  vViewNormal = normalize(transformedNormal);
  vViewDir = normalize(-mvPosition.xyz);
}
`;

const highlightFragmentShader = /* glsl */ `
uniform vec3 uFillColor;
uniform vec3 uRimColor;
uniform float uFillOpacity;
uniform float uRimOpacity;
uniform float uRimPower;

varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  vec3 n = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
  vec3 v = normalize(vViewDir);
  float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), uRimPower);
  vec3 col = mix(uFillColor, uRimColor, fresnel);
  float alpha = clamp(uFillOpacity + fresnel * uRimOpacity, 0.0, 0.96);
  gl_FragColor = vec4(col, alpha);
}
`;

function createHighlightMaterial(
  fillHex: number,
  rimHex: number,
  fillOpacity: number,
  rimOpacity: number,
  rimPower: number,
) {
  return new T.ShaderMaterial({
    uniforms: {
      uFillColor: { value: new T.Color(fillHex) },
      uRimColor: { value: new T.Color(rimHex) },
      uFillOpacity: { value: fillOpacity },
      uRimOpacity: { value: rimOpacity },
      uRimPower: { value: rimPower },
    },
    vertexShader: highlightVertexShader,
    fragmentShader: highlightFragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
}

function createOverlayMesh(source: T.Mesh, material: T.Material): T.Mesh {
  const overlay = source.clone(false);
  overlay.animations = [];
  overlay.name = "";
  overlay.material = material;
  overlay.position.set(0, 0, 0);
  overlay.quaternion.identity();
  overlay.scale.set(1, 1, 1);
  overlay.matrix.identity();
  overlay.matrixAutoUpdate = true;
  overlay.morphTargetDictionary = source.morphTargetDictionary;
  overlay.morphTargetInfluences = source.morphTargetInfluences;
  overlay.renderOrder = 3;
  overlay.frustumCulled = false;
  if (source instanceof T.SkinnedMesh && overlay instanceof T.SkinnedMesh) {
    overlay.skeleton = source.skeleton;
    overlay.bindMode = source.bindMode;
    overlay.bindMatrix.copy(source.bindMatrix);
    overlay.bindMatrixInverse.copy(source.bindMatrixInverse);
  }
  source.add(overlay);
  return overlay;
}

export class HoverHighlightManager {
  // Vibrant cyan fill + warm amber-gold rim for unmistakable hover surface highlight.
  private hoverMaterial = createHighlightMaterial(
    0x00d9ff,
    0xffd166,
    0.34,
    0.72,
    1.75,
  );
  // Calm studio blue rim for persistent clicked selection.
  private selectedMaterial = createHighlightMaterial(
    0x4a8eff,
    0x93c5fd,
    0.13,
    0.48,
    2.2,
  );
  private overlays = new Map<T.Mesh, T.Mesh>();

  setBackfaceCulling(enabled: boolean) {
    for (const material of [this.hoverMaterial, this.selectedMaterial]) {
      material.side = enabled ? T.FrontSide : T.DoubleSide;
      material.needsUpdate = true;
    }
  }

  sync(
    meshes: Iterable<T.Mesh>,
    hoveredUuid: string,
    selectedUuid: string,
  ) {
    for (const mesh of meshes) {
      const isHovered = Boolean(hoveredUuid && mesh.uuid === hoveredUuid);
      const isSelected = Boolean(selectedUuid && mesh.uuid === selectedUuid);
      const active = (isHovered || isSelected) && mesh.layers.isEnabled(0);

      let overlay = this.overlays.get(mesh);
      if (active && !overlay) {
        overlay = createOverlayMesh(
          mesh,
          isHovered ? this.hoverMaterial : this.selectedMaterial,
        );
        this.overlays.set(mesh, overlay);
      }

      if (overlay) {
        overlay.visible = active;
        overlay.layers.mask = mesh.layers.mask;
        overlay.morphTargetInfluences = mesh.morphTargetInfluences;
        if (active) {
          overlay.material = isHovered
            ? this.hoverMaterial
            : this.selectedMaterial;
          overlay.renderOrder = isHovered ? 4 : 2;
        }
      }
    }
  }

  clear() {
    for (const overlay of this.overlays.values()) {
      overlay.removeFromParent();
    }
    this.overlays.clear();
  }

  dispose() {
    this.clear();
    this.hoverMaterial.dispose();
    this.selectedMaterial.dispose();
  }
}
