// 서킷과 자동차의 3D 모양. 계산은 track.js와 car.js가 하고, 여기서는 보이는 것만 만든다.

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3
} from 'three';
import { ROAD_HALF, WALL_OFFSET } from './track.js';
import { gridPosition } from './race.js';
import { TUNE } from './tuning.js';

// 트랙을 따라가는 띠. a와 b는 { lateral, y } 가장자리이고, paint(i)가 칸마다 색을 정한다(null이면 그 칸은 비운다).
// a가 b의 왼쪽이면 윗면이 위를 본다.
function strip(track, a, b, paint) {
  const positions = [];
  const colors = [];
  for (let i = 0; i < track.size; i++) {
    const color = paint(i);
    if (!color) continue;
    const next = (i + 1) % track.size;
    const [ax, az] = track.point(i, a.lateral);
    const [bx, bz] = track.point(i, b.lateral);
    const [cx, cz] = track.point(next, a.lateral);
    const [dx, dz] = track.point(next, b.lateral);
    positions.push(ax, a.y, az, bx, b.y, bz, cx, a.y, cz, cx, a.y, cz, bx, b.y, bz, dx, b.y, dz);
    for (let vertex = 0; vertex < 6; vertex++) colors.push(color.r, color.g, color.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function checkerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 14;
  canvas.height = 2;
  const context = canvas.getContext('2d');
  for (let x = 0; x < 14; x++) {
    for (let y = 0; y < 2; y++) {
      context.fillStyle = (x + y) % 2 ? '#f4f4f4' : '#15171c';
      context.fillRect(x, y, 1, 1);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  return texture;
}

export function createWorld(track, circuit) {
  const scene = new Scene();
  scene.background = new Color(circuit.sky);
  scene.fog = new Fog(circuit.sky, 185, 790);
  scene.add(new HemisphereLight('#eaf4ff', '#4f6b3c', 1.5));
  const sun = new DirectionalLight('#fff3dc', 2.1);
  sun.position.set(120, 200, 60);
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(3000, 3000), new MeshLambertMaterial({ color: circuit.ground }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // 바닥에 겹쳐 놓는 면들은 멀리서 깜빡이지 않도록 높이를 조금씩 띄우고 깊이를 살짝 당긴다.
  const flat = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const asphalt = new Color('#333743');
  const alternate = new Color('#353945');
  const white = new Color('#f2f2f2');
  const red = new Color('#d8433b');
  const runoff = new Color(circuit.runoff);
  const runoffLine = new Color(circuit.runoff).lerp(white, .25);
  const add = (geometry, material = flat) => scene.add(new Mesh(geometry, material));

  const kerb = (i) => (i >> 1) % 2 ? red : white;
  const apron = (i) => i % 7 === 0 ? runoffLine : runoff;
  add(strip(track, { lateral: -ROAD_HALF - TUNE.kerbWidth, y: .055 }, { lateral: -ROAD_HALF, y: .055 }, kerb));
  add(strip(track, { lateral: ROAD_HALF, y: .055 }, { lateral: ROAD_HALF + TUNE.kerbWidth, y: .055 }, kerb));
  add(strip(track, { lateral: -ROAD_HALF - TUNE.runoffWidth, y: .02 }, { lateral: -ROAD_HALF - TUNE.kerbWidth, y: .02 }, apron));
  add(strip(track, { lateral: ROAD_HALF + TUNE.kerbWidth, y: .02 }, { lateral: ROAD_HALF + TUNE.runoffWidth, y: .02 }, apron));
  add(strip(track, { lateral: -ROAD_HALF, y: .05 }, { lateral: ROAD_HALF, y: .05 }, (i) => (i >> 3) % 2 ? alternate : asphalt));
  add(strip(track, { lateral: -ROAD_HALF + .3, y: .08 }, { lateral: -ROAD_HALF + .6, y: .08 }, () => white));
  add(strip(track, { lateral: ROAD_HALF - .6, y: .08 }, { lateral: ROAD_HALF - .3, y: .08 }, () => white));

  // 벽: 차가 넘어가지 못하는 경계
  const wall = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const wallLight = new Color('#e9edf2');
  const wallDark = new Color(circuit.wall);
  for (const side of [-1, 1]) {
    add(strip(track, { lateral: side * WALL_OFFSET, y: 0 }, { lateral: side * WALL_OFFSET, y: 1.1 }, (i) => (i >> 3) % 4 ? wallDark : wallLight), wall);
    add(strip(track, { lateral: side * WALL_OFFSET, y: 1.1 }, { lateral: side * WALL_OFFSET, y: 1.25 }, () => wallLight), wall);
  }

  // 출발선과 출발 문
  const [startX, startZ] = track.point(0);
  const start = new Group();
  start.position.set(startX, 0, startZ);
  start.rotation.y = track.heading(0);
  const line = new Mesh(new PlaneGeometry(ROAD_HALF * 2, 2), new MeshBasicMaterial({ map: checkerTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = .1;
  const post = new MeshLambertMaterial({ color: '#2c3140' });
  for (const side of [-1, 1]) {
    const pillar = new Mesh(new BoxGeometry(.6, 8, .6), post);
    pillar.position.set(side * (ROAD_HALF + 2.4), 4, 0);
    start.add(pillar);
  }
  const beam = new Mesh(new BoxGeometry(ROAD_HALF * 2 + 6, 1.4, .65), post);
  beam.position.y = 7.6;
  start.add(line, beam);
  const lightGeometry = new CylinderGeometry(.46, .46, .17, 16).rotateX(Math.PI / 2);
  const lights = Array.from({ length: 5 }, (_, i) => {
    const light = new Mesh(lightGeometry, new MeshBasicMaterial({ color: '#382125' }));
    light.position.set((i - 2) * 1.17, 7.6, -.41);
    start.add(light);
    return light;
  });
  scene.add(start);

  const grid = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const stripe = new MeshBasicMaterial({ color: '#f5ebd6' });
  for (let row = 0; row < 12; row++) {
    const { index, lateral } = gridPosition(track, row);
    const [x, z] = track.point(index, lateral);
    const cell = new Group();
    cell.position.set(x, .096, z);
    cell.rotation.y = track.heading(index);
    for (const [cx, cz, w, d] of [[0, 2.9, 3.1, .14], [-1.5, 2.35, .12, 1.1], [1.5, 2.35, .12, 1.1]]) {
      const mark = new Mesh(grid, stripe);
      mark.position.set(cx, 0, cz);
      mark.scale.set(w, 1, d);
      cell.add(mark);
    }
    scene.add(cell);
  }

  // 출발선 옆 관중석과 지붕을 만들어요.
  const stand = new Group();
  const [standX, standZ] = track.point(track.size - 13, -WALL_OFFSET - 7);
  stand.position.set(standX, 0, standZ);
  stand.rotation.y = track.heading(track.size - 13);
  const concrete = new MeshLambertMaterial({ color: '#697989' });
  const seats = new MeshLambertMaterial({ color: circuit.wall });
  const roof = new MeshLambertMaterial({ color: '#d9e9e7' });
  const box = (w, h, d, x, y, z, material) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    stand.add(mesh);
    return mesh;
  };
  for (let i = 0; i < 6; i++) {
    box(1.2, .62 + i * .51, 42, i - 2.9, (.62 + i * .51) / 2, 0, i % 2 ? seats : concrete);
  }
  for (const z of [-20, -7, 7, 20]) box(.24, 6.4, .24, 3, 3.2, z, concrete);
  box(8, .3, 44, -.4, 6.2, 0, roof).rotation.z = -.13;
  scene.add(stand);

  // 나무: 트랙에서 충분히 떨어진 자리에만 심는다.
  const next = random(circuit.seed);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.size; i++) {
    minX = Math.min(minX, track.x[i]);
    maxX = Math.max(maxX, track.x[i]);
    minZ = Math.min(minZ, track.z[i]);
    maxZ = Math.max(maxZ, track.z[i]);
  }
  const spots = [];
  for (let tries = 0; tries < 1200 && spots.length < 240; tries++) {
    const x = minX - 160 + next() * (maxX - minX + 320);
    const z = minZ - 160 + next() * (maxZ - minZ + 320);
    const { index } = track.locate(x, z);
    if (Math.hypot(x - track.x[index], z - track.z[index]) < WALL_OFFSET + 15) continue;
    spots.push([x, z, .8 + next() * .9]);
  }
  const trunks = new InstancedMesh(new CylinderGeometry(.35, .45, 2.4, 6), new MeshLambertMaterial({ color: '#6b4a32' }), spots.length);
  const desert = circuit.id === 'sunreach';
  const leaves = new InstancedMesh(new ConeGeometry(desert ? 1.9 : 2.6, desert ? 3.6 : 7, 7), new MeshLambertMaterial({ color: circuit.foliage }), spots.length);
  const matrix = new Matrix4();
  const still = new Quaternion();
  spots.forEach(([x, z, scale], index) => {
    const size = new Vector3(scale, scale, scale);
    trunks.setMatrixAt(index, matrix.compose(new Vector3(x, 1.2 * scale, z), still, size));
    leaves.setMatrixAt(index, matrix.compose(new Vector3(x, (desert ? 3.2 : 5.6) * scale, z), still, size));
  });
  scene.add(trunks, leaves);

  // 먼 산
  const hill = new MeshLambertMaterial({ color: circuit.hills });
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  for (let i = 0; i < 14; i++) {
    const angle = i / 14 * Math.PI * 2 + next();
    const height = 90 + next() * 110;
    const mountain = new Mesh(new ConeGeometry(180 + next() * 120, height, 6), hill);
    mountain.position.set(centreX + Math.cos(angle) * 720, height / 2 - 4, centreZ + Math.sin(angle) * 720);
    scene.add(mountain);
  }

  return { scene, lights };
}
