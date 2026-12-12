import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { AttributeMaterialManager } from '../src/attributeShader.ts';
import { defaultAttributeConfig } from '../src/workspaceState.ts';

test('selected skin weight heatmap reads only the selected skin index slots', () => {
  const manager = new AttributeMaterialManager();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([2, 7, 3, 2], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([0.4, 0.3, 0.2, 0.1], 4));
  const bone = new T.Bone();
  const mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new T.Skeleton([bone]));
  const bounds = new T.Box3(new T.Vector3(-1, -1, -1), new T.Vector3(1, 1, 1));
  const material = manager.getMaterial(mesh, {
    ...defaultAttributeConfig,
    mode: 'custom',
    customAttribute: 'skinWeight',
  }, bounds, 7);

  assert.match(material.vertexShader, /abs\(skinIndex\[i\] - uSkinBoneIndex\)/);
  assert.match(material.vertexShader, /vSkinBoneWeight \+= skinWeight\[i\]/);
  assert.match(material.fragmentShader, /uSkinBoneIndex >= 0\.0 \? vSkinBoneWeight/);
  assert.match(material.fragmentShader, /uSkinBoneIndex < -1\.5 \? 0\.0/);
  assert.equal(material.uniforms.uSkinBoneIndex.value, 7);

  manager.dispose();
  geometry.dispose();
  mesh.material.dispose();
});
