import * as T from 'three';
import type { ModelFile } from './assets';
import type { Rig, RigBone } from './rig';

const properties = ['position', 'quaternion', 'scale'] as const;
type Property = typeof properties[number];
export type BoneField = 'position' | 'rotation' | 'scale';
type Tuple = [number, number, number];
type Pose = { position: Tuple; quaternion: [number, number, number, number]; scale: Tuple };
type Source = Pick<ModelFile, 'name' | 'size' | 'revision'>;
type DraftChannel = { path: string; name: string; property: Property; keyframes: { times: number[]; values: number[] } | null };
type DraftClip = { index: number; name: string; channels: DraftChannel[] };
type MotionDraft = { format: 'ModelDeck motion'; version: 1; source: Source; clips: DraftClip[]; basis?: string };
type Changes = Map<RigBone, Map<Property, T.KeyframeTrack | null>>;
type Preview = { before: Pose; pose: Pose };
type State = { time: number; changes?: Changes; previews: Map<RigBone, Preview>; gesture?: object };
const keyTolerance = 0.0005;

function snapshot(bone: T.Bone): Pose {
  return { position: bone.position.toArray(), quaternion: bone.quaternion.toArray(), scale: bone.scale.toArray() };
}

function apply(bone: T.Bone, pose: Pose) {
  bone.position.fromArray(pose.position);
  bone.quaternion.fromArray(pose.quaternion);
  bone.scale.fromArray(pose.scale);
  bone.updateMatrix();
}

function keyIndex(times: ArrayLike<number>, time: number) {
  let low = 0, high = times.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (times[mid] < time) low = mid + 1;
    else high = mid;
  }
  const previous = low > 0 ? Math.abs(times[low - 1] - time) : Infinity;
  const next = low < times.length ? Math.abs(times[low] - time) : Infinity;
  return { insert: low, match: Math.min(previous, next) <= keyTolerance ? (previous < next ? low - 1 : low) : -1 };
}

function newTrack(bone: RigBone, property: Property, times: number[], values: number[]) {
  const Type = property === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
  return new Type(`${bone.id}.${property}`, times, values);
}

function replaceKey(track: T.KeyframeTrack, time: number, value?: number[]) {
  const { insert, match } = keyIndex(track.times, time);
  if (!value && match < 0) return track;
  const times = Array.from(track.times);
  const values = Array.from(track.values);
  const stride = track.getValueSize();
  if (!value) {
    times.splice(match, 1);
    values.splice(match * stride, stride);
  } else {
    const index = match >= 0 ? match : insert;
    const cubic = stride === value.length * 3;
    if (cubic && match >= 0) {
      // Keep glTF's in/out tangents when updating the original cubic key.
      values.splice(index * stride + value.length, value.length, ...value);
    } else {
      const record = cubic ? [...value.map(() => 0), ...value, ...value.map(() => 0)] : value;
      values.splice(index * stride, match < 0 ? 0 : stride, ...record);
      times.splice(index, match < 0 ? 0 : 1, match < 0 ? time : times[index]);
    }
  }
  if (!times.length) return null;
  const next = track.clone();
  next.times = new Float32Array(times);
  next.values = new Float32Array(values);
  return next;
}

/** Samples immutable imported tracks plus per-clip replacements. Previews are scoped to the current time. */
export class BoneAnimation {
  private model: T.Object3D;
  private rig: Rig;
  private mixer: T.AnimationMixer;
  private action?: T.AnimationAction;
  private working?: T.AnimationClip;
  private index = 0;
  private changes = new Map<number, Changes>();
  private history = new Map<number, State[]>();
  private previews = new Map<RigBone, Preview>();
  private transform?: { bone: RigBone; before: Pose };
  private bindings = new Map<number, Map<RigBone, Map<Property, T.KeyframeTrack>>>();

