import assert from 'node:assert/strict';
import { test } from 'node:test';
import { floor } from '../src/mesh.js';
import { SoftBody } from '../src/soft-body.js';

function checkVolume(body) {
  let sum = 0;
  for (const cell of body.cells) {
    const volume = body.volume(...cell.ids);
    assert.ok(volume > 0, 'Tetrahedra must preserve their orientation');
    sum += volume;
  }
  assert.ok(Math.abs(sum / body.restVolume - 1) < .006, 'Total volume must stay within 0.6% of rest');
}

test('A deep press and drag preserve volume, then settle near the original shape', () => {
  const body = new SoftBody();
  body.grab({ x: 0, y: 1.52, z: 0 });
  body.move(.16, -.85, 0);
  let peak = 0;
  for (let step = 0; step < 660; step++) {
    if (step === 160) body.release();
    body.step();
    checkVolume(body);
    for (let i = 1; i < body.points.length; i += 3) {
      assert.ok(body.points[i] >= floor);
      peak = Math.max(peak, Math.abs(body.points[i] - body.equilibrium[i]));
    }
  }
  assert.ok(peak > .2);
  assert.ok(body.points.every((position, i) => Math.abs(position - body.equilibrium[i]) < .004));
});

test('Shaking moves upper particles while the base stays against the plate', () => {
  const body = new SoftBody();
  body.shake();
  let peak = 0;
  for (let step = 0; step < 110; step++) {
    body.step();
    checkVolume(body);
    peak = Math.max(peak, Math.abs(body.points.at(-3) - body.equilibrium.at(-3)));
  }
  assert.ok(peak > .16);
  body.reset();
  assert.deepEqual(body.points, body.equilibrium);
});
