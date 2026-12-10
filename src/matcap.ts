import * as T from 'three';
export const surfaceNames = {
  material: '原始材质',
  solid: '工作室灰',
  flat: '平面纹理',
  random: '物体随机色',
  clay: '红蜡 MatCap',
  pearl: '瓷白 MatCap',
  metal: '铬金属 MatCap',
  'uv-checker': 'UV 检查',
  attribute: '属性可视化',
} as const;
export type Appearance = keyof typeof surfaceNames;
export type MatcapName = 'clay' | 'pearl' | 'metal';
// Sample an orthographic sphere in view space to bake a local material capture.
export function matcap(name: MatcapName) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!,
    image = ctx.createImageData(192, 192);
  const key = new T.Vector3(-0.48, 0.66, 0.7).normalize();
  const base =
    name === 'clay'
      ? [172, 74, 51]
      : name === 'pearl'
        ? [220, 224, 225]
        : [180, 189, 199];
  for (let y = 0; y < 192; y++)
    for (let x = 0; x < 192; x++) {
      const nx = (2 * x) / 191 - 1,
        ny = 1 - (2 * y) / 191,
        nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const diff = Math.max(0, nx * key.x + ny * key.y + nz * key.z),
        rim = Math.pow(1 - nz, 3);
      let shade = 0.3 + 0.72 * diff + 0.1 * rim,
        shine =
          Math.pow(diff, name === 'clay' ? 15 : 32) *
          (name === 'clay' ? 32 : 82);
      if (name === 'metal') {
        const ry = 2 * nz * ny,
          rx = 2 * nz * nx;
        shade =
          0.18 +
          (0.44 * (1 + ry)) / 2 +
          0.44 * Math.exp(-Math.pow((ry - 0.39) * 7, 2)) +
          0.39 * Math.exp(-Math.pow((rx + 0.73) * 8, 2)) +
          0.27 * rim;
        shine = 24 * Math.pow(diff, 70);
      }
      let i = (y * 192 + x) * 4;
      for (let k = 0; k < 3; k++) image.data[i + k] = base[k] * shade + shine;
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
