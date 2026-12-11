import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { HoverHighlightManager } from '../src/hoverHighlight.ts';
import { inspectModel } from '../src/inspect.ts';

test('material hover follows original groups by identity and restores object selection', () => {
  const shared = new T.MeshStandardMaterial({ name: 'Cloth' });
  const other = new T.MeshStandardMaterial({ name: 'Cloth' });
  const groups = new T.BoxGeometry();
  groups.clearGroups();
  groups.addGroup(0, 6, 0);
  groups.addGroup(6, 6, 1);
  groups.addGroup(12, 24, 2);
  groups.morphAttributes.position = [groups.attributes.position.clone()];
  const grouped = new T.SkinnedMesh(groups, [shared, other, shared]);
  const skel = new T.Skeleton([new T.Bone()]);
  grouped.bind(skel);
  const another = new T.Mesh(groups, shared);
  const sameName = new T.Mesh(groups, other);
  const originals = new Map<T.Mesh, T.Material | T.Material[]>([
    [grouped, grouped.material], [another, shared], [sameName, other],
  ]);
  grouped.material = new T.MeshBasicMaterial(); // Solid mode still follows original slots.
  const highlights = new HoverHighlightManager();
  highlights.sync(originals, '', grouped.uuid, shared.uuid);
  const overlay = grouped.children[0] as T.SkinnedMesh;
  assert.equal(overlay.geometry, groups);
  assert.equal(overlay.skeleton, skel);
  assert.equal(overlay.morphTargetInfluences, grouped.morphTargetInfluences);
  assert.ok(Array.isArray(overlay.material));
  assert.deepEqual(overlay.material.map((material) => material.visible), [true, false, true]);
  assert.equal(another.children[0]?.visible, true);
  assert.equal(sameName.children.length, 0);
  another.layers.disable(0);
  highlights.sync(originals, '', grouped.uuid, shared.uuid);
  assert.equal(another.children[0].visible, false);
  highlights.sync(originals, '', grouped.uuid, '');
  assert.equal(overlay.visible, true);
  assert.equal(Array.isArray(overlay.material), false);
  highlights.dispose();
});

test('inspection retains identity and semantic slots for a texture shared by materials', () => {
  const map = new T.Texture({ width: 16, height: 8 });
  const first = new T.MeshStandardMaterial({ name: 'Cloth', map, normalMap: map });
  const second = new T.MeshStandardMaterial({ name: 'Cloth', map });
  const object = new T.Mesh(new T.BoxGeometry(), [first, second]);
  const info = inspectModel(object, new T.Vector3());
  assert.equal(info.textures.length, 1);
  assert.deepEqual(info.materials.map(({ id }) => id), [first.uuid, second.uuid]);
  assert.deepEqual(info.materials[0].textures, [
    { slot: 'map', label: '底色', textureId: map.uuid },
    { slot: 'normalMap', label: '法线', textureId: map.uuid },
  ]);
  assert.deepEqual(info.parts[0].textureIds, [map.uuid]);
});
