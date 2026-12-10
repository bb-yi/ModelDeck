import * as T from "three";
export function inspectModel(root: T.Object3D, size: T.Vector3) {
  let meshes = 0,
    triangles = 0,
    vertices = 0,
    points = 0;
  const materials = new Set<T.Material>(),
    textures = new Map<T.Texture, string[]>(),
    bones = new Set<T.Bone>();
  const parts: {
    uuid: string;
    name: string;
    vertices: number;
    attributes: string;
    geometry: T.BufferGeometry;
    uvLayers: string[];
    textureIds: string[];
  }[] = [];
  const morphs: {
    id: string;
    mesh: string;
    name: string;
    value: number;
    index: number;
    uuid: string;
  }[] = [];
  root.traverse((n) => {
    if (n instanceof T.Bone) bones.add(n);
    if (n instanceof T.SkinnedMesh)
      n.skeleton.bones.forEach((b) => bones.add(b));
    if (!(n instanceof T.Mesh || n instanceof T.Points || n instanceof T.Line))
      return;
    const g = n.geometry,
      count = g.attributes.position?.count ?? 0,
      materialList = [n.material].flat();
    vertices += count;
    if (n instanceof T.Mesh) {
      meshes++;
      triangles +=
        Math.floor((g.index?.count ?? count) / 3) *
        (n instanceof T.InstancedMesh ? n.count : 1);
      for (const [name, index] of Object.entries(n.morphTargetDictionary ?? {}))
        morphs.push({
          id: n.uuid + ":" + index,
          uuid: n.uuid,
          index,
          name,
          mesh: n.name || "网格 " + meshes,
          value: n.morphTargetInfluences?.[index] ?? 0,
        });
    } else if (n instanceof T.Points) points += count;
    parts.push({
      uuid: n.uuid,
      name: n.name || "几何体 " + (parts.length + 1),
      vertices: count,
      attributes: Object.keys(g.attributes).join(" · "),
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
  return {
    meshes,
    triangles,
    points,
    vertices,
    dimensions: size.toArray(),
    parts,
    morphs,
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
