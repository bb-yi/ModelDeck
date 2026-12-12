import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { inspectRig } from '../src/rig.ts';
import { BoneAnimation } from '../src/boneAnimation.ts';

function fixture() {
  const root = new T.Group();
  const left = new T.Bone();
  const hand = new T.Bone();
  const other = new T.Bone();
  left.name = 'Shoulder';
  hand.name = other.name = 'Hand';
  hand.position.y = 1;
  left.add(hand);
  root.add(left, other);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([0, 1, 0], 3));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([1, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([1, 0, 0, 0], 4));
  const mesh = new T.SkinnedMesh(geometry);
  const share = new T.SkinnedMesh(geometry);
  const skeleton = new T.Skeleton([left, hand]);
  mesh.bind(skeleton);
  share.bind(new T.Skeleton([left, hand]));
  root.add(mesh, share);
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  const position = new T.VectorKeyframeTrack('Hand.position', [0, 2], [0, 1, 0, 4, 1, 0]);
  const scale = new T.VectorKeyframeTrack('Shoulder.scale', [0, 2], [1, 1, 1, 2, 2, 2], T.InterpolateDiscrete);
  root.animations = [
    new T.AnimationClip('Dance', 2, [position, scale]),
    new T.AnimationClip('Turn', 2, [position.clone()]),
  ];
  return { root, left, hand, other, mesh, position, scale };
}

test('one bone tree per connected rig, even with shared skins or repeated names', () => {
  const { root, left, hand, other } = fixture();
  const rig = inspectRig(root);
  assert.equal(rig.roots.length, 2);
  assert.deepEqual(rig.roots.map(({ bones }) => bones.map(({ id }) => id)), [[left.uuid], [other.uuid]]);
  assert.deepEqual(rig.roots[0].bones[0].children.map(({ id }) => id), [hand.uuid]);
  assert.notEqual(rig.bones.get(hand.uuid)?.path, rig.bones.get(other.uuid)?.path);
});

test('local pose editing deforms skin, keys survive sampling, and delete and undo restore animation', () => {
  const { root, left, hand, other, mesh, position, scale } = fixture();
  const editor = new BoneAnimation(root, inspectRig(root));
  editor.seek(1);
  assert.equal(hand.position.x, 2);
  editor.setComponent(hand.uuid, 'position', 0, 6);
  root.updateMatrixWorld(true);
  assert.equal(mesh.getVertexPosition(0, new T.Vector3()).x, 6);
  assert.equal(other.position.x, 0);
  editor.resetPose(hand.uuid);
  assert.equal(hand.position.x, 2);
  editor.undo();
  assert.equal(hand.position.x, 6);
  editor.setKey(hand.uuid);
  assert.equal(editor.hasKey(hand.uuid), true);
  editor.seek(0.5);
  assert.equal(hand.position.x, 3);
  assert.equal(left.scale.x, 1);
  editor.seek(1);
  editor.removeKey(hand.uuid);
  assert.equal(hand.position.x, 2);
  assert.equal(editor.hasKey(hand.uuid), false);
  editor.undo();
  assert.equal(hand.position.x, 6);
  assert.deepEqual(Array.from(position.times), [0, 2]);
  assert.equal(scale.getInterpolation(), T.InterpolateDiscrete);
});

test('viewport transforms update bone previews and undo them as one edit', () => {
  const { root, hand, mesh } = fixture();
  const editor = new BoneAnimation(root, inspectRig(root));
  editor.seek(1);
  editor.beginTransform(hand.uuid);
  hand.position.x = 6;
  hand.quaternion.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2);
  hand.updateMatrix();
  editor.endTransform();

  assert.equal(editor.hasPreview(hand.uuid), true);
  assert.equal(editor.canUndo, true);
  assert.ok(Math.abs(editor.components(hand.uuid)!.rotation[2] - 90) < 0.001);
  root.updateMatrixWorld(true);
  assert.ok(mesh.getVertexPosition(0, new T.Vector3()).distanceTo(new T.Vector3(6, 1, 0)) < 0.001);

  editor.undo();
  assert.equal(hand.position.x, 2);
  assert.equal(hand.quaternion.angleTo(new T.Quaternion()), 0);
  assert.equal(editor.hasPreview(hand.uuid), false);
});

test('viewport transform clicks without moving do not create edits', () => {
  const { root, hand } = fixture();
  const editor = new BoneAnimation(root, inspectRig(root));
  editor.seek(1);
  editor.beginTransform(hand.uuid);
  editor.endTransform();

  assert.equal(editor.hasPreview(hand.uuid), false);
  assert.equal(editor.canUndo, false);
});

test('setting a bone component to its current value does not create an edit', () => {
  const { root, hand } = fixture();
  const editor = new BoneAnimation(root, inspectRig(root));

  editor.setComponent(hand.uuid, 'position', 0, hand.position.x, {});

  assert.equal(editor.hasPreview(hand.uuid), false);
  assert.equal(editor.canUndo, false);
});

test('drafts apply to a fresh import of the same model by bone path and clip, with atomic validation', () => {
  const source = fixture();
  const editor = new BoneAnimation(source.root, inspectRig(source.root));
  const identity = { name: 'dance.fbx', size: 31, revision: '12345' };
  editor.seek(1);
  editor.setComponent(source.other.uuid, 'position', 0, 3);
  editor.setKey(source.other.uuid);
  editor.selectClip(1);
  editor.seek(1);
  assert.equal(source.other.position.x, 0);
  editor.setComponent(source.hand.uuid, 'scale', 1, 2);
  editor.setKey(source.hand.uuid);
  const saved = editor.save(identity);

  const reloaded = fixture();
  const receiver = new BoneAnimation(reloaded.root, inspectRig(reloaded.root));
  assert.throws(() => receiver.load(saved, { ...identity, revision: '54321' }));
  const broken = JSON.parse(saved);
  broken.clips[1].channels[0].path = '999';
  assert.throws(() => receiver.load(JSON.stringify(broken), identity));
  receiver.seek(1);
  assert.equal(reloaded.other.position.x, 0);
  receiver.load(saved, identity);
  receiver.seek(1);
  assert.equal(reloaded.other.position.x, 3);
  assert.equal(reloaded.hand.position.x, 2);
  receiver.selectClip(1);
  receiver.seek(1);
  assert.equal(reloaded.other.position.x, 0);
  assert.equal(reloaded.hand.scale.y, 2);
  receiver.selectClip(0);
  receiver.seek(1);
  assert.equal(reloaded.other.position.x, 3);
  assert.equal(reloaded.hand.scale.y, 1);
});

test('motion drafts require the same transform basis even when bone paths and clip names match', () => {
  const reference = fixture();
  const direct = fixture();
  direct.root.userData.motionBasis = 'ufbx-1';
  const identity = { name: 'dance.fbx', size: 31, revision: '12345' };
  const assimp = new BoneAnimation(reference.root, inspectRig(reference.root));
  const ufbx = new BoneAnimation(direct.root, inspectRig(direct.root));
  ufbx.seek(1);
  ufbx.setComponent(direct.hand.uuid, 'position', 0, 8);
  ufbx.setKey(direct.hand.uuid);
  const draft = ufbx.save(identity);
  assert.throws(() => assimp.load(draft, identity), /导入器/);
  assert.throws(() => ufbx.load(assimp.save(identity), identity), /导入器/);
  const reopened = fixture();
  reopened.root.userData.motionBasis = 'ufbx-1';
  const editor = new BoneAnimation(reopened.root, inspectRig(reopened.root));
  editor.load(draft, identity);
  editor.seek(1);
  assert.equal(reopened.hand.position.x, 8);
});
