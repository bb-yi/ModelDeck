// The classic Emscripten bundle provides assimpjs on this worker's global scope.
importScripts('/decoders/assimpjs.js');
self.onmessage = async ({ data: { url, name } }) => {
  let files, result;
  try {
    const [assimp, source] = await Promise.all([
      assimpjs({ locateFile: (file) => '/decoders/' + file }),
      (async () => {
        const response = await fetch(url);
        if (!response.ok) throw new Error('无法读取 FBX 文件');
        return response.arrayBuffer();
      })(),
    ]);
    self.postMessage({ phase: '正在转换 FBX' });
    files = new assimp.FileList();
    files.AddFile(name, new Uint8Array(source));
    result = assimp.ConvertFileList(files, 'glb2');
    if (!result.IsSuccess())
      throw new Error('FBX 导入失败 · ' + result.GetErrorCode());
    const bytes = result.GetFile(0).GetContent();
    self.postMessage({ bytes: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    result?.delete();
    files?.delete();
  }
};
