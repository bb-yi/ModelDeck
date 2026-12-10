import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { ScreenEffects } from './viewportOptions';

const fragmentShader = /* glsl */ `
uniform sampler2D surface;
uniform sampler2D surfaceDepth;
uniform ivec2 viewSize;
uniform mat4 inverseProjection;
uniform float radius;
uniform bool outline;
uniform vec3 outlineColor;
uniform float ridgeStrength;
uniform float valleyStrength;
varying vec2 vUv;

const vec2 directions[8] = vec2[](
  vec2(1, 0), vec2(0, 1), vec2(-1, 0), vec2(0, -1),
  vec2(0.707, 0.707), vec2(-0.707, 0.707), vec2(-0.707, -0.707), vec2(0.707, -0.707)
);

vec4 viewPoint(ivec2 pixel, float depth) {
  vec2 ndc = (vec2(pixel) + 0.5) / vec2(viewSize) * 2.0 - 1.0;
  return inverseProjection * vec4(ndc, depth * 2.0 - 1.0, 1.0);
}

bool inView(ivec2 pixel) {
  return all(greaterThanEqual(pixel, ivec2(0))) && all(lessThan(pixel, viewSize));
}

void main() {
  ivec2 pixel = min(ivec2(vUv * vec2(viewSize)), viewSize - 1);
  vec4 center = texelFetch(surface, pixel, 0);
  if (center.a == 0.0) {
    if (!outline) discard;
    float coverage = 0.0;
    for (int i = 0; i < 8; i++) {
      ivec2 nearPixel = pixel + ivec2(round(directions[i] * radius));
      if (inView(nearPixel)) coverage = max(coverage, texelFetch(surface, nearPixel, 0).a);
    }
    if (coverage == 0.0) discard;
    gl_FragColor = vec4(outlineColor, coverage);
  } else {
    if (ridgeStrength == 0.0 && valleyStrength == 0.0) discard;
    vec4 p = viewPoint(pixel, texelFetch(surfaceDepth, pixel, 0).r);
    vec3 point = p.xyz / p.w;
    vec3 normal = normalize(center.rgb * 2.0 - 1.0);
    vec2 pixelSpan = 2.0 * vec2(inverseProjection[0][0], inverseProjection[1][1]) / (vec2(viewSize) * p.w);
    float ridge = 0.0;
    float valley = 0.0;
    for (int i = 0; i < 8; i++) {
      ivec2 offset = ivec2(round(directions[i] * (radius * 1.5)));
      ivec2 nearPixel = pixel + offset;
      if (!inView(nearPixel)) continue;
      vec4 neighbor = texelFetch(surface, nearPixel, 0);
      if (neighbor.a == 0.0) continue;
      vec4 q = viewPoint(nearPixel, texelFetch(surfaceDepth, nearPixel, 0).r);
      vec3 delta = q.xyz / q.w - point;
      float distance = length(delta);
      float span = length(vec2(offset) * pixelSpan);
      // Reject depth jumps and measure the signed change of normal along the surface.
      float continuity = 1.0 - smoothstep(2.5, 6.0, distance / max(span, 1e-8));
      vec3 normalChange = normalize(neighbor.rgb * 2.0 - 1.0) - normal;
      float bend = dot(normalChange, delta / max(distance, 1e-8)) * continuity * neighbor.a;
      ridge = max(ridge, bend);
      valley = max(valley, -bend);
    }
    float shade = 0.45 * (ridgeStrength * max(ridge - 0.01, 0.0) - valleyStrength * max(valley - 0.01, 0.0));
    if (shade == 0.0) discard;
    gl_FragColor = vec4(vec3(shade > 0.0 ? 1.0 : 0.0), min(abs(shade), 0.75) * center.a);
  }
  #include <colorspace_fragment>
}
`;

// Only original triangle meshes enter this pass. The normal/depth buffers are
// shared by both effects and reused between panes of the same frame.
const surfaceLayer = 1;

