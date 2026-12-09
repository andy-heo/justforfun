// 닫힌 서킷. 조종점을 부드러운 곡선으로 잇고 일정한 간격의 점들로 바꿔 둔다.
// 좌표는 (x, z) 미터. 차의 앞이 (sin h, cos h)일 때 오른쪽은 (-cos h, sin h)다.

export const ROAD_HALF = 7;
export const WALL_OFFSET = 13;
export const SPACING = 2;

function spline(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
}

export function createTrack(points, course = {}) {
  // 1) 곡선을 촘촘히 찍는다.
  const fine = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => points[(i + offset + count) % count]);
    for (let step = 0; step < 40; step++) {
      const t = step / 40;
      fine.push([spline(a[0], b[0], c[0], d[0], t), spline(a[1], b[1], c[1], d[1], t)]);
    }
  }
  // 2) 길이를 따라 같은 간격으로 다시 찍는다.
  const lengths = [0];
  for (let i = 0; i < fine.length; i++) {
    const next = fine[(i + 1) % fine.length];
    lengths.push(lengths[i] + Math.hypot(next[0] - fine[i][0], next[1] - fine[i][1]));
  }
  const length = lengths[fine.length];
  const size = Math.round(length / SPACING);
  const x = new Float32Array(size);
  const z = new Float32Array(size);
  for (let i = 0, segment = 0; i < size; i++) {
    const at = i * length / size;
    while (lengths[segment + 1] < at) segment++;
    const t = (at - lengths[segment]) / (lengths[segment + 1] - lengths[segment]);
    const from = fine[segment];
    const to = fine[(segment + 1) % fine.length];
    x[i] = from[0] + (to[0] - from[0]) * t;
    z[i] = from[1] + (to[1] - from[1]) * t;
  }
  // 3) 각 점의 진행 방향.
  const tx = new Float32Array(size);
  const tz = new Float32Array(size);
  const y = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const before = (i - 1 + size) % size;
    const after = (i + 1) % size;
    const dx = x[after] - x[before];
    const dz = z[after] - z[before];
    const norm = Math.hypot(dx, dz);
    tx[i] = dx / norm;
    tz[i] = dz / norm;
    y[i] = course.height ?? 0;
    for (const [center,width,rise] of course.rises ?? []) {
      const distance = Math.abs(i / size - center);
      const taper = Math.max(0, 1 - Math.min(distance,1-distance) * 2 / width);
      y[i] += rise * Math.sin(taper * Math.PI / 2) ** 2;
    }
  }

  const width = course.width ?? ROAD_HALF;
  const wall = width + (course.shoulder ?? WALL_OFFSET - ROAD_HALF);
  function shortcutWidth(index, side) {
    const shortcut = course.shortcut;
    if (!shortcut || side !== shortcut.side) return 0;
    const t = (index / size - shortcut.start) / (shortcut.end - shortcut.start);
    return t > 0 && t < 1 ? shortcut.extra * Math.min(1,t * 6,(1-t) * 6) : 0;
  }

  return {
    size, length, x, y, z, tx, tz, width, wall, shortcutWidth, course,

    elevation(index, px, pz) {
      const along = (px-x[index])*tx[index] + (pz-z[index])*tz[index];
      const next = (index + Math.sign(along) + size) % size;
      return y[index] + (y[next]-y[index]) * Math.min(1,Math.abs(along) * size / length);
    },

    heading(index) {
      return Math.atan2(tx[index], tz[index]);
    },

    // 중앙선에서 오른쪽으로 lateral만큼 떨어진 점.
    point(index, lateral = 0) {
      return [x[index] - tz[index] * lateral, z[index] + tx[index] * lateral];
    },

    // (px, pz)에서 가장 가까운 점과, 중앙선에서 오른쪽으로 벗어난 거리.
    // hint를 주면 그 근처만 찾는다(차는 한 번에 멀리 못 가므로).
    locate(px, pz, hint = -1) {
      let best = 0;
      let bestDistance = Infinity;
      const from = hint < 0 ? 0 : hint - 24;
      const to = hint < 0 ? size : hint + 25;
      for (let raw = from; raw < to; raw++) {
        const i = (raw + size) % size;
        const distance = (px - x[i]) ** 2 + (pz - z[i]) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = i;
        }
      }
      const lateral = (px - x[best]) * -tz[best] + (pz - z[best]) * tx[best];
      return { index: best, lateral };
    }
  };
}
