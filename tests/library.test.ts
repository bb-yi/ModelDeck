import test from 'node:test';
import assert from 'node:assert/strict';
import {
  browse,
  fileType,
  sortedModels,
  relativeAssetUrl,
} from '../src/library.ts';

test('目录只显示支持的文件，中文名称与编号自然排序', () => {
  assert.deepEqual(
    sortedModels(['角色10.FBX', '角色2.fbx', '素材.png', '角色1.glb']),
    ['角色1.glb', '角色2.fbx', '角色10.FBX'],
  );
  assert.equal(fileType('衣服.v2.GLB'), 'glb');
});
test('从过滤后的结果翻页，首尾循环并处理空列表', () => {
  assert.equal(browse(['猫', '鹿'], '鹿', 1), '猫');
  assert.equal(browse(['猫', '鹿'], '猫', -1), '鹿');
  assert.equal(browse([], '鹿', 1), undefined);
});
test('跨平台相对贴图路径保留中文、空格、井号', () => {
  const base = 'https://modeldeck.local/assets/abc/';
  assert.equal(
    relativeAssetUrl('Textures\\发 色#1.png', base),
    base + 'Textures/%E5%8F%91%20%E8%89%B2%231.png',
  );
  assert.equal(relativeAssetUrl('https://unrelated.invalid/t.png', base), null);
});
