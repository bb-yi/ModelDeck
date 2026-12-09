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

视口面板提供原始材质、工作室灰与 MatCap 预览，线框叠加、背景和环境光可单独调整。相机预设包含透视、正视、右视和顶视，也可切换四格视图。方向立方体跟随当前相机方向。底部浮动条可播放文件内动画并控制视口缩放。

右侧“属性”面板查看网格属性、材质、纹理与包围盒尺寸。在“骨骼动画”页可显示骨架、选择动作片段、拖动时间轴或调节导入的形态键。

## 源码入口

- [界面与快捷键](src/App.tsx)，[主题变量](src/theme.css)，[界面样式](src/style.css)
- [模型加载](src/assets.ts)，[视口与资源释放](src/stage.ts)，[FBX 后台转换](public/fbx-worker.js)
- [Windows 文件与资源入口](desktop/ViewerWindow.cs)

界面采用 GPT Image Playground 的主题变量，基于 shadcn/ui 的组件结构适配 Radix 和可调面板，侧栏滚动参考 Magpie。上游许可随软件放在 wwwroot/licenses。FBX 和 Draco 解码器随应用离线提供。
