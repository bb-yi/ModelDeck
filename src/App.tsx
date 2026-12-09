import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppWindow,
  Aperture,
  Box,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileBox,
  Folder,
  FolderOpen,
  Grid2X2,
  Hexagon,
  Layers3,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Triangle,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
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
  Toggle,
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
const modes = [
  ['material', '材质', Aperture],
  ['solid', '纯色', Box],
  ['wire', '线框', Hexagon],
] as const;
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
  const [association, setAssociation] = useState({text: '', busy: false});
  const [lib, setLib] = useState<Library | null>(null),
    [selected, select] = useState(''),
    [query, setQuery] = useState('');
  const [mode, setMode] = useState<Appearance>(() =>
    pref('mode', ['material', 'solid', 'wire'], 'material'),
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
  const [stats, setStats] = useState<{
    meshes: number;
    triangles: number;
    points: number;
  } | null>(null);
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
      if (data.kind === 'associations') { setAssociation({text: data.text, busy: data.busy}); return; }
      if (data.kind === 'library') {
        const library: Library = data;
        setLib(library);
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
  }, [flip, open, togglePanel]);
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
  const folderButton = (
    <button className="folder-button" onClick={() => open('folder')}>
      <FolderOpen size={16} />
      打开文件夹
    </button>
  );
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
        <header className="top">
          <span className="brand-mark">
            <Layers3 size={20} />
          </span>
          <b className="brand">ModelDeck</b>
          <span className="top-separator" />
          <span className="app-description">模型查看器</span>
          <div className="grow" />
          <div className="association-control">
            <button className="folder-button" disabled={association.busy} onClick={() => {
              if (!bridge) return;
              setAssociation({text:'正在检查模型关联…', busy:true});
              bridge.postMessage('defaultModels');
            }}><AppWindow size={16}/>设为默认查看器</button>
            {association.text && <div className="association-status" role="status">{association.text}{!association.busy && <button aria-label="关闭关联提示" onClick={()=>setAssociation({text:'',busy:false})}><X size={14}/></button>}</div>}
          </div>
          {folderButton}
          <button className="open-button" onClick={() => open('file')}>
            <Upload size={15} />
            打开文件
          </button>
        </header>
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
              <div className="side-heading">
                <Folder size={17} />
                <strong title={lib?.folder}>{folderName || '文件目录'}</strong>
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
            </aside>
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel minSize={52}>
            <section className="viewer">
              <div className="view-heading">
                {collapsed && (
                  <IconButton label="展开文件栏" onClick={togglePanel}>
                    <PanelLeftOpen size={17} />
                  </IconButton>
                )}
                <Box size={17} />
                <strong title={selected}>{selected || '模型视口'}</strong>
                <span className="grow" />
                {file && (
                  <span className="file-size">{sizeText(file.size)}</span>
                )}
              </div>
              <div className="stage-wrap">
                <div
                  className="stage"
                  ref={host}
                  tabIndex={-1}
                  onPointerDown={() => host.current?.focus()}
                />
                {file && (
                  <div className="mode-tools">
                    <Toggle.Root
                      className="segmented"
                      type="single"
                      aria-label="显示模式"
                      value={mode}
                      onValueChange={(v) => {
                        if (v) setMode(v as Appearance);
                      }}
                    >
                      {modes.map(([key, label, Icon]) => (
                        <Toggle.Item key={key} value={key} aria-label={label}>
                          <Icon size={15} />
                          <span>{label}</span>
                        </Toggle.Item>
                      ))}
                    </Toggle.Root>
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
              <footer>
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
