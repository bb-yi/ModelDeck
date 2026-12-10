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
  Box,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FolderOpen,
  Layers3,
  LoaderCircle,
  PanelLeftOpen,
  PanelRight,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
  Maximize,
  Minus,
  Copy,
  Square,
  Search,
  Settings,
  Plus,
  X,
  AlertTriangle,
  PanelsTopLeft,
  Eye,
  EyeOff,
  Video,
  Image as ImageIcon,
  Focus,
  Grid2X2,
} from "lucide-react";
import { Inspector, type InspectorTab } from "./Inspector";
import { AxisGizmo } from "./AxisGizmo";
import { NavigationTool } from "./NavigationTool";
import { ImageViewer, type ImageView } from "./ImageViewer";
import { type Lighting } from "./LightControls";
import type { ModelInfo } from "./inspect";
import { surfaceNames } from "./matcap";
import { browse, fileType, sortedModels } from "./library";
import { loadAsset, type Appearance, type Library } from "./assets";
import {
  Stage,
  disposeModel,
  backdrops,
  type Backdrop,
  type CameraView,
} from "./stage";
import { Tip, Tips } from "./ui";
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
function sizeText(bytes: number) {
  return bytes < 1048576
    ? (bytes / 1024).toFixed(0) + " KB"
    : (bytes / 1048576).toFixed(1) + " MB";
}
function IconButton({
  label,
  onClick,
  children,
  active,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tip label={label}>
      <button
        aria-label={label}
        disabled={disabled}
        aria-pressed={active}
        className={"icon-button " + (active ? "active" : "")}
        onClick={onClick}
      >
        {children}
      </button>
    </Tip>
  );
}

