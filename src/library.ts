const extensions = new Set(['fbx', 'glb', 'gltf', 'obj', 'stl', 'ply']);
const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});
export const fileType = (name: string) => name.split('.').pop()!.toLowerCase();
export const sortedModels = (names: string[]) =>
  names.filter((n) => extensions.has(fileType(n))).sort(collator.compare);
export function browse(names: string[], current: string, delta: number) {
  if (!names.length) return undefined;
  const index = names.indexOf(current);
  return names[index < 0 ? 0 : (index + delta + names.length) % names.length];
}
export function relativeAssetUrl(ref: string, base: string) {
  if (/^[a-z][a-z\d+.-]*:|^[\\/]/i.test(ref)) return null;
  const parts = ref
    .replaceAll('\\', '/')
    .split('/')
    .map((part) => {
      try {
        return encodeURIComponent(decodeURIComponent(part));
      } catch {
        return encodeURIComponent(part);
      }
    });
  return new URL(parts.join('/'), base).href;
}
