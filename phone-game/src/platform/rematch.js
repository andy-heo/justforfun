const needsOrientation = new Set(['hold', 'turn', 'flick', 'aim-center']);
const vector = (point) => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);

export function rememberCalibration(game, epoch, steps) {
  if (!Number.isSafeInteger(epoch) || game.calibration.length !== steps.length) return null;
  const valid = game.calibration.every(({ kind }, index) => {
    const step = steps[index];
    return step?.kind === kind && (step.skipped === true ||
      ((!needsOrientation.has(kind) || vector(step.orientation)) && (kind !== 'aim-center' || vector(step.zero))));
  });
  if (!valid) return null;
  return { game: game.id, pose: game.pose, epoch, first: game.calibration[0], steps: structuredClone(steps) };
}

export function reuseCalibration(saved, game, epoch) {
  if (!game.calibration.length) return [];
  if (saved?.pose !== game.pose || saved.epoch !== epoch) return null;
  if (saved.game === game.id) return structuredClone(saved.steps);
  const first = game.calibration[0];
  const previous = saved.steps[0];
  if (previous?.kind === first.kind && saved.first?.direction === first.direction && !previous.skipped &&
      (first.kind !== 'shake' || (saved.first.count ?? 1) >= (first.count ?? 1))) {
    return structuredClone([previous]);
  }
  return null;
}

export function rematchRequestText(by) {
  if (!by.id) return '컴퓨터에서 ‘한 번 더’를 눌렀어요.';
  const slot = `P${by.slot}`;
  const name = by.name === slot ? slot : `${slot} ${by.name}`;
  return `${name} 님이 ‘한 번 더’를 눌렀어요.`;
}
