import {
  Box,
  Columns2,
  Copy,
  FolderOpen,
  Minus,
  PanelLeft,
  PanelRight,
  Plus,
  Square,
  X,
} from "lucide-react";
import type { Appearance } from "./assets";
import {
  getShadingGroup,
  selectShadingGroup,
  type WorkspaceLayout,
} from "./workspaceState";

function sizeText(bytes: number) {
  return bytes < 1048576
    ? (bytes / 1024).toFixed(0) + " KB"
    : (bytes / 1048576).toFixed(1) + " MB";
}

export function TopBar({
  folderName,
  selected,
  fileSize,
  mode,
  setMode,
  wire,
  setWire,
  hasModel,
  layout,
  setLayout,
  sidebarOpen,
  toggleSidebar,
  inspectorOpen,
  toggleInspector,
  openFile,
  openFolder,
  maximized,
  onMinimize,
  onMaximize,
  onClose,
}: {
  folderName?: string;
  selected: string;
  fileSize?: number;
  mode: Appearance;
  setMode: (mode: Appearance) => void;
  wire: boolean;
  setWire: (value: boolean) => void;
  hasModel: boolean;
  layout: WorkspaceLayout;
  setLayout: (layout: WorkspaceLayout) => void;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  inspectorOpen: boolean;
  toggleInspector: () => void;
  openFile: () => void;
  openFolder: () => void;
  maximized: boolean;
  onMinimize: () => void;
  onMaximize: () => void;
  onClose: () => void;
}) {
  const shadingGroup = getShadingGroup(mode);
  const uvActive = layout !== "3d";

  return (
    <header className="studio-bar drag">
      <div className="bar-left">
        <div className="identity">
          <span className="brand-mark">
            <Box size={16} />
          </span>
          <b>ModelDeck</b>
        </div>
        <i className="rule" />
        <div className="breadcrumb">
          <div className="breadcrumb-path">
            <span>{folderName ?? "模型"}</span>
            <em>/</em>
            <strong title={selected}>{selected || "工作区"}</strong>
          </div>
          {fileSize !== undefined && <small>{sizeText(fileSize)}</small>}
        </div>
      </div>

      <div className="bar-center">
        <div className="segments surfaces" role="group" aria-label="主着色模式">
          <button
            aria-pressed={shadingGroup === "material"}
            onClick={() => setMode(selectShadingGroup(mode, "material"))}
          >
            材质
          </button>
          <button
            aria-pressed={shadingGroup === "solid"}
            onClick={() => setMode(selectShadingGroup(mode, "solid"))}
          >
            实体
          </button>
          <button
            aria-pressed={shadingGroup === "matcap"}
            onClick={() => setMode(selectShadingGroup(mode, "matcap"))}
          >
            MatCap
          </button>
          <button
            aria-pressed={shadingGroup === "uv-checker"}
            title="检查 UV 朝向、拉伸和纹素密度"
            onClick={() => setMode(selectShadingGroup(mode, "uv-checker"))}
          >
            UV 检查
          </button>
          <button
            aria-pressed={shadingGroup === "attribute"}
            title="在 3D 视口可视化顶点色、法线、位置、UV 等顶点属性"
            onClick={() => setMode(selectShadingGroup(mode, "attribute"))}
          >
            属性
          </button>
          <i className="seg-rule" aria-hidden="true" />
          <button
            aria-pressed={wire}
            aria-label="叠加线框"
            title="切换线框叠加"
            onClick={() => setWire(!wire)}
          >
            线框
          </button>
        </div>

        <div
          className="segments workspace-mode"
          role="group"
          aria-label="工作区视图"
        >
          <button
            aria-pressed={!uvActive}
            onClick={() => setLayout("3d")}
            title="纯 3D 视口"
          >
            <Box size={13} />
            3D
          </button>
          <button
            disabled={!hasModel}
            aria-pressed={uvActive}
            onClick={() => setLayout(layout === "split" ? "3d" : "split")}
            title="3D 与 UV/贴图并排分屏"
          >
            <Columns2 size={13} />
            分屏 UV
          </button>
        </div>
      </div>

      <div className="bar-right">
        <div className="panel-toggles" role="group" aria-label="面板开关">
          <button
            className={"icon-button " + (sidebarOpen ? "active" : "")}
            aria-label={sidebarOpen ? "收起资源栏" : "展开资源栏"}
            aria-pressed={sidebarOpen}
            title={sidebarOpen ? "收起资源栏 (Tab)" : "展开资源栏 (Tab)"}
            onClick={toggleSidebar}
          >
            <PanelLeft size={15} />
          </button>
          <button
            className={"icon-button " + (inspectorOpen ? "active" : "")}
            aria-label={inspectorOpen ? "收起检查面板" : "展开检查面板"}
            aria-pressed={inspectorOpen}
            title={inspectorOpen ? "收起检查面板" : "展开检查面板"}
            onClick={toggleInspector}
          >
            <PanelRight size={15} />
          </button>
        </div>
        <i className="rule" />
        <div className="bar-actions">
          <button
            className="primary"
            aria-label="打开文件"
            title="打开模型文件 (Ctrl+O)"
            onClick={openFile}
          >
            <Plus size={14} />
            <span>打开文件</span>
          </button>
          <button
            className="open-folder"
            aria-label="打开文件夹"
            title="打开文件夹"
            onClick={openFolder}
          >
            <FolderOpen size={14} />
            <span>文件夹</span>
          </button>
        </div>
        <i className="rule window-rule" />
        <div className="window-actions">
          <button aria-label="最小化" onClick={onMinimize}>
            <Minus size={14} />
          </button>
          <button
            aria-label={maximized ? "还原窗口" : "最大化"}
            onClick={onMaximize}
          >
            {maximized ? <Copy size={12} /> : <Square size={12} />}
          </button>
          <button aria-label="关闭窗口" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
