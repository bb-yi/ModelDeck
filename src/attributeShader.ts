import * as T from "three";
import type { AttributeConfig } from "./workspaceState";

const modeIndexMap = {
  color: 0,
  normal: 1,
  position: 2,
  uv: 3,
  custom: 4,
} as const;

const colorChannelMap = { rgb: 0, r: 1, g: 2, b: 3, a: 4 } as const;
const vectorChannelMap = { rgb: 0, x: 1, y: 2, z: 3 } as const;
const customChannelMap = { rgb: 0, x: 1, y: 2, z: 3, w: 4 } as const;
const normalSpaceMap = { world: 0, local: 1, view: 2, tangent: 3 } as const;
const positionSpaceMap = { bounds: 0, world: 1, local: 2 } as const;
const uvModeMap = { rg: 0, u: 1, v: 2 } as const;

function unnormalizedScale(
  attr: T.BufferAttribute | T.InterleavedBufferAttribute | undefined,
) {
  if (!attr || attr.normalized) return 1;
  const ctor = attr.array?.constructor?.name ?? "";
  if (ctor === "Uint8Array" || ctor === "Uint8ClampedArray") return 1 / 255;
  if (ctor === "Uint16Array") return 1 / 65535;
  return 1;
}

function safeIdentifier(name: string) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : "";
}

function glslAttrType(itemSize: number) {
  if (itemSize <= 1) return "float";
  if (itemSize === 2) return "vec2";
  if (itemSize === 3) return "vec3";
  return "vec4";
}

function attrToVec4Expr(name: string, itemSize: number) {
  if (itemSize <= 1) return `vec4(${name}, ${name}, ${name}, 1.0)`;
  if (itemSize === 2) return `vec4(${name}, 0.0, 1.0)`;
  if (itemSize === 3) return `vec4(${name}, 1.0)`;
  return name;
}

function attrDeclSnippet(name: string, itemSize: number) {
  const type = glslAttrType(itemSize);
  if (name === "position" || name === "normal" || name === "uv") return "";
  if (name === "uv1") return `#ifndef USE_UV1\nattribute ${type} uv1;\n#endif`;
  if (name === "uv2") return `#ifndef USE_UV2\nattribute ${type} uv2;\n#endif`;
  if (name === "uv3") return `#ifndef USE_UV3\nattribute ${type} uv3;\n#endif`;
  if (name === "tangent")
    return `#ifndef USE_TANGENT\nattribute ${type} tangent;\n#endif`;
  if (name === "skinIndex" || name === "skinWeight")
    return `#ifndef USE_SKINNING\nattribute ${type} ${name};\n#endif`;
  if (name === "color")
    return `#if !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)\nattribute ${type} color;\n#endif`;
  return `attribute ${type} ${name};`;
}

