const clamp = (n) => Math.max(0, Math.min(1, n));
const smooth = (n) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

export const ENTRANCES = [
  ['door', 'run', 'vault', 'slide', 'peek', 'run'],
  ['peek', 'vault', 'run', 'slide', 'door', 'peek'],
  ['drop', 'slide', 'run', 'peek', 'drop', 'vault'],
  ['drop', 'run', 'vault', 'slide', 'peek', 'drop']
];

export function entranceFor(floor, wave, id) {
  return ENTRANCES[floor][(id + wave * 2) % 6];
}

export function enemyRoute(archetype, x, z, id) {
  const side = x === 0 ? (id % 2 ? 1 : -1) : Math.sign(x);
  const runner = archetype === 'runner';
  const sentry = archetype === 'sentry';
  const entry = runner ? 1.50 : sentry ? 1.02 : 1.46;
  const origin = { x: runner ? -side * 5.45 : x + side * .62, z: z - (runner ? 3.8 : 2.25) };
  const next = { x: x - side * (runner ? 2.45 : sentry ? 2.32 : 1.61), z: z + (runner ? 2.07 : 1.71) };
  const cover = [
    { x, z: z + .63, height: sentry ? .98 : .78 },
    { x: next.x, z: next.z + .65, height: sentry ? .97 : .73 }
  ];
  return { origin, next, cover, entry, side, phase: id % 4 * .32 };
}

function routePosition(target, age, clock) {
  const { entry, origin, next, phase, side } = target.route;
  const enter = clamp(age / entry);
  const step = (Math.max(0, age - entry) + phase) % 7.3;
  const out = clamp((step - .76) / 1.42);
  const back = clamp((step - 4.66) / 1.50);
  const slide = smooth(out) - smooth(back);
  const stride = enter < 1 ? Math.sin(Math.PI * enter) : Math.max(Math.sin(Math.PI * out), Math.sin(Math.PI * back));
  let x = lerp(origin.x, target.x, smooth(enter)) + (next.x - target.x) * slide;
  let z = lerp(origin.z, target.z, smooth(enter)) + (next.z - target.z) * slide;
  const rushing = target.archetype === 'runner' && target.victim !== null;
  const charge = rushing ? smooth((age - target.attack + target.windup) / target.windup) : 0;
  const retreat = target.archetype === 'runner' ? 1 - smooth((clock - (target.firedAt ?? -Infinity)) / 1.28) : 0;
  if (rushing || retreat > 0) {
    z += Math.max(charge, retreat) * 2.35;
    x -= side * charge * .78;
  }
  const turn = enter < 1 ? Math.sign(target.x - origin.x) * .86 * stride : -side * .72 * stride * (out === 1 ? -1 : 1);
  return { x, z, enter, stride: Math.max(stride, rushing || retreat > 0 ? .86 : 0), turn };
}

