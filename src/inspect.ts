import * as T from "three";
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

export function inspectModel(root: T.Object3D, size: T.Vector3) {
  let meshes = 0,
    triangles = 0,
    vertices = 0,
    points = 0,
    meshesWithColor = 0;
  const materials = new Set<T.Material>(),
    textures = new Map<T.Texture, string[]>(),
    bones = new Set<T.Bone>();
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
    if (n instanceof T.Bone) bones.add(n);
    if (n instanceof T.SkinnedMesh)
      n.skeleton.bones.forEach((b) => bones.add(b));
    if (!(n instanceof T.Mesh || n instanceof T.Points || n instanceof T.Line))
      return;
    const g = n.geometry,
      count = g.attributes.position?.count ?? 0,
      materialList = [n.material].flat();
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
      textureIds:
        n instanceof T.Mesh
          ? [
              ...new Set(
                materialList.flatMap((material) =>
                  Object.values(material)
                    .filter(
                      (value): value is T.Texture => value instanceof T.Texture,
                    )
                    .map((texture) => texture.uuid),
                ),
              ),
            ]
          : [],
      uvLayers:
        n instanceof T.Mesh
          ? Object.keys(g.attributes)
              .filter((key) => /^uv\d*$/.test(key))
              .sort()
          : [],
    });
    for (const m of materialList) materials.add(m);
  });
  for (const m of materials)
    for (const [slot, v] of Object.entries(m)) {
      if (!(v instanceof T.Texture)) continue;
      const uses = textures.get(v) ?? [];
      uses.push(`${m.name || m.type} · ${slot}`);
      textures.set(v, uses);
    }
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
    bones: [...bones].map((b, i) => ({
      name: b.name || "骨骼 " + (i + 1),
      parent: b.parent instanceof T.Bone ? b.parent.name : "",
    })),
    materials: [...materials].map((m) => ({
      name: m.name || m.type,
      type: m.type,
    })),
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
