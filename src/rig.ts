import * as T from 'three';

export interface RigBone {
  id: string;
  name: string;
  path: string;
  node: T.Bone;
  parent?: RigBone;
  children: RigBone[];
}

export function inspectRig(model: T.Object3D) {
  const bones = new Map<string, RigBone>();
  const skins = new Set<T.Skeleton>();
  const addBone = (node: T.Bone, path: string) => {
    bones.set(node.uuid, {
      id: node.uuid, name: node.name || `骨骼 ${bones.size + 1}`,
      path, node, children: [],
    });
  };
  function visit(node: T.Object3D, path: string) {
    if (node instanceof T.Bone) addBone(node, path);
    if (node instanceof T.SkinnedMesh) skins.add(node.skeleton);
    node.children.forEach((child, index) => visit(child, `${path}/${index}`));
  }
  visit(model, '');
  for (const skin of skins) {
    for (const node of skin.bones) {
      if (node && !bones.has(node.uuid)) addBone(node, `skin/${bones.size}`);
    }
  }

  const groups = new Map<RigBone, RigBone>();
  function groupOf(bone: RigBone): RigBone {
    const parent = groups.get(bone);
    if (!parent) return bone;
    const group = groupOf(parent);
    groups.set(bone, group);
    return group;
  }
  const roots: RigBone[] = [];
  for (const bone of bones.values()) {
    let node = bone.node.parent;
    while (node && !bones.has(node.uuid)) node = node.parent;
    const parent = node && bones.get(node.uuid);
    if (parent) {
      bone.parent = parent;
      parent.children.push(bone);
      groups.set(bone, parent);
    } else roots.push(bone);
  }
  for (const skin of skins) {
    const first = skin.bones.find((node) => node && bones.has(node.uuid));
    if (!first) continue;
    const group = groupOf(bones.get(first.uuid)!);
    for (const node of skin.bones) {
      const bone = node && bones.get(node.uuid);
      if (!bone) continue;
      const other = groupOf(bone);
      if (other !== group) groups.set(other, group);
    }
  }
  const byGroup = new Map<RigBone, RigBone[]>();
  for (const bone of roots) {
    const group = groupOf(bone);
    const list = byGroup.get(group);
    if (list) list.push(bone);
    else byGroup.set(group, [bone]);
  }
  return {
    bones,
    roots: [...byGroup].map(([group, bones], index) => ({
      id: `rig:${group.id}`, name: `骨架 ${index + 1}`, bones,
    })),
  };
}

export type Rig = ReturnType<typeof inspectRig>;
