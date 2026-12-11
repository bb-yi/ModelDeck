import createDecoder from '/ufbx.js';

self.onmessage = async ({ data: { url } }) => {
  let decoder;
  try {
    const [wasm, source] = await Promise.all([
      createDecoder(),
      (async () => {
        const response = await fetch(url);
        if (!response.ok) throw new Error('无法读取 FBX 文件');
        return response.arrayBuffer();
      })(),
    ]);
    decoder = wasm;
    const check = (ok) => {
      if (ok) return;
      const start = decoder._md_error();
      const heap = decoder.HEAPU8;
      throw new Error(new TextDecoder().decode(heap.subarray(start, heap.indexOf(0, start))));
    };
    self.postMessage({ phase: 'ufbx · 正在解析 FBX' });
    const input = decoder._malloc(Math.max(1, source.byteLength));
    if (!input) throw new Error('FBX 文件超出可用内存');
    try {
      decoder.HEAPU8.set(new Uint8Array(source), input);
      check(decoder._md_load(input, source.byteLength));
    } finally {
      decoder._free(input);
    }
    check(decoder._md_geometry());
    self.postMessage({ phase: 'ufbx · 正在烘焙动作' });
    check(decoder._md_animations());
    const start = decoder._md_data();
    const bytes = decoder.HEAPU8.slice(start, start + decoder._md_size()).buffer;
    self.postMessage({ bytes }, [bytes]);
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    decoder?._md_clear();
  }
};
