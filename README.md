# ModelDeck

Windows x64 本地 3D 模型查看器。支持 FBX、GLB、glTF、OBJ、STL 和 PLY。双击 ModelDeck.exe 后选择文件，或将模型与目录拖入窗口。点击左下角“设置 → 设为默认查看器”，即可批量关联六种格式；程序会调用 Windows 默认应用界面，并回读实际打开程序。保持 EXE 和旁边的 wwwroot、runtimes、DLL 在同一目录。

## 构建与运行

需要 .NET 10 SDK、Node.js 22.13 或更新版本。运行产物需要 .NET 10 Windows Desktop Runtime x64 和 Edge WebView2 Runtime。构建会把解码器和前端资源放进本地输出目录。

```powerShell
npm ci
npm test
npm run build
dotnet publish desktop/ModelDeck.csproj -c Release -o artifacts/ModelDeck
& './artifacts/ModelDeck/ModelDeck.exe' 'D:/assets/角色.fbx'
```

## 浏览

左右方向键翻看当前搜索结果，F 重新取景，视口获得焦点时 Tab 收起或恢复侧栏。Ctrl+O 打开文件，Ctrl+K 搜索。左键旋转、中键缩放、右键平移。背景、网格、显示模式及侧栏宽度保存在本机。缺失的资源可以从底栏查看。OBJ 的 MTL、glTF 的 BIN 及外部纹理按模型目录中的相对路径解析。点云 PLY 按点绘制。

## 视口与检查

窗口顶部的应用与文件栏支持拖动，双击空白位置可最大化或还原。左右浮动面板围绕三维视口显示资源列表和模型检查项。左栏可拖动调整宽度，底部按钮进入设置。设置页可选择跟随系统、日间或夜间主题，并批量设置模型文件关联。

顶栏切换材质、实体、MatCap、UV 检查与属性可视化，线框可独立叠加。右侧“视口”提供当前模式的设置，并在线框开启时显示颜色和不透明度。UV 检查用坐标、方向箭头和圆环显示镜像、拉伸与纹素密度，可切换格图样式、平铺倍率、表面明暗及 UV 通道。三张离线 HDR 环境的来源见 [许可](licenses/environments.txt)。

“视口选项”应用于单视图、四视图及 UV 分屏中的 3D 视口。背面剔除按三角面朝向工作，关掉后恢复当前着色的单双面规则。轮廓为可见网格的外边缘添加独立颜色，Cavity 可分别增强凸起和凹槽。属性可视化暂停轮廓和 Cavity，保留属性诊断色。这三项随模型切换保留至本次应用关闭。[默认参数](src/viewportOptions.ts) · [渲染实现](src/viewportEffects.ts)

右上角的轴向导航可切换六个正交方向。单视图左键旋转、右键平移、滚轮缩放。四格布局保留透视、正视、右视和顶视。左栏“物体”可选中、隐藏或独显模型部件，退出独显可恢复原有可见性。顶栏“分屏 UV”打开 UV 与贴图查看器。UV 检查模式或无贴图时默认显示内置格图，也可手动切换模型贴图。选中物体会同步查看它的 UV 和关联贴图。2D 工具栏可单独调整查看方式和全局线框颜色，拖动与滚轮控制平移和缩放。

右侧“属性 → 材质”中，悬停材质可查看它覆盖的面，点击材质下的底色、法线等贴图可在 UV 与贴图面板预览。

左侧“物体”大纲可展开骨架，也可直接在 3D 视图点击骨骼来选中。开启“显示骨架”并暂停动画后，在右侧选择“移动”或“旋转”，拖动视口手柄即可编辑姿势；手柄按骨骼局部轴工作，并可在右侧输入局部位移、旋转和缩放。暂停并拖动时间轴定位，修改姿势后插入或更新关键帧，可删除当前时间的键或撤销。本地另存为 `.modeldeck-motion.json` 后，重新打开原模型并在同一面板读取编辑稿。编辑稿保存已写入动作的关键帧，原模型文件保持只读。

## 源码入口

- [界面与快捷键](src/App.tsx)，[主题变量](src/theme.css)，[界面样式](src/style.css)
- [模型加载](src/assets.ts)，[视口与资源释放](src/stage.ts)，[FBX 快速与兼容转换](public/ufbx-worker.js)，[解码器构建](vendor/ufbx-decoder/README.md)
- [Windows 文件与资源入口](desktop/ViewerWindow.cs)
- FBX 默认使用 ufbx 快速导入。需要旧版 Assimp 导入器时可使用 `--assimp` 启动，或打开 `?fbx=assimp`。

界面采用 GPT Image Playground 的主题变量，基于 shadcn/ui 的组件结构适配 Radix 和可调面板，侧栏滚动参考 Magpie。上游许可随软件放在 wwwroot/licenses。FBX 和 Draco 解码器随应用离线提供。
