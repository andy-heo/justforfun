import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { deviceQuaternion } from '../src/shared/orientation.js';

// 폰 좌표: y가 폰의 위쪽, z가 화면이 보는 쪽. 장면 좌표: y가 위, -z가 모니터 안쪽, +x가 오른쪽.
function axes(alpha, beta, gamma, yaw) {
  const turn = deviceQuaternion(new Quaternion(), alpha, beta, gamma, yaw);
  return {
    top: new Vector3(0, 1, 0).applyQuaternion(turn),
    face: new Vector3(0, 0, 1).applyQuaternion(turn)
  };
}

function near(vector, x, y, z) {
  assert.ok(vector.distanceTo(new Vector3(x, y, z)) < 1e-6, `expected (${x}, ${y}, ${z}), got ${vector.toArray()}`);
}

test('A phone lying flat points into the monitor with its screen up', () => {
  const { top, face } = axes(0, 0, 0);
  near(top, 0, 0, -1);
  near(face, 0, 1, 0);
});

test('Standing the phone up shows its screen to the player', () => {
  const { top, face } = axes(0, 90, 0);
  near(top, 0, 1, 0);
  near(face, 0, 0, 1);
});

test('Rolling the phone to the right turns its screen to the right', () => {
  near(axes(0, 0, 90).face, 1, 0, 0);
});

test('Turning the phone left points its top to the left, and recentring cancels the turn', () => {
  near(axes(90, 0, 0).top, -1, 0, 0);
  near(axes(90, 0, 0, 90).top, 0, 0, -1);
  near(axes(350, 90, 0, 350).face, 0, 0, 1);
});
