# ModelDeck

Windows x64 本地 3D 模型查看器，基于 WinForms、WebView2、React 与 Three.js 构建。支持 FBX、GLB、glTF、OBJ、STL 和 PLY，可浏览材质与纹理，检查网格属性与 UV，并预览和编辑骨骼动画。

![ModelDeck 芭蕾骨骼权重界面](docs/screenshots/modeldeck-ballet-viewer.png)

## 功能

- 直接打开模型文件或模型文件夹，可将模型拖入窗口。浏览资源列表和物体大纲，也可在视口中选中骨骼关节与骨段。
- 通过材质、实体、MatCap、UV 与顶点属性着色检查模型。显示线框、背面剔除、轮廓、Cavity、UV 图层和关联贴图。
- 检查骨骼层级和动画片段。在暂停状态下通过视口手柄移动或旋转骨骼，也可直接输入局部位移、旋转、缩放。拖动 X、Y、Z 标签可调节对应数值，按住 Shift 可精细调整。
- 显示所选骨骼的蒙皮权重热力图。色带从蓝到红表示权重由低到高，右侧标示 0–1 范围。
- 预览形态键和动画。对动作写入、更新、删除关键帧，可撤销修改，另存或读取 `.modeldeck-motion.json` 编辑稿。
- 动画与骨骼编辑稿保存在模型旁边的独立 JSON 文件中，源模型保持只读。
- 默认使用 ufbx Worker 导入 FBX，支持通过 `--assimp` 参数或 `?fbx=assimp` 页面参数使用兼容导入器。
- 提供透视与正交视图、四视图、3D 与 UV 分屏、本地主题和视图设置。

## 构建与运行

运行已构建的应用需要 Windows x64、.NET 10 Windows Desktop Runtime 和 Microsoft Edge WebView2 Runtime。使用应用时，双击 `ModelDeck.exe` 后选择模型文件，或从资源管理器将模型拖入窗口。

## 操作

- `Ctrl+O` 打开模型文件。
- `Ctrl+K` 搜索模型。
- `F` 重新取景。
- 视口获得焦点时按 `Tab` 收起或恢复侧栏。
- 鼠标左键旋转、中键缩放、右键平移视口。模型同目录中的 OBJ MTL、glTF BIN 和外部纹理按相对路径加载。

## 视口与检查

窗口顶部的应用与文件栏支持拖动，双击空白位置可最大化或还原。左右浮动面板围绕三维视口显示资源列表和模型检查项。左栏可拖动调整宽度，底部按钮进入设置。设置页可选择跟随系统、日间或夜间主题，并批量设置模型文件关联。

顶栏切换材质、实体、MatCap、UV 检查与属性可视化，线框可独立叠加。右侧“视口”提供当前模式的设置，并在线框开启时显示颜色和不透明度。UV 检查用坐标、方向箭头和圆环显示镜像、拉伸与纹素密度，可切换格图样式、平铺倍率、表面明暗及 UV 通道。三张离线 HDR 环境的来源见 [许可](licenses/environments.txt)。

“视口选项”应用于单视图、四视图及 UV 分屏中的 3D 视口。背面剔除按三角面朝向工作，关掉后恢复当前着色的单双面规则。轮廓为可见网格的外边缘添加独立颜色，Cavity 可分别增强凸起和凹槽。属性可视化暂停轮廓和 Cavity，保留属性诊断色。这三项随模型切换保留至本次应用关闭。[默认参数](src/viewportOptions.ts) · [渲染实现](src/viewportEffects.ts)

右上角的轴向导航可切换六个正交方向。单视图左键旋转、中键缩放、右键平移。四格布局保留透视、正视、右视和顶视。左栏“物体”可选中、隐藏或独显模型部件，退出独显可恢复原有可见性。顶栏“分屏 UV”打开 UV 与贴图查看器。UV 检查模式或无贴图时默认显示内置格图，也可手动切换模型贴图。选中物体会同步查看它的 UV 和关联贴图。2D 工具栏可单独调整查看方式和全局线框颜色，拖动与滚轮控制平移和缩放。

右侧“属性 → 材质”中，悬停材质可查看它覆盖的面，点击材质下的底色、法线等贴图可在 UV 与贴图面板预览。

左侧“物体”大纲可展开骨架，也可直接点击 3D 视口中的骨骼关节点或骨段来选中。开启“显示骨架”并暂停动画后，在右侧选择“移动”或“旋转”，拖动视口手柄即可编辑姿势；手柄按骨骼局部轴工作。X、Y、Z 标签可左右拖动调整数值，按住 Shift 精细调整，也可直接输入局部位移、旋转和缩放。点击“显示骨骼权重”可按当前骨骼显示蒙皮权重热力图，颜色由蓝到红表示权重从低到高。暂停并拖动时间轴定位，修改姿势后插入或更新关键帧，可删除当前时间的键或撤销。本地另存为 `.modeldeck-motion.json` 后，重新打开原模型并在同一面板读取编辑稿。编辑稿保存已写入动作的关键帧，原模型文件保持只读。

## 从源码构建

安装 Node.js 22.13 或更新版本，以及 .NET 10 SDK 后，在仓库目录运行以下命令。

```powershell
npm ci
npm test
npm run build
dotnet publish desktop/ModelDeck.csproj -c Release -o artifacts/ModelDeck
& './artifacts/ModelDeck/ModelDeck.exe' 'D:/assets/角色.fbx'
```

使用旧版 FBX 解码器打开文件的命令如下。

```powershell
& './artifacts/ModelDeck/ModelDeck.exe' 'D:/assets/角色.fbx' --assimp
```

要重新编译随仓库提供的 ufbx WebAssembly Worker，需预先安装并激活 Emscripten 3.1.35，再运行 `scripts/build-ufbx.ps1`。

## 代码与第三方许可

本仓库未附带 ModelDeck 自有源代码的独立根许可证文件。随项目提供的 Three.js 示例解码器、ufbx、AssimpJS、Draco、HDR 环境和界面资源各有自己的许可证，随源码保存在 `licenses/` 与各 vendor 目录内。使用或再分发时请查阅各自许可证。

## 源码入口

- [界面与快捷键](src/App.tsx)，[主题变量](src/theme.css)，[界面样式](src/style.css)
- [模型加载](src/assets.ts)，[视口与资源释放](src/stage.ts)，[FBX 快速与兼容转换](public/ufbx-worker.js)，[解码器构建](vendor/ufbx-decoder/README.md)
- [Windows 文件与资源入口](desktop/ViewerWindow.cs)
- FBX 默认使用 ufbx 快速导入。需要旧版 Assimp 导入器时可使用 `--assimp` 启动，或打开 `?fbx=assimp`。
