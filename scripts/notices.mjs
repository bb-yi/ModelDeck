import {
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
const decoders = 'dist/decoders';
await mkdir(decoders, { recursive: true });
for (const file of [
  'assimpjs.js',
  'assimpjs.wasm',
  'license.assimp.txt',
  'license.assimpjs.txt',
])
  await copyFile('vendor/fbx-decoder/' + file, decoders + '/' + file);
await mkdir(decoders + '/draco', { recursive: true });
for (const file of [
  'draco_decoder.js',
  'draco_decoder.wasm',
  'draco_wasm_wrapper.js',
]) {
  await copyFile(
    'node_modules/three/examples/jsm/libs/draco/gltf/' + file,
    decoders + '/draco/' + file,
  );
}
await cp('licenses', 'dist/licenses', { recursive: true });
await copyFile('vendor/ufbx-decoder/LICENSE', 'dist/licenses/ufbx.txt');
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const notices = [];
for (const [folder, entry] of Object.entries(lock.packages)) {
  if (!folder || entry.dev) continue;
  const names = await readdir(folder).catch(() => []);
  for (const name of names.filter((n) =>
    /^(license|licence|copying)(\.|$)/i.test(n),
  )) {
    const text = await readFile(path.join(folder, name), 'utf8').catch(
      () => null,
    );
    if (text) notices.push(folder + ' @ ' + entry.version + '\n' + text.trim());
  }
}
await writeFile('dist/licenses/dependencies.txt', notices.join('\n\n'));
