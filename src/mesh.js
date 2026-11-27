import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three/webgpu';

export const segments = 24;
export const levels = 8;
const layerSize = 1 + 2 * segments;
export const floor = 0.085;
export const height = 1.43;
const tau = 2 * Math.PI;

function node(level, ring, sector = 0) {
  return level * layerSize + (ring === 0 ? 0 : 1 + (ring - 1) * segments + (sector + segments) % segments);
}

function shape(t, radial, angle) {
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  const foot = 0.066 * (Math.sqrt(1 - Math.max(0, 1 - t / 0.07) ** 2) - 1);
  const lip = 0.115 * (Math.sqrt(1 - Math.max(0, 1 - (1 - t) / 0.093) ** 2) - 1);
  const irregularity = 0.012 * Math.sin(3 * angle + t) + 0.008 * Math.cos(7 * angle - 2 * t);
  const radius = radial * (1.295 - 0.25 * t + 0.036 * Math.sin(Math.PI * t) + foot + lip + irregularity);
  const crown = t ** 6 * (0.023 * (1 - radial ** 2) ** 2 + radial ** 2 * (
    0.012 * Math.sin(3 * angle + 0.7) + 0.006 * Math.sin(7 * angle + radial * 2)
  ));
  return [radius * x + 0.022 * t, floor + height * t + crown, radius * z - 0.015 * t];
}

export function makeLattice() {
  const rest = new Float64Array((levels + 1) * layerSize * 3);
  for (let level = 0; level <= levels; level++) {
    rest.set(shape(level / levels, 0, 0), node(level, 0) * 3);
    for (let ring = 1; ring <= 2; ring++) {
      for (let sector = 0; sector < segments; sector++) {
        rest.set(shape(level / levels, ring / 2, tau * sector / segments), node(level, ring, sector) * 3);
      }
    }
  }

  const cells = [];
  for (let level = 0; level < levels; level++) {
    function prism(a, b, c) {
      // A common ordering gives adjacent prisms identical diagonals on their shared face.
      const [i, j, k] = [a, b, c].sort((left, right) => left - right);
      const u = i + layerSize;
      const v = j + layerSize;
      const w = k + layerSize;
      cells.push(i, j, k, w, i, j, v, w, i, u, v, w);
    }
    for (let sector = 0; sector < segments; sector++) {
      const a = node(level, 1, sector);
      const b = node(level, 1, sector + 1);
      const c = node(level, 2, sector);
      const d = node(level, 2, sector + 1);
      prism(node(level, 0), a, b);
      prism(a, c, d);
      prism(a, d, b);
    }
  }
  return { rest, cells };
}

function cubicWeights(f) {
  const f2 = f * f;
  const f3 = f2 * f;
  return [
    -.5 * f + f2 - .5 * f3,
    1 - 2.5 * f2 + 1.5 * f3,
    .5 * f + 2 * f2 - 1.5 * f3,
    -.5 * f2 + .5 * f3
  ];
}

export function makeSurface() {
  const positions = [];
  const indices = [];
  const skinNodes = [];
  const skinWeights = [];
  const skinOffsets = [];
  const resolution = 96;
  const bands = 38;
  const capRings = 12;

  function vertex(t, r, azimuth) {
    const index = positions.length / 3;
    positions.push(...shape(t, r, azimuth * tau));
    const y = t * levels;
    const a = azimuth * segments;
    const radial = r * 2;
    const y0 = Math.floor(y);
    const a0 = Math.floor(a);
    const r0 = Math.floor(radial);
    const yw = cubicWeights(y - y0);
    const aw = cubicWeights(a - a0);
    const rw = cubicWeights(radial - r0);
    const influences = new Map();
    for (let i = 0; i < 4; i++) {
      const layer = Math.min(levels, Math.max(0, y0 + i - 1));
      for (let j = 0; j < 4; j++) {
        const ring = Math.min(2, Math.max(0, r0 + j - 1));
        for (let k = 0; k < 4; k++) {
          const weight = yw[i] * rw[j] * aw[k];
          if (weight === 0) continue;
          const particle = 3 * node(layer, ring, a0 + k - 1);
          influences.set(particle, (influences.get(particle) ?? 0) + weight);
        }
      }
    }
    skinOffsets.push(skinNodes.length);
    for (const [particle, weight] of influences) {
      skinNodes.push(particle);
      skinWeights.push(weight);
    }
    return index;
  }

  function ring(t, radius) {
    const start = positions.length / 3;
    for (let i = 0; i < resolution; i++) vertex(t, radius, i / resolution);
    return start;
  }

  function stitch(a, b) {
    for (let i = 0; i < resolution; i++) {
      const j = (i + 1) % resolution;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }

  let previous = ring(0, 1);
  for (let band = 1; band <= bands; band++) {
    const t = (1 - Math.cos(Math.PI * band / bands)) / 2;
    const next = ring(t, 1);
    stitch(previous, next);
    previous = next;
  }

  function cap(t, rim, top) {
    let outer = rim;
    for (let i = 1; i < capRings; i++) {
      const inner = ring(t, 1 - i / capRings);
      if (top) stitch(outer, inner);
      else stitch(inner, outer);
      outer = inner;
    }
    const center = vertex(t, 0, 0);
    for (let i = 0; i < resolution; i++) {
      const a = outer + i;
      const b = outer + (i + 1) % resolution;
      if (top) indices.push(a, center, b);
      else indices.push(a, b, center);
    }
  }

  cap(1, previous, true);
  cap(0, 0, false);
  skinOffsets.push(skinNodes.length);

  const rest = new Float32Array(positions);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(rest.slice(), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('restPosition', new BufferAttribute(rest, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const particles = new Uint16Array(skinNodes);
  const weights = new Float32Array(skinWeights);
  const offsets = new Uint32Array(skinOffsets);

  function deform(points, latticeRest) {
    const current = position.array;
    for (let vertex = 0; vertex < position.count; vertex++) {
      const offset = vertex * 3;
      let x = rest[offset];
      let y = rest[offset + 1];
      let z = rest[offset + 2];
      for (let i = offsets[vertex]; i < offsets[vertex + 1]; i++) {
        const p = particles[i];
        const w = weights[i];
        x += w * (points[p] - latticeRest[p]);
        y += w * (points[p + 1] - latticeRest[p + 1]);
        z += w * (points[p + 2] - latticeRest[p + 2]);
      }
      current[offset] = x;
      current[offset + 1] = Math.max(floor, y);
      current[offset + 2] = z;
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return { geometry, deform };
}
