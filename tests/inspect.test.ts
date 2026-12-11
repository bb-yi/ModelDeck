import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { inspectModel } from "../src/inspect.ts";
test("inspection preserves independent morph channels, named clips, unique skeleton bones and nonindexed triangle counts", () => {
  const root = new T.Group();
  const geom = new T.BoxGeometry().toNonIndexed();
  geom.morphAttributes.position = [geom.attributes.position.clone()];
  const mat = new T.MeshStandardMaterial({ name: "衣料" });
  const bone = new T.Bone();
  bone.name = "Root";
  root.add(bone);
  const skel = new T.Skeleton([bone]);
  for (const name of ["L", "R"]) {
    const m = new T.SkinnedMesh(geom, mat);
    m.name = name;
    m.bind(skel);
    m.morphTargetDictionary = { Smile: 0 };
    m.morphTargetInfluences = [0.25];
    root.add(m);
  }
  root.animations = [new T.AnimationClip("Run", 2, [])];
  const s = inspectModel(root, new T.Vector3(1, 2, 3));
  assert.equal(s.rig.bones.size, 1);
  assert.equal(s.meshes, 2);
  assert.equal(s.triangles, 24);
  assert.equal(s.materials.length, 1);
  assert.equal(s.morphs.length, 2);
  assert.notEqual(s.morphs[0].id, s.morphs[1].id);
  assert.deepEqual(s.clips, [{ name: "Run", duration: 2 }]);
  assert.deepEqual(s.dimensions, [1, 2, 3]);
});

test("UV layers and image slots stay attached to the imported objects and original texture", () => {
  const geometry = new T.BoxGeometry();
  geometry.setAttribute("uv1", geometry.getAttribute("uv").clone());
  const map = new T.Texture({ width: 16, height: 8 } as HTMLImageElement);
  const object = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ name: "服装", map, emissiveMap: map }),
  );
  const info = inspectModel(object, new T.Vector3());
  assert.deepEqual(info.parts[0].uvLayers, ["uv", "uv1"]);
  assert.equal(info.parts[0].geometry, geometry);
  assert.deepEqual(info.parts[0].textureIds, [map.uuid]);
  assert.deepEqual(info.parts[0].textureIds, [
    ...new Set(info.parts[0].textureIds),
  ]);
  assert.equal(info.textures.length, 1);
  assert.equal(info.textures[0].texture, map);
  assert.deepEqual(info.textures[0].uses, ["服装 · map", "服装 · emissiveMap"]);
});
