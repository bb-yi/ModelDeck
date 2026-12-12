import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls, type TransformControlsMode } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { inspectModel } from './inspect';
import { matcap, type MatcapName } from './matcap';
import type { Appearance } from './assets';
import {
  defaultAttributeConfig,
  resolveUvLayer,
  type AttributeConfig,
} from './workspaceState';
import { HoverHighlightManager } from './hoverHighlight';
import { AttributeMaterialManager } from './attributeShader';
import { defaultUvChecker, type UvCheckerConfig } from './uvChecker';
import { UvCheckerMaterial } from './uvCheckerMaterial';
import { defaultWireColor, defaultWireOpacity } from './wireSettings';
import { ViewportEffects } from './viewportEffects';
import { defaultViewportOptions, getScreenEffects, type ViewportOptions } from './viewportOptions';
import { BoneAnimation, type BoneField } from './boneAnimation';
import { RigOverlay } from './rigOverlay';
import type { Rig } from './rig';
import type { ModelFile } from './assets';

export const backdrops = {
  studio: 'var(--studio)',
  dark: '#30343b',
  mid: '#8a8d91',
  light: '#eef1f5',
};
// Display Blender's Z-up axes in Three's Y-up coordinate system.
export const axes = [
  { view: 'front', label: '−Y', name: '正视', direction: [0, 0, 1] },
  { view: 'right', label: 'X', name: '右视', direction: [1, 0, 0] },
  { view: 'top', label: 'Z', name: '顶视', direction: [0, 1, 0] },
  { view: 'back', label: 'Y', name: '后视', direction: [0, 0, -1] },
  { view: 'left', label: '−X', name: '左视', direction: [-1, 0, 0] },
  { view: 'bottom', label: '−Z', name: '底视', direction: [0, -1, 0] },
] as const;
export type CameraView = 'perspective' | (typeof axes)[number]['view'];
export const environments = {
  room: '默认工作室',
  studio_small_09: '摄影棚',
  courtyard: '庭院',
  kloppenheim_06_puresky: '户外天空',
} as const;
export type Environment = keyof typeof environments;
export type Backdrop = keyof typeof backdrops;

