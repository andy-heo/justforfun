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

const SKY = '#a9d3f2';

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

export function createWorld(track) {
  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 180, 900);
  scene.add(new HemisphereLight('#eaf4ff', '#4f6b3c', 1.5));
  const sun = new DirectionalLight('#fff3dc', 2.1);
  sun.position.set(120, 200, 60);
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(3000, 3000), new MeshLambertMaterial({ color: '#5c9f50' }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // 바닥에 겹쳐 놓는 면들은 멀리서 깜빡이지 않도록 높이를 조금씩 띄우고 깊이를 살짝 당긴다.
  const flat = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const asphalt = new Color('#3b3e47');
  const white = new Color('#f2f2f2');
  const red = new Color('#d8433b');
  const verge = new Color('#6aa85a');
  const add = (geometry, material = flat) => scene.add(new Mesh(geometry, material));

  add(strip(track, { lateral: -ROAD_HALF - 1.2, y: .03 }, { lateral: -ROAD_HALF, y: .03 }, (i) => (i >> 1) % 2 ? red : white));
  add(strip(track, { lateral: ROAD_HALF, y: .03 }, { lateral: ROAD_HALF + 1.2, y: .03 }, (i) => (i >> 1) % 2 ? red : white));
  add(strip(track, { lateral: -WALL_OFFSET, y: .02 }, { lateral: -ROAD_HALF - 1.2, y: .02 }, () => verge));
  add(strip(track, { lateral: ROAD_HALF + 1.2, y: .02 }, { lateral: WALL_OFFSET, y: .02 }, () => verge));
  add(strip(track, { lateral: -ROAD_HALF, y: .05 }, { lateral: ROAD_HALF, y: .05 }, () => asphalt));
  add(strip(track, { lateral: -ROAD_HALF + .3, y: .08 }, { lateral: -ROAD_HALF + .6, y: .08 }, () => white));
  add(strip(track, { lateral: ROAD_HALF - .6, y: .08 }, { lateral: ROAD_HALF - .3, y: .08 }, () => white));
  add(strip(track, { lateral: -.14, y: .08 }, { lateral: .14, y: .08 }, (i) => (i % 6 < 3 ? white : null)));

  // 벽: 차가 넘어가지 못하는 경계
  const wall = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const wallLight = new Color('#e9edf2');
  const wallDark = new Color('#3d6fd6');
  for (const side of [-1, 1]) {
    add(strip(track, { lateral: side * WALL_OFFSET, y: 0 }, { lateral: side * WALL_OFFSET, y: 1.1 }, (i) => (i >> 2) % 2 ? wallDark : wallLight), wall);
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
  const beam = new Mesh(new BoxGeometry(ROAD_HALF * 2 + 6, 1.4, .5), new MeshLambertMaterial({ color: '#e8503f' }));
  beam.position.y = 7.6;
  start.add(line, beam);
  scene.add(start);

  // 나무: 트랙에서 충분히 떨어진 자리에만 심는다.
  const next = random(7);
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
  for (let tries = 0; tries < 2600 && spots.length < 520; tries++) {
    const x = minX - 160 + next() * (maxX - minX + 320);
    const z = minZ - 160 + next() * (maxZ - minZ + 320);
    const { index } = track.locate(x, z);
    if (Math.hypot(x - track.x[index], z - track.z[index]) < WALL_OFFSET + 5) continue;
    spots.push([x, z, .8 + next() * .9]);
  }
  const trunks = new InstancedMesh(new CylinderGeometry(.35, .45, 2.4, 6), new MeshLambertMaterial({ color: '#6b4a32' }), spots.length);
  const leaves = new InstancedMesh(new ConeGeometry(2.6, 7, 7), new MeshLambertMaterial({ color: '#2f7a45' }), spots.length);
  const matrix = new Matrix4();
  const still = new Quaternion();
  spots.forEach(([x, z, scale], index) => {
    const size = new Vector3(scale, scale, scale);
    trunks.setMatrixAt(index, matrix.compose(new Vector3(x, 1.2 * scale, z), still, size));
    leaves.setMatrixAt(index, matrix.compose(new Vector3(x, 5.6 * scale, z), still, size));
  });
  scene.add(trunks, leaves);

  // 먼 산
  const hill = new MeshLambertMaterial({ color: '#6f93a8' });
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  for (let i = 0; i < 14; i++) {
    const angle = i / 14 * Math.PI * 2 + next();
    const height = 90 + next() * 110;
    const mountain = new Mesh(new ConeGeometry(180 + next() * 120, height, 6), hill);
    mountain.position.set(centreX + Math.cos(angle) * 720, height / 2 - 4, centreZ + Math.sin(angle) * 720);
    scene.add(mountain);
  }

  return { scene, centre: [centreX, centreZ], span: Math.max(maxX - minX, maxZ - minZ) };
}

const wheelGeometry = new CylinderGeometry(.36, .36, .3, 14).rotateZ(Math.PI / 2);
const tyre = new MeshLambertMaterial({ color: '#17181c' });
const glass = new MeshLambertMaterial({ color: '#1f2a3a' });
const lamp = new MeshBasicMaterial({ color: '#fff6d6' });
const shade = new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: .28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
const shadeGeometry = new CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(1.35, 1, 2.5);

// 자동차 모형. 앞이 +z다.
export function createCarModel(color) {
  const model = new Group();
  const paint = new MeshLambertMaterial({ color });
  const body = new Group();

  const hull = new Mesh(new BoxGeometry(1.8, .5, 4.2), paint);
  hull.position.y = .6;
  const nose = new Mesh(new BoxGeometry(1.7, .22, 1.2), paint);
  nose.position.set(0, .34, 1.45);
  const cabin = new Mesh(new BoxGeometry(1.5, .46, 1.9), glass);
  cabin.position.set(0, 1.06, -.3);
  const roof = new Mesh(new BoxGeometry(1.42, .08, 1.5), paint);
  roof.position.set(0, 1.32, -.3);
  const wing = new Mesh(new BoxGeometry(1.8, .08, .5), paint);
  wing.position.set(0, 1.12, -1.95);
  const brakeLamp = new MeshBasicMaterial({ color: '#5a0f0f' });
  body.add(hull, nose, cabin, roof, wing);
  for (const side of [-1, 1]) {
    const head = new Mesh(new BoxGeometry(.4, .16, .06), lamp);
    head.position.set(side * .6, .66, 2.11);
    const tail = new Mesh(new BoxGeometry(.5, .16, .06), brakeLamp);
    tail.position.set(side * .58, .7, -2.11);
    const strut = new Mesh(new BoxGeometry(.08, .28, .1), paint);
    strut.position.set(side * .6, .96, -1.95);
    body.add(head, tail, strut);
  }

  const wheels = [];
  const steering = [];
  for (const [x, z] of [[.95, 1.35], [-.95, 1.35], [.95, -1.35], [-.95, -1.35]]) {
    const pivot = new Group();
    pivot.position.set(x, .36, z);
    const wheel = new Mesh(wheelGeometry, tyre);
    pivot.add(wheel);
    wheels.push(wheel);
    if (z > 0) steering.push(pivot);
    model.add(pivot);
  }

  const shadow = new Mesh(shadeGeometry, shade);
  shadow.position.y = .09;
  model.add(body, shadow);
  return { model, body, wheels, steering, brakeLamp };
}