function buildVertexShader(opts: {
  uvAttr: string;
  uvItemSize: number;
  customAttr: string;
  customItemSize: number;
  selectedBoneWeight: boolean;
  skinIndexItemSize: number;
}) {
  const decls: string[] = [];
  if (opts.uvAttr) {
    const snippet = attrDeclSnippet(opts.uvAttr, opts.uvItemSize);
    if (snippet) decls.push(snippet);
  }
  if (opts.customAttr && opts.customAttr !== opts.uvAttr) {
    const snippet = attrDeclSnippet(opts.customAttr, opts.customItemSize);
    if (snippet) decls.push(snippet);
  }
  if (opts.selectedBoneWeight) {
    const snippet = attrDeclSnippet("skinIndex", opts.skinIndexItemSize);
    if (snippet) decls.push(snippet);
  }

  const uvRead = opts.uvAttr
    ? opts.uvItemSize >= 2
      ? `${opts.uvAttr}.xy`
      : `vec2(${opts.uvAttr}, 0.0)`
    : "vec2(0.0)";
  const customRead = opts.customAttr
    ? attrToVec4Expr(opts.customAttr, opts.customItemSize)
    : "vec4(0.0, 0.0, 0.0, 1.0)";

  return /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
${decls.join("\n")}

varying vec4 vAttrColor;
varying vec3 vLocalNormal;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vWorldTangent;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec2 vAttrUv;
varying vec4 vCustomAttr;
varying float vSkinBoneWeight;
uniform float uSkinBoneIndex;

void main() {
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>

  vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    worldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  #endif
  #include <project_vertex>

  #if defined(USE_COLOR_ALPHA)
    vAttrColor = color;
  #elif defined(USE_COLOR)
    vAttrColor = vec4(color, 1.0);
  #else
    vAttrColor = vec4(0.0, 0.0, 0.0, 1.0);
  #endif

  vLocalNormal = normalize(objectNormal);
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
  vViewNormal = normalize(transformedNormal);
  #ifdef USE_TANGENT
    vWorldTangent = normalize(mat3(modelMatrix) * objectTangent);
  #else
    vWorldTangent = vec3(0.0, 0.0, 1.0);
  #endif

  vLocalPos = transformed;
  vWorldPos = worldPos.xyz;
  vAttrUv = ${uvRead};
  vCustomAttr = ${customRead};
  vSkinBoneWeight = 0.0;
  ${opts.selectedBoneWeight ? `if (uSkinBoneIndex >= 0.0) {
    for (int i = 0; i < 4; i++) {
      if (abs(skinIndex[i] - uSkinBoneIndex) < 0.5) vSkinBoneWeight += skinWeight[i];
    }
  }` : ""}
}
`;
}

const attributeFragmentShader = /* glsl */ `
uniform int uMode;
uniform int uChannel;
uniform int uSpace;
uniform int uUvMode;
uniform float uMissing;
uniform float uColorScale;
uniform float uCustomScale;
uniform float uCustomHeatmap;
uniform float uSkinBoneIndex;
uniform vec3 uModelMin;
uniform vec3 uModelSize;
uniform vec3 uLocalMin;
uniform vec3 uLocalSize;
uniform vec3 uWorldCenter;
uniform float uWorldRadius;

varying vec4 vAttrColor;
varying vec3 vLocalNormal;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vWorldTangent;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec2 vAttrUv;
varying vec4 vCustomAttr;
varying float vSkinBoneWeight;

vec3 missingPattern() {
  vec2 cell = floor(gl_FragCoord.xy / 10.0);
  float stripe = mod(cell.x + cell.y, 2.0);
  vec3 base = mix(vec3(0.17, 0.19, 0.23), vec3(0.29, 0.25, 0.27), stripe);
  vec3 n = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
  float shade = 0.72 + 0.28 * abs(n.z);
  return base * shade;
}

vec3 weightHeatmap(float w) {
  float t = clamp(w, 0.0, 1.0);
  vec3 c0 = vec3(0.08, 0.14, 0.34);
  vec3 c1 = vec3(0.06, 0.65, 0.85);
  vec3 c2 = vec3(0.24, 0.84, 0.42);
  vec3 c3 = vec3(0.98, 0.82, 0.18);
  vec3 c4 = vec3(0.95, 0.22, 0.18);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.50) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}

vec3 selectVectorChannel(vec3 v, int ch) {
  if (ch == 1) return vec3(v.x);
  if (ch == 2) return vec3(v.y);
  if (ch == 3) return vec3(v.z);
  return v;
}

