import { INVULNERABILITY, JUMP_LENGTH, obstacleProgress, runnerPose, tempo } from './run.js';

const WIDTH = 1440;
const HEIGHT = 900;
const TAU = Math.PI * 2;
const AMBER = '#ffcb79';
const MINT = '#8dfae5';

function path(g, points) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
}

function poly(g, color, ...points) {
  path(g, points);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function line(g, color, width, ...points) {
  path(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

function oval(g, color, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fillStyle = color;
  g.fill();
}

function gradient(g, x, y, toX, toY, stops) {
  const fill = g.createLinearGradient(x, y, toX, toY);
  stops.forEach(([at, color]) => fill.addColorStop(at, color));
  return fill;
}

function spruce(g, x, y, size, near = false) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  poly(g, '#234253', [-4, 6], [4, 6], [3, -40], [-3, -40]);
  const dark = near ? '#173948' : '#203b55';
  const light = near ? '#567f91' : '#426580';
  for (const [height, width] of [[-36, 31], [-58, 25], [-82, 19]]) {
    poly(g, dark, [2, height - 43], [width, height + 15], [-width, height + 13]);
    poly(g, light, [2, height - 43], [0, height + 1], [-width, height + 13]);
    poly(g, near ? '#96b8c2' : '#65869d', [2, height - 43], [width * .68, height], [0, height - 5], [-width * .65, height + 2]);
  }
  g.restore();
}

function makeLandscape(g) {
  g.fillStyle = gradient(g, 0, 0, 0, HEIGHT, [
    [0, '#071227'], [.26, '#142b49'], [.53, '#426b83'], [.64, '#708fa5'], [1, '#234454']
  ]);
  g.fillRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < 110; i++) {
    const x = (i * 193.67) % WIDTH;
    const y = 12 + (i * 39.31) % 308;
    oval(g, i % 5 === 0 ? '#c1f3f0' : '#92b0cb9e', x, y, i % 7 === 0 ? 1.8 : .85, i % 7 === 0 ? 1.8 : .85);
  }
  const moon = g.createRadialGradient(1097, 166, 16, 1097, 166, 119);
  moon.addColorStop(0, '#ffeac271');
  moon.addColorStop(1, '#ffeac200');
  oval(g, moon, 1097, 166, 119, 119);
  oval(g, '#f4e6c7', 1097, 166, 44, 44);
  oval(g, '#e7d6bd', 1081, 160, 7, 6);
  oval(g, '#e7d6bd', 1111, 176, 11, 8);
  oval(g, '#e7d6bd', 1089, 191, 5, 4);

  // 산 너머의 오로라는 밝은 가장자리에서 하늘로 흐려져요.
  for (let i = 0; i < 3; i++) {
    const y = i * 25;
    for (let b = 0; b < 40; b++) {
      const high = b * 1.85;
      g.beginPath();
      g.moveTo(-50, 175 + y + high);
      g.bezierCurveTo(162, 198 + y + high, 234, 63 + y + high, 475, 113 + y + high);
      g.bezierCurveTo(712, 168 + y + high, 794, 247 + y + high, 979, 122 + y + high);
      g.bezierCurveTo(1145, 15 + y + high, 1270, 49 + y + high, 1490, 104 + y + high);
      g.strokeStyle = gradient(g, 0, 0, WIDTH, 0, [
        [0, '#75fcbd00'], [.22, i === 1 ? '#addcf1' : '#75fcbd'], [.53, '#58cdb1'], [.86, i === 1 ? '#91a3fc' : '#8bffcb'], [1, '#75fcbd00']
      ]);
      g.globalAlpha = Math.pow(1 - b / 40, 2) * (i === 1 ? .09 : .135);
      g.lineWidth = 3.2;
      g.stroke();
    }
  }
  g.globalAlpha = 1;

  poly(g, '#263853', [0, 387], [0, 304], [142, 228], [234, 316], [389, 213], [522, 305], [660, 243],
    [842, 323], [956, 267], [1045, 294], [1234, 214], [1320, 277], [1440, 236], [1440, 450]);
  poly(g, '#39506d', [142, 228], [234, 316], [164, 288], [149, 303], [128, 276], [80, 275]);
  poly(g, '#7294a8', [389, 213], [456, 259], [411, 249], [395, 266], [375, 253], [333, 251]);
  poly(g, '#4f7089', [660, 243], [725, 273], [694, 277], [650, 260], [624, 267], [611, 266]);
  poly(g, '#7895aa', [1234, 214], [1288, 256], [1255, 248], [1237, 263], [1221, 249], [1160, 254]);
  poly(g, '#375a71', [-10, 372], [141, 331], [333, 361], [527, 319], [781, 354], [989, 317], [1266, 358], [1440, 319], [1440, 479], [0, 478]);
  poly(g, '#52768a', [-10, 401], [243, 366], [455, 410], [679, 357], [786, 379], [1078, 350], [1254, 421], [1440, 375], [1440, 479], [0, 478]);
  for (let i = 0; i < 49; i++) spruce(g, i * 31, 391 + Math.sin(i * .55) * 23, .22 + ((i * 31) % 13) * .026);
}

function drawDeer(g, x, y, scale, clock, racer, held) {
  const { runner, player } = racer;
  const pose = runnerPose(runner, clock, held);
  const airtime = clock - runner.jumpAt;
  const flight = pose === 'jump' ? Math.sin(Math.PI * airtime / JUMP_LENGTH) : 0;
  const duck = pose === 'duck' ? 1 : 0;
  const stride = clock * (tempo(clock) / 30) * TAU;
  const bob = Math.sin(stride * 2) * (pose === 'run' ? 3.6 : 0);
  oval(g, '#122b4775', x - 3, y + 3, scale * (65 - flight * 13), scale * 10);
  g.save();
  g.translate(x, y - (flight * 106 + bob) * scale);
  g.scale(scale, scale);
  if (runner.ended !== null) {
    g.globalAlpha = .44;
    g.scale(.91, .91);
  } else if (clock - runner.hitAt < INVULNERABILITY && Math.floor(clock * 19) % 2 === 0) g.globalAlpha = .55;
  if (pose === 'hit') g.rotate(-.18);
  if (duck) {
    g.translate(-1, -3);
    g.scale(1.09, .63);
  }

  // 발목과 무릎을 따로 움직여 눈을 박차는 모양을 만들어요.
  const leg = (hip, phase, near) => {
    const step = runner.ended !== null ? 0 : Math.sin(stride + phase);
    const knee = [hip + step * 17 + flight * 18, -31 - flight * 11];
    const toe = [hip + step * 26 - flight * 13 + 2, -4 - Math.max(0, step) * 17 - flight * 27];
    line(g, near ? '#985741' : '#673d3f', 9, [hip, -64], knee);
    line(g, near ? '#bc7652' : '#845146', 6, knee, toe);
    line(g, near ? '#32293a' : '#392d3b', 6, toe, [toe[0] + 5, toe[1] + 1]);
  };
  leg(-38, .9, false);
  leg(32, 3.45, false);
  poly(g, '#d98d62', [-59, -70], [-74, -84], [-84, -81], [-69, -61], [-52, -58]);
  poly(g, '#f1bd88', [-84, -81], [-77, -83], [-67, -71], [-72, -68]);
  poly(g, '#a8614a', [-61, -65], [-47, -83], [18, -85], [48, -69], [35, -48], [-26, -43], [-54, -51]);
  poly(g, '#d48c5f', [-61, -65], [-47, -83], [18, -85], [43, -69], [-19, -60], [-46, -55]);
  poly(g, '#e1a371', [-47, -83], [-11, -84], [18, -85], [12, -74], [-35, -69]);
  poly(g, '#f2bf94', [-24, -50], [31, -63], [38, -53], [11, -45]);
  leg(-44, 3, true);
  leg(31, .3, true);

  g.save();
  g.translate(duck ? 7 : 0, duck ? 25 : 0);
  if (duck) g.rotate(.11);
  poly(g, '#bb744f', [20, -72], [39, -115], [56, -108], [54, -78], [38, -55]);
  poly(g, '#e9b184', [40, -111], [55, -108], [57, -81], [38, -55], [37, -74]);
  const scarf = player.color;
  poly(g, scarf, [29, -91], [54, -81], [53, -69], [24, -81]);
  const flutter = Math.sin(stride) * 6;
  poly(g, scarf, [29, -89], [16, -93], [-12, -91 + flutter], [-24, -99 + flutter], [-28, -89 + flutter], [-16, -80 + flutter], [24, -80]);
  line(g, '#fff8', 2, [-24, -94 + flutter], [-14, -85 + flutter], [10, -86], [27, -85]);
  poly(g, '#9d5f4d', [40, -110], [21, -123], [13, -136], [34, -132], [49, -118]);
  poly(g, '#da996f', [15, -134], [34, -130], [43, -118], [27, -124]);
  line(g, '#9b816d', 4, [44, -121], [36, -138], [38, -153]);
  line(g, '#c8b38e', 3, [37, -140], [25, -147], [25, -156]);
  line(g, '#dbc09b', 4, [55, -124], [54, -145], [63, -161]);
  line(g, '#dbc09b', 3, [54, -145], [45, -152], [44, -163]);
  line(g, '#dbc09b', 3, [61, -156], [70, -156], [75, -166]);
  poly(g, '#d99364', [36, -116], [51, -130], [68, -122], [73, -113], [87, -108], [81, -96], [60, -93], [37, -103]);
  poly(g, '#efb986', [46, -117], [52, -128], [67, -121], [73, -113], [54, -108]);
  poly(g, '#f8cfab', [57, -104], [76, -110], [87, -108], [81, -96], [60, -93]);
  oval(g, '#222235', 62, -115, 3.5, 4.6);
  oval(g, '#fff5df', 63, -116, 1, 1.3);
  oval(g, '#ff4e64', 86, -105, 8, 6.6);
  oval(g, '#ff9a96', 88, -107, 3, 2.15);
  g.restore();
  g.restore();
  if (pose === 'hit' && runner.ended === null) {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      oval(g, i % 2 ? '#ffc581' : '#fff4d9', x + Math.cos(a) * (54 + (clock - runner.hitAt) * 90) * scale,
        y - 63 * scale + Math.sin(a) * 42 * scale, 3.2, 3.2);
    }
  }
}

