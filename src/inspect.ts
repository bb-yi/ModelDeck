import * as T from "three";
import { inspectRig } from "./rig.ts";
export interface VertexAttributeDetail {
  name: string;
  itemSize: number;
  vectorType: string;
  dataType: string;
  normalized: boolean;
}

export interface VertexAttributeSummary extends VertexAttributeDetail {
  meshCount: number;
  totalMeshes: number;
}

export interface MorphTargetRef {
  id: string;
  uuid: string;
  index: number;
  name: string;
  mesh: string;
  value: number;
}

export interface MorphChannelGroup {
  name: string;
  value: number;
  targets: MorphTargetRef[];
}

function vectorTypeForSize(size: number) {
  if (size === 1) return "float";
  if (size === 2) return "vec2";
  if (size === 3) return "vec3";
  if (size === 4) return "vec4";
  return `vec${size}`;
}

function arrayTypeName(attr: T.BufferAttribute | T.InterleavedBufferAttribute) {
  const ctor = attr.array?.constructor?.name ?? "Float32Array";
  return ctor.replace(/Array$/, "");
}

const textureSlots: Record<string, string> = {
  map: "底色", normalMap: "法线", roughnessMap: "粗糙度", metalnessMap: "金属度",
  aoMap: "环境遮蔽", emissiveMap: "自发光", alphaMap: "透明度", bumpMap: "凹凸",
  displacementMap: "置换", lightMap: "光照", specularMap: "高光", envMap: "环境反射",
  clearcoatMap: "清漆", clearcoatNormalMap: "清漆法线", clearcoatRoughnessMap: "清漆粗糙度",
  transmissionMap: "透射", thicknessMap: "厚度", sheenColorMap: "织物光泽颜色",
  sheenRoughnessMap: "织物光泽粗糙度", specularColorMap: "高光颜色",
  specularIntensityMap: "高光强度", anisotropyMap: "各向异性",
  iridescenceMap: "虹彩", iridescenceThicknessMap: "虹彩厚度",
};

export function inspectModel(root: T.Object3D, size: T.Vector3) {
  let meshes = 0,
    triangles = 0,
    vertices = 0,
    points = 0,
    meshesWithColor = 0;
  const textures = new Map<T.Texture, string[]>();
  const materials = new Map<T.Material, {
    id: string;
    name: string;
    type: string;
    textures: { slot: string; label: string; textureId: string }[];
  }>();
  const parts: {
    uuid: string;
    name: string;
    vertices: number;
    attributes: string;
    attributeDetails: VertexAttributeDetail[];
    hasVertexColor: boolean;
    geometry: T.BufferGeometry;
    uvLayers: string[];
    textureIds: string[];
  }[] = [];
  const morphs: MorphTargetRef[] = [];
  const morphGroupMap = new Map<string, MorphTargetRef[]>();
  const attrSummaryMap = new Map<
    string,
    { detail: VertexAttributeDetail; meshCount: number }
  >();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh || n instanceof T.Points || n instanceof T.Line))
      return;
    const g = n.geometry,
      count = g.attributes.position?.count ?? 0,
      materialList = [n.material].flat();
    const textureIds = new Set<string>();
    for (const material of materialList) {
      let entry = materials.get(material);
      if (!entry) {
        const name = material.name || material.type;
        entry = { id: material.uuid, name, type: material.type, textures: [] };
        for (const [slot, texture] of Object.entries(material)) {
          if (!(texture instanceof T.Texture)) continue;
          const uses = textures.get(texture) ?? [];
          uses.push(`${name} · ${slot}`);
          textures.set(texture, uses);
          entry.textures.push({ slot, label: textureSlots[slot] ?? slot, textureId: texture.uuid });
        }
        materials.set(material, entry);
      }
      for (const { textureId } of entry.textures) textureIds.add(textureId);
    }
    const attributeDetails: VertexAttributeDetail[] = (
      Object.entries(g.attributes) as [
        string,
        T.BufferAttribute | T.InterleavedBufferAttribute,
      ][]
    ).map(([attrName, attr]) => ({
      name: attrName,
      itemSize: attr.itemSize,
      vectorType: vectorTypeForSize(attr.itemSize),
      dataType: arrayTypeName(attr),
      normalized: Boolean(attr.normalized),
    }));
    const hasVertexColor = Boolean(g.getAttribute("color"));
    vertices += count;
    if (n instanceof T.Mesh) {
      meshes++;
      if (hasVertexColor) meshesWithColor++;
      for (const detail of attributeDetails) {
        const entry = attrSummaryMap.get(detail.name);
        if (entry) entry.meshCount++;
        else attrSummaryMap.set(detail.name, { detail, meshCount: 1 });
      }
      triangles +=
        Math.floor((g.index?.count ?? count) / 3) *
        (n instanceof T.InstancedMesh ? n.count : 1);
      for (const [name, index] of Object.entries(n.morphTargetDictionary ?? {})) {
        const entry: MorphTargetRef = {
          id: n.uuid + ":" + index,
          uuid: n.uuid,
          index,
          name,
          mesh: n.name || "网格 " + meshes,
          value: n.morphTargetInfluences?.[index] ?? 0,
        };
        morphs.push(entry);
        const list = morphGroupMap.get(name);
        if (list) list.push(entry);
        else morphGroupMap.set(name, [entry]);
      }
    } else if (n instanceof T.Points) points += count;
    parts.push({
      uuid: n.uuid,
      name: n.name || "几何体 " + (parts.length + 1),
      vertices: count,
      attributes: Object.keys(g.attributes).join(" · "),
      attributeDetails,
      hasVertexColor,
      geometry: g,
      textureIds: [...textureIds],
      uvLayers:
        n instanceof T.Mesh
          ? Object.keys(g.attributes)
              .filter((key) => /^uv\d*$/.test(key))
              .sort()
          : [],
    });
  });
  const morphGroups: MorphChannelGroup[] = [...morphGroupMap.entries()].map(
    ([name, targets]) => ({
      name,
      value: targets[0]?.value ?? 0,
      targets,
    }),
  );
  const vertexAttributes: VertexAttributeSummary[] = [
    ...attrSummaryMap.values(),
  ].map(({ detail, meshCount }) => ({
    ...detail,
    meshCount,
    totalMeshes: meshes,
  }));
  const extraAttributes = vertexAttributes.filter(
    (attr) =>
      attr.name !== "position" &&
      attr.name !== "normal" &&
      attr.name !== "tangent" &&
      attr.name !== "color" &&
      !/^uv\d*$/.test(attr.name),
  );
  return {
    meshes,
    triangles,
    points,
    vertices,
    dimensions: size.toArray(),
    parts,
    uvLayers: [...new Set(parts.flatMap((part) => part.uvLayers))].sort(),
    morphs,
    morphGroups,
    vertexAttributes,
    extraAttributes,
    hasVertexColor: meshesWithColor > 0,
    meshesWithColor,
    missingVertexColorMeshes: Math.max(0, meshes - meshesWithColor),
    rig: inspectRig(root),
    materials: [...materials.values()],
    textures: [...textures].map(([t, uses], i) => ({
      texture: t,
      uses,
      name: t.name || `贴图 ${i + 1}`,
      width: t.image?.width ?? 0,
      height: t.image?.height ?? 0,
    })),
    clips: root.animations.map((c, i) => ({
      name: c.name || "动作 " + (i + 1),
      duration: c.duration,
    })),
  };
}
export type ModelInfo = ReturnType<typeof inspectModel>;
