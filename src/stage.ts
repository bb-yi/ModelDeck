import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Appearance } from './assets';

export const backdrops = { dark: '#30343b', mid: '#8a8d91', light: '#e1e2e4' };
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
  private wire = new T.MeshBasicMaterial({ color: 0x79a9d9, wireframe: true });
  private bounds = new T.Box3();
  private observer: ResizeObserver;
  private frame = 0;
  constructor(private host: HTMLElement) {
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-label', '三维模型视口');
    host.append(canvas);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener('change', this.draw);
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
    this.grid.material.opacity = 0.25;
    this.observer = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.draw();
    });
    this.observer.observe(host);
  }
  draw = () => {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.renderer.render(this.scene, this.camera);
      });
  };
  clear() {
    if (this.model) {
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
    let meshes = 0,
      triangles = 0,
      points = 0;
    object.traverse((node) => {
      if (node instanceof T.Mesh) {
        this.originals.set(node, node.material);
        meshes++;
        triangles += Math.floor(
          (node.geometry.index?.count ??
            node.geometry.attributes.position.count) / 3,
        );
      }
      if (node instanceof T.Points)
        points += node.geometry.attributes.position.count;
    });
    this.setAppearance(appearance);
    this.grid.visible = grid;
    this.focus();
    return { meshes, triangles, points };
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
    this.controls.target.copy(sphere.center);
    this.camera.position
      .copy(sphere.center)
      .addScaledVector(new T.Vector3(0.24, 0.12, 1).normalize(), distance);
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
  setAppearance(mode: Appearance) {
    for (const [mesh, mat] of this.originals)
      mesh.material =
        mode === 'material' ? mat : mode === 'wire' ? this.wire : this.material;
    this.draw();
  }
  setGrid(on: boolean) {
    this.grid.visible = !!this.model && on;
    this.draw();
  }
  setBackdrop(color: Backdrop) {
    this.host.style.backgroundColor = backdrops[color];
    this.draw();
  }
  dispose() {
    this.clear();
    this.observer.disconnect();
    this.controls.dispose();
    cancelAnimationFrame(this.frame);
    this.environment.dispose();
    this.material.dispose();
    this.wire.dispose();
    this.grid.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