  constructor(model: T.Object3D, rig: Rig) {
    this.model = model;
    this.rig = rig;
    this.mixer = new T.AnimationMixer(model);
    this.selectClip(0);
  }

  get time() { return this.action?.time ?? 0; }
  get hasClip() { return Boolean(this.action); }
  get hasChanges() { return this.changes.size > 0; }
  get canUndo() { return Boolean(this.history.get(this.index)?.length); }

  private sourceTracks(index: number) {
    const cached = this.bindings.get(index);
    if (cached) return cached;
    const result = new Map<RigBone, Map<Property, T.KeyframeTrack>>();
    const nodes = new Map<string, T.Object3D>();
    for (const track of this.model.animations[index]?.tracks ?? []) {
      const binding = T.PropertyBinding.parseTrackName(track.name);
      const property = properties.find((name) => name === binding.propertyName);
      if (!property || binding.propertyIndex) continue;
      let node = nodes.get(binding.nodeName);
      if (!node) {
        const target = T.PropertyBinding.findNode(this.model, binding.nodeName);
        if (!(target instanceof T.Object3D)) continue;
        node = target;
        nodes.set(binding.nodeName, node);
      }
      if (binding.objectName === 'bones' && node instanceof T.SkinnedMesh) {
        const index = binding.objectIndex;
        node = node.skeleton.getBoneByName(index) ?? node.skeleton.bones[Number(index)] ?? node;
      }
      else if (binding.objectName) continue;
      const bone = this.rig.bones.get(node.uuid);
      if (!bone) continue;
      const tracks = result.get(bone) ?? new Map();
      tracks.set(property, track);
      result.set(bone, tracks);
    }
    this.bindings.set(index, result);
    return result;
  }

  private activeTrack(bone: RigBone, property: Property) {
    const tracks = this.changes.get(this.index)?.get(bone);
    if (tracks?.has(property)) return tracks.get(property);
    return this.sourceTracks(this.index).get(bone)?.get(property);
  }

  private refresh(time: number) {
    this.action?.stop();
    if (this.working) this.mixer.uncacheClip(this.working);
    const original = this.model.animations[this.index];
    this.working = undefined;
    const channels = this.changes.get(this.index);
    if (original && channels?.size) {
      const replacements = new Map<T.KeyframeTrack, T.KeyframeTrack | null>();
      const added: T.KeyframeTrack[] = [];
      const bindings = this.sourceTracks(this.index);
      for (const [bone, tracks] of channels) {
        for (const [property, track] of tracks) {
          const source = bindings.get(bone)?.get(property);
          if (source) replacements.set(source, track);
          else if (track) added.push(track);
        }
      }
      const tracks = original.tracks.flatMap((track) => {
        const next = replacements.get(track);
        return next === null ? [] : [next ?? track];
      });
      this.working = new T.AnimationClip(original.name, original.duration, [...tracks, ...added], original.blendMode);
    }
    const clip = this.working ?? original;
    this.action = clip && this.mixer.clipAction(clip).reset().play();
    this.seek(time);
  }

  selectClip(index: number) {
    this.clearPreview();
    this.index = index;
    this.refresh(0);
  }

  clearPreview() {
    for (const [bone, preview] of this.previews) apply(bone.node, preview.before);
    this.previews.clear();
  }

  seek(time: number) {
    this.clearPreview();
    if (!this.action) return;
    this.action.time = T.MathUtils.clamp(time, 0, this.action.getClip().duration);
    this.mixer.update(0);
  }

  advance(seconds: number) { this.mixer.update(seconds); }

  components(id: string) {
    const node = this.rig.bones.get(id)?.node;
    if (!node) return;
    const rotation: Tuple = [node.rotation.x, node.rotation.y, node.rotation.z].map(T.MathUtils.radToDeg) as Tuple;
    return { position: node.position.toArray(), rotation, scale: node.scale.toArray() };
  }

  hasPreview(id: string) {
    const bone = this.rig.bones.get(id);
    return !!bone && this.previews.has(bone);
  }

