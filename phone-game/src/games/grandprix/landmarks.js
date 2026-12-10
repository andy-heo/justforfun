import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  SRGBColorSpace, TubeGeometry, Vector3
} from 'three';
import { seededRandom } from './materials.js';
import { WALL_OFFSET } from './track.js';
import { venueMap } from './venue-art.js';

const material = (color, settings) => new MeshStandardMaterial({ color, roughness: .75, ...settings });
const stripLight = (color) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(2.4) });

function lightPools(scene, poses, color, opacity) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const brush = canvas.getContext('2d');
  const glow = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#ffffffff');
  glow.addColorStop(.54, '#ffffff67');
  glow.addColorStop(1, '#ffffff00');
  brush.fillStyle = glow;
  brush.fillRect(0, 0, 64, 64);
  const shape = new PlaneGeometry().rotateX(-Math.PI / 2);
  const paint = new MeshBasicMaterial({ color, map: new CanvasTexture(canvas),
    opacity, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: true });
  const patches = new InstancedMesh(shape, paint, poses.length);
  poses.forEach(([x, z, yaw, width, length], i) => {
    patches.setMatrixAt(i, new Matrix4().makeScale(width, 1, length)
      .premultiply(new Matrix4().makeRotationY(yaw)).setPosition(x, .098, z));
  });
  scene.add(patches);
}

function sceneryBatch(scene) {
  const box = new BoxGeometry();
  const cylinder = new CylinderGeometry(.5, .5, 1, 12);
  const batches = new Map();
  const place = (shape, paint, size, x, y, z, yaw = 0, roll = 0) => {
    if (!batches.has(paint)) batches.set(paint, new Map());
    const byShape = batches.get(paint);
    if (!byShape.has(shape)) byShape.set(shape, []);
    const pose = new Matrix4().makeScale(...size).premultiply(new Matrix4().makeRotationZ(roll))
      .premultiply(new Matrix4().makeRotationY(yaw)).setPosition(x, y, z);
    byShape.get(shape).push(pose);
  };
  return {
    box: (paint, size, ...pose) => place(box, paint, size, ...pose),
    cylinder: (paint, size, ...pose) => place(cylinder, paint, size, ...pose),
    flush() {
      for (const [paint, shapes] of batches) for (const [shape, poses] of shapes) {
        const mesh = new InstancedMesh(shape, paint, poses.length);
        poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
        scene.add(mesh);
      }
      if (![...batches.values()].some((shapes) => shapes.has(box))) box.dispose();
      if (![...batches.values()].some((shapes) => shapes.has(cylinder))) cylinder.dispose();
    }
  };
}

function cityBlocks(scene, track, random) {
  const glass = venueMap('glass', 1.5, 3);
  const concrete = venueMap('concrete', 2);
  const towers = [
    material('#aebcef', { map: glass, emissive: '#354477', emissiveMap: glass, emissiveIntensity: .55 }),
    material('#c7b2cb', { map: glass, emissive: '#784591', emissiveMap: glass, emissiveIntensity: .49 }),
    material('#7f8b9e', { map: concrete })
  ];
  const beams = material('#374861', { metalness: .48, map: concrete });
  const pink = stripLight('#ef649b');
  const cyan = stripLight('#8af1fb');
  const lamp = stripLight('#ffdec4');
  const pools = [];
  for (let segment = 0; segment < 4; segment++) {
    const city = sceneryBatch(scene);
    const begin = Math.floor(track.size * segment / 4);
    const end = Math.floor(track.size * (segment + 1) / 4);
    for (let i = begin + 7; i < end; i += 10) {
      const yaw = track.heading(i);
      const side = Math.floor(i / 10) % 2 ? 1 : -1;
      const [lx, lz] = track.point(i, side * (WALL_OFFSET + .62));
      const [tipX, tipZ] = track.point(i, side * (WALL_OFFSET - 1.4));
      city.cylinder(beams, [.2, 8.3, .2], lx, 4.15, lz);
      city.box(beams, [2.4, .2, .34], (lx + tipX) / 2, 8.2, (lz + tipZ) / 2, yaw);
      city.box(lamp, [1.15, .08, .55], tipX, 8.07, tipZ, yaw);
      const [poolX, poolZ] = track.point(i, side * 5.1);
      pools.push([poolX, poolZ, yaw, 20, 16]);
      for (const lane of [-1, 1]) {
        const offset = lane * (WALL_OFFSET + 10 + random() * 18);
        const [x, z] = track.point(i, offset);
        const near = track.locate(x, z);
        if (Math.abs(near.lateral) < WALL_OFFSET + 13) continue;
        const height = 14 + random() ** 1.4 * 63;
        const width = 11 + random() * 8;
        const length = 13 + random() * 10;
        const paint = towers[Math.floor(random() * towers.length)];
        city.box(paint, [width, height, length], x, height / 2, z, yaw);
        city.box(beams, [width + .55, .66, length + .55], x, height - 1, z, yaw);
        city.box(paint, [width * .64, 2.9, length * .7], x, height + 1.43, z, yaw);
        city.box(lane === 1 ? pink : cyan, [width + .4, .17, length + .4], x, height - 2.1, z, yaw);
      }
    }
    city.flush();
  }
  lightPools(scene, pools, '#ffd8b3', .24);
}

