import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Settings,
  PanelRight,
  PanelsTopLeft,
  Minus,
  Square,
  Copy,
  FilePlus2,
  Box,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileBox,
  FolderOpen,
  Grid2X2,
  Hexagon,
  Layers3,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Triangle,
  X,
  AlertTriangle,
} from 'lucide-react';
import { Inspector } from './Inspector';
import type { ModelInfo } from './inspect';
import { surfaceNames } from './matcap';
import type { ImperativePanelHandle } from 'react-resizable-panels';
import { browse, fileType, sortedModels } from './library';
import { loadAsset, type Appearance, type Library } from './assets';
import { backdrops, disposeModel, Stage, type Backdrop } from './stage';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  Tip,
  Tips,
} from './ui';

type Message = (e: MessageEvent) => void;
interface Bridge {
  postMessage(m: string): void;
  postMessageWithAdditionalObjects(m: string, objects: File[]): void;
  addEventListener(k: 'message', fn: Message): void;
  removeEventListener(k: 'message', fn: Message): void;
}
const bridge = (window as Window & { chrome?: { webview?: Bridge } }).chrome
  ?.webview;
const shades = { dark: '深灰', mid: '中灰', light: '浅灰' };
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
    ? (bytes / 1024).toFixed(0) + ' KB'
    : (bytes / 1048576).toFixed(1) + ' MB';
}
function IconButton({
  label,
  onClick,
  children,
  active = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <Tip label={label}>
      <button
        aria-label={label}
        className={'icon-button ' + (active ? 'active' : '')}
        onClick={onClick}
      >
        {children}
      </button>
    </Tip>
  );
}

