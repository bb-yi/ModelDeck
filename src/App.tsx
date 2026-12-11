import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  AlertTriangle,
  Boxes,
  ChevronRight,
  FolderOpen,
  LoaderCircle,
  X,
} from "lucide-react";
import { Inspector, type InspectorTab } from "./Inspector";
import { ImageViewer, type ImageView } from "./ImageViewer";
import { defaultUvChecker, type UvCheckerConfig } from "./uvChecker";
import { defaultWireOpacity, readWireColor, saveWireColor } from "./wireSettings";
import { defaultViewportOptions } from "./viewportOptions";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";
import { AnimationBar, ViewportOverlayHud } from "./ViewportHud";
import { type Lighting } from "./LightControls";
import type { ModelInfo } from "./inspect";
import { surfaceNames } from "./matcap";
import { browse, fileType, sortedModels } from "./library";
import { loadAsset, useUfbx, type Appearance, type Library } from "./assets";
import {
  Stage,
  disposeModel,
  backdrops,
  type Backdrop,
  type CameraView,
} from "./stage";
import { Tips } from "./ui";
import {
  attributeConfigForGeometryAttribute,
  clampSplitRatio,
  closeImageWorkspace,
  defaultAttributeConfig,
  defaultSplitRatio,
  openImageWorkspace,
  resolveUvLayer,
  setWorkspaceLayout,
  toggleSplitMaximize,
  type AttributeConfig,
  type ImagePanelState,
  type WorkspaceLayout,
} from "./workspaceState";
type Message = (e: MessageEvent) => void;
interface Bridge {
  postMessage(m: string): void;
  postMessageWithAdditionalObjects(m: string, objects: File[]): void;
  addEventListener(k: "message", fn: Message): void;
  removeEventListener(k: "message", fn: Message): void;
}
const bridge = (window as Window & { chrome?: { webview?: Bridge } }).chrome
  ?.webview;

function pref<T extends string>(
  key: string,
  choices: readonly T[],
  fallback: T,
) {
  const saved = localStorage.getItem(key) as T;
  return choices.includes(saved) ? saved : fallback;
}

const initialImagePanel: ImagePanelState = {
  layout: "3d",
  view: "both",
  requestId: 0,
};

