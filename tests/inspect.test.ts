import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { inspectModel } from '../src/inspect.ts';
test('inspection preserves independent morph channels, named clips, unique skeleton bones and nonindexed triangle counts', () => {
  const root = new T.Group();
  const geom = new T.BoxGeometry().toNonIndexed();
  geom.morphAttributes.position = [geom.attributes.position.clone()];
  const mat = new T.MeshStandardMaterial({ name: '衣料' });
  const bone = new T.Bone();
  bone.name = 'Root';
  root.add(bone);
  const skel = new T.Skeleton([bone]);
  for (const name of ['L', 'R']) {
    const m = new T.SkinnedMesh(geom, mat);
    m.name = name;
    m.bind(skel);
    m.morphTargetDictionary = { Smile: 0 };
    m.morphTargetInfluences = [0.25];
    root.add(m);
  }
  root.animations = [new T.AnimationClip('Run', 2, [])];
  const s = inspectModel(root, new T.Vector3(1, 2, 3));
  assert.equal(s.bones.length, 1);
  assert.equal(s.meshes, 2);
  assert.equal(s.triangles, 24);
  assert.equal(s.materials.length, 1);
  assert.equal(s.morphs.length, 2);
  assert.notEqual(s.morphs[0].id, s.morphs[1].id);
  assert.deepEqual(s.clips, [{ name: 'Run', duration: 2 }]);
  assert.deepEqual(s.dimensions, [1, 2, 3]);
});
