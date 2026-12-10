import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planLiveSeat } from '../src/platform/room-slots.js';

const slots = [1, 2, 3, 4];
const firstFree = (_tab, preferred, used) => [preferred, ...slots].find((slot) => !used.has(slot));

test('replacements use live display seats even if wire numbers differ from previous round slots', () => {
  const connected = [{ tab: 'stayed', slot: 4 }];
  const finished = [...connected, { tab: 'leftA', slot: 1 }, { tab: 'leftB', slot: 2 }, { tab: 'leftC', slot: 3 }];
  for (const [i, preferred] of [2, 3, 4].entries()) {
    const player = { tab: `new${i}`, slot: preferred };
    const { slot } = planLiveSeat(player, connected, finished, firstFree);
    connected.push({ ...player, slot });
  }
  assert.deepEqual(connected.map(({ slot }) => slot), [4, 2, 3, 1]);
  assert.equal(planLiveSeat({ tab: 'fifth', slot: 4 }, connected, [], firstFree), null);
});

test('a returning active player reclaims its seat while a spectator moves to a vacant seat', () => {
  const active = { tab: 'reconnecting', slot: 2 };
  const spectator = { tab: 'spectator', slot: 2 };
  const partner = { tab: 'partner', slot: 1 };
  assert.deepEqual(planLiveSeat(active, [partner, spectator], [active, partner], firstFree),
    { slot: 2, holder: spectator, moveTo: 3 });
  assert.deepEqual(planLiveSeat(active, [partner], [active, partner], firstFree), { slot: 2 });
  assert.deepEqual(planLiveSeat({ tab: 'new', slot: 2 }, [partner], [active, partner], firstFree), { slot: 2 });
});