  beginTransform(id: string) {
    const bone = this.rig.bones.get(id);
    if (bone) this.transform = { bone, before: snapshot(bone.node) };
  }

  endTransform() {
    if (!this.transform) return;
    const { bone, before } = this.transform;
    this.transform = undefined;
    const pose = snapshot(bone.node);
    const same = (left: number[], right: number[]) => left.every((value, index) => Math.abs(value - right[index]) < 1e-9);
    if (same(before.position, pose.position) && same(before.scale, pose.scale) &&
      (same(before.quaternion, pose.quaternion) || same(before.quaternion, pose.quaternion.map((value) => -value)))) {
      apply(bone.node, before);
      return;
    }
    this.remember();
    this.previews.set(bone, { before: this.previews.get(bone)?.before ?? before, pose });
  }

  private remember(gesture?: object) {
    const history = this.history.get(this.index) ?? [];
    if (gesture && history.at(-1)?.gesture === gesture) return;
    history.push({
      time: this.time, changes: this.changes.get(this.index),
      previews: new Map(this.previews), gesture,
    });
    if (history.length > 50) history.shift();
    this.history.set(this.index, history);
  }

  setComponent(id: string, field: BoneField, axis: number, value: number, gesture?: object) {
    const bone = this.rig.bones.get(id);
    if (!bone || !Number.isFinite(Math.fround(value))) return;
    const component = ['x', 'y', 'z'][axis] as 'x' | 'y' | 'z';
    const current = field === 'rotation'
      ? T.MathUtils.radToDeg(bone.node.rotation[component])
      : bone.node[field].getComponent(axis);
    if (Math.abs(current - value) < 1e-9) return;
    this.remember(gesture);
    const before = this.previews.get(bone)?.before ?? snapshot(bone.node);
    if (field === 'rotation') {
      const euler = bone.node.rotation;
      euler[['x', 'y', 'z'][axis] as 'x' | 'y' | 'z'] = T.MathUtils.degToRad(value);
    } else bone.node[field].setComponent(axis, value);
    bone.node.updateMatrix();
    this.previews.set(bone, { before, pose: snapshot(bone.node) });
  }

  resetPose(id: string) {
    const bone = this.rig.bones.get(id);
    const preview = bone && this.previews.get(bone);
    if (!bone || !preview) return;
    this.remember();
    apply(bone.node, preview.before);
    this.previews.delete(bone);
  }

  hasKey(id: string) {
    const bone = this.rig.bones.get(id);
    return !!bone && this.hasClip && properties.some((property) => {
      const track = this.activeTrack(bone, property);
      return !!track && keyIndex(track.times, this.time).match >= 0;
    });
  }

  setKey(id: string) { this.changeKey(id, true); }
  removeKey(id: string) { this.changeKey(id, false); }

  private changeKey(id: string, insert: boolean) {
    const bone = this.rig.bones.get(id);
    const clip = this.model.animations[this.index];
    if (!bone || !clip || (!insert && !this.hasKey(id))) return;
    this.remember();
    const time = this.time;
    const pose = snapshot(bone.node);
    const before = this.previews.get(bone)?.before ?? pose;
    const changes = new Map(this.changes.get(this.index));
    const tracks = new Map(changes.get(bone));
    for (const property of properties) {
      let track = this.activeTrack(bone, property);
      if (!track && insert) {
        const end = clip.duration;
        track = newTrack(bone, property, end ? [0, end] : [0], end ? [...before[property], ...before[property]] : before[property]);
      }
      if (!track) continue;
      const next = replaceKey(track, time, insert ? pose[property] : undefined);
      if (next !== track) tracks.set(property, next);
    }
    changes.set(bone, tracks);
    this.changes.set(this.index, changes);
    const keep = new Map(this.previews);
    keep.delete(bone);
    this.clearPreview();
    this.refresh(time);
    this.restorePreviews(keep);
  }