function waterMaterial(kind, random) {
  const image = document.createElement('canvas');
  image.width = image.height = 256;
  const brush = image.getContext('2d');
  brush.fillStyle = kind === 'marina' ? '#627caf' : '#368291';
  brush.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 950; i++) {
    const x = random() * 256, y = random() * 256;
    const width = 5 + random() * 34;
    brush.fillStyle = i % 2 ? 'rgba(193,234,242,.14)' : 'rgba(11,35,73,.12)';
    brush.fillRect(x, y, width, .5 + random() * 1.9);
    if (x + width > 256) brush.fillRect(x - 256, y, width, 1);
  }
  const map = new CanvasTexture(image);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(58, 44);
  return material('#d5e4f2', { map, roughness: .46, metalness: .26 });
}

function coastLandmarks(scene, track, circuit, bounds, random) {
  const { minX, maxX, minZ } = bounds;
  const marina = circuit.kind === 'marina';
  const sea = new Mesh(new PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), waterMaterial(circuit.kind, random));
  sea.position.set((minX + maxX) / 2, -.53, minZ);
  scene.add(sea);
  const concrete = material('#a4b1af', { map: venueMap('concrete', 2) });
  const marineSteel = material(marina ? '#c0bfde' : '#285126', { metalness: .53, roughness: .46 });
  const beacon = stripLight(marina ? '#ffe1bd' : '#ff813f');
  const pier = sceneryBatch(scene);
  const shoreline = minZ - 36;
  pier.box(concrete, [maxX - minX + 156, 1.3, 5], (minX + maxX) / 2, -.45, shoreline);
  if (marina) {
    const cream = material('#e9e4da');
    const roof = material('#35486e');
    const sail = new MeshStandardMaterial({ color: '#eee6ea', roughness: .89, side: DoubleSide });
    for (let i = 0; i < 7; i++) {
      const x = -35 + i * 40;
      const z = shoreline - 9 - random() * 15;
      pier.box(concrete, [2.7, .38, 24], x + 3.5, -.18, shoreline - 12);
      pier.box(roof, [3.1, .9, 9.5], x, .05, z);
      pier.box(cream, [2.79, .49, 8.95], x, .59, z);
      pier.cylinder(marineSteel, [.105, 7.7, .105], x, 4.5, z - .45);
      const canvas = new Mesh(new PlaneGeometry(3.9, 6.9), sail);
      const vertices = canvas.geometry.attributes.position;
      vertices.setX(1, vertices.getX(0) + .08);
      canvas.geometry.computeVertexNormals();
      canvas.position.set(x - 1.96, 4.6, z - .43);
      canvas.rotation.y = i % 2 ? .23 : -.19;
      scene.add(canvas);
    }
    const x = 132, z = shoreline - 24;
    pier.box(concrete, [25, 1, 18], x, -.37, z);
    for (let i = 0; i < 7; i++) {
      const width = 5 - .31 * i;
      pier.cylinder(i % 2 ? roof : cream, [width, 2.85, width], x, 1.4 + i * 2.83, z);
    }
    pier.cylinder(marineSteel, [5.8, .38, 5.8], x, 19.5, z);
    pier.cylinder(beacon, [3.3, 1.9, 3.3], x, 21, z);
    pier.cylinder(roof, [4.8, .9, 4.8], x, 22.4, z);
  } else {
    const hardware = material('#d9a645', { metalness: .28, map: venueMap('concrete') });
    const containerFinishes = ['#9c553a', '#34566c', '#c1ac68', '#356d60']
      .map((color) => material(color, { map: hardware.map }));
    for (let berth = 0; berth < 4; berth++) {
      const x = 79 + 70 * berth;
      const z = shoreline - 2;
      pier.box(concrete, [47, 1.5, 26], x, -.52, z);
      for (const side of [-1, 1]) pier.box(marineSteel, [2.5, 22, 2.1], x + 7 * side, 11.2, z, 0, -.14 * side);
      pier.box(marineSteel, [31, 1.9, 2.2], x + 1.8, 21.3, z);
      pier.box(hardware, [2.9, 2.6, 2.7], x - 8, 19.3, z);
      pier.box(marineSteel, [.15, 8, .17], x + 9, 16.5, z);
      pier.box(hardware, [4.7, .43, 1.7], x + 9, 12.6, z);
      pier.box(beacon, [.75, .42, .74], x - 8, 22.6, z);
      for (let stack = 0; stack < 7; stack++) {
        const cx = x - 18 + 6.1 * stack;
        const cz = z + 7 + random() * 3;
        const levels = 1 + Math.floor(random() * 3);
        for (let level = 0; level < levels; level++) {
          const cy = 1.09 + level * 2.15;
          const color = containerFinishes[Math.floor(random() * containerFinishes.length)];
          pier.box(color, [5.93, 2.08, 2.52], cx, cy, cz);
          pier.box(marineSteel, [5.93, .14, 2.61], cx, cy - 1, cz);
        }
      }
    }
    for (const fraction of circuit.tunnel) {
      const i = Math.floor(fraction * track.size);
      const [x, z] = track.point(i);
      const yaw = track.heading(i);
      pier.box(concrete, [WALL_OFFSET * 2 + 2, 1.25, 1.7], x, 6.93, z, yaw);
      for (const side of [-1, 1]) {
        const [px, pz] = track.point(i, side * (WALL_OFFSET + .46));
        pier.box(concrete, [1.55, 7.6, 1.7], px, 3.8, pz, yaw);
        pier.box(beacon, [1.65, .38, 1.79], px, 5.75, pz, yaw);
      }
    }
    const [portal, exit] = circuit.tunnel.map((f) => Math.floor(f * track.size));
    const pools = [];
    for (let i = portal + 3; i < exit; i += 7) {
      const yaw = track.heading(i);
      const [x, z] = track.point(i);
      pier.box(marineSteel, [WALL_OFFSET * 2, .14, .24], x, 6.57, z, yaw);
      for (const side of [-1, 1]) {
        const [px, pz] = track.point(i, side * (WALL_OFFSET - .09));
        const [poolX, poolZ] = track.point(i, side * 5.2);
        pools.push([poolX, poolZ, yaw, 16, 12]);
        pier.box(marineSteel, [.24, 6.32, .24], px, 3.2, pz, yaw);
        pier.box(beacon, [.30, .31, .66], px, 2.98, pz, yaw);
      }
    }
    lightPools(scene, pools, '#bcdcff', .18);
  }
  pier.flush();
}

