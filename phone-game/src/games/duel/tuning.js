export const motion = {
  onset: 105, release: 64, floor: 80, ceiling: 160, taughtFraction: .55,
  noiseMultiplier: 3, minTravel: 8, minMs: 44, maxMs: 260, gapMs: 95,
  cooldownMs: 300, twistFraction: .55, verticalAlignment: .87,
  horizontalAlignment: .36, minimumProjection: .28, neutralSpeed: 35,
  calibrationMs: 7000
};

export const combat = {
  hitStopMs: 132,
  blockStopMs: 150,
  edge: 5.1, start: 1.1, roundLimit: 23, count: 2.6, replay: 2.1,
  charge: .76, slashCost: 24, powerCost: 54, regen: 24, guardRegen: 11,
  windup: .17, powerWindup: .48, recovery: .55, powerRecovery: .95,
  blockStagger: .9, hitStagger: .43, push: 1.55, powerPush: 2.3,
  counterPush: .52, guardArc: Math.PI * .23
};
