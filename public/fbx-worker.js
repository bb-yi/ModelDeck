// The classic Emscripten bundle provides assimpjs on this worker's global scope.
importScripts('/decoders/assimpjs.js');
self.onmessage = async ({ data: { url, name } }) => {
  try {
    const [assimp, response] = await Promise.all([
      assimpjs({ locateFile: (file) => '/decoders/' + file }),
      fetch(url),
    ]);
    if (!response.ok) throw new Error('无法读取 FBX 文件');
    const files = new assimp.FileList();
    files.AddFile(name, new Uint8Array(await response.arrayBuffer()));
    const result = assimp.ConvertFileList(files, 'glb2');
    if (!result.IsSuccess())
      throw new Error('FBX 导入失败 · ' + result.GetErrorCode());
    const bytes = new Uint8Array(result.GetFile(0).GetContent());
    self.postMessage({ bytes: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