void main() {
  if (uMissing > 0.5) {
    gl_FragColor = vec4(missingPattern(), 1.0);
    return;
  }

  vec3 outColor = vec3(0.5);

  if (uMode == 0) {
    vec4 c = clamp(vAttrColor * uColorScale, 0.0, 1.0);
    if (uChannel == 0) outColor = c.rgb;
    else if (uChannel == 1) outColor = vec3(c.r);
    else if (uChannel == 2) outColor = vec3(c.g);
    else if (uChannel == 3) outColor = vec3(c.b);
    else outColor = vec3(c.a);
  } else if (uMode == 1) {
    vec3 n = vWorldNormal;
    if (uSpace == 1) n = vLocalNormal;
    else if (uSpace == 2) n = vViewNormal;
    else if (uSpace == 3) n = vWorldTangent;
    n = normalize(gl_FrontFacing ? n : -n);
    vec3 mapped = n * 0.5 + 0.5;
    outColor = selectVectorChannel(mapped, uChannel);
  } else if (uMode == 2) {
    vec3 mapped = vec3(0.0);
    if (uSpace == 0) {
      mapped = clamp((vWorldPos - uModelMin) / max(uModelSize, vec3(1e-5)), 0.0, 1.0);
    } else if (uSpace == 1) {
      float span = max(uWorldRadius * 2.0, 1e-5);
      mapped = clamp((vWorldPos - uWorldCenter) / span + 0.5, 0.0, 1.0);
    } else {
      mapped = clamp((vLocalPos - uLocalMin) / max(uLocalSize, vec3(1e-5)), 0.0, 1.0);
    }
    outColor = selectVectorChannel(mapped, uChannel);
  } else if (uMode == 3) {
    vec2 uv = fract(vAttrUv);
    if (uUvMode == 1) outColor = vec3(uv.x);
    else if (uUvMode == 2) outColor = vec3(uv.y);
    else outColor = vec3(uv, 0.14);
  } else {
    vec4 raw = vCustomAttr * uCustomScale;
    if (uChannel == 0) {
      if (uCustomHeatmap > 0.5) {
        float weight = uSkinBoneIndex >= 0.0 ? vSkinBoneWeight
          : uSkinBoneIndex < -1.5 ? 0.0 : raw.x + raw.y + raw.z + raw.w;
        outColor = weightHeatmap(weight);
      } else {
        outColor = clamp(raw.rgb, 0.0, 1.0);
      }
    } else if (uChannel == 1) outColor = vec3(clamp(raw.x, 0.0, 1.0));
    else if (uChannel == 2) outColor = vec3(clamp(raw.y, 0.0, 1.0));
    else if (uChannel == 3) outColor = vec3(clamp(raw.z, 0.0, 1.0));
    else outColor = vec3(clamp(raw.w, 0.0, 1.0));
  }

  gl_FragColor = vec4(outColor, 1.0);
}
`;

interface MeshAttrCache {
  signature: string;
  material: T.ShaderMaterial;
}

export class AttributeMaterialManager {
  private cache = new Map<T.Mesh, MeshAttrCache>();

  getMaterial(
    mesh: T.Mesh,
    config: AttributeConfig,
    modelBounds: T.Box3,
    skinBoneIndex = -1,
  ): T.ShaderMaterial {
    const geom = mesh.geometry;
    const hasColor = Boolean(geom.getAttribute("color"));
    const hasTangent = Boolean(geom.getAttribute("tangent"));
    const uvName = safeIdentifier(config.uvLayer) || "uv";
    const uvAttrObj = geom.getAttribute(uvName);
    const hasUv = Boolean(uvAttrObj);
    const customName = safeIdentifier(config.customAttribute);
    const customAttrObj = customName ? geom.getAttribute(customName) : undefined;
    const hasCustom = Boolean(customAttrObj);

    const useUvAttr = config.mode === "uv" && hasUv ? uvName : "";
    const useCustomAttr = config.mode === "custom" && hasCustom ? customName : "";
    const useColor = config.mode === "color" && hasColor;
    const useTangent =
      config.mode === "normal" && config.normalSpace === "tangent" && hasTangent;

    const signature = [
      useColor ? "c1" : "c0",
      useTangent ? "t1" : "t0",
      useUvAttr ? `${useUvAttr}:${uvAttrObj?.itemSize ?? 2}` : "",
      useCustomAttr ? `${useCustomAttr}:${customAttrObj?.itemSize ?? 4}` : "",
    ].join("|");

    let entry = this.cache.get(mesh);
    if (!entry || entry.signature !== signature) {
      entry?.material.dispose();
      const defines: Record<string, string> = {};
      if (useTangent) defines.USE_TANGENT = "";
      const material = new T.ShaderMaterial({
        uniforms: {
          uMode: { value: 0 },
          uChannel: { value: 0 },
          uSpace: { value: 0 },
          uUvMode: { value: 0 },
          uMissing: { value: 0 },
          uColorScale: { value: 1 },
          uCustomScale: { value: 1 },
          uCustomHeatmap: { value: 0 },
          uSkinBoneIndex: { value: -1 },
          uModelMin: { value: new T.Vector3() },
          uModelSize: { value: new T.Vector3(1, 1, 1) },
          uLocalMin: { value: new T.Vector3() },
          uLocalSize: { value: new T.Vector3(1, 1, 1) },
          uWorldCenter: { value: new T.Vector3() },
          uWorldRadius: { value: 1 },
        },
        defines,
        vertexShader: buildVertexShader({
          uvAttr: useUvAttr,
          uvItemSize: uvAttrObj?.itemSize ?? 2,
          customAttr: useCustomAttr,
          customItemSize: customAttrObj?.itemSize ?? 4,
          selectedBoneWeight: useCustomAttr === "skinWeight" && Boolean(geom.getAttribute("skinIndex")),
          skinIndexItemSize: geom.getAttribute("skinIndex")?.itemSize ?? 4,
        }),
        fragmentShader: attributeFragmentShader,
        vertexColors: useColor,
        side: T.DoubleSide,
        toneMapped: false,
      });
      entry = { signature, material };
      this.cache.set(mesh, entry);
    }

    const u = entry.material.uniforms;
    u.uMode.value = modeIndexMap[config.mode];
    if (config.mode === "color") {
      u.uChannel.value = colorChannelMap[config.colorChannel];
      u.uMissing.value = hasColor ? 0 : 1;
      u.uColorScale.value = unnormalizedScale(geom.getAttribute("color"));
    } else if (config.mode === "normal") {
      u.uSpace.value = normalSpaceMap[config.normalSpace];
      u.uChannel.value = vectorChannelMap[config.normalChannel];
      u.uMissing.value =
        config.normalSpace === "tangent" && !hasTangent ? 1 : 0;
    } else if (config.mode === "position") {
      u.uSpace.value = positionSpaceMap[config.positionSpace];
      u.uChannel.value = vectorChannelMap[config.positionChannel];
      u.uMissing.value = 0;
    } else if (config.mode === "uv") {
      u.uUvMode.value = uvModeMap[config.uvMode];
      u.uMissing.value = hasUv ? 0 : 1;
    } else {
      u.uChannel.value = customChannelMap[config.customChannel];
      u.uMissing.value = hasCustom ? 0 : 1;
      u.uCustomScale.value = unnormalizedScale(customAttrObj);
      u.uCustomHeatmap.value = customName === "skinWeight" ? 1 : 0;
      u.uSkinBoneIndex.value = customName === "skinWeight" ? skinBoneIndex : -1;
    }

    const modelSize = modelBounds.getSize(new T.Vector3());
    const sphere = modelBounds.getBoundingSphere(new T.Sphere());
    u.uModelMin.value.copy(modelBounds.min);
    u.uModelSize.value.copy(modelSize);
    u.uWorldCenter.value.copy(sphere.center);
    u.uWorldRadius.value = Math.max(sphere.radius, 1e-4);

    if (!geom.boundingBox) geom.computeBoundingBox();
    const localBox = geom.boundingBox;
    if (localBox) {
      u.uLocalMin.value.copy(localBox.min);
      localBox.getSize(u.uLocalSize.value);
    }
    return entry.material;
  }

  clear() {
    for (const entry of this.cache.values()) {
      entry.material.dispose();
    }
    this.cache.clear();
  }

  dispose() {
    this.clear();
  }
}
