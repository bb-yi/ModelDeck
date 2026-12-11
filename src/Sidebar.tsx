import { useMemo, type RefObject } from "react";
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Focus,
  Layers3,
  Search,
  Settings,
  X,
} from "lucide-react";
import type { ModelInfo } from "./inspect";
import { RigTree } from "./RigTree";
import type { Library } from "./assets";
import { fileType } from "./library";
import {
  formatObjectLabels,
  resolveObjectSelection,
} from "./workspaceState";

export function Sidebar({
  lib,
  folderName,
  files,
  visible,
  selected,
  index,
  query,
  setQuery,
  objects,
  setObjects,
  stats,
  activeObject,
  selectObject,
  selectedBone,
  selectBone,
  hoveredObject,
  setHoveredObject,
  hidden,
  solo,
  setSolo,
  toggleObject,
  settings,
  toggleSettings,
  selectFile,
  flip,
  closeSidebar,
  searchRef,
  listRef,
  fade,
  checkFade,
  onResizeKeyDown,
  onResizePointerDown,
  onResizePointerMove,
  onResizePointerUp,
}: {
  lib: Library | null;
  folderName?: string;
  files: string[];
  visible: string[];
  selected: string;
  index: number;
  query: string;
  setQuery: (q: string) => void;
  objects: boolean;
  setObjects: (v: boolean) => void;
  stats: ModelInfo | null;
  activeObject: string;
  selectObject: (uuid: string) => void;
  selectedBone: string;
  selectBone: (id: string) => void;
  hoveredObject: string;
  setHoveredObject: (uuid: string) => void;
  hidden: string[];
  solo: string;
  setSolo: (uuid: string) => void;
  toggleObject: (uuid: string) => void;
  settings: boolean;
  toggleSettings: () => void;
  selectFile: (name: string) => void;
  flip: (delta: number) => void;
  closeSidebar: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
  fade: { top: boolean; bottom: boolean };
  checkFade: () => void;
  onResizeKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  onResizePointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onResizePointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onResizePointerUp: () => void;
}) {
  const objectLabels = useMemo(
    () => formatObjectLabels(stats?.parts.map((part) => part.name) ?? [], 20),
    [stats],
  );

  return (
    <aside className="side" aria-label="资源浏览栏">
      <div className="pane-heading">
        <h2>资源浏览</h2>
        <button
          className="icon-button"
          aria-label="收起文件栏"
          title="收起资源栏 (Tab)"
          onClick={closeSidebar}
        >
          <ChevronLeft size={15} />
        </button>
      </div>
      <div className="segments resource-tabs">
        <button
          aria-pressed={!objects}
          onClick={() => {
            setHoveredObject("");
            setObjects(false);
          }}
        >
          文件
        </button>
        <button aria-pressed={objects} onClick={() => setObjects(true)}>
          物体 {stats?.parts.length ?? 0}
        </button>
      </div>
      {objects ? (
        <div
          className="object-list"
          onPointerLeave={() => setHoveredObject("")}
          onScroll={() => setHoveredObject("")}
        >
          {stats?.parts.length ? (
            <>
              <div
                className={
                  "object-row object-all " +
                  (!activeObject && !selectedBone && !solo ? "selected" : "")
                }
                onPointerEnter={() => setHoveredObject("")}
              >
                <button
                  title="查看全部物体"
                  aria-pressed={!activeObject && !selectedBone && !solo}
                  onClick={() => {
                    setHoveredObject("");
                    selectObject("");
                    setSolo("");
                  }}
                >
                  <Layers3 size={14} />
                  <span>全部物体</span>
                  <small className="object-count">{stats.parts.length}</small>
                </button>
              </div>
              {stats.parts.map((p, partIndex) => {
                const displayName = objectLabels[partIndex] ?? p.name;
                return (
                  <div
                    key={p.uuid}
                    className={
                      "object-row " +
                      (activeObject === p.uuid ? "selected " : "") +
                      (hoveredObject === p.uuid ? "hovered" : "")
                    }
                    onPointerEnter={() => setHoveredObject(p.uuid)}
                    onPointerLeave={() =>
                      setHoveredObject(hoveredObject === p.uuid ? "" : hoveredObject)
                    }
                  >
                    <button
                      title={p.name}
                      data-full-name={p.name}
                      aria-pressed={activeObject === p.uuid}
                      onClick={() =>
                        selectObject(
                          resolveObjectSelection(activeObject, p.uuid),
                        )
                      }
                    >
                      <Box size={14} />
                      <span>{displayName}</span>
                    </button>
                    <button
                      aria-label={"显示或隐藏 " + p.name}
                      title={
                        (solo ? solo !== p.uuid : hidden.includes(p.uuid))
                          ? "显示物体"
                          : "隐藏物体"
                      }
                      aria-pressed={
                        solo ? solo === p.uuid : !hidden.includes(p.uuid)
                      }
                      onClick={() => toggleObject(p.uuid)}
                    >
                      {(solo ? solo !== p.uuid : hidden.includes(p.uuid)) ? (
                        <EyeOff size={14} />
                      ) : (
                        <Eye size={14} />
                      )}
                    </button>
                    <button
                      aria-label={"独显 " + p.name}
                      title={solo === p.uuid ? "退出独显" : "独显此物体"}
                      aria-pressed={solo === p.uuid}
                      onClick={() => {
                        setSolo(solo === p.uuid ? "" : p.uuid);
                        selectObject(p.uuid);
                      }}
                    >
                      <Focus size={14} />
                    </button>
                  </div>
                );
              })}
            </>
          ) : !stats?.rig.roots.length && (
            <p className="quiet">当前没有可查看的物体</p>
          )}
          {!!stats?.rig.roots.length && (
            <div onPointerEnter={() => setHoveredObject("")}>
              <RigTree key={stats.rig.roots[0].id} rig={stats.rig} selected={selectedBone} select={selectBone} />
            </div>
          )}
        </div>
      ) : (
        <>
          <label className="search">
            <Search size={14} />
            <input
              ref={searchRef}
              aria-label="搜索目录文件"
              placeholder="搜索模型…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? (
              <button aria-label="清空搜索" onClick={() => setQuery("")}>
                <X size={12} />
              </button>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </label>
          <div className="library-section">
            <div className="list-heading">
              <Layers3 size={13} />
              <b title={lib?.folder}>{folderName || "模型目录"}</b>
              <small>{files.length}</small>
            </div>
            <div
              ref={listRef}
              className={
                "file-list " +
                (fade.top ? "more-above " : "") +
                (fade.bottom ? "more-below" : "")
              }
              onScroll={checkFade}
            >
              {visible.map((n) => (
                <div key={n}>
                  <div
                    className={
                      "file-line " + (n === selected ? "selected" : "")
                    }
                  >
                    <button
                      className="file-row"
                      title={n}
                      aria-current={n === selected}
                      onClick={() => selectFile(n)}
                    >
                      <Box size={14} />
                      <span className="file-name">
                        <bdi>{n.slice(0, n.lastIndexOf("."))}</bdi>
                      </span>
                      <small>{fileType(n).toUpperCase()}</small>
                    </button>
                  </div>
                </div>
              ))}
              {!visible.length && (
                <p className="quiet">
                  {query
                    ? "没有匹配的文件"
                    : lib
                      ? "此目录没有支持的模型"
                      : "尚未打开目录"}
                </p>
              )}
            </div>
          </div>
        </>
      )}
      <div className="side-foot">
        <button
          className="settings-entry"
          aria-pressed={settings}
          onClick={toggleSettings}
        >
          <Settings size={14} />
          设置
        </button>
        <div className="file-pager">
          {visible.length > 1 && (
            <button
              className="icon-button pager-btn"
              aria-label="上一个模型"
              title="上一个模型 (←)"
              onClick={() => flip(-1)}
            >
              <ChevronLeft size={13} />
            </button>
          )}
          <span>
            {index >= 0 ? index + 1 : 0} / {files.length}
          </span>
          {visible.length > 1 && (
            <button
              className="icon-button pager-btn"
              aria-label="下一个模型"
              title="下一个模型 (→)"
              onClick={() => flip(1)}
            >
              <ChevronRight size={13} />
            </button>
          )}
        </div>
      </div>
      <button
        className="resize-side"
        aria-label="调整文件栏宽度"
        onPointerDown={onResizePointerDown}
        onKeyDown={onResizeKeyDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
      />
    </aside>
  );
}