export default function App() {
  const [settings, setSettings] = useState(false),
    [inspecting, setInspecting] = useState(() => window.innerWidth >= 880),
    [multi, setMulti] = useState(false),
    [maximized, setMaximized] = useState(false);
  const [view, setView] = useState<CameraView>("perspective"),
    [tab, setTab] = useState<InspectorTab>("display"),
    [clip, setClip] = useState(0),
    [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [, setPoseRevision] = useState(0),
    [boneTransformMode, setBoneTransformMode] = useState<'translate' | 'rotate'>('translate'),
    [bones, setBones] = useState(false),
    [selectedBone, setSelectedBone] = useState(""),
    [strength, setStrength] = useState(0.65),
    [objects, setObjects] = useState(false),
    [activeObject, setActiveObject] = useState(""),
    [hoveredObject, setHoveredObject] = useState(""),
    [solo, setSolo] = useState(""),
    [attributeConfig, setAttributeConfig] = useState<AttributeConfig>(
      defaultAttributeConfig,
    ),
    [imagePanel, setImagePanel] = useState<ImagePanelState>(initialImagePanel),
    [splitRatio, setSplitRatio] = useState(() => {
      const saved = Number(localStorage.getItem("split-ratio"));
      return saved > 0 ? clampSplitRatio(saved) : defaultSplitRatio;
    }),
    [lighting, setLighting] = useState<Lighting>({
      environment: "room",
      azimuth: 27,
      elevation: 37,
    }),
    [environmentError, setEnvironmentError] = useState(""),
    [opacity, setOpacity] = useState(() => {
      const saved = localStorage.getItem("wire-opacity");
      return saved !== null && Number.isFinite(+saved)
        ? Math.max(0, Math.min(1, +saved))
        : defaultWireOpacity;
    }),
    [hidden, setHidden] = useState<string[]>([]);

  const [wireColor, setWireColor] = useState(() => readWireColor(localStorage));
  const [checker, setChecker] = useState<UvCheckerConfig>(defaultUvChecker);
  const [viewportOptions, setViewportOptions] = useState(defaultViewportOptions);
  const [wire, setWire] = useState(
    () =>
      localStorage.getItem("overlay-wire") === "on" ||
      localStorage.getItem("mode") === "wire",
  );
  const [theme, setTheme] = useState(() =>
    pref("theme", ["system", "light", "dark"] as const, "system"),
  );
  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      bridge?.postMessage("chrome:" + document.documentElement.dataset.theme);
    };
    localStorage.setItem("theme", theme);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    stage.current?.setWire(wire);
    localStorage.setItem("overlay-wire", wire ? "on" : "off");
  }, [wire]);
  useEffect(() => {
    stage.current?.setView(view, multi);
  }, [multi, view]);
  const [association, setAssociation] = useState({ text: "", busy: false });
  const [lib, setLib] = useState<Library | null>(null),
    [selected, select] = useState(""),
    [query, setQuery] = useState("");
  const [mode, setMode] = useState<Appearance>(() =>
    pref("mode", Object.keys(surfaceNames) as Appearance[], "material"),
  );
  const [back, setBack] = useState<Backdrop>(() =>
    pref("background", Object.keys(backdrops) as Backdrop[], "studio"),
  );
  const [grid, setGrid] = useState(
    () => localStorage.getItem("grid") !== "off",
  );
  const [phase, setPhase] = useState(""),
    [error, setError] = useState(""),
    [missing, setMissing] = useState<string[]>([]),
    [warnings, setWarnings] = useState<string[]>([]),
    [detail, setDetail] = useState(false);
  const [stats, setStats] = useState<ModelInfo | null>(null);
  const uvLayers = stats?.uvLayers ?? [];
  const checkerLayer = resolveUvLayer(uvLayers, checker.layer);
  const effectiveChecker = checkerLayer === checker.layer ? checker : { ...checker, layer: checkerLayer };
  const missingUv = mode === "uv-checker" && stats
    ? (checkerLayer
      ? stats.meshes - (stats.vertexAttributes.find(({ name }) => name === checkerLayer)?.meshCount ?? 0)
      : stats.parts.length)
    : 0;
  const [collapsed, setCollapsed] = useState(() => innerWidth <= 680),
    [dragging, setDragging] = useState(false),
    [fade, setFade] = useState({ top: false, bottom: false });
  const [gpuError, setGpuError] = useState("");
  useEffect(() => {
    const compact = matchMedia("(max-width: 680px)");
    const compactLayout = () => {
      if (compact.matches) setCollapsed(true);
    };
    compact.addEventListener("change", compactLayout);
    return () => compact.removeEventListener("change", compactLayout);
  }, []);
  const list = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null),
    host = useRef<HTMLDivElement>(null),
    stage = useRef<Stage | null>(null);
  const pendingSave = useRef<{ id: string; resolve: (saved: boolean) => void; reject: (error: Error) => void }>(null);
  const saveMotion = (text: string, name: string) => new Promise<boolean>((resolve, reject) => {
    if (!bridge || pendingSave.current) {
      reject(new Error("请在 ModelDeck 窗口完成当前保存操作"));
      return;
    }
    const id = crypto.randomUUID();
    pendingSave.current = { id, resolve, reject };
    bridge.postMessage("save-motion:" + JSON.stringify({ id, text, name }));
  });
  const selectObject = (uuid: string) => {
    setActiveObject(uuid);
    setSelectedBone("");
    stage.current?.selectBone("");
  };
  const selectBone = useCallback((id: string) => {
    setActiveObject("");
    setSelectedBone(id);
    setHoveredObject("");
    setObjects(true);
    if (innerWidth > 680) setCollapsed(false);
    setInspecting(true);
    setTab("rig");
    setBones(true);
    stage.current?.setBones(true);
    stage.current?.selectBone(id);
  }, []);
  const refreshPose = useCallback(() => setPoseRevision((value) => value + 1), []);
  const appearance = useRef({ mode, grid });
  appearance.current = { mode, grid };
  const files = useMemo(
    () => sortedModels(lib?.files.map((f) => f.name) ?? []),
    [lib],
  );
  const visible = useMemo(
    () =>
      files.filter((f) =>
        f.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
    [files, query],
  );
  const file = useMemo(
    () => lib?.files.find((f) => f.name === selected),
    [lib, selected],
  );
  const index = files.indexOf(selected);
  const directFbx = Boolean(useUfbx && file && fileType(file.name) === "fbx");
  const topOrigin = Boolean(file && ["fbx", "glb", "gltf"].includes(fileType(file.name)));
  const flip = useCallback(
    (delta: number) => {
      const next = browse(visible, selected, delta);
      if (next) select(next);
    },
    [visible, selected],
  );
  const togglePanel = useCallback(() => {
    setCollapsed((v) => {
      if (!v) setHoveredObject("");
      return !v;
    });
    if (innerWidth <= 680) setInspecting(false);
  }, []);
  const focusSearch = useCallback(() => {
    setSettings(false);
    setCollapsed(false);
    setObjects(false);
    if (innerWidth <= 680) setInspecting(false);
    requestAnimationFrame(() => search.current?.focus());
  }, []);
  const open = useCallback((kind: "file" | "folder") => {
    if (bridge) bridge.postMessage(kind);
    else setError("请从 ModelDeck.exe 打开本地文件");
  }, []);
  useEffect(() => {
    const receive: Message = ({ data }) => {
      if (data.kind === "window") {
        setMaximized(data.maximized);
        return;
      }
      if (data.kind === "associations") {
        setAssociation({ text: data.text, busy: data.busy });
        return;
      }
      if (data.kind === "saved-motion") {
        const save = pendingSave.current;
        if (!save || save.id !== data.id) return;
        pendingSave.current = null;
        if (data.message) save.reject(new Error(data.message));
        else save.resolve(data.saved);
        return;
      }
      if (data.kind === "library") {
        const library: Library = data;
        setLib(library);
        setSettings(false);
        select(
          library.selected ??
            sortedModels(library.files.map((f) => f.name))[0] ??
            "",
        );
        setQuery("");
        setError("");
      } else if (data.kind === "error") setError(data.message);
    };
    bridge?.addEventListener("message", receive);
    bridge?.postMessage("ready");
    return () => bridge?.removeEventListener("message", receive);
  }, []);
  useLayoutEffect(() => {
    try {
      stage.current = new Stage(host.current!);
      stage.current.onTime = setTime;
      stage.current.onBonePicked = selectBone;
      stage.current.onBoneTransformFinished = refreshPose;
    } catch (e) {
      setGpuError("三维视口初始化失败 · " + String(e));
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, [refreshPose, selectBone]);
  useEffect(() => {
    stage.current?.setAppearance(mode);
    localStorage.setItem("mode", mode);
  }, [mode]);
  useEffect(() => {
    stage.current?.setAttributeConfig(attributeConfig);
  }, [attributeConfig]);
  useEffect(() => {
    stage.current?.setUvCheckerConfig(checker);
  }, [checker]);
  useEffect(() => {
    stage.current?.setViewportOptions(viewportOptions);
  }, [viewportOptions]);
  useEffect(() => {
    stage.current?.setBoneTransformMode(boneTransformMode);
  }, [boneTransformMode]);
  useEffect(() => {
    stage.current?.setHoveredObject(hoveredObject);
  }, [hoveredObject]);
  useEffect(() => {
    stage.current?.setGrid(grid);
    localStorage.setItem("grid", grid ? "on" : "off");
  }, [grid]);
  useEffect(() => {
    stage.current?.setBackdrop(back);
    localStorage.setItem("background", back);
  }, [back]);
  useEffect(() => {
    const scene = stage.current,
      request = new AbortController();
    setError("");
    setTime(0);
    setPlaying(false);
    setClip(0);
    setBones(false);
    setHidden([]);
    setActiveObject("");
    setSelectedBone("");
    setHoveredObject("");
    setSolo("");
    setAttributeConfig((current) => ({
      ...current,
      uvLayer: "uv",
      customAttribute: "",
    }));
    setChecker((current) => ({ ...current, layer: "uv" }));
    setImagePanel(initialImagePanel);
    setStats(null);
    setMissing([]);
    setWarnings([]);
    setDetail(false);
    setPhase("");
    scene?.clear();
    if (!scene || !lib || !file) return;
    loadAsset(lib, file, request.signal, (m) => {
      if (!request.signal.aborted) setPhase(m);
    })
      .then(({ object, missing, warnings }) => {
        if (request.signal.aborted) {
          disposeModel(object);
          return;
        }
        setStats(
          scene.show(object, appearance.current.mode, appearance.current.grid, topOrigin),
        );
        setMissing(missing);
        setWarnings(warnings);
        setPhase("");
      })
      .catch((e) => {
        if (!request.signal.aborted) {
          setError(e.message || String(e));
          setPhase("");
        }
      });
    return () => request.abort();
  }, [lib, file, topOrigin]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        open("file");
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        focusSearch();
        return;
      }
      if (e.key === "Escape" && settings) {
        setSettings(false);
        return;
      }
      if (e.key === "Escape" && imagePanel.layout !== "3d") {
        setImagePanel((current) => closeImageWorkspace(current));
        return;
      }
      if (e.target instanceof HTMLSelectElement || settings) return;
      if (e.target instanceof HTMLInputElement) {
        if (e.key === "Escape") {
          setQuery("");
          search.current?.blur();
        }
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (
        e.key === "Tab" &&
        !e.shiftKey &&
        (e.target === document.body || host.current?.contains(e.target as Node))
      ) {
        e.preventDefault();
        togglePanel();
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        if ((e.target as Element)?.closest('[role="separator"],[role="group"]'))
          return;
        e.preventDefault();
        flip(e.key === "ArrowRight" ? 1 : -1);
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        stage.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [flip, open, togglePanel, settings, focusSearch, imagePanel.layout]);
  const checkFade = useCallback(() => {
    const el = list.current;
    if (el)
      setFade({
        top: el.scrollTop > 2,
        bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 2,
      });
  }, []);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(checkFade);
    ro.observe(el);
    checkFade();
    return () => ro.disconnect();
  }, [visible, collapsed, objects, checkFade]);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selected, query]);
  const folderName =
    lib?.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? lib?.folder;
  const pause = () => {
    stage.current?.play(false);
    setPlaying(false);
  };
  const seek = (v: number) => {
    pause();
    stage.current?.seek(v);
  };
  const changeClip = (index: number) => {
    setClip(index);
    stage.current?.selectClip(index);
    setPlaying(false);
    setTime(0);
  };
  const play = () => {
    stage.current?.play(!playing);
    setPlaying(!playing);
  };
  const camera = (v: CameraView) => {
    if (v === view && !multi) stage.current?.setView(v, false);
    setView(v);
    setMulti(false);
  };
  const changeMode = useCallback((nextMode: Appearance) => {
    setMode(nextMode);
    if (nextMode === "attribute" || nextMode === "uv-checker") {
      setTab("display");
      if (nextMode === "uv-checker" || innerWidth >= 880) setInspecting(true);
      if (nextMode === "uv-checker" && innerWidth <= 680) setCollapsed(true);
    }
  }, []);
  const inspectAttribute = useCallback((attributeName: string) => {
    setAttributeConfig((current) =>
      attributeConfigForGeometryAttribute(current, attributeName),
    );
    setMode("attribute");
    setTab("display");
    setInspecting(true);
  }, []);
  const toggleInspector = useCallback(() => {
    setSettings(false);
    setInspecting((open) => {
      const next = !open;
      if (next && innerWidth <= 680) setCollapsed(true);
      return next;
    });
  }, []);
  const toggleObject = (uuid: string) => {
    const visible = solo ? solo === uuid : !hidden.includes(uuid);
    setSolo("");
    setHidden((h) =>
      visible ? [...new Set([...h, uuid])] : h.filter((x) => x !== uuid),
    );
  };
  useEffect(() => {
    stage.current?.showParts(new Set(hidden), solo, activeObject);
  }, [stats, hidden, solo, activeObject]);
  useEffect(() => {
    stage.current?.setWireOpacity(opacity);
    localStorage.setItem("wire-opacity", String(opacity));
  }, [opacity]);
  useEffect(() => {
    stage.current?.setWireColor(wireColor);
    saveWireColor(localStorage, wireColor);
  }, [wireColor]);
  useEffect(() => {
    stage.current?.setLightDirection(lighting.azimuth, lighting.elevation);
  }, [lighting.azimuth, lighting.elevation]);
  useEffect(() => {
    let active = true;
    setEnvironmentError("");
    stage.current?.setEnvironment(lighting.environment).catch((e) => {
      if (active) setEnvironmentError("HDR 加载失败 · " + e.message);
    });
    return () => {
      active = false;
    };
  }, [lighting.environment]);
  const openImage = (nextView: ImageView, texture?: string) => {
    if (!stats) return;
    if (texture && activeObject) {
      const part = stats.parts.find((item) => item.uuid === activeObject);
      if (part && !part.textureIds.includes(texture)) selectObject("");
    }
    setSettings(false);
    setImagePanel((current) => openImageWorkspace(current, nextView, texture));
    if (innerWidth <= 680) setInspecting(false);
  };
  const changeLayout = (layout: WorkspaceLayout) => {
    if (layout !== "3d" && !stats) return;
    setSettings(false);
    setImagePanel((current) => setWorkspaceLayout(current, layout));
    if (layout !== "3d" && innerWidth <= 680) setInspecting(false);
  };
  const workbenchRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState(
    () => Number(localStorage.getItem("sidebar-width")) || 0,
  );
  const appStyle = {
    "--preferred-side": panelSize
      ? `clamp(170px, ${panelSize}px, 30vw)`
      : undefined,
  } as CSSProperties;
  const resizeSidebar = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const updateSplit = (next: number) => {
    const clamped = clampSplitRatio(next);
    setSplitRatio(clamped);
    localStorage.setItem("split-ratio", clamped.toFixed(3));
  };
  const imageOpen = imagePanel.layout !== "3d" && Boolean(stats && file);
  const splitActive = imageOpen && imagePanel.layout === "split";
  const is2dMaximized = imageOpen && imagePanel.layout === "2d";

  return (
    <Tips delayDuration={300}>
      <main
        style={appStyle}
        className={
          "app " +
          (collapsed ? "left-closed " : "") +
          (inspecting ? "" : "right-closed ") +
          (multi ? "multi " : "") +
          (splitActive ? "layout-split " : "") +
          (is2dMaximized ? "layout-2d " : "")
        }
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node))
            setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f && bridge) bridge.postMessageWithAdditionalObjects("drop", [f]);
        }}
      >
        <TopBar
          folderName={folderName}
          selected={selected}
          fileSize={file?.size}
          mode={mode}
          setMode={changeMode}
          wire={wire}
          setWire={setWire}
          hasModel={Boolean(stats)}
          layout={imageOpen ? imagePanel.layout : "3d"}
          setLayout={changeLayout}
          sidebarOpen={!collapsed}
          toggleSidebar={togglePanel}
          inspectorOpen={inspecting}
          toggleInspector={toggleInspector}
          openFile={() => open("file")}
          openFolder={() => open("folder")}
          maximized={maximized}
          onMinimize={() => bridge?.postMessage("window:minimize")}
          onMaximize={() => bridge?.postMessage("window:maximize")}
          onClose={() => bridge?.postMessage("window:close")}
        />

        <div className="workspace">
          {!collapsed && (
            <Sidebar
              lib={lib}
              folderName={folderName}
              files={files}
              visible={visible}
              selected={selected}
              index={index}
              query={query}
              setQuery={setQuery}
              objects={objects}
              setObjects={setObjects}
              stats={stats}
              activeObject={activeObject}
              selectObject={selectObject}
              selectedBone={selectedBone}
              selectBone={selectBone}
              hoveredObject={hoveredObject}
              setHoveredObject={setHoveredObject}
              hidden={hidden}
              solo={solo}
              setSolo={setSolo}
              toggleObject={toggleObject}
              settings={settings}
              toggleSettings={() => setSettings((v) => !v)}
              selectFile={(n) => {
                select(n);
                setSettings(false);
                if (innerWidth <= 680) setCollapsed(true);
                host.current?.focus();
              }}
              flip={flip}
              closeSidebar={togglePanel}
              searchRef={search}
              listRef={list}
              fade={fade}
              checkFade={checkFade}
              onResizePointerDown={resizeSidebar}
              onResizeKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                const width = event.currentTarget.parentElement!.offsetWidth;
                const next = Math.max(
                  170,
                  Math.min(
                    Math.round(innerWidth * 0.3),
                    width + (event.key === "ArrowRight" ? 12 : -12),
                  ),
                );
                setPanelSize(next);
                localStorage.setItem("sidebar-width", String(next));
              }}
              onResizePointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  const side = e.currentTarget.parentElement!;
                  setPanelSize(
                    Math.round(
                      Math.max(
                        170,
                        Math.min(innerWidth * 0.3, e.clientX - side.offsetLeft),
                      ),
                    ),
                  );
                }
              }}
              onResizePointerUp={() =>
                localStorage.setItem("sidebar-width", String(panelSize))
              }
            />
          )}

          <div className="workbench" ref={workbenchRef}>
            <section
              className={
                "viewport-pane " + (is2dMaximized ? "viewport-hidden" : "")
              }
              aria-label="3D 视口"
              style={
                splitActive
                  ? { flex: `0 0 ${(splitRatio * 100).toFixed(2)}%` }
                  : undefined
              }
            >
              <div className="stage-wrap">
                <div
                  className="stage"
                  ref={host}
                  tabIndex={-1}
                  onPointerDown={() => host.current?.focus()}
                />
                {multi && file && (
                  <div className="view-quads">
                    {["透视", "正视", "右视", "顶视"].map((v) => (
                      <div key={v}>
                        <span>{v}</span>
                      </div>
                    ))}
                  </div>
                )}
                {file && (
                  <ViewportOverlayHud
                    stage={stage.current}
                    stats={stats}
                    phase={phase}
                    view={view}
                    multi={multi}
                    grid={grid}
                    missing={missing}
                    warnings={warnings}
                    directFbx={directFbx}
                    detail={detail}
                    setDetail={setDetail}
                    camera={camera}
                    toggleMulti={() => setMulti(!multi)}
                    toggleGrid={() => setGrid(!grid)}
                  />
                )}
                {missingUv > 0 && (
                  <div className="viewport-uv-warning" role="status">
                    <AlertTriangle size={13} />
                    <span>{checkerLayer ? `${missingUv} 个网格缺少 ${checkerLayer}` : "模型缺少 UV 坐标"}</span>
                  </div>
                )}
                {(!file || phase || error || gpuError) && (
                  <div className="overlay-center">
                    <div className="center-card">
                      {gpuError || error ? (
                        <>
                          <AlertTriangle />
                          <h2>无法显示模型</h2>
                          <p>{gpuError || error}</p>
                        </>
                      ) : phase ? (
                        <>
                          <LoaderCircle className="spin" />
                          <p>{phase}</p>
                        </>
                      ) : (
                        <>
                          <div className="empty-mark">
                            <Boxes size={35} strokeWidth={1.3} />
                          </div>
                          <h2>{lib ? "此目录没有模型" : "打开一个模型"}</h2>
                          <p>将模型或文件夹拖到此处</p>
                          <div className="empty-actions">
                            <button
                              className="empty-open"
                              onClick={() => open("file")}
                            >
                              选择文件
                              <ChevronRight size={14} />
                            </button>
                            <button
                              className="empty-secondary"
                              onClick={() => open("folder")}
                            >
                              <FolderOpen size={14} />
                              打开文件夹
                            </button>
                          </div>
                          <small>FBX · GLB · glTF · OBJ · STL · PLY</small>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {file && stats && (
                <AnimationBar
                  clips={stats.clips}
                  clip={clip}
                  setClip={changeClip}
                  playing={playing}
                  play={play}
                  time={time}
                  seek={seek}
                  keyed={Boolean(selectedBone && stage.current?.boneAnimation?.hasKey(selectedBone))}
                />
              )}
            </section>

            {splitActive && (
              <div
                className="split-handle"
                role="separator"
                aria-orientation="vertical"
                aria-label="调整 3D 与 UV 分屏比例"
                aria-valuenow={Math.round(splitRatio * 100)}
                aria-valuemin={25}
                aria-valuemax={75}
                tabIndex={0}
                title="拖动调整分屏比例（双击恢复 50/50）"
                onDoubleClick={() => updateSplit(defaultSplitRatio)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const box = workbenchRef.current?.getBoundingClientRect();
                  if (!box || box.width <= 0) return;
                  updateSplit((e.clientX - box.left) / box.width);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    e.stopPropagation();
                    updateSplit(splitRatio - 0.04);
                  } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    e.stopPropagation();
                    updateSplit(splitRatio + 0.04);
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    updateSplit(defaultSplitRatio);
                  }
                }}
              />
            )}

            {imageOpen && stats && file && (
              <ImageViewer
                info={stats}
                view={imagePanel.view}
                setView={(nextView) =>
                  setImagePanel((current) => ({ ...current, view: nextView }))
                }
                selected={activeObject}
                requestedTexture={imagePanel.texture}
                requestId={imagePanel.requestId}
                topOrigin={topOrigin}
                checker={effectiveChecker}
                preferChecker={mode === "uv-checker"}
                setCheckerLayer={(layer) => setChecker((current) => ({ ...current, layer }))}
                wireColor={wireColor}
                setWireColor={setWireColor}
                maximized={is2dMaximized}
                toggleMaximize={() =>
                  setImagePanel((current) => toggleSplitMaximize(current))
                }
                sidebarOpen={!collapsed}
                close={() =>
                  setImagePanel((current) => closeImageWorkspace(current))
                }
                selectObject={selectObject}
              />
            )}

            {settings && (
              <section className="settings-page" aria-label="应用设置">
                <div className="settings-head">
                  <h1>设置</h1>
                  <button
                    className="icon-button"
                    aria-label="关闭设置"
                    title="关闭设置 (Esc)"
                    onClick={() => setSettings(false)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <h3>外观</h3>
                <label className="setting-row">
                  界面主题
                  <select
                    aria-label="界面主题"
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as typeof theme)}
                  >
                    <option value="system">跟随系统</option>
                    <option value="light">日间模式</option>
                    <option value="dark">夜间模式</option>
                  </select>
                </label>
                <h3>文件关联</h3>
                <div className="setting-row">
                  <div>
                    默认模型查看器<small>FBX、GLB、glTF、OBJ、STL、PLY</small>
                  </div>
                  <button
                    disabled={association.busy}
                    onClick={() => {
                      setAssociation({
                        text: "正在检查模型关联…",
                        busy: true,
                      });
                      bridge?.postMessage("defaultModels");
                    }}
                  >
                    设为默认查看器
                  </button>
                </div>
                {association.text && <p role="status">{association.text}</p>}
                <button
                  className="back-view"
                  onClick={() => setSettings(false)}
                >
                  返回模型视口
                </button>
              </section>
            )}
          </div>

          {inspecting && (
            <Inspector
              info={stats}
              file={file}
              stage={stage.current}
              tab={tab}
              setTab={setTab}
              close={() => setInspecting(false)}
              mode={mode}
              setMode={changeMode}
              attributeConfig={attributeConfig}
              setAttributeConfig={setAttributeConfig}
              inspectAttribute={inspectAttribute}
              uvChecker={effectiveChecker}
              setUvChecker={setChecker}
              uvLayers={uvLayers}
              missingUv={missingUv}
              wire={wire}
              wireColor={wireColor}
              setWireColor={setWireColor}
              opacity={opacity}
              setOpacity={setOpacity}
              viewportOptions={viewportOptions}
              setViewportOptions={setViewportOptions}
              show3d={!is2dMaximized}
              lighting={lighting}
              changeLighting={setLighting}
              environmentError={environmentError}
              openImage={openImage}
              back={back}
              setBack={setBack}
              strength={strength}
              setStrength={(v) => {
                setStrength(v);
                stage.current?.setLight(v);
              }}
              view={view}
              setView={camera}
              multi={multi}
              clip={clip}
              setClip={changeClip}
              bones={bones}
              setBones={(v) => {
                stage.current?.setBones(v);
                setBones(v);
              }}
              selectedBone={selectedBone}
              boneTransformMode={boneTransformMode}
              setBoneTransformMode={setBoneTransformMode}
              playing={playing}
              time={time}
              refreshPose={refreshPose}
              saveMotion={saveMotion}
              pause={pause}
            />
          )}
        </div>

        {dragging && (
          <div className="drop-layer">
            <FolderOpen size={28} />
            松开以打开
          </div>
        )}
      </main>
    </Tips>
  );
}
