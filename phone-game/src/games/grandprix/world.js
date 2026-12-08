// 서킷과 자동차의 3D 모양. 계산은 track.js와 car.js가 하고, 여기서는 보이는 것만 만든다.

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  Vector3
} from 'three';
import { ROAD_HALF, WALL_OFFSET } from './track.js';
import { startingPosition } from './race.js';
import { TUNE } from './tuning.js';
import { roadMaterials, seededRandom, sunDirection } from './materials.js';
import { buildVenue, fenceMaterial } from './venue.js';

// 트랙을 따라가는 띠. a와 b는 { lateral, y } 가장자리이고, paint(i)가 칸마다 색을 정한다(null이면 그 칸은 비운다).
// a가 b의 왼쪽이면 윗면이 위를 본다.
function strip(track, a, b, paint, fence = false) {
  const positions = [];
  const colors = [];
  const uv = [];
  for (let i = 0; i < track.size; i++) {
    const color = paint(i);
    if (!color) continue;
    const next = (i + 1) % track.size;
    const [ax, az] = track.point(i, a.lateral);
    const [bx, bz] = track.point(i, b.lateral);
    const [cx, cz] = track.point(next, a.lateral);
    const [dx, dz] = track.point(next, b.lateral);
    positions.push(ax, a.y, az, bx, b.y, bz, cx, a.y, cz, cx, a.y, cz, bx, b.y, bz, dx, b.y, dz);
    for (const [x, y, z, edge, n] of [[ax,a.y,az,a,i],[bx,b.y,bz,b,i],[cx,a.y,cz,a,i+1],[cx,a.y,cz,a,i+1],[bx,b.y,bz,b,i],[dx,b.y,dz,b,i+1]]) {
      if (fence) uv.push(n * track.spacing / 2, y / 2);
      else if (a.y !== b.y) uv.push(n * track.spacing / 5, y / 1.7);
      else uv.push(x / 5, z / 5);
      const shade = a.y !== b.y ? .64 + .33 * Math.max(0, Math.min(1, y / 1.1)) :
        1 - .12 * (Math.abs(edge.lateral) / WALL_OFFSET) ** 2;
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.computeVertexNormals();
  return geometry;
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
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function createWorld(track, circuit, mode, humans) {
  const scene = new Scene();
  scene.background = new Color(circuit.sky);
  scene.fog = new Fog(circuit.sky, 106, 720);
  scene.add(new HemisphereLight('#d8edff', '#819280', 1.08));
  const sun = new DirectionalLight(circuit.id === 'sunreach' ? '#ffcb94' : '#fff1db', 2.55);
  sun.position.copy(sunDirection).multiplyScalar(52);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -43;
  sun.shadow.camera.right = sun.shadow.camera.top = 43;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .07;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const { asphalt: road, concrete: flat, turf } = roadMaterials();
  for (const map of [turf.map, turf.normalMap, turf.roughnessMap]) map.repeat.set(400, 400);
  turf.color.set(circuit.ground);

  const ground = new Mesh(new PlaneGeometry(2800, 2800), turf);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 바닥에 겹쳐 놓는 면들은 멀리서 깜빡이지 않도록 높이를 조금씩 띄우고 깊이를 살짝 당긴다.
  const asphalt = new Color('#565b60');
  const alternate = new Color('#555a5f');
  const white = new Color('#f2f2f2');
  const red = new Color('#d8433b');
  const runoff = new Color(circuit.runoff);
  const runoffLine = new Color(circuit.runoff).lerp(white, .25);
  const add = (geometry, material = flat, shadow = true) => {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = shadow;
    scene.add(mesh);
  };

  const kerb = (i) => (i >> 1) % 2 ? red : white;
  const apron = (i) => i % 7 === 0 ? runoffLine : runoff;
  add(strip(track, { lateral: -ROAD_HALF - TUNE.kerbWidth, y: .055 }, { lateral: -ROAD_HALF, y: .055 }, kerb));
  add(strip(track, { lateral: ROAD_HALF, y: .055 }, { lateral: ROAD_HALF + TUNE.kerbWidth, y: .055 }, kerb));
  add(strip(track, { lateral: -ROAD_HALF - TUNE.runoffWidth, y: .02 }, { lateral: -ROAD_HALF - TUNE.kerbWidth, y: .02 }, apron));
  add(strip(track, { lateral: ROAD_HALF + TUNE.kerbWidth, y: .02 }, { lateral: ROAD_HALF + TUNE.runoffWidth, y: .02 }, apron));
  add(strip(track, { lateral: -ROAD_HALF, y: .05 }, { lateral: ROAD_HALF, y: .05 }, (i) => (i >> 3) % 2 ? alternate : asphalt), road);
  add(strip(track, { lateral: -ROAD_HALF + .3, y: .08 }, { lateral: -ROAD_HALF + .6, y: .08 }, () => white));
  add(strip(track, { lateral: ROAD_HALF - .6, y: .08 }, { lateral: ROAD_HALF - .3, y: .08 }, () => white));

  // 벽: 차가 넘어가지 못하는 경계
  const wall = flat.clone();
  wall.side = DoubleSide;
  const fence = fenceMaterial();
  const wallLight = new Color('#e9edf2');
  const wallDark = new Color(circuit.wall);
  for (const side of [-1, 1]) {
    add(strip(track, { lateral: side * WALL_OFFSET, y: 0 }, { lateral: side * WALL_OFFSET, y: 1.1 }, (i) => (i >> 3) % 4 ? wallDark : wallLight), wall);
    add(strip(track, { lateral: side * WALL_OFFSET, y: 1.1 }, { lateral: side * WALL_OFFSET, y: 1.25 }, () => wallLight), wall);
    add(strip(track, { lateral: side * (WALL_OFFSET + .18), y: 1.24 }, { lateral: side * (WALL_OFFSET + .18), y: 3.4 }, () => wallLight, true), fence, false);
  }

  // 출발선과 출발 문
  const [startX, startZ] = track.point(0);
  const start = new Group();
  start.position.set(startX, 0, startZ);
  start.rotation.y = track.heading(0);
  const line = new Mesh(new PlaneGeometry(ROAD_HALF * 2, 2), new MeshBasicMaterial({ map: checkerTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = .1;
  const post = new MeshStandardMaterial({ color: '#475264', metalness: .55, roughness: .34 });
  for (const side of [-1, 1]) {
    const pillar = new Mesh(new BoxGeometry(.6, 8, .6), post);
    pillar.position.set(side * (WALL_OFFSET + .6), 4, 0);
    start.add(pillar);
  }
  const beam = new Mesh(new BoxGeometry(WALL_OFFSET * 2 + 2, 1.4, 1.15), post);
  beam.position.y = 7.6;
  start.add(line, beam);
  const lightGeometry = new CylinderGeometry(.46, .46, .17, 16).rotateX(Math.PI / 2);
  const lights = Array.from({ length: 5 }, (_, i) => {
    const light = new Mesh(lightGeometry, new MeshBasicMaterial({ color: '#382125' }));
    light.position.set((i - 2) * 1.17, 7.6, -.65);
    start.add(light);
    return light;
  });
  start.traverse((item) => { if (item.isMesh && item.material === post) item.castShadow = true; });
  scene.add(start);

  const grid = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const stripe = new MeshBasicMaterial({ color: '#f5ebd6' });
  const marking = new InstancedMesh(grid, stripe, 36);
  const matrix = new Matrix4();
  const local = new Matrix4();
  const rotation = new Quaternion();
  const vertical = new Vector3(0, 1, 0);
  let markIndex = 0;
  for (let row = 0; row < 12; row++) {
    const { index, lateral } = startingPosition(track, row, mode, humans);
    const [x, z] = track.point(index, lateral);
    rotation.setFromAxisAngle(vertical, track.heading(index));
    matrix.compose(new Vector3(x, .096, z), rotation, new Vector3(1, 1, 1));
    for (const [cx, cz, w, d] of [[0, 2.9, 3.1, .14], [-1.5, 2.35, .12, 1.1], [1.5, 2.35, .12, 1.1]]) {
      local.makeScale(w, 1, d).setPosition(cx, 0, cz).premultiply(matrix);
      marking.setMatrixAt(markIndex++, local);
    }
  }
  scene.add(marking);
  buildVenue(scene, track, circuit, start);

  // 나무: 트랙에서 충분히 떨어진 자리에만 심는다.
  const next = seededRandom(circuit.seed);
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
  const trunkForm = new CylinderGeometry(.26, .45, 3.2, 7);
  const bark = new MeshStandardMaterial({ color: '#6b4a32', roughness: .92 });
  const desert = circuit.id === 'sunreach';
  const canopy = new IcosahedronGeometry(1, 1);
  const leaf = new MeshStandardMaterial({ color: circuit.foliage, roughness: .85 });
  const still = new Quaternion();
  // 분할 화면마다 화면 밖 숲을 한 번에 빼도록 가까운 나무끼리 묶어요.
  const groves = new Map();
  for (const spot of spots) {
    const key = `${Math.floor(spot[0] / 125)},${Math.floor(spot[1] / 125)}`;
    if (!groves.has(key)) groves.set(key, []);
    groves.get(key).push(spot);
  }
  for (const grove of groves.values()) {
    const trunks = new InstancedMesh(trunkForm, bark, grove.length);
    const leaves = new InstancedMesh(canopy, leaf, grove.length * 2);
    grove.forEach(([x, z, scale], index) => {
      const size = new Vector3(scale, scale, scale);
      trunks.setMatrixAt(index, matrix.compose(new Vector3(x, 1.2 * scale, z), still, size));
      leaves.setMatrixAt(index * 2, matrix.compose(new Vector3(x, (desert ? 3.2 : 4.9) * scale, z), still,
        new Vector3(2.8 * scale, (desert ? 1.65 : 3.1) * scale, 2.4 * scale)));
      leaves.setMatrixAt(index * 2 + 1, matrix.compose(new Vector3(x + scale, (desert ? 3.5 : 6.45) * scale, z + scale), still,
        new Vector3(1.55 * scale, (desert ? 1.2 : 2.05) * scale, 1.5 * scale)));
      for (let i = 0; i < 2; i++) leaves.setColorAt(index * 2 + i, new Color().setHSL(.14 + next() * .16, .13, .58 + next() * .30));
    });
    scene.add(trunks, leaves);
  }

  // 먼 산과 방호벽 밖 잔디 둔덕을 불규칙한 능선으로 만들어요.
  const rockForm = new IcosahedronGeometry(1, 3);
  const coords = rockForm.attributes.position;
  for (let i = 0; i < coords.count; i++) {
    const x = coords.getX(i), y = coords.getY(i), z = coords.getZ(i);
    const ridge = .9 + .16 * Math.sin(8 * x + 4 * z) + .09 * Math.cos(z * 15 - x * 9);
    coords.setY(i, y > 0 ? y * ridge : y * .55);
  }
  rockForm.computeVertexNormals();
  const mounds = new InstancedMesh(rockForm, turf, 32);
  let bumps = 0;
  for (const [x,z,scale] of spots) {
    if (bumps >= mounds.count) break;
    const here = track.locate(x,z);
    if (Math.hypot(x-track.x[here.index],z-track.z[here.index]) < WALL_OFFSET + 23) continue;
    mounds.setMatrixAt(bumps++, matrix.compose(new Vector3(x,-.7,z), still, new Vector3(11 * scale, 2.15 * scale, 8.5 * scale)));
  }
  mounds.count = bumps;
  scene.add(mounds);
  const hill = new MeshStandardMaterial({ color: circuit.hills, roughness: 1 });
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  for (let i = 0; i < 12; i++) {
    const angle = i / 14 * Math.PI * 2 + next();
    const height = 55 + next() * 106;
    const mountain = new Mesh(rockForm, hill);
    mountain.scale.set(130 + next() * 132, height, 138 + next() * 120);
    mountain.position.set(centreX + Math.cos(angle) * 645, -4, centreZ + Math.sin(angle) * 645);
    scene.add(mountain);
  }

  const scenery = [];
  const variants = new Map();
  scene.traverse((item) => {
    const material = item.material;
    if (!material?.isMeshStandardMaterial) return;
    if (!variants.has(material)) {
      variants.set(material, new MeshLambertMaterial({
        color: material.color, map: material.map, side: material.side, vertexColors: material.vertexColors
      }));
    }
    scenery.push([item, material, variants.get(material)]);
  });
  let simple = false;
  return {
    scene, lights, sun,
    setDetail(reduced) {
      if (simple === reduced) return;
      simple = reduced;
      for (const [mesh, full, low] of scenery) mesh.material = reduced ? low : full;
    },
    disposeVariants() { for (const variant of variants.values()) variant.dispose(); }
  };
}
