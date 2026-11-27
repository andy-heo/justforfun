import { floor, height, makeLattice } from './mesh.js';

export const stepTime = 1 / 180;
const stretchAlpha = 0.00024 / stepTime ** 2;
const bulkAlpha = 5e-9 / stepTime ** 2;
const shapeAlpha = 6e-8 / stepTime ** 2;
const baseAlpha = 0.000035 / stepTime ** 2;
const drag = Math.exp(-3.45 * stepTime);

export class SoftBody {
  constructor() {
    const { rest, cells } = makeLattice();
    this.rest = rest;
    this.points = rest.slice();
    this.previous = rest.slice();
    this.velocity = new Float64Array(rest.length);
    this.mass = new Float64Array(rest.length / 3);
    this.bulkGradient = new Float64Array(rest.length);
    this.base = [];
    this.edges = [];
    this.cells = [];
    this.restVolume = 0;
    this.contact = null;
    this.quietSteps = 0;
    this.sleeping = false;
    this.shakeDirection = 1;

    const seen = new Set();
    for (let i = 0; i < cells.length; i += 4) {
      const tet = cells.slice(i, i + 4).map(index => index * 3);
      let volume = this.volume(...tet);
      if (volume < 0) {
        [tet[2], tet[3]] = [tet[3], tet[2]];
        volume = -volume;
      }
      this.cells.push({ ids: tet, rest: volume, lambda: 0 });
      this.restVolume += volume;
      for (const id of tet) this.mass[id / 3] += volume / 4;

      for (let j = 0; j < 4; j++) {
        for (let k = j + 1; k < 4; k++) {
          const a = Math.min(tet[j], tet[k]);
          const b = Math.max(tet[j], tet[k]);
          const key = a * rest.length + b;
          if (seen.has(key)) continue;
          seen.add(key);
          const length = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
          this.edges.push({ a, b, length, lambda: 0 });
        }
      }
    }
    const average = this.restVolume / this.mass.length;
    this.inverseMass = this.mass.map(mass => average / mass);
    for (let i = 0; i < rest.length; i += 3) {
      if (rest[i + 1] === floor) this.base.push({ index: i, x: 0, z: 0 });
    }
    for (let i = 0; i < 270; i++) this.step();
    this.equilibrium = this.points.slice();
    this.reset();
  }

  wake() {
    this.sleeping = false;
    this.quietSteps = 0;
  }

  reset() {
    this.points.set(this.equilibrium);
    this.previous.set(this.points);
    this.velocity.fill(0);
    this.contact = null;
    this.sleeping = true;
  }

  grab(restPoint) {
    const handles = [];
    const radius = 0.66;
    const nearPlate = Math.max(0, Math.min(1, (restPoint.y - floor) / .60));
    for (let i = 0; i < this.rest.length; i += 3) {
      const dx = this.rest[i] - restPoint.x;
      const dy = this.rest[i + 1] - restPoint.y;
      const dz = this.rest[i + 2] - restPoint.z;
      const distance2 = dx * dx + dy * dy + dz * dz;
      if (distance2 >= radius ** 2 || this.rest[i + 1] === floor) continue;
      const weight = (1 - distance2 / radius ** 2) ** 2;
      handles.push({
        index: i, weight,
        origin: this.points.slice(i, i + 3),
        lambda: new Float64Array(3)
      });
    }
    this.contact = { handles, nearPlate, target: new Float64Array(3), offset: new Float64Array(3) };
    this.wake();
  }

  move(x, y, z) {
    if (!this.contact) return;
    const { nearPlate, target } = this.contact;
    const traction = .18 + nearPlate * .82;
    target[0] = x * traction;
    target[1] = y * traction;
    target[2] = z * traction;
  }

  release() {
    this.contact = null;
  }

  shake() {
    this.wake();
    this.shakeDirection *= -1;
    for (let i = 0; i < this.rest.length; i += 3) {
      const elevation = (this.rest[i + 1] - floor) / height;
      this.velocity[i] += this.shakeDirection * 6.8 * elevation ** 1.2;
      this.velocity[i + 1] -= this.shakeDirection * 0.8 * elevation * this.rest[i];
      this.velocity[i + 2] += 2.2 * elevation ** 2;
      const speed = Math.hypot(this.velocity[i], this.velocity[i + 1], this.velocity[i + 2]);
      if (speed > 9.5) {
        this.velocity[i] *= 9.5 / speed;
        this.velocity[i + 1] *= 9.5 / speed;
        this.velocity[i + 2] *= 9.5 / speed;
      }
    }
  }

