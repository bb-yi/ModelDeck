import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  MTLLoader,
  type MaterialInfo,
} from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { fileType, relativeAssetUrl } from './library';
import { buildUfbxAsset } from './ufbx';

export interface ModelFile {
  name: string;
  size: number;
  revision: string;
}
export interface Library {
  folder: string;
  baseUrl: string;
  selected: string | null;
  files: ModelFile[];
}
export type { Appearance } from './matcap';
export type Phase = (message: string) => void;
// ufbx avoids the multi-second Assimp-to-GLB conversion for animation-heavy FBX.
// Keep an explicit query override for files that need the legacy importer.
export const useUfbx = new URLSearchParams(location.search).get('fbx') !== 'assimp';
const draco = new DRACOLoader().setDecoderPath('/decoders/draco/');

const pendingWrites = new Map<string, Promise<void>>();
type WorkerMessage = { phase?: string; error?: string; bytes?: ArrayBuffer };

function readFbxWorker(url: string, file: ModelFile, signal: AbortSignal, phase: Phase, direct: boolean) {
  signal.throwIfAborted();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const worker = direct ? new Worker('/ufbx-worker.js', { type: 'module' }) : new Worker('/fbx-worker.js');
    const finish = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = (e) => {
      finish();
      reject(new Error(e.message || 'FBX 解码器启动失败'));
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.phase) {
        phase(data.phase);
        return;
      }
      finish();
      if (data.bytes) resolve(data.bytes);
      else reject(new Error(data.error || 'FBX 解码器未返回场景'));
    };
    worker.postMessage({ url, name: file.name });
  });
}

// The prototype only retains the most recent decoded scene for this page. The key
// is also checked by the normal revision metadata that drives the Assimp cache.
let recentUfbx: { key: string; bytes: ArrayBuffer } | undefined;

// Bump when the converter changes the scene representation.
const fbxCacheVersion = 'assimp-5.2-modeldeck-1';
async function convertFbx(
  url: string,
  file: ModelFile,
  signal: AbortSignal,
  phase: Phase,
) {
  const key = `${url}?converter=${fbxCacheVersion}&revision=${file.revision}&size=${file.size}`;
  const cache = await caches.open('modeldeck-fbx-v1').catch(() => null);
  await pendingWrites.get(key);
  const cached = await cache?.match(key);
  signal.throwIfAborted();
  if (cached) return cached.arrayBuffer();
  phase('正在读取 FBX');
  const bytes = await readFbxWorker(url, file, signal, phase, false);
  if (cache) {
    const write = (async () => {
      await cache.put(key, new Response(bytes));
      const keys = await cache.keys();
      await Promise.all(
        keys.filter((_, i) => i < keys.length - 30).map((k) => cache.delete(k)),
      );
    })()
      .catch(() => {})
      .finally(() => pendingWrites.delete(key));
    pendingWrites.set(key, write);
  }
  return bytes;
}

export async function loadAsset(
  lib: Library,
  file: ModelFile,
  signal: AbortSignal,
  phase: Phase,
) {
  const base = lib.baseUrl,
    url = base + encodeURIComponent(file.name);
  const missing = new Set<string>();
  const manager = new T.LoadingManager();
  manager.setURLModifier((raw) => {
    if (/^(data:|blob:)/.test(raw)) return raw;
    const relative = raw.startsWith(base) ? raw.slice(base.length) : raw;
    return (
      relativeAssetUrl(relative, base) ??
      base + '__unavailable__/' + encodeURIComponent(raw)
    );
  });
  manager.onError = (address) => {
    try {
      missing.add(decodeURIComponent(address.replace(base, '')));
    } catch {
      missing.add(address);
    }
  };
  const fetchFile = async (address: string) => {
    const response = await fetch(address, { signal });
    if (!response.ok) throw new Error('读取失败 · ' + file.name);
    return response;
  };
  const ext = fileType(file.name);
  phase('正在读取模型');
  if (ext === 'fbx' && useUfbx) {
    const key = `${url}?revision=${file.revision}&size=${file.size}`;
    phase('ufbx · 正在读取 FBX');
    try {
      const bytes = recentUfbx?.key === key ? recentUfbx.bytes : await readFbxWorker(url, file, signal, phase, true);
      signal.throwIfAborted();
      phase('ufbx · 正在准备场景与材质');
      const asset = await buildUfbxAsset(bytes, base, signal);
      signal.throwIfAborted();
      recentUfbx = { key, bytes };
      return asset;
    } catch (error) {
      signal.throwIfAborted();
      // Keep the broad FBX support of the legacy importer for files outside ufbx's
      // supported feature set. The fast path remains the default for common rigs.
      phase('兼容导入器 · 正在读取 FBX');
    }
  }
  let object: T.Object3D;
  if (['gltf', 'glb', 'fbx'].includes(ext)) {
    const bytes =
      ext === 'fbx'
        ? await convertFbx(url, file, signal, phase)
        : await (await fetchFile(url)).arrayBuffer();
    signal.throwIfAborted();
    phase('正在准备材质');
    const gltf = new GLTFLoader(manager)
      .setMeshoptDecoder(MeshoptDecoder)
      .setDRACOLoader(draco);
    const asset = await gltf.parseAsync(bytes, base);
    object = asset.scene;
    object.animations = asset.animations;
  } else if (ext === 'obj') {
    const text = await (await fetchFile(url)).text();
    const obj = new OBJLoader(manager);
    const materialInfo: Record<string, MaterialInfo> = {};
    const materialSources = new Map<string, string>();
    for (const match of text.matchAll(/^\s*mtllib\s+(.+?)\s*$/gim)) {
      const ref = match[1].trim(),
        address = relativeAssetUrl(ref, base);
      if (!address) {
        missing.add(ref);
        continue;
      }
      const response = await fetch(address, { signal });
      if (!response.ok) {
        missing.add(ref);
        continue;
      }
      const mtl = new MTLLoader(manager).parse(
        await response.text(),
        new URL('.', address).href,
      );
      Object.assign(materialInfo, mtl.materialsInfo);
      for (const name of Object.keys(mtl.materialsInfo))
        materialSources.set(name, mtl.baseUrl);
    }
    let idle: Promise<void> = Promise.resolve();
    manager.onStart = () => {
      idle = new Promise((resolve) => {
        manager.onLoad = resolve;
      });
    };
    const materials = new MTLLoader(manager).parse('', base);
    materials.setMaterials(materialInfo);
    for (const name of Object.keys(materialInfo)) {
      materials.baseUrl = materialSources.get(name)!;
      materials.create(name);
    }
    object = obj.setMaterials(materials).parse(text);
    await idle;
  } else {
    const bytes = await (await fetchFile(url)).arrayBuffer();
    const geometry =
      ext === 'stl'
        ? new STLLoader().parse(bytes)
        : new PLYLoader().parse(bytes);
    const colors = geometry.hasAttribute('color');
    if (ext === 'ply' && !geometry.index) {
      object = new T.Points(
        geometry,
        new T.PointsMaterial({
          color: colors ? 0xffffff : 0xbbc6d8,
          vertexColors: colors,
          size: 2,
          sizeAttenuation: false,
        }),
      );
    } else {
      if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
      object = new T.Mesh(
        geometry,
        new T.MeshStandardMaterial({
          color: colors ? 0xffffff : 0xb9c5d4,
          vertexColors: colors,
          side: T.DoubleSide,
          roughness: 0.72,
        }),
      );
    }
  }
  return { object, missing: [...missing], warnings: [] as string[] };
}
