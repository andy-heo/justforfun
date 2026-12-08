import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, surface } from './materials.js';

const round = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
const sphere = new THREE.SphereGeometry(1, 18, 12);
const axle = new THREE.CylinderGeometry(.1, .1, 1, 10).rotateZ(Math.PI / 2);
const tyre = new THREE.LatheGeometry([
  [.19,-.32],[.30,-.32],[.40,-.27],[.46,-.18],[.48,-.11],[.48,.12],
  [.45,.22],[.39,.29],[.29,.31],[.19,.31],[.19,-.32]
].map(p => new THREE.Vector2(...p)), 20).rotateZ(Math.PI / 2);
const hub = new THREE.CylinderGeometry(.27,.27,.6,16,1,false).rotateZ(Math.PI / 2);
const spoke = new THREE.BoxGeometry(.032,.095,.39);
const rays = [0,1.06,2.1].map(angle => spoke.clone().rotateX(angle));
spoke.dispose();
const rotor = new THREE.CylinderGeometry(.11,.11,.68,12).rotateZ(Math.PI / 2);

export function kartMaterials() {
  return {
    paint: surface('#f6f0df', { type: 'metal', roughness: .36, metalness: .35, clearcoat: .85 }),
    chassis: surface('#374047', { type: 'metal', roughness: .54, metalness: .72 }),
    rim: surface('#aaaeb6', { type: 'metal', roughness: .35, metalness: .82 }),
    rubber: surface('#35353a', { type: 'rubber', roughness: .92 }),
    fabric: surface('#35394a', { type: 'fabric', roughness: 1 }),
    glass: surface('#243852', { type: 'metal', roughness: .22, metalness: .4, clearcoat: 1 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#ffd3a2', emissive: '#ff561f', emissiveIntensity: 2.8 }),
    exhaust: new THREE.MeshStandardMaterial({ color: '#78e5ff', emissive: '#48bfff', emissiveIntensity: 3.8 })
  };
}

function batch(group, pieces) {
  const materials = new Map();
  for (const [geom, material, x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0] of pieces) {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.scale(sx, sy, sz).rotateY(yaw).translate(x, y, z);
    if (!materials.has(material)) materials.set(material, []);
    materials.get(material).push(g);
  }
  for (const [mat, geometries] of materials) {
    const combined = mergeGeometries(geometries);
    const mesh = new THREE.Mesh(combined, mat);
    mesh.castShadow = true;
    group.add(mesh);
    geometries.forEach(g => g.dispose());
  }
}

export function createWheelSet(scene, count, { rubber, chassis, rim }) {
  const prototype = new THREE.Group();
  batch(prototype, [
    [tyre,rubber,0,0,0],[hub,chassis,0,0,0],[rotor,rim,0,0,0],
    ...[-.31,.31].flatMap(side => rays.map(ray => [ray,rim,side,0,0]))
  ]);
  const meshes = prototype.children.map(({ geometry, material }) => {
    const mesh = new THREE.InstancedMesh(geometry,material,count * 4);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  return racers => {
    racers.forEach(({ look },i) => {
      look.root.updateMatrixWorld(true);
      look.wheels.forEach((wheel,j) => {
        for (const mesh of meshes) mesh.setMatrixAt(i * 4 + j,wheel.matrixWorld);
      });
    });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  };
}

export function createKartModel(color, number, mats, halo) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = mats.paint.clone();
  paint.color.set(color);
  const { rubber, chassis, rim, fabric, glass, lamp, exhaust } = mats;
  const style = number % 3;
  const front = round(style === 0 ? 1.69 : 1.46,style === 1 ? .52 : .43,1.35,.20);
  const bumper = round(2.17,.28,.33,.135);
  const deck = round(1.94,.39,2.86,.17);
  const sill = round(.52,.47,1.82,.15);
  const rear = round(style === 2 ? 1.43 : 1.55,style === 0 ? .69 : .60,.7,.19);
  const lampBar = round(.41,.125,.10,.05);
  const fin = round(style === 1 ? 1.08 : 1.45,.12,style === 2 ? .24 : .45,.055);
  batch(body, [
    [deck,chassis,0,.45,-.05],[bumper,chassis,0,.43,1.49],[bumper,chassis,0,.43,-1.52],
    [front,paint,0,.73,.75],[rear,paint,0,.72,-1.08],
    [sill,paint,-.89,.66,-.01],[sill,paint,.89,.66,-.01],
    [fin,paint,0,1.17,-1.18],[axle,rim,0,.48,.92,2.46,1,1],[axle,rim,0,.48,-1.04,2.46,1,1],
    [lampBar,lamp,-.51,.76,-1.443],[lampBar,lamp,.51,.76,-1.443],
    [sphere,fabric,0,.83,-.2,.52,.38,.39],[sphere,fabric,0,1.13,-.26,.36,.39,.30],
    [sphere,paint,0,1.58,-.24,.325,style === 2 ? .31 : .34,.31],[sphere,glass,0,1.57,-.031,.279,.153,.13],
    [sphere,glass,.285,1.59,-.24,.067,.124,.11],[sphere,glass,-.285,1.59,-.24,.067,.124,.11],
    [sphere,fabric,-.39,1.12,.19,.13,.14,.27],[sphere,fabric,.39,1.12,.19,.13,.14,.27],
    [sphere,rubber,0,1.16,.32,.31,.10,.17],[sphere,rim,-.62,.54,-1.48,.14,.14,.17],
    [sphere,rim,.62,.54,-1.48,.14,.14,.17]
  ]);
  [front, bumper, deck, sill, rear, lampBar, fin].forEach(geometry => geometry.dispose());
  const livery = canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#171b27';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#fff6dc';
    ctx.font = '900 84px system-ui';
    ctx.fillText(String(number).padStart(2, '0'), 15, 91);
    ctx.font = '900 19px system-ui';
    ctx.fillText('SPARK', 139, 59);
    ctx.fillText('WORKS', 139, 82);
  });
  const badgeMat = new THREE.MeshStandardMaterial({ map: livery, roughness: .65 });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(.72,.36), badgeMat);
  badge.position.set(0,.78,-1.438);
  badge.rotation.y = Math.PI;
  body.add(badge);
  const bonnet = new THREE.Mesh(new THREE.PlaneGeometry(.72,.36), badgeMat);
  bonnet.position.set(0,style === 1 ? .993 : .948,.79);
  bonnet.rotation.x = -Math.PI / 2;
  body.add(bonnet);

  const wheels = [];
  const pivots = [];
  for (const z of [.97,-.99]) for (const x of [-1.14,1.14]) {
    const wheel = new THREE.Group(), pivot = new THREE.Group();
    pivot.position.set(x,.48,z);
    root.add(pivot);
    pivot.add(wheel);
    wheels.push(wheel);
    if (z > 0) pivots.push(pivot);
  }

  const jet = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), exhaust);
  jet.position.set(0,.43,-1.75);
  jet.scale.set(.29,.24,.54);
  body.add(jet);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#36c7ff',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .8 }));
  glow.position.copy(jet.position);
  glow.scale.set(3,2,1);
  body.add(glow);
  const guard = new THREE.Mesh(new THREE.IcosahedronGeometry(1.82, 1),
    new THREE.MeshBasicMaterial({ color: '#65e7f3', wireframe: true, transparent: true, opacity: .35, depthWrite: false }));
  guard.position.y = .74;
  root.add(guard);
  return { root, body, wheels, pivots, jet, glow, guard };
}