export function characterMotion(target, floor, wave, clock, encounterAge, evacuating = false) {
  const { id, x, z, kind, victim, hitAt, downAt, firedAt, lastWeak } = target;
  const pedestrian = kind === 'civilian';
  const side = x === 0 ? (id % 2 ? 1 : -1) : Math.sign(x);
  const entrance = pedestrian ? 'rescue' : target.archetype === 'runner' ? 'slide' : entranceFor(floor, wave, id);
  const entryLength = .79 + id % 3 * .085;
  const enter = clamp(encounterAge / entryLength);
  const arrival = smooth(enter);
  const rest = 1 - arrival;
  const swing = Math.sin(clock * 2.24 + id * 2.1);
  const charging = victim !== null && !pedestrian;
  const hit = clamp(1 - (clock - hitAt) / (lastWeak ? .36 : .27));
  const recoil = clamp(1 - (clock - (firedAt ?? -Infinity)) / .27);
  const gait = encounterAge * (enter < 1 ? 3.4 : 2.0) * TAU + id * .6;
  const step = Math.sin(gait);
  let moveX = x + swing * (charging ? .1 : .16);
  let moveZ = z;
  let moveY = -.015;
  let turn = -.045 * x + swing * .095;
  let tilt = 0;
  let pitch = .04 * swing;
  let stride = 0;
  let crouch = 0;
  let lift = 0;
  let aim = charging ? 1 : 0;
  let waveHand = 0;
  let crawl = 0;
  let scale = 1;
  let visible = true;

  if (enter < 1) {
    const run = entrance === 'door' || entrance === 'run' || entrance === 'rescue';
    if (run || entrance === 'slide') {
      moveX += side * rest * (entrance === 'door' ? .48 : 1.14);
      moveZ -= rest * (entrance === 'door' ? 3.16 : 2.24);
      turn += side * rest * .40;
      stride = run ? .92 * Math.sin(enter * Math.PI) : .3 * (1 - enter);
      pitch = run ? .27 * Math.sin(enter * Math.PI) : -.18 * rest;
      crouch = entrance === 'slide' ? .78 * Math.sin(enter * Math.PI) : 0;
      tilt = entrance === 'slide' ? .32 * rest * side : 0;
    } else if (entrance === 'drop') {
      moveY += (1 - enter * enter) * Math.max(0, 2.22 - id * .038);
      crouch = .52 * Math.sin(enter * Math.PI);
      lift = .64 * rest;
      tilt = rest * side * .18;
    } else if (entrance === 'vault') {
      moveZ += -2.65 * rest;
      moveY += 1.04 * Math.sin(enter * Math.PI);
      pitch = .48 * Math.sin(enter * Math.PI);
      crouch = .61 * Math.sin(enter * Math.PI);
      lift = .88 * Math.sin(enter * Math.PI);
    } else {
      moveX += side * rest * .46;
      crouch = .96 * rest;
      tilt = .24 * side * rest;
    }
    if (pedestrian) waveHand = .74 * Math.sin(enter * Math.PI);
  } else if (pedestrian) {
    const cycle = (encounterAge + id * .49) % 4.25;
    crawl = Math.sin(Math.PI * clamp((cycle - 1.4) / 1.35));
    crouch = .57 + .16 * swing * swing + .25 * crawl;
    pitch = .31 + .15 * swing + .55 * crawl;
    waveHand = Math.max(0, Math.sin(clock * 2.1 + id)) ** 4 * .91 * (1 - crawl);
    turn += .29 * swing;
    moveX += .17 * Math.sin(clock * 1.5) + side * .25 * crawl;
    moveZ -= .35 * crawl;
    stride = .74 * crawl;
  } else if (charging) {
    moveX += .07 * side;
    turn *= .51;
    pitch -= .095;
  } else {
    const cycle = (encounterAge + id * 1.4) % 7.1;
    const maneuvre = Math.sin(Math.PI * clamp((cycle - 3.0) / 1.16));
    const flank = floor >= 2 ? 1 : .7;
    moveX += maneuvre * .48 * side * flank;
    moveZ += maneuvre * (floor >= 2 ? .55 : -.28);
    crouch = maneuvre * (entrance === 'peek' ? .82 : .58);
    pitch += maneuvre * .38;
    tilt = maneuvre * .39 * side;
    stride = maneuvre * .43;
    turn += maneuvre * .28 * side;
  }

  if (target.route) {
    const path = routePosition(target, encounterAge, clock);
    const sentry = target.archetype === 'sentry';
    const shield = target.archetype === 'shield';
    moveX = path.x + swing * .043;
    moveZ = path.z;
    moveY = sentry && path.enter < 1 ? (1 - smooth(path.enter)) * (id % 2 ? 2.30 : -1.15) : 0;
    turn = path.turn * (charging ? .40 : 1) + swing * .048;
    stride = path.stride * (shield ? .48 : 1);
    crouch = charging ? .10 : sentry ? .51 * (1 - path.stride) : .14 + .21 * path.stride;
    pitch = path.stride * (shield ? .09 : .28);
    tilt = path.stride * (shield ? .04 : .12) * side;
  } else if (pedestrian && target.crossing && downAt === null && !evacuating) {
    const dash = smooth((encounterAge - 1.22) / 2.02);
    moveX = x * (1 - 2 * dash);
    turn = side * 1.12;
    if (dash > 0 && dash < 1) {
      stride = .89;
      crouch = .1;
      waveHand = 0;
      crawl = 0;
    }
  } else if (target.archetype === 'runner' && downAt === null && enter >= 1) {
    const charge = clamp((encounterAge - target.attack + target.windup) / target.windup);
    const advance = charging ? smooth(charge) * 3.15 : 0;
    moveX += side * Math.sin(encounterAge * 1.34) * .71;
    moveZ += advance;
    stride = charging ? .95 : .46;
    pitch += charging ? .36 : .14;
  } else if (target.archetype === 'sentry' && downAt === null && enter >= 1) {
    const hop = .5 + .5 * Math.sin((encounterAge + id) * 1.12);
    moveX += (hop - .5) * 1.62;
    crouch += charging ? .12 : .33 * hop;
    stride += charging ? 0 : .47 * Math.abs(hop - .5);
  } else if (target.archetype === 'shield' && downAt === null) {
    moveX = x + Math.sin(encounterAge * .97 + id) * .49;
    moveZ = z - (1 - arrival) * 2;
    moveY = 0;
    tilt = (1 - arrival) * side * .06;
    pitch *= .23;
    crouch *= .14;
  }

  if (hit > 0 && !pedestrian) {
    tilt += hit * (lastWeak ? -.36 : .18) * side;
    pitch -= hit * (lastWeak ? .20 : .32);
    aim *= 1 - hit;
  }
  pitch -= recoil * .23;
  if (pedestrian && (evacuating || downAt !== null)) {
    const time = downAt === null ? clamp(encounterAge / 1.01) : clamp((clock - downAt) / .88);
    const leave = smooth(time);
    moveX = x + side * leave * 2.35;
    moveZ = z - leave * 2.2;
    turn = side * -1.70;
    stride = .84;
    crouch = .27 * (1 - leave);
    pitch = .28;
    waveHand = 0;
    crawl = 0;
    visible = leave < 1;
    scale = 1 - .34 * smooth((leave - .71) / .29);
  } else if (downAt !== null) {
    const time = clamp((clock - downAt) / .88);
    const fall = smooth(time);
    aim = 0;
    lift = .42 * (1 - fall);
    stride = 0;
    crouch = fall;
    moveY -= fall * .31;
    if (id % 3 === 0) pitch = -1.48 * fall;
    else if (id % 3 === 1) tilt = 1.39 * fall * side;
    else pitch = 1.03 * fall;
    scale = 1 - .94 * smooth((time - .64) / .36);
    visible = time < 1;
  }

  return {
    moveX, moveY, moveZ, turn, tilt, pitch, stride, crouch, lift, aim, waveHand, crawl, scale, visible,
    step, hit, recoil, headTurn: !charging ? swing * .24 : 0
  };
}

export function droneFlight(age) {
  const angle = age * 1.23 - .62;
  return {
    x: Math.sin(angle) * 2.03,
    y: Math.sin(angle * 1.72) * .29,
    z: (Math.cos(angle) - 1) * 1.32,
    yaw: Math.sin(angle - .7) * .31,
    roll: Math.sin(angle + .85) * .093
  };
}