export class ViewportEffects {
  private target = new T.WebGLRenderTarget(1, 1, {
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  private materials = new Map<T.Material, T.MeshNormalMaterial>();
  private viewport = new T.Vector4();
  private scissor = new T.Vector4();
  private quad = new FullScreenQuad(new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    uniforms: {
      surface: { value: this.target.texture },
      surfaceDepth: { value: this.target.depthTexture },
      viewSize: { value: new Int32Array(2) },
      inverseProjection: { value: new T.Matrix4() },
      radius: { value: 2 },
      outline: { value: false },
      outlineColor: { value: new T.Color() },
      ridgeStrength: { value: 0 },
      valleyStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position, 1.0);
      }
    `,
    fragmentShader,
  }));

  setSize(width: number, height: number, pixelRatio: number) {
    this.target.setSize(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
  }

  private surfaceMaterial(source: T.Material) {
    let material = this.materials.get(source);
    if (!material) {
      const surface: T.Material & Partial<Pick<T.MeshDepthMaterial,
        'map' | 'alphaMap' | 'displacementMap' | 'displacementScale' | 'displacementBias'
      > & { flatShading: boolean }> = source;
      const usesAlpha = source.transparent || source.alphaTest > 0 || source.alphaHash;
      material = Object.assign(new T.MeshNormalMaterial({
        side: source.side,
        flatShading: surface.flatShading ?? false,
        displacementMap: surface.displacementMap ?? null,
        displacementScale: surface.displacementScale ?? 1,
        displacementBias: surface.displacementBias ?? 0,
        opacity: source.opacity,
        visible: source.visible,
        alphaTest: source.alphaTest,
        alphaHash: source.alphaHash,
        vertexColors: usesAlpha && source.vertexColors,
        blending: T.NoBlending,
      }), {
        map: usesAlpha ? surface.map ?? null : null,
        alphaMap: usesAlpha ? surface.alphaMap ?? null : null,
      });
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n#include <color_pars_vertex>')
          .replace('#include <morphinstance_vertex>', '#include <morphinstance_vertex>\n#include <color_vertex>\n#include <morphcolor_vertex>');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <packing>', /* glsl */ `
            #include <common>
            #include <packing>
            #include <color_pars_fragment>
            #include <map_pars_fragment>
            #include <alphamap_pars_fragment>
            #include <alphatest_pars_fragment>
            #include <alphahash_pars_fragment>
            uniform bool surfaceBlends;
          `)
          .replace('#include <logdepthbuf_fragment>', /* glsl */ `
            #include <logdepthbuf_fragment>
            #include <map_fragment>
            #include <color_fragment>
            #include <alphamap_fragment>
            #include <alphatest_fragment>
            #include <alphahash_fragment>
            if (surfaceBlends && diffuseColor.a < 0.005) discard;
          `)
          .replace('packNormalToRGB( normal ), diffuseColor.a', 'packNormalToRGB( normal ), surfaceBlends ? diffuseColor.a : 1.0');
        shader.uniforms.surfaceBlends = { value: source.transparent };
      };
      this.materials.set(source, material);
    }
    if (material.side !== source.side) {
      material.side = source.side;
      material.needsUpdate = true;
    }
    return material;
  }

  render(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.Camera,
    meshes: Iterable<T.Mesh>,
    effects: ScreenEffects,
  ) {
    const viewport = renderer.getViewport(this.viewport);
    const pixelRatio = renderer.getPixelRatio();
    const width = Math.round(viewport.z * pixelRatio);
    const height = Math.round(viewport.w * pixelRatio);
    if (!width || !height) return;
    this.target.viewport.set(0, 0, width, height);
    const layers = camera.layers.mask;
    // Reuse the animated source meshes, including their material groups and visibility.
    const replacements: { mesh: T.Mesh; material: T.Mesh['material']; layers: number }[] = [];
    try {
      for (const mesh of meshes) {
        if (!mesh.layers.test(camera.layers)) continue;
        const { material } = mesh;
        replacements.push({ mesh, material, layers: mesh.layers.mask });
        mesh.layers.set(surfaceLayer);
        mesh.material = Array.isArray(material)
          ? material.map((item) => this.surfaceMaterial(item))
          : this.surfaceMaterial(material);
      }
      camera.layers.set(surfaceLayer);
      renderer.setRenderTarget(this.target);
      renderer.render(scene, camera);
    } finally {
      camera.layers.mask = layers;
      for (const entry of replacements) {
        entry.mesh.layers.mask = entry.layers;
        entry.mesh.material = entry.material;
      }
      renderer.setRenderTarget(null);
      // Three rounds pane coordinates in setViewport/setScissor but floors them on target switches.
      renderer.setViewport(viewport);
      if (renderer.getScissorTest()) renderer.setScissor(renderer.getScissor(this.scissor));
    }

    const { uniforms } = this.quad.material as T.ShaderMaterial;
    uniforms.viewSize.value[0] = width;
    uniforms.viewSize.value[1] = height;
    uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    uniforms.radius.value = 1.5 * pixelRatio;
    uniforms.outline.value = effects.outlineColor !== undefined;
    if (effects.outlineColor) uniforms.outlineColor.value.set(effects.outlineColor);
    uniforms.ridgeStrength.value = effects.ridge;
    uniforms.valleyStrength.value = effects.valley;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  clear() {
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  dispose() {
    this.clear();
    this.quad.material.dispose();
    this.quad.dispose();
    this.target.dispose();
  }
}