// WebView2 can release capture before pointerup when a drag crosses a window or panel.
// Complete that gesture through OrbitControls' public DOM event path.
function bindControls(
  camera: T.PerspectiveCamera | T.OrthographicCamera,
  area: HTMLElement,
) {
  const controls = new OrbitControls(camera, area);
  const dragging = new Set<number>();
  area.addEventListener('pointerdown', (e) => dragging.add(e.pointerId));
  const end = (e: PointerEvent) => {
    dragging.delete(e.pointerId);
  };
  area.addEventListener('pointerup', end);
  area.addEventListener('pointercancel', end);
  area.addEventListener('lostpointercapture', (e) => {
    if (dragging.delete(e.pointerId))
      area.dispatchEvent(
        new PointerEvent('pointercancel', {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
        }),
      );
  });
  return controls;
}
export function disposeModel(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  root.traverse((node) => {
    if (node instanceof T.SkinnedMesh) node.skeleton.dispose();
    if (
      !(
        node instanceof T.Mesh ||
        node instanceof T.Points ||
        node instanceof T.Line
      )
    )
      return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) materials.add(material);
  });
  for (const mat of materials) {
    for (const value of Object.values(mat))
      if (value instanceof T.Texture) textures.add(value);
    mat.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
    if (tex.image instanceof ImageBitmap) tex.image.close();
  }
  for (const geo of geometries) geo.dispose();
}
export class Stage {
  readonly renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(35, 1, 0.01, 1000);
  private controls: OrbitControls;
  private transforms: TransformControls;
  private transformPointerId?: number;
  private environment: T.WebGLRenderTarget;
  private hdr?: T.Texture;
  private environmentRequest = 0;
  private keyLight = new T.DirectionalLight(0xfff8eb, 2);
  private grid = new T.GridHelper(12, 24, 0x697585, 0x717b88);
  private model?: T.Object3D;
  private originals = new Map<T.Mesh, T.Material | T.Material[]>();
  private flats = new Map<T.Material, T.MeshBasicMaterial>();
  private randomColors = new Map<T.Mesh, T.MeshStandardMaterial>();
  private emptySelection = new T.Object3D();
  private selection = new T.BoxHelper(this.emptySelection, 0x5994ff);
  private material = new T.MeshStandardMaterial({
    color: 0xb4bdc7,
    roughness: 0.65,
    side: T.DoubleSide,
  });
  private wire = new T.MeshBasicMaterial({
    color: defaultWireColor,
    wireframe: true,
    transparent: true,
    opacity: defaultWireOpacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    toneMapped: false,
  });
  private caps = new Map<MatcapName, T.MeshMatcapMaterial>();
  private wireOn = false;
  private edges = new Map<T.Mesh, T.Mesh>();
  private highlights = new HoverHighlightManager();
  private viewportOptions = defaultViewportOptions;
  private originalSides = new Map<T.Material, T.Side>();
  private viewportEffects?: ViewportEffects;
  private attributeMaterials = new AttributeMaterialManager();
  private appearanceMode: Appearance = 'material';
  private attributeConfig: AttributeConfig = defaultAttributeConfig;
  private uvCheckerConfig = defaultUvChecker;
  private uvCheckerMaterial?: UvCheckerMaterial;
  private uvCheckerLayers: string[] = [];
  private uvTopOrigin = false;
  private hoveredObject = '';
  private selectedObject = '';
  private hoveredMaterial = '';
  private rig?: Rig;
  private rigOverlay?: RigOverlay;
  private animation?: BoneAnimation;
  private selectedBone = '';
  private boneWeightMode = false;
  onBonePicked?: (id: string) => void;
  onBoneTransformFinished?: () => void;
  private running = false;
  private last = 0;
  private tickAt = 0;
  onTime?: (seconds: number) => void;
  private multi = false;
  private orthos = axes.map(() => new T.OrthographicCamera());
  private orthoControls: OrbitControls[] = [];
  private controlArea = document.createElement('div');
  private bounds = new T.Box3();
  private observer: ResizeObserver;
  private frame = 0;
  private view: CameraView = 'perspective';
  private fitDistance = 1;
  onZoom?: (percent: number) => void;
  onOrientation?: (camera: T.Quaternion) => void;
  get orientation() {
    return this.activeCamera.quaternion;
  }
  private get activeCamera() {
    const index = axes.findIndex((a) => a.view === this.view);
    return !this.multi && index >= 0 ? this.orthos[index] : this.camera;
  }
  private lastZoom = 0;
  private updateCamera = () => {
    const cam = this.activeCamera;
    const scale =
      cam === this.camera
        ? this.fitDistance /
          Math.max(
            0.000001,
            this.camera.position.distanceTo(this.controls.target),
          )
        : cam.zoom;
    const percent = Math.round(scale * 100);
    if (this.lastZoom !== percent) {
      this.lastZoom = percent;
      this.onZoom?.(percent);
    }
    this.onOrientation?.(cam.quaternion);
    this.draw();
  };
  constructor(private host: HTMLElement) {
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-label', '三维模型视口');
    host.append(canvas);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.controlArea.className = 'orbit-area';
    host.append(this.controlArea);
    this.controls = bindControls(this.camera, this.controlArea);
    this.bindBonePicking(this.controlArea, this.camera);
    this.controls.mouseButtons = {
      LEFT: T.MOUSE.ROTATE,
      MIDDLE: T.MOUSE.DOLLY,
      RIGHT: T.MOUSE.PAN,
    };
    this.orthoControls = this.orthos.map((camera, i) => {
      const area = document.createElement('div');
      area.className = 'ortho-area ortho-' + i;
      area.hidden = true;
      host.append(area);
      const controls = bindControls(camera, area);
      this.bindBonePicking(area, camera);
      controls.enableRotate = false;
      controls.mouseButtons.LEFT = T.MOUSE.PAN;
      controls.touches.ONE = T.TOUCH.PAN;
      controls.minZoom = 0.03;
      controls.maxZoom = 150;
      controls.addEventListener('change', this.updateCamera);
      return controls;
    });
    this.transforms = new TransformControls(this.camera);
    this.transforms.connect(this.controlArea);
    this.transforms.setSpace('local');
    this.transforms.setSize(0.8);
    this.transforms.addEventListener('dragging-changed', ({ value }) => {
      const dragging = Boolean(value);
      if (dragging) {
        if (this.selectedBone) this.animation?.beginTransform(this.selectedBone);
      } else {
        this.animation?.endTransform();
        this.onBoneTransformFinished?.();
      }
      this.syncNavigationControls();
    });
    this.transforms.addEventListener('objectChange', () => {
      this.transforms.object?.updateMatrix();
    });
    this.transforms.addEventListener('change', () => this.draw());
    this.scene.add(this.transforms.getHelper());
    [this.controlArea, ...this.orthoControls.map((control) => control.domElement!)].forEach((area) => {
      area.addEventListener('pointerdown', this.prepareBoneTransform, true);
      area.addEventListener('pointerup', this.finishBoneTransform);
      area.addEventListener('pointercancel', this.finishBoneTransform, true);
      area.addEventListener('lostpointercapture', this.finishBoneTransform);
    });
    this.controls.addEventListener('change', this.updateCamera);
    this.camera.position.set(3, 2, 5);
    const room = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.65;
    room.dispose();
    pmrem.dispose();
    this.setLightDirection(27, 37);
    this.selection.visible = false;
    this.selection.material.depthTest = false;
    this.scene.add(
      this.keyLight,
      this.selection,
      new T.HemisphereLight(0xffffff, 0xc8d1db, 1.2),
      this.grid,
    );
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.18;
    this.observer = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.fitOrthos();
      this.camera.updateProjectionMatrix();
      this.draw();
    });
    this.observer.observe(host);
  }
  private bindBonePicking(area: HTMLDivElement, camera: T.Camera) {
    let start: { id: number; x: number; y: number } | undefined;
    area.addEventListener('pointerdown', (e) => {
      start = this.rigOverlay?.visible && e.button === 0 && this.transforms.axis === null
        ? { id: e.pointerId, x: e.clientX, y: e.clientY }
        : undefined;
    });
    area.addEventListener('pointermove', (e) => {
      if (e.pointerId === start?.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) start = undefined;
    });
    area.addEventListener('pointercancel', () => { start = undefined; });
    area.addEventListener('pointerup', (e) => {
      if (e.pointerId !== start?.id) return;
      if (this.transforms.dragging || this.transforms.axis !== null) {
        start = undefined;
        return;
      }
      start = undefined;
      const id = this.rigOverlay?.pick(camera, area.getBoundingClientRect(), e.clientX, e.clientY);
      if (id) this.onBonePicked?.(id);
    });
  }
  private prepareBoneTransform = (event: PointerEvent) => {
    if (!this.transforms.enabled || !this.transforms.object || event.button !== 0 || this.transformPointerId !== undefined) return;
    const rect = this.transforms.domElement?.getBoundingClientRect();
    if (rect?.width && rect.height) {
      this.transforms.pointerHover({
        x: (event.clientX - rect.left) / rect.width * 2 - 1,
        y: -(event.clientY - rect.top) / rect.height * 2 + 1,
        button: event.button,
      } as unknown as PointerEvent);
    }
    if (this.transforms.axis === null) return;
    this.transformPointerId = event.pointerId;
    this.syncNavigationControls();
  };
  private syncNavigationControls() {
    const enabled = !this.transforms.dragging && this.transformPointerId === undefined;
    this.controls.enabled = enabled;
    this.orthoControls.forEach((control) => { control.enabled = enabled; });
    this.draw();
  }
  private finishBoneTransform = (event: PointerEvent) => {
    if (this.transformPointerId !== event.pointerId) return;
    this.endBoneDrag();
  };
  private endBoneDrag() {
    if (this.transformPointerId === undefined) return;
    this.transformPointerId = undefined;
    this.transforms.pointerUp(null);
    this.syncNavigationControls();
  }
  draw = () => {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        if (this.running && this.animation) {
          const now = performance.now();
          this.animation.advance(Math.min(0.2, (now - this.last) / 1000));
          this.last = now;
          if (now - this.tickAt > 60) {
            this.onTime?.(this.animation.time);
            this.tickAt = now;
          }
        }
        this.renderViews();
        if (this.running) this.draw();
      });
  };
  clear() {
    this.endBoneDrag();
    this.running = false;
    this.boneWeightMode = false;
    this.selectedBone = '';
    this.updateBoneTransform();
    this.hoveredObject = '';
    this.selectedObject = '';
    this.hoveredMaterial = '';
    this.selection.visible = false;
    this.selection.setFromObject(this.emptySelection);
    this.highlights.clear();
    this.restoreMaterialSides();
    this.viewportEffects?.clear();
    this.attributeMaterials.clear();
    this.uvCheckerLayers = [];
    for (const m of this.flats.values()) m.dispose();
    for (const m of this.randomColors.values()) m.dispose();
    this.flats.clear();
    this.randomColors.clear();
    if (this.rigOverlay) {
      this.rigOverlay.removeFromParent();
      this.rigOverlay.dispose();
      this.rigOverlay = undefined;
    }
    this.rig = undefined;
    if (this.model) {
      this.animation?.dispose();
      this.animation = undefined;
      for (const edge of this.edges.values()) edge.removeFromParent();
      this.edges.clear();
      for (const [mesh, material] of this.originals) mesh.material = material;
      this.scene.remove(this.model);
      disposeModel(this.model);
      this.originals.clear();
      this.model = undefined;
    }
    this.grid.visible = false;
    this.draw();
  }
  show(object: T.Object3D, appearance: Appearance, grid: boolean, uvTopOrigin: boolean) {
    this.clear();
    this.uvTopOrigin = uvTopOrigin;
    object.updateMatrixWorld(true);
    this.bounds.setFromObject(object, true);
    if (this.bounds.isEmpty() || !Number.isFinite(this.bounds.max.length())) {
      disposeModel(object);
      throw new Error('文件中没有可显示的几何体');
    }
    this.model = object;
    this.scene.add(object);
    const info = inspectModel(object, this.bounds.getSize(new T.Vector3()));
    object.traverse((n) => {
      if (n instanceof T.Mesh) this.originals.set(n, n.material);
    });
    this.uvCheckerLayers = info.uvLayers;
    this.rig = info.rig;
    if (info.clips.length || info.rig.bones.size) this.animation = new BoneAnimation(object, info.rig);
    if (info.rig.bones.size) {
      this.rigOverlay = new RigOverlay(info.rig);
      this.scene.add(this.rigOverlay);
      // Poses can move a skin outside its imported rest bounds.
      for (const mesh of this.originals.keys()) if (mesh instanceof T.SkinnedMesh) mesh.frustumCulled = false;
    }
    this.setAppearance(appearance);
    this.grid.visible = grid;
    this.focus();
    this.setWire(this.wireOn);
    return info;
  }
  focus() {
    if (!this.model) return;
    const sphere = this.bounds.getBoundingSphere(new T.Sphere());
    const radius = Math.max(sphere.radius, 0.0001);
    const halfAngle = Math.atan(
      Math.tan(T.MathUtils.degToRad(this.camera.fov / 2)) *
        Math.min(1, this.camera.aspect),
    );
    const distance = (radius / Math.sin(halfAngle)) * 1.07;
    this.fitOrthos(true);
    this.fitDistance = distance;
    this.controls.target.copy(sphere.center);
    this.camera.position
      .copy(sphere.center)
      .addScaledVector(new T.Vector3(0.36, 0.3, 1).normalize(), distance);
    this.camera.near = radius / 1000;
    this.camera.far = radius * 2000;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = radius * 0.008;
    this.controls.maxDistance = radius * 300;
    this.controls.update();
    this.grid.position.set(
      sphere.center.x,
      this.bounds.min.y - radius * 0.005,
      sphere.center.z,
    );
    this.grid.scale.setScalar(radius * 0.6);
    this.draw();
  }
  private fitOrthos(reset = false) {
    if (!this.model) return;
    const { center, radius } = this.bounds.getBoundingSphere(new T.Sphere());
    const r = Math.max(radius, 0.0001);
    const aspect = this.host.clientWidth / Math.max(1, this.host.clientHeight);
    const half = (r * 1.1) / Math.min(1, aspect);
    this.orthos.forEach((c, i) => {
      c.left = -half * aspect;
      c.right = half * aspect;
      c.top = half;
      c.bottom = -half;
      c.near = r * 0.001;
      c.far = r * 12;
      if (reset) {
        this.orthoControls[i].target.copy(center);
        c.zoom = 1;
        c.position
          .copy(center)
          .addScaledVector(new T.Vector3(...axes[i].direction), r * 4);
        const vertical = axes[i].direction[1];
        c.up.set(0, vertical ? 0 : 1, -vertical);
        c.lookAt(center);
        this.orthoControls[i].update();
      }

      c.updateProjectionMatrix();
    });
  }
  private renderViews() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    if (this.selection.visible) this.selection.update();
    if (this.rigOverlay?.visible) {
      this.model?.updateMatrixWorld();
      this.rigOverlay.update();
    }
    const effects = this.originals.size
      ? getScreenEffects(this.viewportOptions, this.appearanceMode)
      : undefined;
    let render = (camera: T.Camera) => this.renderer.render(this.scene, camera);
    if (effects) {
      const post = this.viewportEffects ??= new ViewportEffects();
      post.setSize(
        this.multi ? Math.ceil(w / 2) : w,
        this.multi ? Math.ceil(h / 2) : h,
        this.renderer.getPixelRatio(),
      );
      render = (camera) => {
        this.renderer.render(this.scene, camera);
        post.render(this.renderer, this.scene, camera, this.originals.keys(), effects);
      };
    }
    if (!this.multi) {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      render(this.activeCamera);
      return;
    }
    this.renderer.setScissorTest(true);
    const left = Math.floor(w / 2),
      bottom = Math.floor(h / 2);
    [this.camera, ...this.orthos.slice(0, 3)].forEach((c, i) => {
      const x = i % 2 ? left : 0,
        y = i < 2 ? bottom : 0,
        width = i % 2 ? w - left : left,
        height = i < 2 ? h - bottom : bottom;
      this.renderer.setViewport(x, y, width, height);
      this.renderer.setScissor(x, y, width, height);
      render(c);
    });
    this.renderer.setScissorTest(false);
  }
  setView(view: CameraView, multi: boolean) {
    this.endBoneDrag();
    this.multi = multi;
    this.view = view;
    const orthographicIndex = axes.findIndex((axis) => axis.view === view);
    const camera = !multi && orthographicIndex >= 0 ? this.orthos[orthographicIndex] : this.camera;
    const area = !multi && orthographicIndex >= 0
      ? this.orthoControls[orthographicIndex].domElement!
      : this.controlArea;
    this.transforms.camera = camera;
    if (this.transforms.domElement !== area) {
      this.transforms.disconnect();
      this.transforms.connect(area);
    }
    this.controlArea.hidden = !multi && view !== 'perspective';
    this.controlArea.classList.toggle('quarter', multi);
    this.orthoControls.forEach((control, i) => {
      const el = control.domElement as HTMLElement;
      el.hidden = multi ? i >= 3 : view !== axes[i].view;
      control.enableRotate = !multi;
      control.mouseButtons.LEFT = multi ? T.MOUSE.PAN : T.MOUSE.ROTATE;
      el.classList.toggle('full-view', !multi);
    });
    this.fitOrthos(true);
    this.updateBoneTransform();
    this.updateCamera();
  }
  zoomBy(factor: number) {
    if (!this.model) return;
    const i = axes.findIndex((a) => a.view === this.view);
    if (this.multi || i < 0) {
      const delta = this.camera.position.clone().sub(this.controls.target);
      delta.setLength(
        T.MathUtils.clamp(
          delta.length() / factor,
          this.controls.minDistance,
          this.controls.maxDistance,
        ),
      );
      this.camera.position.copy(this.controls.target).add(delta);
      this.controls.update();
    } else {
      const cam = this.orthos[i];
      cam.zoom = T.MathUtils.clamp(cam.zoom * factor, 0.03, 150);
      cam.updateProjectionMatrix();
    }
    this.updateCamera();
  }
  panBy(dx: number, dy: number) {
    if (!this.model) return;
    const camera = this.activeCamera;
    const control =
      camera instanceof T.PerspectiveCamera
        ? this.controls
        : this.orthoControls[this.orthos.indexOf(camera)];
    const span =
      camera instanceof T.PerspectiveCamera
        ? 2 *
          camera.position.distanceTo(control.target) *
          Math.tan(T.MathUtils.degToRad(camera.fov / 2))
        : (camera.top - camera.bottom) / camera.zoom;
    const units =
      span / Math.max(1, this.host.clientHeight / (this.multi ? 2 : 1));
    const shift = new T.Vector3(-dx * units, dy * units, 0).applyQuaternion(
      camera.quaternion,
    );
    camera.position.add(shift);
    control.target.add(shift);
    control.update();
  }
  showParts(hidden: ReadonlySet<string>, solo: string, selected: string) {
    this.selectedObject = selected;
    this.model?.traverse((part) => {
      if (
        !(
          part instanceof T.Mesh ||
          part instanceof T.Line ||
          part instanceof T.Points
        )
      )
        return;
      // Wire & highlight children follow their source mesh, including when hidden.
      if (part instanceof T.Mesh && !this.originals.has(part)) return;
      const visible = solo ? part.uuid === solo : !hidden.has(part.uuid);
      if (visible) part.layers.enable(0);
      else part.layers.disable(0);
      if (part instanceof T.Mesh) {
        const edge = this.edges.get(part);
        if (edge) edge.layers.mask = part.layers.mask;
      }
    });
    const object =
      selected && this.model?.getObjectByProperty('uuid', selected);
    // Use surface highlight for meshes; keep BoxHelper only for non-Mesh objects (Points/Line).
    const isNonMesh = Boolean(object && !(object instanceof T.Mesh));
    this.selection.visible =
      isNonMesh && Boolean(object && object.layers.isEnabled(0));
    if (isNonMesh && object) this.selection.setFromObject(object);
    this.syncHighlights();
  }
  setHoveredObject(uuid: string) {
    if (this.hoveredObject === uuid) return;
    this.hoveredObject = uuid;
    this.syncHighlights();
  }
  setHoveredMaterial(id: string) {
    if (this.hoveredMaterial === id) return;
    this.hoveredMaterial = id;
    this.syncHighlights();
  }
  private syncHighlights() {
    this.highlights.sync(
      this.originals,
      this.hoveredObject,
      this.selectedObject,
      this.hoveredMaterial,
    );
    this.draw();
  }
  setAttributeConfig(config: AttributeConfig) {
    this.attributeConfig = config;
    if (this.appearanceMode === 'attribute') {
      this.setAppearance('attribute');
    }
  }
  setWireOpacity(value: number) {
    this.wire.opacity = value;
    this.draw();
  }
  setWireColor(value: string) {
    this.wire.color.set(value);
    this.draw();
  }
  setUvCheckerConfig(config: UvCheckerConfig) {
    this.uvCheckerConfig = config;
    if (this.appearanceMode === 'uv-checker') this.setAppearance('uv-checker');
  }
  setViewportOptions(options: ViewportOptions) {
    const cullingChanged = this.viewportOptions.cullBackfaces !== options.cullBackfaces;
    this.viewportOptions = options;
    if (cullingChanged) {
      if (options.cullBackfaces) this.cullMaterialBackfaces();
      else this.restoreMaterialSides();
      this.highlights.setBackfaceCulling(options.cullBackfaces);
    }
    if (this.hoveredMaterial) this.syncHighlights();
    else this.draw();
  }
  private cullMaterialBackfaces() {
    for (const mesh of this.originals.keys()) {
      for (const material of [mesh.material].flat()) {
        if (material.side === T.FrontSide) continue;
        this.originalSides.set(material, material.side);
        material.side = T.FrontSide;
        material.needsUpdate = true;
      }
    }
  }
  private restoreMaterialSides() {
    for (const [material, side] of this.originalSides) {
      material.side = side;
      material.needsUpdate = true;
    }
    this.originalSides.clear();
  }
  setLightDirection(azimuth: number, elevation: number) {
    const a = T.MathUtils.degToRad(azimuth),
      e = T.MathUtils.degToRad(elevation);
    this.keyLight.position.set(
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
      Math.cos(a) * Math.cos(e),
    );
    this.draw();
  }
  async setEnvironment(id: Environment) {
    const request = ++this.environmentRequest;
    let next: T.Texture | undefined;
    if (id !== 'room') {
      next = await new HDRLoader().loadAsync(`/environments/${id}.hdr`);
      if (request !== this.environmentRequest) {
        next.dispose();
        return;
      }
      next.mapping = T.EquirectangularReflectionMapping;
    }
    this.scene.environment = next ?? this.environment.texture;
    this.hdr?.dispose();
    this.hdr = next;
    this.draw();
  }
  setLight(intensity: number) {
    this.scene.environmentIntensity = intensity;
    this.draw();
  }
  setWire(value: boolean) {
    this.wireOn = value;
    for (const mesh of this.originals.keys()) {
      let edge = this.edges.get(mesh);
      if (value && !edge) {
        edge = mesh.clone(false);
        edge.animations = [];
        edge.material = this.wire;
        edge.name = '';
        edge.position.set(0, 0, 0);
        edge.quaternion.identity();
        edge.scale.set(1, 1, 1);
        edge.matrix.identity();
        edge.matrixAutoUpdate = true;
        edge.morphTargetInfluences = mesh.morphTargetInfluences;
        if (mesh instanceof T.SkinnedMesh && edge instanceof T.SkinnedMesh) {
          edge.skeleton = mesh.skeleton;
          edge.bindMode = mesh.bindMode;
          edge.bindMatrix.copy(mesh.bindMatrix);
          edge.bindMatrixInverse.copy(mesh.bindMatrixInverse);
        }
        edge.renderOrder = 1;
        edge.frustumCulled = false;
        mesh.add(edge);
        this.edges.set(mesh, edge);
      }
      if (edge) edge.visible = value;
      if (edge) edge.layers.mask = mesh.layers.mask;
    }
    this.draw();
  }
  setBones(on: boolean) {
    if (!on) this.endBoneDrag();
    if (this.rigOverlay) this.rigOverlay.visible = on;
    this.updateBoneTransform();
    this.draw();
  }
  selectBone(id: string) {
    this.endBoneDrag();
    this.selectedBone = this.rig?.bones.has(id) ? id : '';
    if (this.rig) this.rigOverlay?.select(id, this.rig);
    this.updateBoneTransform();
    if (this.boneWeightMode) {
      if (!this.hasBoneWeights(this.selectedBone)) this.boneWeightMode = false;
      this.setAppearance(this.appearanceMode);
    }
    this.draw();
  }
  private updateBoneTransform() {
    const bone = this.rig?.bones.get(this.selectedBone);
    if (bone && this.rigOverlay?.visible && !this.multi && !this.running) this.transforms.attach(bone.node);
    else this.transforms.detach();
    this.transforms.enabled = !!this.transforms.object && !this.running;
  }
  setBoneTransformMode(mode: TransformControlsMode) {
    this.endBoneDrag();
    this.transforms.axis = null;
    this.transforms.setMode(mode);
    this.draw();
  }
  setBoneWeightMode(enabled: boolean) {
    this.boneWeightMode = enabled;
    this.setAppearance(this.appearanceMode);
  }
  hasBoneWeights(id: string) {
    const bone = this.rig?.bones.get(id);
    return this.appearanceMode !== 'uv-checker' && !!bone && [...this.originals.keys()].some((mesh) => mesh instanceof T.SkinnedMesh &&
      mesh.geometry.hasAttribute('skinWeight') && mesh.geometry.hasAttribute('skinIndex') &&
      mesh.skeleton.bones.includes(bone.node));
  }
  selectClip(index: number) {
    this.endBoneDrag();
    this.running = false;
    this.animation?.selectClip(index);
    this.updateBoneTransform();
    this.onTime?.(0);
    this.draw();
  }
  play(value: boolean) {
    if (value) this.endBoneDrag();
    this.running = !!this.animation?.hasClip && value;
    if (this.running) this.animation?.clearPreview();
    this.updateBoneTransform();
    this.last = performance.now();
    if (!value && this.animation) this.onTime?.(this.animation.time);
    this.draw();
  }
  seek(seconds: number) {
    this.animation?.seek(seconds);
    this.onTime?.(this.animation?.time ?? 0);
    this.draw();
  }
  get boneAnimation() { return this.animation; }
  editBone(id: string, field: BoneField, axis: number, value: number, gesture: object) {
    this.animation?.setComponent(id, field, axis, value, gesture);
    this.draw();
  }
  boneCommand(id: string, command: 'reset' | 'undo' | 'insert' | 'delete') {
    const animation = this.animation;
    if (!animation) return;
    if (command === 'reset') animation.resetPose(id);
    else if (command === 'undo') animation.undo();
    else if (command === 'insert') animation.setKey(id);
    else animation.removeKey(id);
    this.onTime?.(animation.time);
    this.draw();
  }
  loadMotion(text: string, file: ModelFile) {
    this.animation?.load(text, file);
    this.draw();
  }
  morph(uuid: string, index: number, weight: number) {
    const mesh = this.model?.getObjectByProperty('uuid', uuid);
    if (mesh instanceof T.Mesh && mesh.morphTargetInfluences) {
      mesh.morphTargetInfluences[index] = weight;
      this.draw();
    }
  }
  morphTargets(targets: readonly { uuid: string; index: number }[], weight: number) {
    let changed = false;
    for (const target of targets) {
      const mesh = this.model?.getObjectByProperty('uuid', target.uuid);
      if (mesh instanceof T.Mesh && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[target.index] = weight;
        changed = true;
      }
    }
    if (changed) this.draw();
  }
  resetAllMorphs() {
    let changed = false;
    for (const mesh of this.originals.keys()) {
      if (!mesh.morphTargetInfluences) continue;
      for (let i = 0; i < mesh.morphTargetInfluences.length; i++) {
        if (mesh.morphTargetInfluences[i] !== 0) {
          mesh.morphTargetInfluences[i] = 0;
          changed = true;
        }
      }
    }
    if (changed) this.draw();
  }
  morphValue(uuid: string, index: number) {
    const mesh = this.model?.getObjectByProperty('uuid', uuid);
    return mesh instanceof T.Mesh
      ? mesh.morphTargetInfluences?.[index]
      : undefined;
  }
  setAppearance(mode: Appearance) {
    this.restoreMaterialSides();
    if (mode !== this.appearanceMode) this.viewportEffects?.clear();
    this.appearanceMode = mode;
    if (mode === 'uv-checker' && this.originals.size) {
      const checker = this.uvCheckerMaterial ??= new UvCheckerMaterial(
        this.renderer.capabilities.getMaxAnisotropy(),
      );
      const layer = resolveUvLayer(this.uvCheckerLayers, this.uvCheckerConfig.layer);
      const material = layer
        ? checker.select(this.uvCheckerConfig, layer, this.uvTopOrigin)
        : checker.missing;
      for (const mesh of this.originals.keys()) {
        mesh.material = layer && mesh.geometry.hasAttribute(layer) ? material : checker.missing;
      }
      if (this.viewportOptions.cullBackfaces) this.cullMaterialBackfaces();
      if (this.hoveredMaterial) this.syncHighlights();
      else this.draw();
      return;
    }
    let override: T.Material = this.material;
    if (mode === 'pearl' || mode === 'metal' || mode === 'clay') {
      let cap = this.caps.get(mode);
      if (!cap) {
        cap = new T.MeshMatcapMaterial({
          matcap: matcap(mode),
          side: T.DoubleSide,
        });
        this.caps.set(mode, cap);
      }
      override = cap;
    }
    for (const [mesh, original] of this.originals) {
      if (mode === 'flat') {
        const flat = (source: T.Material) => {
          let m = this.flats.get(source);
          if (!m) {
            const s = source as T.MeshStandardMaterial;
            m = new T.MeshBasicMaterial({
              color: s.color ?? 0xffffff,
              map: s.map ?? null,
              alphaMap: s.alphaMap ?? null,
              opacity: s.opacity,
              transparent: s.transparent,
              alphaTest: s.alphaTest,
              side: s.side,
              vertexColors: s.vertexColors,
              depthWrite: s.depthWrite,
              toneMapped: false,
            });
            this.flats.set(source, m);
          }
          return m;
        };
        mesh.material = Array.isArray(original)
          ? original.map(flat)
          : flat(original);
      } else if (mode === 'random') {
        let m = this.randomColors.get(mesh);
        if (!m) {
          m = new T.MeshStandardMaterial({
            color: new T.Color().setHSL(
              (0.57 + this.randomColors.size * 0.61803398875) % 1,
              0.62,
              0.57,
              T.SRGBColorSpace,
            ),
            roughness: 0.8,
            side: T.DoubleSide,
          });
          this.randomColors.set(mesh, m);
        }
        mesh.material = m;
      } else if (mode === 'attribute') {
        mesh.material = this.attributeMaterials.getMaterial(
          mesh,
          this.attributeConfig,
          this.bounds,
        );
      } else mesh.material = mode === 'material' ? original : override;
    }
    if (mode !== 'uv-checker') this.applyBoneWeights();
    if (this.viewportOptions.cullBackfaces) this.cullMaterialBackfaces();
    if (this.hoveredMaterial) this.syncHighlights();
    else this.draw();
  }
  private applyBoneWeights() {
    if (!this.boneWeightMode || this.appearanceMode === 'uv-checker') return;
    const bone = this.rig?.bones.get(this.selectedBone);
    if (!bone) return;
    const config: AttributeConfig = {
      ...this.attributeConfig,
      mode: 'custom',
      customAttribute: 'skinWeight',
      customChannel: 'rgb',
    };
    for (const mesh of this.originals.keys()) {
      if (!(mesh instanceof T.SkinnedMesh) || !mesh.geometry.hasAttribute('skinWeight') || !mesh.geometry.hasAttribute('skinIndex')) continue;
      const index = mesh.skeleton.bones.indexOf(bone.node);
      mesh.material = this.attributeMaterials.getMaterial(mesh, config, this.bounds, index < 0 ? -2 : index);
    }
  }
  setGrid(on: boolean) {
    this.grid.visible = !!this.model && on;
    this.draw();
  }
  setBackdrop(color: Backdrop) {
    this.host.style.background = backdrops[color];
    this.draw();
  }
  dispose() {
    ++this.environmentRequest;
    this.hdr?.dispose();
    this.clear();
    this.highlights.dispose();
    this.viewportEffects?.dispose();
    this.attributeMaterials.dispose();
    this.uvCheckerMaterial?.dispose();
    this.selection.dispose();
    this.observer.disconnect();
    this.controls.dispose();
    this.transforms.dispose();
    this.transforms.getHelper().removeFromParent();
    for (const c of this.orthoControls) {
      const el = c.domElement;
      c.dispose();
      el?.remove();
    }
    cancelAnimationFrame(this.frame);
    this.environment.dispose();
    this.material.dispose();
    this.wire.dispose();
    this.controlArea.remove();
    for (const cap of this.caps.values()) {
      cap.matcap?.dispose();
      cap.dispose();
    }
    this.grid.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