  private restorePreviews(previews: Map<RigBone, Preview>) {
    this.previews = new Map(previews);
    for (const [bone, preview] of previews) apply(bone.node, preview.pose);
  }

  undo() {
    const state = this.history.get(this.index)?.pop();
    if (!state) return;
    this.clearPreview();
    if (state.changes !== this.changes.get(this.index)) {
      if (state.changes?.size) this.changes.set(this.index, state.changes);
      else this.changes.delete(this.index);
      this.refresh(state.time);
    } else this.seek(state.time);
    this.restorePreviews(state.previews);
  }

  save(source: Source) {
    const clips: DraftClip[] = [...this.changes].map(([index, changes]) => ({
      index, name: this.model.animations[index].name,
      channels: [...changes].flatMap(([bone, tracks]) => [...tracks].map(([property, track]) => ({
        path: bone.path, name: bone.name, property,
        keyframes: track && { times: Array.from(track.times), values: Array.from(track.values) },
      }))),
    }));
    const draft: MotionDraft = { format: 'ModelDeck motion', version: 1, source, clips, basis: this.model.userData.motionBasis };
    return JSON.stringify(draft);
  }

  load(text: string, source: Source) {
    const invalid = () => new Error('编辑稿与当前模型不匹配，或文件格式有误');
    let draft: Partial<MotionDraft> | null;
    try { draft = JSON.parse(text); } catch { throw invalid(); }
    if (!draft || draft.format !== 'ModelDeck motion' || draft.version !== 1 ||
      draft.source?.name !== source.name || draft.source?.size !== source.size ||
      draft.source?.revision !== source.revision || !Array.isArray(draft.clips)) throw invalid();
    if (draft.basis !== this.model.userData.motionBasis) throw new Error('编辑稿需要使用保存时的 FBX 导入器打开');
    const changes = new Map<number, Changes>();
    const bones = new Map([...this.rig.bones.values()].map((bone) => [bone.path, bone]));
    for (const record of draft.clips) {
      if (!record || !Number.isInteger(record.index) || !Array.isArray(record.channels) || changes.has(record.index)) throw invalid();
      const clip = this.model.animations[record.index];
      if (!clip || clip.name !== record.name) throw invalid();
      const channels: Changes = new Map();
      for (const channel of record.channels) {
        const bone = bones.get(channel?.path);
        const property = properties.find((name) => name === channel?.property);
        if (!bone || bone.name !== channel.name || !property || channels.get(bone)?.has(property)) throw invalid();
        const original = this.sourceTracks(record.index).get(bone)?.get(property);
        const keys = channel.keyframes;
        let track: T.KeyframeTrack | null = null;
        if (keys === null) {
          if (!original) continue;
        } else {
          const stride = original?.getValueSize() ?? (property === 'quaternion' ? 4 : 3);
          if (!keys || !Array.isArray(keys.times) || !keys.times.length || !Array.isArray(keys.values) ||
            keys.values.length !== keys.times.length * stride ||
            !keys.times.every((time: unknown, i: number) => typeof time === 'number' && Number.isFinite(time) &&
              time <= clip.duration + keyTolerance && (i === 0 || Math.fround(time) >= Math.fround(keys.times[i - 1]))) ||
            !keys.values.every((value: unknown) => typeof value === 'number' && Number.isFinite(Math.fround(value)))) throw invalid();
          track = original?.clone() ?? newTrack(bone, property, keys.times, keys.values);
          track.times = new Float32Array(keys.times);
          track.values = new Float32Array(keys.values);
        }
        const tracks = channels.get(bone) ?? new Map();
        tracks.set(property, track);
        channels.set(bone, tracks);
      }
      if (channels.size) changes.set(record.index, channels);
    }
    const time = this.time;
    this.clearPreview();
    this.history.clear();
    this.changes = changes;
    this.refresh(time);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
  }
}
