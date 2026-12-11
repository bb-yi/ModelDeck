import * as T from "three";

const highlightVertexShader = /* glsl */ `
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <displacementmap_pars_vertex>

varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  #include <uv_vertex>
  #include <morphinstance_vertex>
  #include <color_vertex>
  #include <morphcolor_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <displacementmap_vertex>
  #include <project_vertex>

  vViewNormal = normalize(transformedNormal);
  vViewDir = normalize(-mvPosition.xyz);
}
`;

const highlightFragmentShader = /* glsl */ `
#include <common>
#include <uv_pars_fragment>
#include <color_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>

uniform vec3 uFillColor;
uniform vec3 uRimColor;
uniform float uFillOpacity;
uniform float uRimOpacity;
uniform float uRimPower;
uniform float surfaceOpacity;

varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  vec4 diffuseColor = vec4(1.0, 1.0, 1.0, surfaceOpacity);
  #include <map_fragment>
  #include <color_fragment>
  #include <alphamap_fragment>
  #include <alphatest_fragment>
  #include <alphahash_fragment>
  vec3 n = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
  vec3 v = normalize(vViewDir);
  float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), uRimPower);
  vec3 col = mix(uFillColor, uRimColor, fresnel);
  float alpha = clamp(uFillOpacity + fresnel * uRimOpacity, 0.0, 0.96);
  gl_FragColor = vec4(col, alpha * clamp(diffuseColor.a, 0.0, 1.0));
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
      surfaceOpacity: { value: 1 },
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
  private hiddenMaterial = new T.Material();
  private surfaceHighlights = new Map<T.Material, T.ShaderMaterial>();

  constructor() {
    this.hiddenMaterial.visible = false;
  }

  private surfaceHighlight(source: T.Material) {
    if (!source.visible) return this.hiddenMaterial;
    let overlay = this.surfaceHighlights.get(source);
    if (!overlay) {
      const surface: T.Material & Partial<Pick<T.MeshDepthMaterial,
        'map' | 'alphaMap' | 'displacementMap' | 'displacementScale' | 'displacementBias'
      >> = source;
      const usesAlpha = source.transparent || source.alphaTest > 0 || source.alphaHash;
      const map = usesAlpha ? surface.map : undefined;
      const alphaMap = usesAlpha ? surface.alphaMap : undefined;
      const displacementMap = surface.displacementMap;
      overlay = Object.assign(this.hoverMaterial.clone(), { map, alphaMap, displacementMap });
      overlay.alphaTest = source.alphaTest;
      overlay.alphaHash = source.alphaHash;
      overlay.vertexColors = usesAlpha && source.vertexColors;
      overlay.uniforms.surfaceOpacity.value = usesAlpha ? source.opacity : 1;
      overlay.uniforms.alphaTest = { value: source.alphaTest };
      for (const [name, texture] of Object.entries({ map, alphaMap, displacementMap })) {
        if (!texture) continue;
        if (texture.matrixAutoUpdate) texture.updateMatrix();
        overlay.uniforms[name] = { value: texture };
        overlay.uniforms[`${name}Transform`] = { value: texture.matrix };
      }
      overlay.uniforms.displacementScale = { value: surface.displacementScale ?? 1 };
      overlay.uniforms.displacementBias = { value: surface.displacementBias ?? 0 };
      this.surfaceHighlights.set(source, overlay);
    }
    if (overlay.side !== source.side) {
      overlay.side = source.side;
      overlay.needsUpdate = true;
    }
    return overlay;
  }

  setBackfaceCulling(enabled: boolean) {
    for (const material of [this.hoverMaterial, this.selectedMaterial]) {
      material.side = enabled ? T.FrontSide : T.DoubleSide;
      material.needsUpdate = true;
    }
  }

  sync(
    originals: ReadonlyMap<T.Mesh, T.Material | T.Material[]>,
    hoveredUuid: string,
    selectedUuid: string,
    materialId: string,
  ) {
    for (const [mesh, original] of originals) {
      const isHovered = Boolean(hoveredUuid && mesh.uuid === hoveredUuid);
      const isSelected = Boolean(selectedUuid && mesh.uuid === selectedUuid);
      let material: T.Material | T.Material[] | undefined;
      if (mesh.visible && mesh.layers.isEnabled(0)) {
        if (!materialId && (isHovered || isSelected)) {
          material = isHovered ? this.hoverMaterial : this.selectedMaterial;
        } else if (materialId && Array.isArray(original)) {
          const slots = original.map((source, index) => {
            const displayed = Array.isArray(mesh.material) ? mesh.material[index] : mesh.material;
            return source.uuid === materialId && displayed
              ? this.surfaceHighlight(displayed)
              : this.hiddenMaterial;
          });
          if (mesh.geometry.groups.some(({ materialIndex = 0 }) => slots[materialIndex]?.visible)) {
            material = slots;
          }
        } else if (!Array.isArray(original) && original.uuid === materialId) {
          const displayed = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          if (displayed?.visible) material = this.surfaceHighlight(displayed);
        }
      }
      let overlay = this.overlays.get(mesh);
      if (material && !overlay) {
        overlay = createOverlayMesh(mesh, this.hoverMaterial);
        this.overlays.set(mesh, overlay);
      }
      if (overlay) {
        overlay.visible = !!material;
        overlay.layers.mask = mesh.layers.mask;
        overlay.morphTargetInfluences = mesh.morphTargetInfluences;
        if (material) {
          overlay.material = material;
          overlay.renderOrder = materialId || isHovered ? 4 : 2;
        }
      }
    }
  }

  clear() {
    for (const overlay of this.overlays.values()) {
      overlay.removeFromParent();
    }
    this.overlays.clear();
    for (const material of this.surfaceHighlights.values()) material.dispose();
    this.surfaceHighlights.clear();
  }

  dispose() {
    this.clear();
    this.hoverMaterial.dispose();
    this.selectedMaterial.dispose();
    this.hiddenMaterial.dispose();
  }
}
