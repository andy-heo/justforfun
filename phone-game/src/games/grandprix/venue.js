import {
  BoxGeometry, CanvasTexture, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { angle } from './physics.js';
import { WALL_OFFSET } from './track.js';
import { seededRandom } from './materials.js';
import { venueMap } from './venue-art.js';

const SIGN_ART = ['veloforge', 'kitewave', 'orbital'];

export function fenceMaterial(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const brush = canvas.getContext('2d');
  brush.strokeStyle = kind === 'street' ? '#627185' : '#56636b';
  brush.lineWidth = 1.05;
  for (const slope of [-1, 1]) {
    brush.beginPath();
    for (let i = -128; i <= 256; i += 16) {
      brush.moveTo(i, 0);
      brush.lineTo(i + slope * 128, 128);
    }
    brush.stroke();
  }
  brush.fillStyle = '#76838b';
  brush.fillRect(0, 38, 128, 2);
  brush.fillRect(0, 75, 128, 2);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  return new MeshBasicMaterial({ map, alphaTest: .28, side: DoubleSide });
}

function signMaterial(name) {
  const map = venueMap(name, 1, .64);
  map.offset.y = .18;
  return new MeshStandardMaterial({ color: '#ebeff2', roughness: .76, map, side: DoubleSide });
}

const structure = (color, roughness = .7, metalness = .14) => new MeshStandardMaterial({ color, roughness, metalness });
function at(track, index, offset) {
  const group = new Group();
  const [x, z] = track.point(index, offset);
  group.position.set(x, track.heights[index], z);
  group.rotation.y = track.heading(index);
  return group;
}

function building(parent) {
  const parts = new Map();
  return {
    box(material, w, h, d, x, y, z, slope = 0) {
      const geom = new BoxGeometry(w, h, d).rotateZ(slope).translate(x, y, z);
      if (!parts.has(material)) parts.set(material, []);
      parts.get(material).push(geom);
    },
    build() {
      for (const [material, geometries] of parts) {
        const mesh = new Mesh(mergeGeometries(geometries), material);
        geometries.forEach((geom) => geom.dispose());
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
    }
  };
}

export function buildVenue(scene, track, circuit, start) {
  const steel = structure('#465467', .37, .67);
  const concrete = structure('#Babdc2');
  concrete.map = venueMap('concrete');
  const glass = structure('#7799b2', .32, .44);
  glass.map = venueMap('glass', 2);
  const dark = structure('#303643');
  const paint = structure(circuit.wall, .43, .3);
  const sponsors = SIGN_ART.map(signMaterial);
  const signs = sponsors.map((_, i) => sponsors[(i + circuit.seed) % sponsors.length]);
  const indexAt = (fraction) => Math.floor(fraction * track.size);
  const next = seededRandom(circuit.seed * 47);
  const transform = new Matrix4();

  const pit = at(track, track.size - 13, WALL_OFFSET + 9);
  const garage = building(pit);
  garage.box(concrete, 14, 5, 69, 0, 2.5, 7);
  garage.box(concrete, 15, .3, 71, .2, 5.2, 7);
  garage.box(glass, 10, 2.9, 62, .7, 6.75, 7);
  garage.box(steel, 13.5, .45, 66, .8, 8.2, 7, -.02);
  garage.box(paint, .23, .6, 68, 7.05, 4.82, 7);
  for (let i = 0; i < 13; i++) {
    const z = -23 + i * 4.8;
    garage.box(dark, .15, 2.95, 4.08, 7.05, 1.55, z);
    for (let j = 0; j < 8; j++) garage.box(steel, .15, .035, 4, 7.14, j * .35 + .34, z);
    garage.box(steel, .16, 2.9, .115, 5.76, 6.66, z);
    garage.box(concrete, .2, .055, 4.5, 5.77, 7.22, z + 2);
    garage.box(paint, .12, .36, 1.35, 7.2, 3.19, z);
  }
  garage.build();
  scene.add(pit);

  const stand = at(track, track.size - 13, -WALL_OFFSET - 9);
  const seating = building(stand);
  for (let i = 0; i < 8; i++) {
    seating.box(1 === i % 2 ? paint : concrete, 1.05, .55 + i * .52, 59, i * .87 - 3.1, (.55 + i * .52) / 2, 5);
  }
  for (const z of [-24, -12, 0, 12, 24, 34]) {
    seating.box(steel, .26, 7.3, .28, 4, 3.65, z);
    seating.box(steel, 10.1, .21, .23, .5, 7.05, z, -.15);
  }
  seating.box(concrete, 11.7, .17, 61, .2, 7.6, 5, -.15);
  seating.box(paint, .19, .44, 61, -5.54, 8.32, 5);
  seating.build();
  const crowdMap = venueMap('crowd', 3, .48);
  crowdMap.offset.y = .25;
  const crowd = new Mesh(new PlaneGeometry(58, 8.18),
    new MeshStandardMaterial({ map: crowdMap, side: DoubleSide, roughness: .91 }));
  crowd.rotation.set(-1.04, -Math.PI / 2, 0, 'YXZ');
  crowd.position.set(-.1, 2.7, 5);
  stand.add(crowd);
  scene.add(stand);

  const startSign = new Mesh(new PlaneGeometry(6.75, 1.1), signs[0]);
  startSign.position.set(-6.48, 7.61, -.59);
  startSign.rotation.y = Math.PI;
  const otherSign = startSign.clone();
  otherSign.position.x = 6.48;
  otherSign.material = signs[1];
  start.add(startSign, otherSign);

  const poles = new InstancedMesh(new BoxGeometry(.085, 3.42, .12), steel, Math.ceil(track.size / 4) * 2);
  let pole = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < track.size; i += 4) {
      const [x, z] = track.point(i, side * (WALL_OFFSET + .18));
      poles.setMatrixAt(pole++, transform.makeRotationY(track.heading(i)).setPosition(x, track.heights[i] + 1.71, z));
    }
  }
  scene.add(poles);

  for (let i = 0; i < 10; i++) {
    const side = i % 3 ? 1 : -1;
    const point = indexAt(.065 + i * .089);
    const display = at(track, point, side * (WALL_OFFSET + .30));
    const board = new Mesh(new PlaneGeometry(7.8, 1.8), signs[i % signs.length]);
    board.position.y = 2.22;
    board.rotation.y = Math.PI / 2;
    display.add(board);
    if (i % 3 === 1) {
      const marshal = building(display);
      marshal.box(dark, 2, 2.65, 3.8, side * -1.45, 1.33, 3.8);
      marshal.box(glass, 2.01, .6, 3.81, side * -1.45, 1.95, 3.8);
      marshal.box(paint, 2.6, .3, 4.3, side * -1.45, 2.75, 3.8, -.1);
      marshal.build();
    }
    scene.add(display);
  }

  for (const fraction of [.29, .64]) {
    const gantry = at(track, indexAt(fraction), 0);
    const beam = building(gantry);
    for (const sign of [-1, 1]) beam.box(steel, .4, 6.5, .45, sign * (WALL_OFFSET + .45), 3.25, 0);
    beam.box(steel, WALL_OFFSET * 2 + 1.4, .6, .45, 0, 6.23, 0);
    beam.build();
    const board = new Mesh(new PlaneGeometry(12, 1.8), signs[fraction > .5 ? 2 : 1]);
    board.position.set(0, 6.5, -.3);
    board.rotation.y = Math.PI;
    gantry.add(board);
    scene.add(gantry);
  }

  const skid = document.createElement('canvas');
  skid.width = 32;
  skid.height = 96;
  const brush = skid.getContext('2d');
  for (let i = 0; i < 430; i++) {
    const x = next() * 32, y = next() * 96;
    brush.fillStyle = `rgba(21,24,28,${.14 * Math.sin(y / 96 * Math.PI) * Math.sin(x / 32 * Math.PI)})`;
    brush.fillRect(x, y, 1 + next() * 3, 5 + next() * 9);
  }
  const trailGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const trail = new InstancedMesh(trailGeometry, new MeshBasicMaterial({ map: new CanvasTexture(skid),
    transparent: true, depthWrite: false, opacity: .65 }), 170);
  let marks = 0;
  for (let i = 4; i < track.size && marks < trail.count; i += 3) {
    const bend = angle(track.heading((i + 8) % track.size) - track.heading((i - 4 + track.size) % track.size));
    if (Math.abs(bend) < .14 || next() < .4) continue;
    const [x, z] = track.point(i, -Math.sign(bend) * (2 + next() * 2.8));
    transform.makeScale(.46 + next() * .4, 1, 4 + next() * 11);
    transform.premultiply(new Matrix4().makeRotationY(track.heading(i) + next() * .16 - .08)).setPosition(x, track.heights[i] + .084, z);
    trail.setMatrixAt(marks++, transform);
  }
  trail.count = marks;
  scene.add(trail);
}
