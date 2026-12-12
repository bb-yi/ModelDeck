import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { RigOverlay } from '../src/rigOverlay.ts';
import { inspectRig } from '../src/rig.ts';

test('picks a bone by its segment when the click is away from both joints', () => {
  const root = new T.Group();
  const shoulder = new T.Bone();
  const hand = new T.Bone();
  hand.position.y = 3;
  shoulder.add(hand);
  root.add(shoulder);
  root.updateMatrixWorld(true);

  const rig = inspectRig(root);
  const overlay = new RigOverlay(rig);
  overlay.visible = true;
  overlay.update();

  const camera = new T.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1.5, 10);
  camera.lookAt(0, 1.5, 0);
  camera.updateMatrixWorld(true);
  const rect = { left: 0, top: 0, width: 200, height: 200 } as DOMRect;

  assert.equal(overlay.pick(camera, rect, 100, 100), rig.bones.get(hand.uuid)?.id);
  assert.equal(overlay.pick(camera, rect, 5, 5), '');

  overlay.dispose();
});