function obstacle(g, x, y, scale, kind, label) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  if (kind === 'jump') {
    oval(g, '#21334977', 0, 4, 56, 9);
    poly(g, '#53647b', [-53, 0], [-41, -23], [-27, -22], [-15, -59], [13, -62], [38, -40], [51, -3], [15, 6]);
    poly(g, '#879db4', [-53, 0], [-40, -22], [-27, -23], [-15, -59], [13, -62], [6, -13], [-23, 3]);
    poly(g, '#becad8', [-27, -24], [-15, -59], [13, -62], [38, -40], [18, -42], [7, -37], [-5, -44]);
    poly(g, '#eef9fd', [-27, -24], [-15, -59], [13, -62], [24, -53], [2, -51], [-10, -42], [-17, -27]);
    poly(g, '#313e56', [11, -32], [31, -36], [17, -15], [28, -2], [3, -9]);
    poly(g, '#acc4d3', [-43, -9], [-56, -4], [-65, 2], [-42, 4]);
  } else {
    oval(g, '#21334977', 0, 5, 60, 8);
    line(g, '#3c333f', 26, [37, 4], [43, -48], [34, -89], [11, -112], [-33, -113], [-52, -105]);
    line(g, '#825d5c', 15, [40, 0], [45, -45], [38, -91], [12, -113], [-33, -111], [-53, -105]);
    line(g, '#a68072', 5, [39, -54], [33, -84], [16, -102], [-12, -106]);
    line(g, '#593d46', 11, [28, -108], [30, -128], [54, -146]);
    line(g, '#6f505b', 7, [30, -126], [23, -139], [26, -150]);
    line(g, '#e8f5fb', 10, [-53, -113], [-32, -120], [0, -122], [26, -114], [41, -98]);
    poly(g, '#a5d4ea', [-38, -110], [-32, -111], [-36, -91]);
    poly(g, '#a5d4ea', [-14, -116], [-6, -116], [-11, -91]);
    poly(g, '#a5d4ea', [17, -112], [22, -109], [17, -94]);
    poly(g, '#c5deeb', [20, -1], [32, -13], [48, -8], [58, 2], [42, 8]);
  }
  if (label) {
    const mark = kind === 'jump' ? -85 : -148;
    const ink = kind === 'jump' ? AMBER : MINT;
    oval(g, '#162437', -14, mark, 17, 17);
    g.beginPath();
    g.arc(-14, mark, 16.5, 0, TAU);
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.stroke();
    const dir = kind === 'jump' ? -1 : 1;
    line(g, ink, 2.6, [-14, mark - dir * 7], [-14, mark + dir * 7]);
    line(g, ink, 2.6, [-21, mark], [-14, mark + dir * 7], [-7, mark]);
  }
  g.restore();
}

