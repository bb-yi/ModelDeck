# ufbx 实验解码器

ModelDeck 的 `--ufbx` 启用独立的 FBX Worker。解码器固定在 [ufbx v0.24.0](https://github.com/ufbx/ufbx/tree/11d3539f95bd65216549f2a961fb3f087c6df800)。`ufbx.c` 与 `ufbx.h` 来自该提交，许可随候选一起分发。[LICENSE](LICENSE)

## 构建

使用已激活的 Windows Emscripten `3.1.35` SDK，参数 `-Sdk` 指向包含 `.emscripten` 的目录。仓库包含生成的 `public/ufbx.js` 与 `public/ufbx.wasm`，普通前端构建直接复制它们。

```powershell
pwsh -NoProfile -File scripts/build-ufbx.ps1 -Sdk 'C:/path/to/emsdk-3.1.35'
npm run build
dotnet publish desktop/ModelDeck.csproj -c Release -o artifacts/ModelDeck-ufbx
& './artifacts/ModelDeck-ufbx/ModelDeck.exe' 'D:/assets/角色.fbx' --ufbx
```

## 数据与编辑

Worker 使用 ufbx 的坐标转换、三角化、索引合并和动画烘焙，向前端转移一份类型化场景缓冲。每个 FBX 网格实例保留自己的材质槽，蒙皮关节共享同一套 Three.js 节点，绑定矩阵按蒙皮保留。关闭窗口会释放候选的单文件内存缓存，复用条件为源路径、大小和修改时间都相同。

`--ufbx` 使用独立 WebView2 配置并在底栏标识。现有 `.modeldeck-motion.json` 中的索引路径和局部变换依赖导入器。候选编辑稿使用 `basis: "ufbx-1"`，应从同一导入器重开。更改动画数据的坐标约定或稳定路径时须更新编辑稿的 `basis`。[解码桥接](bridge.c) · [场景组装](../../src/ufbx.ts) · [编辑稿校验](../../src/boneAnimation.ts)

## 支持范围

候选导入多边形网格和实例、UV、首组顶点色、标准 PBR 材质和常见文件贴图、线性蒙皮及节点变换动作。底栏提示四权重近似、无法显示的高级材质或纹理、非网格属性和动作省略。带实际双四元数权重、形态键、几何缓存或一网格多蒙皮的文件会得到明确错误。
