import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareHand } from '../src/platform/guide-hands.js';
import { demonstration } from '../src/platform/guide-model.js';
import { calibrationDemo, poses } from '../src/platform/guide-motion.js';

const loader = new GLTFLoader();
const models = Object.fromEntries(await Promise.all(['left', 'right'].map(async (side) => {
  const asset = await readFile(new URL(`../src/platform/assets/hands/${side}.glb`, import.meta.url));
  const { scene } = await loader.parseAsync(asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength), '');
  return [side, prepareHand(scene, side)];
})));

function handsetDepth({ x, y, z }) {
  const corner = Math.hypot(Math.max(0, Math.abs(x) - .3), Math.max(0, Math.abs(y) - .70));
  const body = corner < .067 ? Math.min(.37 - Math.abs(x), .77 - Math.abs(y), .048 - z, z + .047) : 0;
  const camera = Math.min(.139 - Math.abs(x + .177), .143 - Math.abs(y - .575), -.041 - z, z + .071);
  const lenses = [[-.232, .628], [-.122, .561], [-.232, .508]];
  const lens = lenses.reduce((deepest, [cx, cy]) =>
    Math.max(deepest, Math.min(.05 - Math.hypot(x - cx, y - cy), -.061 - z, z + .099)), 0);
  return Math.max(body, camera, lens);
}

function measure(mesh) {
  let depth = 0;
  let clearance = Infinity;
  let backClearance = Infinity;
  const inspect = (point) => {
    depth = Math.max(depth, handsetDepth(point));
    if (Math.abs(point.x) < .34 && Math.abs(point.y) < .73 && point.z >= .048) {
      clearance = Math.min(clearance, point.z - .048);
    }
    if (Math.abs(point.x) < .34 && Math.abs(point.y) < .73 && point.z <= -.048) {
      backClearance = Math.min(backClearance, -point.z - .048);
    }
  };
  const points = Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => {
    const point = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
    inspect(point);
    return point;
  });
  const index = mesh.geometry.index;
  const between = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const a = points[index.getX(i)], b = points[index.getX(i + 1)], c = points[index.getX(i + 2)];
    inspect(between.copy(a).add(b).add(c).divideScalar(3));
    inspect(between.copy(a).lerp(b, .5));
    inspect(between.copy(a).lerp(c, .5));
    inspect(between.copy(b).lerp(c, .5));
  }
  return { depth, clearance, backClearance };
}

for (const pose of Object.keys(poses)) {
  test(`${pose} hand rigs clear the case and touch the glass during gestures`, () => {
    const steps = [{ kind: 'hold' }, { kind: 'tap' },
      ...['left', 'right', 'up', 'down'].map((direction) => ({ kind: 'swipe', direction }))];
    for (const step of steps) {
      const demo = calibrationDemo(pose, step);
      const target = demonstration(0x526b99, pose, step.kind, models);
      const meshes = target.getObjectsByProperty('isSkinnedMesh', true);
      const thumbGesture = pose === 'wheel' || pose === 'gun';
      assert.equal(meshes.length, pose === 'wheel' || (!thumbGesture && step.kind !== 'hold') ? 2 : 1);
      assert.ok(meshes.every((mesh) => mesh.skeleton.bones.length === 25));
      const fingers = meshes.at(-1).skeleton.bones.filter((bone) => !bone.name.startsWith('thumb-'));
      const restingFingers = fingers.map((bone) => bone.quaternion.clone());
      const times = step.kind === 'hold' ? [0] : [250, 390, 490, 541, 573, 616, 650, 727, 802, 849, 940];
      for (const time of times) {
        const { touch } = demo.sample(time);
        for (const mirrored of pose === 'wheel' ? [false, true] : [false]) {
          target.moveHands(touch, mirrored);
          target.updateMatrixWorld(true);
          const fitted = meshes.map(measure);
          const label = `${pose} ${step.kind} ${step.direction ?? ''} at ${time} ms`;
          assert.ok(fitted.every(({ depth }) => depth < .001), label);
          if (step.kind === 'hold') {
            assert.ok(fitted.every(({ backClearance }) => backClearance < .007), label);
            if (pose !== 'flat') assert.ok(fitted.every(({ clearance }) => clearance < .007), label);
          }
          if (touch?.contact === 1) assert.ok(fitted.at(-1).clearance < .002, label);
          if (touch?.contact === 0) assert.ok(fitted.at(-1).clearance > (thumbGesture ? .045 : .1), label);
          if (thumbGesture) assert.ok(fingers.every((bone, i) => bone.quaternion.equals(restingFingers[i])), label);
        }
      }
      if (thumbGesture && step.kind === 'swipe') {
        const start = target.moveHands(demo.sample(520).touch, false).position.clone();
        const delta = target.moveHands(demo.sample(849).touch, false).position.clone().sub(start);
        const [right, up] = pose === 'wheel' ? [-delta.y, delta.x] : [delta.x, delta.y];
        const cross = ['left', 'right'].includes(step.direction) ? up : right;
        const travel = { left: -right, right, down: -up, up }[step.direction];
        assert.ok(travel > Math.max(.05, Math.abs(cross)), `${pose} swipe ${step.direction}`);
      }
      target.dispose();
    }
  });
}