  solveEdges() {
    const p = this.points;
    for (const edge of this.edges) {
      const { a, b } = edge;
      const dx = p[a] - p[b];
      const dy = p[a + 1] - p[b + 1];
      const dz = p[a + 2] - p[b + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (length < 1e-8) continue;
      const wa = this.inverseMass[a / 3];
      const wb = this.inverseMass[b / 3];
      const lambda = (edge.length - length - stretchAlpha * edge.lambda) / (wa + wb + stretchAlpha);
      edge.lambda += lambda;
      const scaleA = wa * lambda / length;
      const scaleB = wb * lambda / length;
      p[a] += dx * scaleA;
      p[a + 1] += dy * scaleA;
      p[a + 2] += dz * scaleA;
      p[b] -= dx * scaleB;
      p[b + 1] -= dy * scaleB;
      p[b + 2] -= dz * scaleB;
    }
  }

  volume(a, b, c, d, cell) {
    const p = this.points;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const wx = p[d] - p[a], wy = p[d + 1] - p[a + 1], wz = p[d + 2] - p[a + 2];
    const bx = (vy * wz - vz * wy) / 6, by = (vz * wx - vx * wz) / 6, bz = (vx * wy - vy * wx) / 6;
    const volume = ux * bx + uy * by + uz * bz;
    if (!cell) return volume;

    const cx = (wy * uz - wz * uy) / 6, cy = (wz * ux - wx * uz) / 6, cz = (wx * uy - wy * ux) / 6;
    const dx = (uy * vz - uz * vy) / 6, dy = (uz * vx - ux * vz) / 6, dz = (ux * vy - uy * vx) / 6;
    const ax = -(bx + cx + dx), ay = -(by + cy + dy), az = -(bz + cz + dz);
    if (cell === this.bulkGradient) {
      cell[a] += ax; cell[a + 1] += ay; cell[a + 2] += az;
      cell[b] += bx; cell[b + 1] += by; cell[b + 2] += bz;
      cell[c] += cx; cell[c + 1] += cy; cell[c + 2] += cz;
      cell[d] += dx; cell[d + 1] += dy; cell[d + 2] += dz;
      return volume;
    }

    const ma = this.inverseMass[a / 3], mb = this.inverseMass[b / 3];
    const mc = this.inverseMass[c / 3], md = this.inverseMass[d / 3];
    const denominator = ma * (ax * ax + ay * ay + az * az) + mb * (bx * bx + by * by + bz * bz)
      + mc * (cx * cx + cy * cy + cz * cz) + md * (dx * dx + dy * dy + dz * dz);
    const lambda = (cell.rest - volume - bulkAlpha * cell.lambda) / (denominator + bulkAlpha);
    cell.lambda += lambda;
    p[a] += ma * lambda * ax; p[a + 1] += ma * lambda * ay; p[a + 2] += ma * lambda * az;
    p[b] += mb * lambda * bx; p[b + 1] += mb * lambda * by; p[b + 2] += mb * lambda * bz;
    p[c] += mc * lambda * cx; p[c + 1] += mc * lambda * cy; p[c + 2] += mc * lambda * cz;
    p[d] += md * lambda * dx; p[d + 1] += md * lambda * dy; p[d + 2] += md * lambda * dz;
    return volume;
  }

  solveBulk() {
    const grad = this.bulkGradient;
    grad.fill(0);
    let volume = 0;
    let gradientMass = 0;
    for (const { ids } of this.cells) volume += this.volume(...ids, grad);
    const correction = this.restVolume - volume - shapeAlpha * this.volumeLambda;
    for (let i = 0; i < grad.length; i++) {
      // A supported particle has no vertical freedom into the plate.
      if (i % 3 === 1 && this.points[i] <= floor && grad[i] * correction < 0) grad[i] = 0;
      gradientMass += this.inverseMass[Math.floor(i / 3)] * grad[i] ** 2;
    }
    const lambda = correction / (gradientMass + shapeAlpha);
    this.volumeLambda += lambda;
    for (let i = 0; i < grad.length; i++) {
      this.points[i] += this.inverseMass[Math.floor(i / 3)] * grad[i] * lambda;
    }
  }

  solveContacts() {
    const p = this.points;
    if (this.contact) {
      const { offset, handles } = this.contact;
      for (const { index, weight, origin, lambda } of handles) {
        const alpha = 0.000016 / (stepTime ** 2 * weight);
        const w = this.inverseMass[index / 3];
        for (let axis = 0; axis < 3; axis++) {
          const goal = origin[axis] + offset[axis] * Math.sqrt(weight);
          const correction = (goal - p[index + axis] - alpha * lambda[axis]) / (w + alpha);
          lambda[axis] += correction;
          p[index + axis] += w * correction;
        }
      }
    }
    for (const anchor of this.base) {
      const i = anchor.index;
      const w = this.inverseMass[i / 3];
      const x = (this.rest[i] - p[i] - baseAlpha * anchor.x) / (w + baseAlpha);
      const z = (this.rest[i + 2] - p[i + 2] - baseAlpha * anchor.z) / (w + baseAlpha);
      anchor.x += x;
      anchor.z += z;
      p[i] += w * x;
      p[i + 2] += w * z;
    }
  }

  solvePlate() {
    for (let i = 1; i < this.points.length; i += 3) this.points[i] = Math.max(floor, this.points[i]);
  }

  step() {
    if (this.sleeping) return;
    const p = this.points;
    this.previous.set(p);
    for (let i = 0; i < p.length; i += 3) {
      p[i] += this.velocity[i] * stepTime;
      p[i + 1] += (this.velocity[i + 1] - 6.5 * stepTime) * stepTime;
      p[i + 2] += this.velocity[i + 2] * stepTime;
    }

    for (const edge of this.edges) edge.lambda = 0;
    for (const cell of this.cells) cell.lambda = 0;
    for (const anchor of this.base) anchor.x = anchor.z = 0;
    this.volumeLambda = 0;
    if (this.contact) {
      const { target, offset, handles } = this.contact;
      const blend = 1 - Math.exp(-30 * stepTime);
      for (let axis = 0; axis < 3; axis++) offset[axis] += (target[axis] - offset[axis]) * blend;
      for (const handle of handles) handle.lambda.fill(0);
    }

    for (let i = 0; i < 3; i++) {
      this.solveEdges();
      this.solveContacts();
      for (const cell of this.cells) this.volume(...cell.ids, cell);
      this.solvePlate();
      this.solveBulk();
      this.solvePlate();
    }

    let maxSpeed = 0;
    for (let i = 0; i < p.length; i++) {
      const speed = drag * (p[i] - this.previous[i]) / stepTime;
      this.velocity[i] = speed;
      maxSpeed = Math.max(maxSpeed, Math.abs(speed));
    }
    this.quietSteps = !this.contact && maxSpeed < 0.012 ? this.quietSteps + 1 : 0;
    if (this.quietSteps > 24) this.sleeping = true;
  }
}
