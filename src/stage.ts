import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { inspectModel } from './inspect';
import { matcap, type MatcapName } from './matcap';
import type { Appearance } from './assets';

export const backdrops = {
  studio: 'var(--studio)',
  dark: '#30343b',
  mid: '#8a8d91',
  light: '#eef1f5',
};
export type CameraView = 'perspective' | 'front' | 'right' | 'top';
export type Backdrop = keyof typeof backdrops;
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
  private environment: T.WebGLRenderTarget;
  private grid = new T.GridHelper(12, 24, 0x697585, 0x717b88);
  private model?: T.Object3D;
  private originals = new Map<T.Mesh, T.Material | T.Material[]>();
  private material = new T.MeshStandardMaterial({
    color: 0xb4bdc7,
    roughness: 0.65,
    side: T.DoubleSide,
  });
  private wire = new T.MeshBasicMaterial({
    color: 0x79a9d9,
    wireframe: true,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private caps = new Map<MatcapName, T.MeshMatcapMaterial>();
  private wireOn = false;
  private edges = new Map<T.Mesh, T.Mesh>();
  private skeleton?: T.SkeletonHelper;
  private mixer?: T.AnimationMixer;
  private action?: T.AnimationAction;
  private running = false;
  private last = 0;
  private tickAt = 0;
  onTime?: (seconds: number) => void;
  private multi = false;
  private orthos = [
    new T.OrthographicCamera(),
    new T.OrthographicCamera(),
    new T.OrthographicCamera(),
  ];
  private orthoControls: OrbitControls[] = [];
  private controlArea = document.createElement('div');
  private bounds = new T.Box3();
  private observer: ResizeObserver;
  private frame = 0;
  private view: CameraView = 'perspective';
  private fitDistance = 1;
  onZoom?: (percent: number) => void;
  onOrientation?: (rotation: string) => void;
  private lastZoom = 0;
  private updateCamera = () => {
    const orthoIndex = this.multi
      ? -1
      : (['front', 'right', 'top'] as CameraView[]).indexOf(this.view);
    const cam = orthoIndex < 0 ? this.camera : this.orthos[orthoIndex];
    const scale =
      orthoIndex < 0
        ? this.fitDistance /
          Math.max(
            0.000001,
            this.camera.position.distanceTo(this.controls.target),
          )
        : this.orthos[orthoIndex].zoom;
    const percent = Math.round(scale * 100);
    if (this.lastZoom !== percent) {
      this.lastZoom = percent;
      this.onZoom?.(percent);
    }
    const q = cam.quaternion.clone().invert();
    // CSS coordinates point down the screen. Reflect the camera basis across Y.
    const matrix = new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion(-q.x, q.y, -q.z, q.w),
    );
    this.onOrientation?.('matrix3d(' + matrix.elements.join(',') + ')');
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
    this.controls = new OrbitControls(this.camera, this.controlArea);
    this.orthoControls = this.orthos.map((camera, i) => {
      const area = document.createElement('div');
      area.className = 'ortho-area ortho-' + i;
      area.hidden = true;
      host.append(area);
      const controls = new OrbitControls(camera, area);
      controls.enableRotate = false;
      controls.mouseButtons.LEFT = T.MOUSE.PAN;
      controls.touches.ONE = T.TOUCH.PAN;
      controls.minZoom = 0.03;
      controls.maxZoom = 150;
      controls.addEventListener('change', this.updateCamera);
      return controls;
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
    const key = new T.DirectionalLight(0xfff8eb, 2);
    key.position.set(3, 5, 6);
    this.scene.add(
      key,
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
  draw = () => {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        if (this.running && this.action && this.mixer) {
          const now = performance.now();
          this.mixer.update(Math.min(0.2, (now - this.last) / 1000));
          this.last = now;
          if (now - this.tickAt > 60) {
            this.onTime?.(this.action.time);
            this.tickAt = now;
          }
        }
        this.renderViews();
        if (this.running) this.draw();
      });
  };
  clear() {
    this.running = false;
    if (this.skeleton) {
      this.scene.remove(this.skeleton);
      this.skeleton.dispose();
      this.skeleton = undefined;
    }
    if (this.model) {
      this.mixer?.stopAllAction();
      this.mixer?.uncacheRoot(this.model);
      this.mixer = undefined;
      this.action = undefined;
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
  show(object: T.Object3D, appearance: Appearance, grid: boolean) {
    this.clear();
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
    if (info.clips.length) {
      this.mixer = new T.AnimationMixer(object);
      this.selectClip(0);
    }
    if (info.bones.length) {
      this.skeleton = new T.SkeletonHelper(object);
      for (const m of [this.skeleton.material].flat()) m.depthTest = false;
      this.skeleton.renderOrder = 10;
      this.skeleton.visible = false;
      this.scene.add(this.skeleton);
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
    const axes = [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ];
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
          .addScaledVector(new T.Vector3(...axes[i]), r * 4);
        c.up.set(0, i === 2 ? 0 : 1, i === 2 ? -1 : 0);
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
    if (!this.multi) {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      const index = (['front', 'right', 'top'] as CameraView[]).indexOf(
        this.view,
      );
      this.renderer.render(
        this.scene,
        index < 0 ? this.camera : this.orthos[index],
      );
      return;
    }
    this.renderer.setScissorTest(true);
    const left = Math.floor(w / 2),
      bottom = Math.floor(h / 2);
    [this.camera, ...this.orthos].forEach((c, i) => {
      const x = i % 2 ? left : 0,
        y = i < 2 ? bottom : 0,
        width = i % 2 ? w - left : left,
        height = i < 2 ? h - bottom : bottom;
      this.renderer.setViewport(x, y, width, height);
      this.renderer.setScissor(x, y, width, height);
      this.renderer.render(this.scene, c);
    });
    this.renderer.setScissorTest(false);
  }
  setView(view: CameraView, multi: boolean) {
    this.multi = multi;
    this.view = view;
    this.controlArea.hidden = !multi && view !== 'perspective';
    this.controlArea.classList.toggle('quarter', multi);
    const names = ['front', 'right', 'top'];
    this.orthoControls.forEach((control, i) => {
      const el = control.domElement as HTMLElement;
      el.hidden = !multi && view !== names[i];
      el.classList.toggle('full-view', !multi);
    });
    this.updateCamera();
  }
  zoomBy(factor: number) {
    if (!this.model) return;
    const i = (['front', 'right', 'top'] as CameraView[]).indexOf(this.view);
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
  setPan(on: boolean) {
    this.controls.mouseButtons.LEFT = on ? T.MOUSE.PAN : T.MOUSE.ROTATE;
  }
  partVisible(uuid: string, visible: boolean) {
    const part = this.model?.getObjectByProperty('uuid', uuid);
    if (part) {
      part.visible = visible;
      this.draw();
    }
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
        edge.renderOrder = 1;
        edge.frustumCulled = false;
        mesh.add(edge);
        this.edges.set(mesh, edge);
      }
      if (edge) edge.visible = value;
    }
    this.draw();
  }
  setBones(on: boolean) {
    if (this.skeleton) this.skeleton.visible = on;
    this.draw();
  }
  selectClip(index: number) {
    if (!this.model || !this.mixer) return;
    this.action?.stop();
    const clip = this.model.animations[index];
    this.action = clip ? this.mixer.clipAction(clip).reset().play() : undefined;
    this.running = false;
    this.mixer.update(0);
    this.onTime?.(0);
    this.draw();
  }
  play(value: boolean) {
    this.running = !!this.action && value;
    this.last = performance.now();
    this.draw();
  }
  seek(seconds: number) {
    if (!this.action || !this.mixer) return;
    this.action.time = Math.min(
      seconds,
      Math.max(0, this.action.getClip().duration - 1e-7),
    );
    this.mixer.update(0);
    this.onTime?.(seconds);
    this.draw();
  }
  morph(uuid: string, index: number, weight: number) {
    const mesh = this.model?.getObjectByProperty('uuid', uuid);
    if (mesh instanceof T.Mesh && mesh.morphTargetInfluences) {
      mesh.morphTargetInfluences[index] = weight;
      this.draw();
    }
  }
  morphValue(uuid: string, index: number) {
    const mesh = this.model?.getObjectByProperty('uuid', uuid);
    return mesh instanceof T.Mesh
      ? mesh.morphTargetInfluences?.[index]
      : undefined;
  }
  setAppearance(mode: Appearance) {
    let override: T.Material = this.material;
    if (mode !== 'material' && mode !== 'solid') {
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
    for (const [mesh, original] of this.originals)
      mesh.material = mode === 'material' ? original : override;
    this.draw();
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
    this.clear();
    this.observer.disconnect();
    this.controls.dispose();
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
