import * as T from 'three';
import type { Rig, RigBone } from './rig';

export class RigOverlay extends T.Group {
  private joints: RigBone[];
  private world: T.Vector3[];
  private segments: readonly (readonly number[])[];
  private all: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>;
  private active: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>;
  private dots: T.Points<T.BufferGeometry, T.PointsMaterial>;
  private selectedJoint: T.Points<T.BufferGeometry, T.PointsMaterial>;
  private selected = '';
  private activeGroup = new Set<RigBone>();
  private selectedDots: number[] = [];
  private point = new T.Vector3();
  private from = new T.Vector3();
  private to = new T.Vector3();

  constructor(rig: Rig) {
    super();
    this.joints = [...rig.bones.values()];
    this.world = this.joints.map(() => new T.Vector3());
    const indices = new Map(this.joints.map((bone, index) => [bone, index]));
    const segments = this.joints.flatMap((bone, tip) => bone.parent ? [[indices.get(bone.parent)!, tip]] : []);
    this.segments = segments;
    const lines = (color: number) => {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(segments.length * 6), 3).setUsage(T.DynamicDrawUsage));
      const line = new T.LineSegments(geometry, new T.LineBasicMaterial({ color, depthTest: false, depthWrite: false, toneMapped: false }));
      line.frustumCulled = false;
      return line;
    };
    this.all = lines(0x66b8e9);
    this.active = lines(0xffce75);
    this.dots = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({
      size: 4, sizeAttenuation: false, color: 0x66b8e9, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    this.dots.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(this.joints.length * 3), 3).setUsage(T.DynamicDrawUsage));
    this.dots.frustumCulled = false;
    this.selectedJoint = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({
      size: 9, sizeAttenuation: false, color: 0xffce75, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    this.selectedJoint.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(this.joints.length * 3), 3).setUsage(T.DynamicDrawUsage));
    this.selectedJoint.frustumCulled = false;
    this.selectedJoint.visible = false;
    this.all.renderOrder = 10;
    this.dots.renderOrder = 10;
    this.active.renderOrder = 11;
    this.selectedJoint.renderOrder = 12;
    this.visible = false;
    this.add(this.all, this.dots, this.active, this.selectedJoint);
  }

  select(id: string, rig: Rig) {
    this.selected = id;
    this.activeGroup.clear();
    const visit = (bone: RigBone) => {
      this.activeGroup.add(bone);
      bone.children.forEach(visit);
    };
    const group = rig.roots.find((root) => root.id === id);
    group?.bones.forEach(visit);
    this.selectedDots = this.joints.flatMap((bone, index) =>
      bone.id === id || group?.bones.includes(bone) ? [index] : [],
    );
    this.selectedJoint.geometry.setDrawRange(0, this.selectedDots.length);
    this.selectedJoint.visible = this.selectedDots.length > 0;
  }

  update() {
    if (!this.visible) return;
    const all = this.all.geometry.getAttribute('position');
    const active = this.active.geometry.getAttribute('position');
    const dots = this.dots.geometry.getAttribute('position');
    this.joints.forEach((bone, i) => {
      const world = this.world[i].setFromMatrixPosition(bone.node.matrixWorld);
      dots.setXYZ(i, world.x, world.y, world.z);
    });
    dots.needsUpdate = true;
    if (this.selectedJoint.visible) {
      const position = this.selectedJoint.geometry.getAttribute('position');
      this.selectedDots.forEach((index, i) => {
        const { x, y, z } = this.world[index];
        position.setXYZ(i, x, y, z);
      });
      position.needsUpdate = true;
    }
    let count = 0;
    const write = (attribute: T.BufferAttribute | T.InterleavedBufferAttribute, index: number, from: T.Vector3, to: T.Vector3) => {
      attribute.setXYZ(index, from.x, from.y, from.z);
      attribute.setXYZ(index + 1, to.x, to.y, to.z);
    };
    this.segments.forEach(([head, tail], index) => {
      const from = this.world[head], to = this.world[tail];
      write(all, index * 2, from, to);
      if (this.joints[tail].id === this.selected || this.joints[head].id === this.selected || this.activeGroup.has(this.joints[tail])) {
        write(active, count, from, to);
        count += 2;
      }
    });
    all.needsUpdate = true;
    active.needsUpdate = true;
    this.active.geometry.setDrawRange(0, count);
  }

  pick(camera: T.Camera, rect: DOMRect, x: number, y: number) {
    if (!this.visible || !rect.width || !rect.height) return '';
    camera.updateMatrixWorld();
    let id = '', nearest = 14 ** 2, depth = Infinity;
    const consider = (bone: RigBone, distance: number, z: number) => {
      if (distance < nearest - 0.25 || (distance <= nearest + 0.25 && z < depth)) {
        id = bone.id;
        nearest = distance;
        depth = z;
      }
    };
    this.joints.forEach((bone, index) => {
      const p = this.point.copy(this.world[index]).project(camera);
      if (p.z < -1 || p.z > 1) return;
      const dx = (p.x + 1) * rect.width / 2 + rect.left - x;
      const dy = (1 - p.y) * rect.height / 2 + rect.top - y;
      consider(bone, dx ** 2 + dy ** 2, p.z);
    });
    this.segments.forEach(([head, tail]) => {
      const from = this.from.copy(this.world[head]).project(camera);
      const to = this.to.copy(this.world[tail]).project(camera);
      if ((from.z < -1 && to.z < -1) || (from.z > 1 && to.z > 1)) return;
      const ax = (from.x + 1) * rect.width / 2 + rect.left;
      const ay = (1 - from.y) * rect.height / 2 + rect.top;
      const bx = (to.x + 1) * rect.width / 2 + rect.left;
      const by = (1 - to.y) * rect.height / 2 + rect.top;
      const dx = bx - ax, dy = by - ay;
      const length = dx * dx + dy * dy;
      const along = length ? T.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / length, 0, 1) : 0;
      const px = ax + dx * along, py = ay + dy * along;
      const distance = (px - x) ** 2 + (py - y) ** 2;
      if (distance <= 10 ** 2) {
        consider(this.joints[tail], distance, T.MathUtils.lerp(from.z, to.z, along));
      }
    });
    return id;
  }

  dispose() {
    for (const item of [this.all, this.active, this.dots, this.selectedJoint]) {
      item.geometry.dispose();
      item.material.dispose();
    }
  }
}