export default function App() {
  const [settings, setSettings] = useState(false),
    [inspecting, setInspecting] = useState(false),
    [multi, setMulti] = useState(false),
    [maximized, setMaximized] = useState(false);
  const [wire, setWire] = useState(
    () =>
      localStorage.getItem('overlay-wire') === 'on' ||
      localStorage.getItem('mode') === 'wire',
  );
  const [theme, setTheme] = useState(() =>
    pref('theme', ['system', 'light', 'dark'] as const, 'system'),
  );
  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      bridge?.postMessage('chrome:' + document.documentElement.dataset.theme);
    };
    localStorage.setItem('theme', theme);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    stage.current?.setWire(wire);
    localStorage.setItem('overlay-wire', wire ? 'on' : 'off');
  }, [wire]);
  useEffect(() => {
    stage.current?.setMulti(multi);
  }, [multi]);
  const [association, setAssociation] = useState({ text: '', busy: false });
  const [lib, setLib] = useState<Library | null>(null),
    [selected, select] = useState(''),
    [query, setQuery] = useState('');
  const [mode, setMode] = useState<Appearance>(() =>
    pref('mode', Object.keys(surfaceNames) as Appearance[], 'material'),
  );
  const [back, setBack] = useState<Backdrop>(() =>
    pref('background', ['dark', 'mid', 'light'], 'mid'),
  );
  const [grid, setGrid] = useState(
    () => localStorage.getItem('grid') !== 'off',
  );
  const [phase, setPhase] = useState(''),
    [error, setError] = useState(''),
    [missing, setMissing] = useState<string[]>([]),
    [detail, setDetail] = useState(false);
  const [stats, setStats] = useState<ModelInfo | null>(null);
  const [collapsed, setCollapsed] = useState(false),
    [dragging, setDragging] = useState(false),
    [fade, setFade] = useState({ top: false, bottom: false });
  const [gpuError, setGpuError] = useState('');
  const panel = useRef<ImperativePanelHandle>(null),
    list = useRef<HTMLDivElement>(null),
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
    if (panel.current?.isCollapsed()) panel.current.expand();
    else panel.current?.collapse();
  }, []);
  const open = useCallback((kind: 'file' | 'folder') => {
    if (bridge) bridge.postMessage(kind);
    else setError('请从 ModelDeck.exe 打开本地文件');
  }, []);
  useEffect(() => {
    const receive: Message = ({ data }) => {
      if (data.kind === 'window') {
        setMaximized(data.maximized);
        return;
      }
      if (data.kind === 'associations') {
        setAssociation({ text: data.text, busy: data.busy });
        return;
      }
      if (data.kind === 'library') {
        const library: Library = data;
        setLib(library);
        setSettings(false);
        select(
          library.selected ??
            sortedModels(library.files.map((f) => f.name))[0] ??
            '',
        );
        setQuery('');
        setError('');
      } else if (data.kind === 'error') setError(data.message);
    };
    bridge?.addEventListener('message', receive);
    bridge?.postMessage('ready');
    return () => bridge?.removeEventListener('message', receive);
  }, []);
  useLayoutEffect(() => {
    try {
      stage.current = new Stage(host.current!);
    } catch (e) {
      setGpuError('三维视口初始化失败 · ' + String(e));
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  useEffect(() => {
    stage.current?.setAppearance(mode);
    localStorage.setItem('mode', mode);
  }, [mode]);
  useEffect(() => {
    stage.current?.setGrid(grid);
    localStorage.setItem('grid', grid ? 'on' : 'off');
  }, [grid]);
  useEffect(() => {
    stage.current?.setBackdrop(back);
    localStorage.setItem('background', back);
  }, [back]);
  useEffect(() => {
    const scene = stage.current,
      request = new AbortController();
    setError('');
    setStats(null);
    setMissing([]);
    setDetail(false);
    setPhase('');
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
        setPhase('');
      })
      .catch((e) => {
        if (!request.signal.aborted) {
          setError(e.message || String(e));
          setPhase('');
        }
      });
    return () => request.abort();
  }, [lib, file]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        open('file');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        panel.current?.expand();
        requestAnimationFrame(() => search.current?.focus());
        return;
      }
      if (e.key === 'Escape' && settings) {
        setSettings(false);
        return;
      }
      if (e.target instanceof HTMLSelectElement || settings) return;
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape') {
          setQuery('');
          search.current?.blur();
        }
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (
        e.key === 'Tab' &&
        !e.shiftKey &&
        (e.target === document.body || host.current?.contains(e.target as Node))
      ) {
        e.preventDefault();
        togglePanel();
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if ((e.target as Element)?.closest('[role="separator"],[role="group"]'))
          return;
        e.preventDefault();
        flip(e.key === 'ArrowRight' ? 1 : -1);
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        stage.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [flip, open, togglePanel, settings]);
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
  }, [visible, collapsed, checkFade]);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [selected, query]);
  const folderName =
    lib?.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? lib?.folder;
  return (
    <Tips delayDuration={350}>
      <main
        className="app"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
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
          if (f && bridge) bridge.postMessageWithAdditionalObjects('drop', [f]);
        }}
      >
        <ResizablePanelGroup
          direction="horizontal"
          autoSaveId="modeldeck-layout-v1"
          className="workspace"
        >
          <ResizablePanel
            ref={panel}
            defaultSize={23}
            minSize={16}
            maxSize={42}
            collapsible
            collapsedSize={0}
            onCollapse={() => setCollapsed(true)}
            onExpand={() => setCollapsed(false)}
          >
            <aside>
              <div className="rail-title drag">
                <Layers3 size={17} />
                <b>ModelDeck</b>
              </div>
              <div className="side-heading">
                <IconButton label="打开文件夹" onClick={() => open('folder')}>
                  <FolderOpen size={16} />
                </IconButton>
                <strong title={lib?.folder}>{folderName || '文件目录'}</strong>
                <IconButton label="打开文件" onClick={() => open('file')}>
                  <FilePlus2 size={16} />
                </IconButton>
                <IconButton label="收起文件栏" onClick={togglePanel}>
                  <PanelLeftClose size={16} />
                </IconButton>
              </div>
              <label className="search">
                <Search size={15} />
                <input
                  ref={search}
                  aria-label="搜索文件"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索文件"
                />
                {query ? (
                  <button aria-label="清空搜索" onClick={() => setQuery('')}>
                    <X size={13} />
                  </button>
                ) : (
                  <kbd>Ctrl K</kbd>
                )}
              </label>
              <div className="list-heading">
                <span>模型文件</span>
                <span>{visible.length}</span>
              </div>
              <div
                className={
                  'list-shell ' +
                  (fade.top ? 'more-above ' : '') +
                  (fade.bottom ? 'more-below' : '')
                }
              >
                <div ref={list} onScroll={checkFade} className="file-list">
                  {visible.map((name) => (
                    <button
                      className="file-row"
                      key={name}
                      title={name}
                      aria-current={name === selected}
                      onClick={() => {
                        setSettings(false);
                        select(name);
                        host.current?.focus();
                      }}
                    >
                      <FileBox size={17} />
                      <span className="file-name">
                        <bdi>{name.slice(0, name.lastIndexOf('.'))}</bdi>
                      </span>
                      <small>{fileType(name).toUpperCase()}</small>
                    </button>
                  ))}
                  {!visible.length && (
                    <p className="list-empty">
                      {query
                        ? '没有匹配的文件'
                        : lib
                          ? '此目录没有支持的模型'
                          : '尚未打开目录'}
                    </p>
                  )}
                </div>
              </div>
              <button
                className="settings-entry"
                aria-pressed={settings}
                onClick={() => setSettings((v) => !v)}
              >
                <Settings size={17} />
                设置
              </button>
            </aside>
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel minSize={52}>
            <section className="viewer">
              <div className="view-heading drag">
                {collapsed && (
                  <IconButton label="展开文件栏" onClick={togglePanel}>
                    <PanelLeftOpen size={17} />
                  </IconButton>
                )}
                <Box size={17} />
                <strong title={selected}>
                  {settings ? '设置' : selected || '模型视口'}
                </strong>
                <span className="grow" />
                {file && (
                  <span className="file-size">{sizeText(file.size)}</span>
                )}
                {file && !settings && (
                  <IconButton
                    label="模型信息"
                    active={inspecting}
                    onClick={() => setInspecting((v) => !v)}
                  >
                    <PanelRight size={16} />
                  </IconButton>
                )}
                <div className="window-actions">
                  <button
                    aria-label="最小化"
                    onClick={() => bridge?.postMessage('window:minimize')}
                  >
                    <Minus size={14} />
                  </button>
                  <button
                    aria-label={maximized ? '还原窗口' : '最大化'}
                    onClick={() => bridge?.postMessage('window:maximize')}
                  >
                    {maximized ? <Copy size={13} /> : <Square size={13} />}
                  </button>
                  <button
                    aria-label="关闭窗口"
                    onClick={() => bridge?.postMessage('window:close')}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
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
                          text: '正在检查模型关联…',
                          busy: true,
                        });
                        bridge?.postMessage('defaultModels');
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
              <div className={'view-content ' + (settings ? 'parked' : '')}>
                <div className="stage-wrap">
                  <div
                    className="stage"
                    ref={host}
                    tabIndex={-1}
                    onPointerDown={() => host.current?.focus()}
                  />
                  {multi && file && (
                    <div className="view-quads">
                      {['透视', '正视', '右视', '顶视'].map((n) => (
                        <div key={n}>
                          <span>{n}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {file && (
                    <div className="mode-tools">
                      <select
                        value={mode}
                        aria-label="视口材质"
                        onChange={(e) => setMode(e.target.value as Appearance)}
                      >
                        {Object.entries(surfaceNames).map(([key, label]) => (
                          <option value={key} key={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <button
                        className="overlay-switch"
                        aria-pressed={wire}
                        aria-label="叠加线框"
                        onClick={() => setWire((v) => !v)}
                      >
                        <Hexagon size={14} />
                        线框
                      </button>
                      <button
                        className="overlay-switch"
                        aria-pressed={multi}
                        aria-label="三视图"
                        onClick={() => setMulti((v) => !v)}
                      >
                        <PanelsTopLeft size={15} />
                        三视图
                      </button>
                      <span className="tool-rule" />
                      <IconButton
                        label="重新取景 (F)"
                        onClick={() => stage.current?.focus()}
                      >
                        <Crosshair size={17} />
                      </IconButton>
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
                            <h2>{lib ? '此目录没有模型' : '打开一个模型'}</h2>
                            <p>将模型或文件夹拖到此处</p>
                            <button
                              className="empty-open"
                              onClick={() => open('file')}
                            >
                              选择文件
                              <ChevronRight size={14} />
                            </button>
                            <small>FBX · GLB · glTF · OBJ · STL · PLY</small>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="stage-bottom">
                    <div className="backgrounds" aria-label="视口背景">
                      {(Object.keys(backdrops) as Backdrop[]).map((key) => (
                        <Tip label={shades[key] + '背景'} key={key}>
                          <button
                            className="swatch"
                            aria-label={shades[key] + '背景'}
                            aria-pressed={key === back}
                            style={{ background: backdrops[key] }}
                            onClick={() => setBack(key)}
                          >
                            {key === back && (
                              <Check
                                size={11}
                                color={key === 'light' ? '#222' : 'white'}
                              />
                            )}
                          </button>
                        </Tip>
                      ))}
                      <span className="tool-rule" />
                      <IconButton
                        label="地面网格"
                        active={grid}
                        onClick={() => setGrid(!grid)}
                      >
                        <Grid2X2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                </div>
                {inspecting && stats && stage.current && (
                  <Inspector
                    key={selected}
                    info={stats}
                    stage={stage.current}
                    name={selected}
                    close={() => setInspecting(false)}
                  />
                )}
              </div>
              <footer className={settings ? 'parked' : ''}>
                <div className="paging">
                  <button
                    aria-label="上一个模型"
                    disabled={visible.length < 2}
                    onClick={() => flip(-1)}
                  >
                    <ChevronLeft />
                  </button>
                  <span>
                    {index + 1} / {files.length}
                  </span>
                  <button
                    aria-label="下一个模型"
                    disabled={visible.length < 2}
                    onClick={() => flip(1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
                {stats && (
                  <span className="geometry">
                    <Triangle size={13} />
                    {stats.points
                      ? stats.points.toLocaleString() + ' 点'
                      : stats.triangles.toLocaleString() + ' 三角面'}
                  </span>
                )}
                <span className="grow" />
                {missing.length > 0 && (
                  <button
                    className="warning"
                    onClick={() => setDetail(!detail)}
                  >
                    <AlertTriangle size={14} />
                    缺少 {missing.length} 项资源
                  </button>
                )}
                {detail && (
                  <div className="missing">
                    <strong>缺失资源</strong>
                    {missing.map((m) => (
                      <div key={m}>{m}</div>
                    ))}
                  </div>
                )}
              </footer>
            </section>
          </ResizablePanel>
        </ResizablePanelGroup>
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
