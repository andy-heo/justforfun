// 닫힌 서킷. 조종점을 부드러운 곡선으로 잇고 일정한 간격의 점들로 바꿔 둔다.
// 좌표는 (x, z) 미터. 차의 앞이 (sin h, cos h)일 때 오른쪽은 (-cos h, sin h)다.

import { TUNE, CIRCUITS } from './tuning.js';

export const ROAD_HALF = TUNE.roadHalf;
export const WALL_OFFSET = TUNE.wallOffset;
export const SPACING = 2;

function spline(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  // 곡률이 갑자기 바뀌지 않게 이웃한 네 조종점을 섞어요.
  return ((1 - t) ** 3 * p0 + (3 * t3 - 6 * t2 + 4) * p1 +
    (-3 * t3 + 3 * t2 + 3 * t + 1) * p2 + t3 * p3) / 6;
}

export function createTrack(points = CIRCUITS[0].points) {
  // 1) 곡선을 촘촘히 찍는다.
  const fine = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => points[(i + offset + count) % count]);
    for (let step = 0; step < 40; step++) {
      const t = step / 40;
      fine.push([
        spline(a[0], b[0], c[0], d[0], t), spline(a[1], b[1], c[1], d[1], t),
        spline(a[2] ?? 0, b[2] ?? 0, c[2] ?? 0, d[2] ?? 0, t)
      ]);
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
  const heights = new Float32Array(size);
  const grades = new Float32Array(size);
  const spacing = length / size;
  for (let i = 0, segment = 0; i < size; i++) {
    const at = i * length / size;
    while (lengths[segment + 1] < at) segment++;
    const t = (at - lengths[segment]) / (lengths[segment + 1] - lengths[segment]);
    const from = fine[segment];
    const to = fine[(segment + 1) % fine.length];
    x[i] = from[0] + (to[0] - from[0]) * t;
    z[i] = from[1] + (to[1] - from[1]) * t;
    heights[i] = from[2] + (to[2] - from[2]) * t;
  }
  // 3) 각 점의 진행 방향.
  const tx = new Float32Array(size);
  const tz = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const before = (i - 1 + size) % size;
    const after = (i + 1) % size;
    const dx = x[after] - x[before];
    const dz = z[after] - z[before];
    const norm = Math.hypot(dx, dz);
    tx[i] = dx / norm;
    tz[i] = dz / norm;
    grades[i] = (heights[after] - heights[before]) / (2 * spacing);
  }

  return {
    size, length, x, z, tx, tz, spacing, heights, grades,

    heightAt(progress) {
      const wrapped = (progress % size + size) % size;
      const from = Math.floor(wrapped);
      return heights[from] + (heights[(from + 1) % size] - heights[from]) * (wrapped - from);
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
      const along = (px - x[best]) * tx[best] + (pz - z[best]) * tz[best];
      return { index: best, lateral, progress: best + along / spacing };
    }
  };
}

// 바퀴 수와 랩 타임. 출발선(0번 점)을 앞으로 지날 때마다 한 바퀴다.
// 뒤로 가면 진행도가 줄어들 뿐이라, 출발선 앞뒤로 왔다 갔다 해서는 바퀴가 올라가지 않는다.
export class LapTimer {
  laps = 0;
  last = null;
  best = null;
  penalty = 0;
  #size;
  #index;
  #progress;
  #started = null;
  #lapPenalty = 0;

  constructor(size, startIndex) {
    this.#size = size;
    this.#index = startIndex;
    this.#progress = startIndex > size / 2 ? startIndex - size : startIndex;
  }

  get running() {
    return this.#started !== null;
  }

  get distance() {
    return this.laps * this.#size + this.#progress;
  }

  elapsed(now) {
    return this.#started === null ? 0 : now - this.#started + this.#lapPenalty;
  }

  penalize(seconds) {
    this.penalty += seconds;
    this.#lapPenalty += seconds;
  }

  // 방금 한 바퀴를 마쳤으면 그 기록을, 아니면 null을 돌려준다. 시간 단위는 now와 같다.
  update(index, now) {
    let delta = index - this.#index;
    if (delta > this.#size / 2) delta -= this.#size;
    if (delta < -this.#size / 2) delta += this.#size;
    this.#index = index;
    this.#progress += delta;
    if (this.#started === null) {
      if (this.#progress >= 0) this.#started = now;
      return null;
    }
    if (this.#progress < this.#size) return null;
    this.#progress -= this.#size;
    this.last = this.elapsed(now);
    this.best = this.best === null ? this.last : Math.min(this.best, this.last);
    this.#started = now;
    this.#lapPenalty = 0;
    this.laps++;
    return this.last;
  }
}