function parkLandmarks(scene, track) {
  const parks = sceneryBatch(scene);
  const stone = material('#b0a5a1', { map: venueMap('concrete') });
  const cap = material('#657972', { metalness: .38 });
  const fabric = material('#c39d64');
  for (const fraction of [.19, .48, .73, .94]) {
    const index = Math.floor(fraction * track.size);
    const side = fraction > .5 ? -1 : 1;
    const yaw = track.heading(index);
    const [x, z] = track.point(index, side * (WALL_OFFSET + 8.5));
    parks.cylinder(stone, [12, .5, 12], x, .04, z);
    for (const step of [-5, 0, 5]) {
      const px = x + Math.sin(yaw) * step, pz = z + Math.cos(yaw) * step;
      parks.cylinder(cap, [.28, 3.2, .28], px, 1.6, pz);
      parks.cylinder(fabric, [4.1, .47, 4.1], px, 3.25, pz);
      parks.cylinder(stone, [2.2, .18, 2.2], px, .92, pz);
    }
  }
  parks.flush();
}

function trackGroup(scene, track, fraction, offset = 0) {
  const index = Math.floor(track.size * fraction);
  const [x,z] = track.point(index, offset);
  const group = new Group();
  group.position.set(x, track.heights[index], z);
  group.rotation.y = track.heading(index);
  scene.add(group);
  return group;
}