export default function App() {
  const [settings, setSettings] = useState(false),
    [inspecting, setInspecting] = useState(() => window.innerWidth >= 880),
    [multi, setMulti] = useState(false),
    [maximized, setMaximized] = useState(false);
  const [view, setView] = useState<CameraView>("perspective"),
    [zoom, setZoom] = useState(100),
    [tab, setTab] = useState<InspectorTab>("display"),
    [clip, setClip] = useState(0),
    [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [bones, setBones] = useState(false),
    [strength, setStrength] = useState(0.65),
    [objects, setObjects] = useState(false),
    [activeObject, selectObject] = useState(""),
    [solo, setSolo] = useState(""),
    [image, setImage] = useState<{ view: ImageView; texture?: string } | null>(
      null,
    ),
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
        : 0.62;
    }),
    [hidden, setHidden] = useState<string[]>([]);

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
    [detail, setDetail] = useState(false);
  const [stats, setStats] = useState<ModelInfo | null>(null);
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
  const flip = useCallback(
    (delta: number) => {
      const next = browse(visible, selected, delta);
      if (next) select(next);
    },
    [visible, selected],
  );
  const togglePanel = useCallback(() => {
    setCollapsed((v) => !v);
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
      stage.current.onZoom = setZoom;
    } catch (e) {
      setGpuError("三维视口初始化失败 · " + String(e));
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  useEffect(() => {
    stage.current?.setAppearance(mode);
    localStorage.setItem("mode", mode);
  }, [mode]);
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
    selectObject("");
    setSolo("");
    setImage(null);
    setStats(null);
    setMissing([]);
    setDetail(false);
    setPhase("");
    scene?.clear();
    if (!scene || !lib || !file) return;
    loadAsset(lib, file, request.signal, (m) => {
      if (!request.signal.aborted) setPhase(m);
    })
      .then(({ object, missing }) => {
        if (request.signal.aborted) {
          disposeModel(object);
          return;
        }
        setStats(
          scene.show(object, appearance.current.mode, appearance.current.grid),
        );
        setMissing(missing);
        setPhase("");
      })
      .catch((e) => {
        if (!request.signal.aborted) {
          setError(e.message || String(e));
          setPhase("");
        }
      });
    return () => request.abort();
  }, [lib, file]);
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
  }, [flip, open, togglePanel, settings, focusSearch]);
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
  const duration = stats?.clips[clip]?.duration ?? 0;
  const seek = (v: number) => {
    stage.current?.play(false);
    setPlaying(false);
    stage.current?.seek(v);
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
  const showInspector = (t: InspectorTab) => {
    if (innerWidth <= 680) setCollapsed(true);
    setSettings(false);
    setTab(t);
    setInspecting(true);
  };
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
  const openImage = (view: ImageView, texture?: string) => {
    if (stats) {
      setImage({ view, texture });
      if (innerWidth <= 680) setInspecting(false);
    }
  };
  const [panelSize, setPanelSize] = useState(
    () => Number(localStorage.getItem("sidebar-width")) || 0,
  );
  const previousPanels = useRef({ left: true, right: innerWidth >= 880 });
  const appStyle = {
    "--preferred-side": panelSize
      ? `clamp(155px, ${panelSize}px, 30vw)`
      : undefined,
  } as CSSProperties;
  const resizeSidebar = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  return (
    <Tips delayDuration={300}>
      <main
        style={appStyle}
        className={
          "app " +
          (collapsed ? "left-closed " : "") +
          (inspecting ? "" : "right-closed ") +
          (multi ? "multi " : "")
        }
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && image) setImage(null);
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
        <header className="studio-bar drag">
          <div className="identity">
            <span className="brand-mark">
              <Box size={19} />
            </span>
            <b>ModelDeck</b>
          </div>
          <i className="rule" />
          <div className="breadcrumb">
            <div>
              <span>{folderName ?? "模型"}</span>
              <em>/</em>
              <strong title={selected}>{selected || "工作区"}</strong>
            </div>
            {file && <small>{sizeText(file.size)}</small>}
          </div>
          <div className="bar-center">
            <div className="segments surfaces">
              <button
                aria-pressed={mode === "material"}
                onClick={() => setMode("material")}
              >
                材质
              </button>
              <button
                aria-pressed={mode === "solid"}
                onClick={() => setMode("solid")}
              >
                实体
              </button>
              <button
                aria-pressed={["clay", "metal", "pearl"].includes(mode)}
                onClick={() => {
                  if (!["clay", "metal", "pearl"].includes(mode))
                    setMode("clay");
                }}
              >
                MatCap
              </button>
              <button
                aria-pressed={wire}
                aria-label="叠加线框"
                onClick={() => setWire(!wire)}
              >
                线框
              </button>
            </div>
            <div className="segments inspect-images">
              <button disabled={!stats} onClick={() => openImage("both")}>
                <Grid2X2 size={14} />
                UV
              </button>
              <button disabled={!stats} onClick={() => openImage("texture")}>
                <ImageIcon size={14} />
                贴图
              </button>
            </div>
          </div>
          <div className="bar-actions">
            {collapsed && (
              <button
                className="panel-restore"
                aria-label="展开文件栏"
                title="展开文件栏"
                onClick={togglePanel}
              >
                <PanelLeftOpen size={15} />
              </button>
            )}
            {!inspecting && (
              <button
                className="panel-restore"
                aria-label="模型信息"
                title="展开检查面板"
                onClick={() => showInspector(tab)}
              >
                <PanelRight size={15} />
              </button>
            )}
            <button
              className="search-shortcut"
              aria-label="搜索文件"
              onClick={focusSearch}
            >
              <Search size={15} />
              <span>搜索</span>
            </button>
            <button
              className="primary"
              aria-label="打开文件"
              onClick={() => open("file")}
            >
              <Plus size={15} />
              <span>打开文件</span>
            </button>
            <button
              className="open-folder"
              aria-label="打开文件夹"
              onClick={() => open("folder")}
            >
              <FolderOpen size={15} />
              <span>文件夹</span>
            </button>
          </div>
          <div className="window-actions">
            <button
              aria-label="最小化"
              onClick={() => bridge?.postMessage("window:minimize")}
            >
              <Minus size={14} />
            </button>
            <button
              aria-label={maximized ? "还原窗口" : "最大化"}
              onClick={() => bridge?.postMessage("window:maximize")}
            >
              {maximized ? <Copy size={13} /> : <Square size={13} />}
            </button>
            <button
              aria-label="关闭窗口"
              onClick={() => bridge?.postMessage("window:close")}
            >
              <X size={16} />
            </button>
          </div>
        </header>
        {!collapsed ? (
          <aside className="side card">
            <div className="card-heading">
              <h2>资源浏览</h2>
              <IconButton label="收起文件栏" onClick={togglePanel}>
                <ChevronLeft size={15} />
              </IconButton>
            </div>
            <div className="segments resource-tabs">
              <button aria-pressed={!objects} onClick={() => setObjects(false)}>
                文件
              </button>
              <button aria-pressed={objects} onClick={() => setObjects(true)}>
                物体 {stats?.parts.length ?? 0}
              </button>
            </div>
            {objects ? (
              <div className="object-list">
                {stats?.parts.map((p) => (
                  <div
                    key={p.uuid}
                    className={
                      "object-row " +
                      (activeObject === p.uuid ? "selected" : "")
                    }
                  >
                    <button
                      title={p.name}
                      aria-pressed={activeObject === p.uuid}
                      onClick={() => {
                        const next = activeObject === p.uuid ? "" : p.uuid;
                        selectObject(next);
                      }}
                    >
                      <Box size={14} />
                      <span>{p.name}</span>
                    </button>
                    <button
                      aria-label={"显示或隐藏 " + p.name}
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
                      aria-pressed={solo === p.uuid}
                      onClick={() => {
                        setSolo(solo === p.uuid ? "" : p.uuid);
                        selectObject(p.uuid);
                      }}
                    >
                      <Focus size={14} />
                    </button>
                  </div>
                ))}
                {!stats?.parts.length && (
                  <p className="quiet">当前没有可查看的物体</p>
                )}
              </div>
            ) : (
              <>
                <label className="search">
                  <Search size={15} />
                  <input
                    ref={search}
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
                    <Layers3 size={14} />
                    <b title={lib?.folder}>{folderName || "模型目录"}</b>
                    <small>{files.length}</small>
                  </div>
                  <div
                    ref={list}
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
                            onClick={() => {
                              select(n);
                              setSettings(false);
                              if (innerWidth <= 680) setCollapsed(true);
                              host.current?.focus();
                            }}
                          >
                            <Box size={15} />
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
                onClick={() => setSettings((v) => !v)}
              >
                <Settings size={15} />
                设置
              </button>
              <span>
                {index + 1} / {files.length}
              </span>
            </div>
            <button
              className="resize-side"
              aria-label="调整文件栏宽度"
              onPointerDown={resizeSidebar}
              onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                const width = event.currentTarget.parentElement!.offsetWidth;
                const next = Math.max(
                  155,
                  Math.min(
                    Math.round(innerWidth * 0.3),
                    width + (event.key === "ArrowRight" ? 12 : -12),
                  ),
                );
                setPanelSize(next);
                localStorage.setItem("sidebar-width", String(next));
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  const side = e.currentTarget.parentElement!;
                  setPanelSize(
                    Math.round(
                      Math.max(
                        155,
                        Math.min(innerWidth * 0.3, e.clientX - side.offsetLeft),
                      ),
                    ),
                  );
                }
              }}
              onPointerUp={() =>
                localStorage.setItem("sidebar-width", String(panelSize))
              }
            />
          </aside>
        ) : null}
        {inspecting ? (
          <Inspector
            info={stats}
            stage={stage.current}
            tab={tab}
            setTab={setTab}
            close={() => setInspecting(false)}
            mode={mode}
            setMode={setMode}
            opacity={opacity}
            setOpacity={setOpacity}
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
            setClip={(i) => {
              setClip(i);
              stage.current?.selectClip(i);
              setPlaying(false);
              setTime(0);
            }}
            time={time}
            bones={bones}
            setBones={(v) => {
              stage.current?.setBones(v);
              setBones(v);
            }}
            pause={() => {
              stage.current?.play(false);
              setPlaying(false);
            }}
          />
        ) : null}
        {file && (
          <>
            {stage.current && (
              <AxisGizmo stage={stage.current} choose={camera} />
            )}
            <div className="view-tools card">
              {stage.current && (
                <>
                  <NavigationTool stage={stage.current} tool="zoom" />
                  <NavigationTool stage={stage.current} tool="pan" />
                </>
              )}
              <IconButton
                label="重新取景 (F)"
                onClick={() => stage.current?.focus()}
              >
                <Crosshair size={16} />
              </IconButton>
              <IconButton
                label="三视图"
                active={multi}
                onClick={() => setMulti(!multi)}
              >
                <PanelsTopLeft size={16} />
              </IconButton>
              <IconButton
                label="地面网格"
                active={grid}
                onClick={() => setGrid(!grid)}
              >
                <Grid2X2 size={16} />
              </IconButton>
            </div>
          </>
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
                  <button className="empty-open" onClick={() => open("file")}>
                    选择文件
                    <ChevronRight size={14} />
                  </button>
                  <small>FBX · GLB · glTF · OBJ · STL · PLY</small>
                </>
              )}
            </div>
          </div>
        )}

        {file && (
          <div className="dock-zone">
            <div className="status">
              <span className="geometry">
                {stats
                  ? stats.points
                    ? stats.points.toLocaleString() + " 点"
                    : stats.triangles.toLocaleString() + " 三角面"
                  : phase}
              </span>
              {!!missing.length && (
                <button className="warning" onClick={() => setDetail(!detail)}>
                  <AlertTriangle size={12} />
                  缺少 {missing.length} 项资源
                </button>
              )}
              {detail && (
                <div className="missing card">
                  {missing.map((m) => (
                    <div key={m}>{m}</div>
                  ))}
                </div>
              )}
            </div>
            <footer className="dock card">
              <IconButton
                label="上一个模型"
                disabled={visible.length < 2}
                onClick={() => flip(-1)}
              >
                <SkipBack size={15} />
              </IconButton>
              <IconButton
                label={playing ? "暂停" : "播放"}
                disabled={!duration}
                onClick={play}
              >
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </IconButton>
              <IconButton
                label="下一个模型"
                disabled={visible.length < 2}
                onClick={() => flip(1)}
              >
                <SkipForward size={15} />
              </IconButton>
              <input
                aria-label="动画时间"
                type="range"
                min="0"
                max={duration || 1}
                step="0.001"
                value={time}
                disabled={!duration}
                onChange={(e) => seek(+e.target.value)}
              />
              <output>{time.toFixed(2)} s</output>
              <i className="rule" />
              <IconButton
                label="缩小视图"
                onClick={() => stage.current?.zoomBy(1 / 1.2)}
              >
                <ZoomOut size={15} />
              </IconButton>
              <span className="percent">{zoom}%</span>
              <IconButton
                label="放大视图"
                onClick={() => stage.current?.zoomBy(1.2)}
              >
                <ZoomIn size={15} />
              </IconButton>
              <i className="rule" />
              <IconButton
                label="骨骼与动画"
                active={inspecting && tab === "rig"}
                onClick={() => showInspector("rig")}
              >
                <Video size={16} />
              </IconButton>
              <IconButton
                label="切换专注视图"
                active={collapsed && !inspecting}
                onClick={() => {
                  if (collapsed && !inspecting) {
                    const { left, right } = previousPanels.current;
                    setCollapsed(!left);
                    setInspecting(right && (!left || innerWidth > 680));
                  } else {
                    previousPanels.current = {
                      left: !collapsed,
                      right: inspecting,
                    };
                    setCollapsed(true);
                    setInspecting(false);
                  }
                }}
              >
                <Maximize size={15} />
              </IconButton>
            </footer>
          </div>
        )}
        {settings && (
          <section className="settings-page">
            <h1>设置</h1>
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
            <button className="back-view" onClick={() => setSettings(false)}>
              返回模型视口
            </button>
          </section>
        )}

        {image && stats && file && (
          <ImageViewer
            key={image.texture ?? image.view}
            info={stats}
            initial={image.view}
            selected={activeObject}
            initialTexture={image.texture}
            topOrigin={["fbx", "glb", "gltf"].includes(fileType(file.name))}
            close={() => setImage(null)}
            selectObject={selectObject}
          />
        )}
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