export function makeWinterTrack(canvas, lanes) {
  const g = canvas.getContext('2d', { alpha: false });
  const background = document.createElement('canvas');
  background.width = WIDTH;
  background.height = HEIGHT;
  const landscape = background.getContext('2d');
  makeLandscape(landscape);
  const spacing = Math.min(128, 416 / lanes);
  const center = 575;
  const laneAt = (index) => center + (index - (lanes - 1) / 2) * spacing;
  const lower = laneAt(lanes - 1) + 34;
  const upper = laneAt(0) - 26;
  const size = Math.min(.92, .50 + (4 - lanes) * .14);
  const lineX = (i) => 449 - i * 22;
  const terrain = gradient(landscape, 0, upper, 0, HEIGHT, [
    [0, '#b4cdd7'], [.29, '#7198ac'], [.72, '#4a738d'], [1, '#19384f']
  ]);
  poly(landscape, terrain, [0, upper - 8], [173, upper + 4], [528, upper - 16], [845, upper + 2],
    [1210, upper - 22], [1440, upper - 19], [1440, HEIGHT], [0, HEIGHT]);
  poly(landscape, '#f3fbff56', [0, upper + 14], [289, upper + 2], [530, upper - 15], [791, upper + 3],
    [532, upper - 1], [310, upper + 17], [110, upper + 27], [0, upper + 26]);

  for (let lane = 0; lane < lanes; lane++) {
    const y = laneAt(lane);
    const shade = gradient(landscape, 0, y - 22, 0, y + 28, [[0, '#628ea8'], [.57, '#b5d3df'], [1, '#dfecf0']]);
    poly(landscape, shade, [0, y - 27], [1440, y - 27], [1440, y + 24], [0, y + 24]);
    line(landscape, '#d7ebee', 1.7, [0, y + 24], [1440, y + 24]);
    line(landscape, '#355b79', 1.2, [0, y - 27], [1440, y - 27]);
  }

  poly(landscape, '#acc9d568', [0, lower + 25], [306, lower + 14], [543, lower + 39], [846, lower + 9],
    [1134, lower + 7], [1440, lower + 23], [1440, lower + 45], [1139, lower + 34], [830, lower + 27], [542, lower + 63], [298, lower + 35], [0, lower + 49]);
  poly(landscape, '#c1d4df43', [0, 825], [256, 797], [521, 819], [785, 784], [1140, 806], [1440, 795],
    [1440, 849], [1200, 855], [817, 837], [520, 857], [246, 839], [0, 864]);
  for (const [x, y, s] of [[16, 821, 1.18], [75, 844, .53], [1330, 816, .66], [1390, 836, 1.14], [1450, 844, 1.45]]) {
    if (lanes <= 3 || x >= 1390 || x <= 16) spruce(landscape, x, y, s, true);
  }

  const observer = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  });
  observer.observe(canvas);

  function draw({ now, clock, course, racers, held, snow }) {
    g.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    g.drawImage(background, 0, 0);
    const wind = clock * (194 + clock * 1.05);
    const visible = course.filter(({ at }) => at >= clock - .54 && obstacleProgress(at, clock) <= 1.16);
    const next = visible.find(({ at }) => at >= clock);
    racers.forEach((racer, lane) => {
      const y = laneAt(lane);
      const x = lineX(lane);
      const inactive = racer.runner.ended !== null;
      const ink = next?.kind === 'duck' ? MINT : AMBER;
      const isNear = next && next.at - clock < .57;
      for (let i = 0; i < 39; i++) {
        const sparkle = 1 + (i % 4) * .4;
        const trackPosition = ((2000 + i * 89.3 - wind * (.24 + (i % 4) * .042)) % 1480 + 1480) % 1480;
        const stripeY = y - 17 + (i * 13) % 36;
        oval(g, i % 3 === 0 ? '#eefbff8c' : '#355d7a31', trackPosition, stripeY, sparkle * 3.4, sparkle * .72);
      }
      g.setLineDash([4, 5]);
      line(g, isNear && !inactive ? ink : '#effcffcd', isNear ? 3 : 2, [x + 11, y - 25], [x - 11, y + 23]);
      g.setLineDash([]);
      oval(g, inactive ? '#d4e1e8' : racer.player.color, x - 11, y + 23, 4.8, 3.3);
      if (isNear && !inactive) oval(g, ink, x + 11, y - 25, 3.5, 2.5);
      const drawItem = (item) => {
        const progress = obstacleProgress(item.at, clock);
        const atX = x + progress * (WIDTH + 70 - x);
        obstacle(g, atX, y, size, item.kind, !inactive && item.at >= clock - .1);
      };
      if (inactive) g.globalAlpha = .38;
      visible.filter(({ at }) => at >= clock).forEach(drawItem);
      g.globalAlpha = 1;
      if (now >= 0 && !inactive && runnerPose(racer.runner, clock, held(racer.player)) === 'run') {
        for (let i = 0; i < 7; i++) {
          const t = (clock * (1.8 + i * .13) + i * .77) % 1;
          oval(g, `rgba(238,251,255,${.74 * (1 - t)})`, x - (41 + 89 * t) * size, y - 6 - 14 * Math.sin(t * Math.PI), 4 * (1 - t) + 1, 2.5);
        }
      }
      drawDeer(g, x, y, size, clock, racer, held(racer.player));
      if (inactive) g.globalAlpha = .38;
      visible.filter(({ at }) => at < clock).forEach(drawItem);
      g.globalAlpha = 1;
    });
    for (let i = 0; i < 94; i++) {
      const phase = Math.abs(now + 10);
      const depth = 1 + i % 6;
      const px = ((i * 101.9 - phase * 12 * depth) % WIDTH + WIDTH) % WIDTH;
      const py = (i * 33.7 + phase * (9 + depth * 3)) % HEIGHT;
      oval(g, i % 4 === 0 ? '#ecf9ffa6' : '#e8faff61', px, py, depth * .38, depth * .32);
    }
    for (const puff of snow) {
      const age = (clock - puff.at) / 1.15;
      const x = lineX(puff.slot) + 415 * age;
      const y = laneAt(puff.slot) - 17 - Math.sin(Math.PI * age) * 126;
      g.globalAlpha = Math.min(1, (1 - age) * 3);
      for (let i = 1; i < 9; i++) {
        oval(g, i % 2 ? '#ecfcff' : puff.color, x - i * (2 + 22 * age), y + Math.sin(i * 1.9) * 16 * age + i * age * 2, 4 - i * .3, 4 - i * .3);
      }
      oval(g, '#f3ffff', x, y, 7, 7);
      g.globalAlpha = 1;
    }
  }

  return { laneAt, draw, dispose: () => observer.disconnect() };
}
