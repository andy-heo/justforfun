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
  Euler,
  Fog,
  Group,
  HemisphereLight,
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
  SphereGeometry,
  Vector3
} from 'three';
import { ROAD_HALF, WALL_OFFSET } from './track.js';
import { startingPosition } from './race.js';
import { TUNE } from './tuning.js';
import { roadMaterials, seededRandom, sunDirection } from './materials.js';
import { buildVenue, fenceMaterial } from './venue.js';
import { buildLandmarks } from './landmarks.js';
import { venueMap } from './venue-art.js';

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
    const h = track.heights[i], hNext = track.heights[next];
    positions.push(ax, a.y + h, az, bx, b.y + h, bz, cx, a.y + hNext, cz,
      cx, a.y + hNext, cz, bx, b.y + h, bz, dx, b.y + hNext, dz);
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

function terrainHeight(track, x, z) {
  const index = track.locate(x, z).index;
  const distance = Math.hypot(x - track.x[index], z - track.z[index]);
  const away = Math.min(1, Math.max(0, (distance - 25) / 65));
  return track.heights[index] - 2 + away * (14 * Math.sin(x * .022) * Math.cos(z * .017) - distance * .084);
}

export function createWorld(track, circuit, mode, humans) {
  const scene = new Scene();
  scene.background = new Color(circuit.sky);
  scene.fog = new Fog(circuit.sky, ...circuit.fog);
  const [sunColor, sunlight, fillColor, fill, environment] = circuit.lights;
  const mountain = circuit.kind === 'mountain';
  const coast = circuit.kind === 'marina' || circuit.kind === 'port';
  const desert = circuit.kind === 'dunes' || circuit.kind === 'canyon';
  const bounds = { minX: Math.min(...track.x), maxX: Math.max(...track.x), minZ: Math.min(...track.z), maxZ: Math.max(...track.z) };
  const { minX, maxX, minZ, maxZ } = bounds;
  scene.add(new HemisphereLight(fillColor, circuit.ground, fill));
  scene.environmentIntensity = environment;
  const sun = new DirectionalLight(sunColor, sunlight);
  sun.position.copy(sunDirection).multiplyScalar(52);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -43;
  sun.shadow.camera.right = sun.shadow.camera.top = 43;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .07;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const groundImage = desert ? 'sand' : mountain ? 'alpine' : circuit.kind === 'park' ? 'grass' : 'concrete';
  const { asphalt: road, concrete: flat, turf } = roadMaterials(groundImage);
  const fieldX = mountain ? maxX - minX + 460 : coast ? maxX - minX + 180 : 2800;
  const fieldZ = mountain ? maxZ - minZ + 460 : coast ? maxZ - minZ + 130 : 2800;
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  const fieldCentre = coast ? centreZ + 29 : centreZ;
  for (const map of [turf.map, turf.normalMap, turf.roughnessMap]) map.repeat.set(fieldX / 10, fieldZ / 10);
  turf.color.set(circuit.ground).lerp(new Color('#fff'), circuit.kind === 'park' ? .67 : .28);
  const park = circuit.kind === 'park';
  const landscape = new PlaneGeometry(fieldX, fieldZ, mountain ? 110 : park ? 80 : 1, mountain ? 110 : park ? 80 : 1)
    .rotateX(-Math.PI / 2).translate(centreX, -.10, fieldCentre);
  if (mountain || park) {
    const vertices = landscape.attributes.position;
    const shades = new Float32Array(vertices.count * 3);
    const shade = new Color();
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), z = vertices.getZ(i);
      if (mountain) vertices.setY(i, terrainHeight(track, x, z));
      const light = .78 + .095 * Math.sin(x * .095 + z * .035) + .10 * Math.sin(z*.038 - x*.026);
      shade.setRGB(light * .96, light, light * .91).toArray(shades, i * 3);
    }
    landscape.setAttribute('color', new BufferAttribute(shades, 3));
    turf.vertexColors = true;
    landscape.computeVertexNormals();
  }
  const ground = new Mesh(landscape, turf);
  ground.receiveShadow = true;
  scene.add(ground);

  // 바닥에 겹쳐 놓는 면들은 멀리서 깜빡이지 않도록 높이를 조금씩 띄우고 깊이를 살짝 당긴다.
  const asphalt = new Color('#565b60');
  const alternate = new Color('#555a5f');
  const [red, white] = circuit.kerbs.map((color) => new Color(color));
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
  const fence = fenceMaterial(circuit.kind);
  const wallLight = new Color('#e9edf2');
  const wallDark = new Color(circuit.wall);
  const mountainVerge = new Color(circuit.ground);
  for (const side of [-1, 1]) {
    if (mountain) {
      const from = { lateral: side * (ROAD_HALF + TUNE.runoffWidth), y: .01 };
      const to = { lateral: side * WALL_OFFSET, y: 0 };
      add(strip(track, ...(side > 0 ? [from, to] : [to, from]), () => mountainVerge));
      add(strip(track, { lateral: to.lateral, y: -4 }, { lateral: to.lateral, y: .01 }, () => wallDark), wall);
    }
    add(strip(track, { lateral: side * WALL_OFFSET, y: 0 }, { lateral: side * WALL_OFFSET, y: 1.1 }, (i) => (i >> 3) % 4 ? wallDark : wallLight), wall);
    add(strip(track, { lateral: side * WALL_OFFSET, y: 1.1 }, { lateral: side * WALL_OFFSET, y: 1.25 }, () => wallLight), wall);
    add(strip(track, { lateral: side * (WALL_OFFSET + .18), y: 1.24 }, { lateral: side * (WALL_OFFSET + .18), y: coast ? 2.5 : park ? 2.6 : 3.4 }, () => wallLight, true), fence, false);
  }
  if (circuit.tunnel) {
    const [entry, exit] = circuit.tunnel.map((f) => Math.floor(f * track.size));
    const paint = (color) => (i) => i >= entry && i < exit ? color : null;
    add(strip(track, { lateral: -WALL_OFFSET, y: 6.7 }, { lateral: WALL_OFFSET, y: 6.7 }, paint(wallDark)), wall);
    for (const side of [-1, 1]) {
      add(strip(track, { lateral: side * WALL_OFFSET, y: 1.1 }, { lateral: side * WALL_OFFSET, y: 6.7 }, paint(wallLight)), wall);
      const lane = side * (ROAD_HALF + .8);
      const lamps = new MeshBasicMaterial({ color: new Color('#d8f7ff').multiplyScalar(2.5), side: DoubleSide, vertexColors: true });
      add(strip(track, { lateral: lane - .18, y: 6.62 }, { lateral: lane + .18, y: 6.62 },
        (i) => i >= entry + 1 && i < exit - 1 && i % 5 < 3 ? white : null), lamps, false);
    }
  }

  // 출발선과 출발 문
  const [startX, startZ] = track.point(0);
  const start = new Group();
  start.position.set(startX, track.heights[0], startZ);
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
  const slope = new Euler(0, 0, 0, 'YXZ');
  let markIndex = 0;
  for (let row = 0; row < 12; row++) {
    const { index, lateral } = startingPosition(track, row, mode, humans);
    const [x, z] = track.point(index, lateral);
    rotation.setFromEuler(slope.set(-Math.atan(track.grades[index]), track.heading(index), 0));
    matrix.compose(new Vector3(x, track.heights[index] + .096, z), rotation, new Vector3(1, 1, 1));
    for (const [cx, cz, w, d] of [[0, 2.9, 3.1, .14], [-1.5, 2.35, .12, 1.1], [1.5, 2.35, .12, 1.1]]) {
      local.makeScale(w, 1, d).setPosition(cx, 0, cz).premultiply(matrix);
      marking.setMatrixAt(markIndex++, local);
    }
  }
  scene.add(marking);
  buildVenue(scene, track, circuit, start);
  const moveLandmarks = buildLandmarks(scene, track, circuit, bounds);

  // 나무: 트랙에서 충분히 떨어진 자리에만 심는다.
  const next = seededRandom(circuit.seed);
  const spots = [];
  const plantCount = { park: 168, canyon: 32, marina: 20, street: 0, port: 0, dunes: 0, mountain: 212 }[circuit.kind];
  for (let tries = 0; tries < 1200 && spots.length < plantCount; tries++) {
    const x = minX - 160 + next() * (maxX - minX + 320);
    const z = minZ - 160 + next() * (maxZ - minZ + 320);
    const { index } = track.locate(x, z);
    if (Math.hypot(x - track.x[index], z - track.z[index]) < WALL_OFFSET + 15) continue;
    if (coast && (x < minX - 80 || x > maxX + 80 || z < minZ - 24 || z > maxZ + 84)) continue;
    spots.push([x, z, .85 + next() * 1.12, mountain ? terrainHeight(track, x, z) : 0]);
  }
  const trunkForm = new CylinderGeometry(.16, .39, 4.4, 7);
  const bark = new MeshStandardMaterial({ color: '#625044', roughness: .93 });
  const canopy = new PlaneGeometry(1, 1);
  const still = new Quaternion();
  const turn = new Quaternion();
  const vertical = new Vector3(0,1,0);
  // 서로 교차하는 잔가지 카드를 묶어서 먼 숲도 적은 비용으로 그려요.
  const kinds = mountain ? ['fir','fir'] : park ? ['oak','beech'] : ['scrub','oak'];
  const leaf = plantCount ? kinds.map((kind) => new MeshStandardMaterial({
    map: venueMap(kind), alphaTest: .65, side: DoubleSide, roughness: .94, color: '#adae9c', envMapIntensity: .44
  })) : [];
  const groves = new Map();
  for (const spot of spots) {
    const key = `${Math.floor(spot[0] / 125)},${Math.floor(spot[1] / 125)}`;
    if (!groves.has(key)) groves.set(key, []);
    groves.get(key).push(spot);
  }
  let groveIndex = 0;
  for (const grove of groves.values()) {
    const trunks = new InstancedMesh(trunkForm, bark, grove.length);
    const leaves = new InstancedMesh(canopy, leaf[groveIndex++ % leaf.length], grove.length * 3);
    grove.forEach(([x, z, scale, groundY], index) => {
      const wide = desert ? 3.45 : mountain ? 6.8 : 7.8;
      const tall = desert ? 3.35 : mountain ? 10.4 : 6.8;
      const centre = desert ? 2.38 : mountain ? 5.61 : 5.12;
      trunks.setMatrixAt(index, matrix.compose(new Vector3(x, groundY + 1.8 * scale, z), still, new Vector3(scale,scale,scale)));
      const yaw = next() * Math.PI;
      const tint = new Color().setHSL(.14 + next() * .15, .12, .61 + next() * .31);
      for (let card = 0; card < 3; card++) {
        turn.setFromAxisAngle(vertical, yaw + card * Math.PI / 3);
        leaves.setMatrixAt(index * 3 + card, matrix.compose(new Vector3(x, groundY + centre * scale, z), turn,
          new Vector3(wide * scale, tall * scale, 1)));
        leaves.setColorAt(index * 3 + card, tint);
      }
    });
    scene.add(trunks, leaves);
  }

  // 먼 산과 방호벽 밖 잔디 둔덕을 불규칙한 능선으로 만들어요.
  const rockForm = new SphereGeometry(1, 24, 14);
  const coords = rockForm.attributes.position;
  const rockColors = new Float32Array(coords.count * 3);
  const topColor = new Color(mountain ? '#c7d3d7' : desert ? '#f4b989' : '#82a078');
  const face = circuit.kind === 'canyon' ? 'sandstone' : mountain ? 'alpine' : null;
  const rootColor = new Color(circuit.hills);
  if (face) rootColor.lerp(new Color('#fff'), .54);
  const tone = new Color();
  for (let i = 0; i < coords.count; i++) {
    const x = coords.getX(i), y = coords.getY(i), z = coords.getZ(i);
    const ridge = circuit.kind === 'dunes' ? .94 + .07 * Math.sin(4 * x + 3 * z) :
      .9 + .16 * Math.sin(8 * x + 4 * z) + .09 * Math.cos(z * 15 - x * 9);
    const peak = circuit.kind === 'canyon' ? Math.min(y * 1.72, .73 + ridge * .10) : y * ridge;
    coords.setY(i, y > 0 ? peak : y * .55);
    const layer = circuit.kind === 'canyon' ? .11 * Math.sin(peak * 53 + .65 * x) : .06 * Math.cos(16 * z + 14 * x);
    tone.copy(rootColor).lerp(topColor, Math.max(0, y) ** 1.9 * .71).multiplyScalar(.87 + layer);
    tone.toArray(rockColors, i * 3);
  }
  rockForm.setAttribute('color', new BufferAttribute(rockColors, 3));
  rockForm.computeVertexNormals();
  const moundMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: .92,
    map: face ? venueMap(face, 3, 1) : null });
  const mounds = new InstancedMesh(rockForm, moundMaterial, 32);
  let bumps = 0;
  for (const [x,z,scale,groundY] of spots) {
    if (bumps >= mounds.count) break;
    const here = track.locate(x,z);
    if (Math.hypot(x-track.x[here.index],z-track.z[here.index]) < WALL_OFFSET + 23) continue;
    mounds.setMatrixAt(bumps++, matrix.compose(new Vector3(x,groundY - .7,z), still, new Vector3(11 * scale, 2.15 * scale, 8.5 * scale)));
  }
  mounds.count = bumps;
  scene.add(mounds);
  if (!coast && circuit.kind !== 'street') {
    const peaks = new InstancedMesh(rockForm, moundMaterial, 18);
    for (let i = 0; i < peaks.count; i++) {
      const angle = i / peaks.count * Math.PI * 2 + next() * .22;
      const radiusX = (maxX - minX) * .53 + 229;
      const radiusZ = (maxZ - minZ) * .55 + 192;
      const height = circuit.kind === 'dunes' ? 13 + next() * 23 : desert ? 35 + next() * 70 :
        mountain ? 42 + next() * 64 : 12 + next() * 20;
      peaks.setMatrixAt(i, matrix.compose(new Vector3(centreX + Math.cos(angle) * radiusX, -4, centreZ + Math.sin(angle) * radiusZ),
        still, new Vector3(82 + next() * 93, height, 55 + next() * 55)));
    }
    scene.add(peaks);
  }

  const scenery = [];
  const variants = new Map();
  scene.traverse((item) => {
    const material = item.material;
    if (!material?.isMeshStandardMaterial || material.emissiveIntensity > 1) return;
    if (!variants.has(material)) {
      variants.set(material, new MeshLambertMaterial({
        color: material.color, map: material.map, side: material.side, vertexColors: material.vertexColors, alphaTest: material.alphaTest
      }));
    }
    scenery.push([item, material, variants.get(material)]);
  });
  let simple = false;
  return {
    scene, lights, sun, moveLandmarks,
    setDetail(reduced) {
      if (simple === reduced) return;
      simple = reduced;
      for (const [mesh, full, low] of scenery) mesh.material = reduced ? low : full;
    },
    disposeVariants() { for (const variant of variants.values()) variant.dispose(); }
  };
}