function metro(scene, track) {
  const station = trackGroup(scene, track, .144);
  const pieces = sceneryBatch(station);
  const train = new Group();
  const cars = sceneryBatch(train);
  const concrete = material('#64708c', { map: venueMap('concrete', 2) });
  const steel = material('#237aa0', { metalness:.75, roughness:.34 });
  const ceiling = stripLight('#8ae0ff');
  const stripes = stripLight('#ff79a7');
  pieces.box(concrete, [113,.79,5.7], 0, 9.25, 0);
  for (const side of [-1, 1]) {
    pieces.box(ceiling, [110,.075,.11], 0, 8.91, side * 2.21);
    pieces.box(steel, [111,.21,.23], 0, 9.70, side * 1.34);
    for (const length of [16.8,35.2,53.4]) pieces.box(concrete, [1.6,9.14,2.1], side * length, 4.58, 0);
  }
  const glass = material('#486a96', { map:venueMap('glass',2), emissive:'#688acd', emissiveIntensity:.285 });
  const trainBody = material('#99b7c9', { metalness:.56, roughness:.37 });
  for (let section = 0; section < 3; section++) {
    const x = 9.05 * section;
    cars.box(trainBody,[8.7,2.65,3.12], x,11.25,0);
    cars.box(glass,[8.3,1.03,3.2], x,11.79,0);
    cars.box(stripes,[8.5,.11,3.23], x,11.00,0);
    cars.box(steel,[5.6,.25,2.15], x,12.68,0);
  }
  pieces.flush();
  cars.flush();
  station.add(train);
  const billboard = new Mesh(new PlaneGeometry(12,4.9),
    new MeshStandardMaterial({ map:venueMap('orbital'), emissive:'#aa71c9', emissiveIntensity:.45 }));
  billboard.position.set(11.2, 13.6, -2.86);
  billboard.rotation.y = Math.PI;
  station.add(billboard);
  return (time) => { train.position.x = (time * 5.3 + 41) % 151 - 80; };
}

function cliffArch(scene,track) {
  const bridge = trackGroup(scene,track,.181);
  const crown = [[-22,-1,0],[-18,8,-1],[-11,15,1],[0,17.5,1.8],[10,16,1],[18,8,-1.3],[22,-1,0]];
  const geology = new CatmullRomCurve3(crown.map((p) => new Vector3(...p)));
  const geometry = new TubeGeometry(geology, 46, 3.6, 11, false);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    vertices.setXYZ(i,x+Math.sin(y*1.4)*.31,y+Math.sin(x*1.7+z)*.44,z+Math.cos(x*2.1-y)*.42);
  }
  geometry.computeVertexNormals();
  bridge.add(new Mesh(geometry,material('#dcc4a7',{ map:venueMap('sandstone',4,1) })));
  const barrier = sceneryBatch(bridge);
  const rubber = material('#2b2527',{ map:venueMap('concrete',.75) });
  for (const side of [-1,1]) for (let i = 0; i < 18; i++) {
    for (let j = 0; j < 3; j++) barrier.cylinder(rubber,[1.01,.31,1.01],side * (WALL_OFFSET + .7), j*.31+.15,i*.79-7.3);
  }
  barrier.flush();
}

function desertFlags(scene, track) {
  const billows = [];
  for (const part of [.101,.23,.68,.91]) {
    const camp = trackGroup(scene,track,part,WALL_OFFSET+3.8);
    const poles = sceneryBatch(camp);
    const steel = material('#9e6053', { roughness:.52, metalness:.36 });
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 4.5;
      const flag = new Mesh(new PlaneGeometry(2.8,1.34),
        new MeshStandardMaterial({ map:venueMap(i % 2 ? 'veloforge' : 'orbital'), side:DoubleSide, roughness:.82 }));
      flag.position.set(-1.36,5.28,z);
      camp.add(flag);
      billows.push(flag);
      poles.cylinder(steel,[.13,6.1,.13],0,3.05,z);
    }
    poles.flush();
  }
  return (time) => { for (const [index, flag] of billows.entries()) flag.rotation.y = .15 + .38 * Math.sin(time * 2.2 + index); };
}

export function buildLandmarks(scene, track, circuit, bounds) {
  const random = seededRandom(circuit.seed * 263);
  if (circuit.kind === 'street') {
    cityBlocks(scene, track, random);
    return metro(scene, track);
  }
  if (circuit.kind === 'marina' || circuit.kind === 'port') coastLandmarks(scene, track, circuit, bounds, random);
  if (circuit.kind === 'park') parkLandmarks(scene, track);
  if (circuit.kind === 'canyon') cliffArch(scene, track);
  if (circuit.kind === 'dunes') return desertFlags(scene, track);
  if (circuit.kind === 'mountain') {
    const huts = sceneryBatch(scene);
    const stone = material('#a1a49b', { map: venueMap('alpine') });
    const roof = material('#8d3f3d', { map: venueMap('concrete') });
    for (const fraction of [.28, .48, .73]) {
      const index = Math.floor(fraction * track.size);
      const y = track.heights[index];
      const [x, z] = track.point(index, WALL_OFFSET + 7.5);
      const yaw = track.heading(index);
      huts.box(stone, [10, 7.5, 13], x, y + .15, z, yaw);
      for (const side of [-1, 1]) huts.box(roof, [6.15, .46, 14],
        x + side * Math.cos(yaw) * 2.66, y + 4.85, z - side * Math.sin(yaw) * 2.66, yaw, -side * .35);
    }
    huts.flush();
  }
}
