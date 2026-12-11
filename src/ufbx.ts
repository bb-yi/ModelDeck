import * as T from 'three';
import { relativeAssetUrl } from './library.ts';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';

const ufbxMotionBasis = 'ufbx-1';
const absent = 0xffffffff;
const decoder = new TextDecoder();

// Layout written by vendor/ufbx-decoder/bridge.c. Only the worker produces these packets.
class Packet {
  private offset = 0;
  private view: DataView;
  private buffer: ArrayBuffer;
  constructor(buffer: ArrayBuffer) {
    this.buffer = buffer;
    this.view = new DataView(buffer);
  }
  uint() {
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }
  uints(count: number) {
    const values = new Uint32Array(this.buffer, this.offset, count);
    this.offset += values.byteLength;
    return values;
  }
  floats(count: number) {
    const values = new Float32Array(this.buffer, this.offset, count);
    this.offset += values.byteLength;
    return values;
  }
  blob() {
    const size = this.uint();
    const bytes = new Uint8Array(this.buffer, this.offset, size);
    this.offset += Math.ceil(size / 4) * 4;
    return bytes;
  }
  text() { return decoder.decode(this.blob()); }
  list<V>(read: () => V) {
    const count = this.uint();
    if (count > (this.view.byteLength - this.offset) / 4) throw new Error('ufbx 场景数据不完整');
    return Array.from({ length: count }, read);
  }
}

function applyTransform(object: T.Object3D, values: Float32Array) {
  object.position.fromArray(values, 0);
  object.quaternion.fromArray(values, 3);
  object.scale.fromArray(values, 7);
}

function readMesh(packet: Packet, nodes: T.Object3D[]) {
  const flags = packet.uint();
  const uvNames = packet.list(() => packet.text());
  const schema: [string, number][] = [['position', 3], ['normal', 3]];
  uvNames.forEach((_, i) => schema.push([i ? `uv${i}` : 'uv', 2]));
  if (flags & 1) schema.push(['tangent', 4]);
  if (flags & 2) schema.push(['color', 4]);
  const bones: T.Bone[] = [];
  const inverses: T.Matrix4[] = [];
  if (flags & 4) {
    schema.push(['skinIndex', 4], ['skinWeight', 4]);
    const count = packet.uint();
    for (let i = 0; i < count; i++) {
      bones.push(nodes[packet.uint()] as T.Bone);
      const v = packet.floats(12);
      inverses.push(new T.Matrix4().set(v[0], v[3], v[6], v[9], v[1], v[4], v[7], v[10], v[2], v[5], v[8], v[11], 0, 0, 0, 1));
    }
  }
  const parts = packet.list(() => ({ start: packet.uint(), count: packet.uint(), slot: packet.uint() }));
  const stride = schema.reduce((sum, [, size]) => sum + size, 0);
  const buffer = new T.InterleavedBuffer(packet.floats(packet.uint() * stride), stride);
  const geometry = new T.BufferGeometry();
  let offset = 0;
  for (const [name, size] of schema) {
    geometry.setAttribute(name, new T.InterleavedBufferAttribute(buffer, size, offset));
    offset += size;
  }
  geometry.setIndex(new T.BufferAttribute(packet.uints(packet.uint()), 1));
  parts.forEach(({ start, count }, i) => geometry.addGroup(start, count, i));
  return { geometry, parts, uvNames, bones, inverses };
}

const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap'] as const;

export async function buildUfbxAsset(bytes: ArrayBuffer, base: string, signal: AbortSignal) {
  const packet = new Packet(bytes);
  if (packet.uint() !== 0x31584655) throw new Error('ufbx 场景数据版本不匹配');
  const nodeRecords = packet.list(() => {
    const name = packet.text(), mesh = packet.uint(), flags = packet.uint();
    const node = flags & 1 ? new T.Bone() : new T.Group();
    node.name = name;
    node.visible = (flags & 2) !== 0;
    applyTransform(node, packet.floats(10));
    const geometryTransform = flags & 4 ? packet.floats(10) : null;
    const children = packet.uints(packet.uint());
    const materials = packet.uints(packet.uint());
    return { node, mesh, geometryTransform, children, materials };
  });
  const object = nodeRecords[0].node;
  object.userData.motionBasis = ufbxMotionBasis;
  const nodes = nodeRecords.map(({ node }) => node);
  for (const { node, children } of nodeRecords) for (const id of children) node.add(nodes[id]);
  const meshes = packet.list(() => readMesh(packet, nodes));
  const files = packet.list(() => ({ path: packet.text(), content: packet.blob() }));
  const textures = packet.list(() => ({
    file: packet.uint(), name: packet.text(), uv: packet.text(), wrap: packet.uint(), matrix: packet.floats(6),
  }));
  const materials = packet.list(() => ({
    name: packet.text(), values: packet.floats(11), doubleSided: packet.uint() !== 0, textures: packet.uints(textureSlots.length),
  }));
  object.animations = packet.list(() => {
    const name = packet.text(), [duration] = packet.floats(1);
    const tracks: T.KeyframeTrack[] = [];
    const count = packet.uint();
    for (let i = 0; i < count; i++) {
      const uuid = nodes[packet.uint()].uuid;
      for (const [prop, size] of [['position', 3], ['quaternion', 4], ['scale', 3]] as const) {
        const keys = packet.uint();
        if (!keys) continue;
        const times = packet.floats(keys), values = packet.floats(keys * size);
        const Track = size === 4 ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
        tracks.push(new Track(`${uuid}.${prop}`, times, values));
      }
    }
    const clip = new T.AnimationClip(name, duration, tracks);
    clip.name = name;
    return clip;
  });
  const warnings = new Set(packet.list(() => packet.text()));
  const missing = new Set<string>();
  const materialCache = new Map<string, T.MeshStandardMaterial>();
  const textureCache = new Map<string, Promise<T.Texture | null>>();
  const images = new Map<number, Promise<HTMLImageElement | HTMLCanvasElement | null>>();
  const pending: Promise<unknown>[] = [];

  function image(fileId: number) {
    let loading = images.get(fileId);
    if (loading) return loading;
    const { path, content } = files[fileId];
    loading = (async () => {
      try {
        let blob: Blob;
        if (content.byteLength) blob = new Blob([content]);
        else {
          const name = path.split(/[\\/]/).at(-1)!;
          const addresses = new Set([relativeAssetUrl(path, base), relativeAssetUrl(name, base)]);
          let response: Response | undefined;
          for (const address of addresses) {
            if (!address?.startsWith(base)) continue;
            const result = await fetch(address, { signal });
            if (result.ok) { response = result; break; }
          }
          if (!response) throw new Error('找不到贴图');
          blob = await response.blob();
        }
        signal.throwIfAborted();
        if (/\.tga$/i.test(path)) {
          // Three's declaration names DataTexture, while parse() returns the loader's pixel record.
          const data = new TGALoader().parse(await blob.arrayBuffer()) as unknown as { width: number; height: number; data: Uint8Array };
          signal.throwIfAborted();
          const canvas = document.createElement('canvas');
          canvas.width = data.width;
          canvas.height = data.height;
          const pixels = new ImageData(new Uint8ClampedArray(data.data), data.width, data.height);
          canvas.getContext('2d')!.putImageData(pixels, 0, 0);
          return canvas;
        }
        const url = URL.createObjectURL(blob);
        try {
          const element = new Image();
          element.src = url;
          await element.decode();
          signal.throwIfAborted();
          return element;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (error) {
        if (signal.aborted) throw error;
        missing.add(path || 'FBX 内嵌贴图');
        return null;
      }
    })();
    images.set(fileId, loading);
    return loading;
  }

  function texture(id: number, channel: number, srgb: boolean) {
    const key = `${id}/${channel}/${srgb}`;
    const cached = textureCache.get(key);
    if (cached) return cached;
    const { file, name, wrap, matrix } = textures[id];
    const loading = image(file).then((element) => {
      if (!element) return null;
      const result = new T.Texture(element);
      result.name = name || files[file].path.split(/[\\/]/).at(-1) || '内嵌贴图';
      result.channel = channel;
      result.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
      result.wrapS = wrap & 1 ? T.RepeatWrapping : T.ClampToEdgeWrapping;
      result.wrapT = wrap & 2 ? T.RepeatWrapping : T.ClampToEdgeWrapping;
      result.flipY = false;
      result.matrixAutoUpdate = false;
      result.matrix.set(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5], 0, 0, 1);
      result.needsUpdate = true;
      return result;
    });
    textureCache.set(key, loading);
    return loading;
  }

  function material(id: number, uvNames: string[], vertexColors: boolean) {
    const key = JSON.stringify([id, vertexColors, uvNames]);
    const cached = materialCache.get(key);
    if (cached) return cached;
    const record = materials[id];
    const result = new T.MeshStandardMaterial({ vertexColors });
    materialCache.set(key, result);
    if (!record) return result;
    const [r, g, b, er, eg, eb, ei, roughness, metalness, opacity, bump] = record.values;
    result.name = record.name;
    result.color.setRGB(r, g, b);
    result.emissive.setRGB(er, eg, eb);
    result.emissiveIntensity = ei;
    result.roughness = T.MathUtils.clamp(roughness, 0, 1);
    result.metalness = T.MathUtils.clamp(metalness, 0, 1);
    result.opacity = T.MathUtils.clamp(opacity, 0, 1);
    result.transparent = result.opacity < 1;
    result.bumpScale = bump;
    result.side = record.doubleSided ? T.DoubleSide : T.FrontSide;
    record.textures.forEach((textureId, index) => {
      if (textureId === absent) return;
      const slot = textureSlots[index], uv = textures[textureId].uv;
      const channel = uv && uv !== 'default' ? uvNames.indexOf(uv) : 0;
      if (!uvNames.length || channel < 0 || channel > 3) {
        warnings.add(`贴图 ${textures[textureId].name || slot} 的 UV 通道无法使用`);
        return;
      }
      pending.push(texture(textureId, channel, slot === 'map' || slot === 'emissiveMap').then((map) => {
        result[slot] = map;
        if (map && slot === 'alphaMap') result.transparent = true;
      }));
    });
    return result;
  }

  const identity = new T.Matrix4();
  for (const record of nodeRecords) {
    const data = meshes[record.mesh];
    if (!data?.parts.length) continue;
    const { geometry, parts, uvNames, bones, inverses } = data;
    const slots = parts.map(({ slot }) => material(record.materials[slot], uvNames, geometry.hasAttribute('color')));
    const surface = slots.length === 1 ? slots[0] : slots;
    let mesh: T.Mesh;
    if (bones.length) {
      const skinned = new T.SkinnedMesh(geometry, surface);
      // With attached binding and identity bindMatrix, Three computes world = boneWorld * geometryToBone * vertex.
      skinned.bind(new T.Skeleton(bones, inverses), identity);
      mesh = skinned;
    } else mesh = new T.Mesh(geometry, surface);
    mesh.name = record.node.name;
    if (record.geometryTransform) applyTransform(mesh, record.geometryTransform);
    record.node.add(mesh);
  }
  const settled = await Promise.allSettled(pending);
  signal.throwIfAborted();
  const failed = settled.find((entry) => entry.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  return { object, missing: [...missing], warnings: [...warnings] };
}
