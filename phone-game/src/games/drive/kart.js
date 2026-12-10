import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, surface } from './materials.js';
import { drivers } from './garage.js';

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
const zero = new THREE.Vector3();

export function kartMaterials() {
  const fabric = surface('#35394a', { type: 'fabric', roughness: 1 });
  const wool = surface('#ede2d5', { type: 'fabric', roughness: .92 });
  const pelts = new Map();
  for (const color of new Set(Object.values(drivers).flatMap(driver => driver.slice(0,3)))) {
    const material = wool.clone();
    material.color.set(color);
    pelts.set(color, material);
  }
  return {
    paint: surface('#f6f0df', { type: 'metal', roughness: .36, metalness: .35, clearcoat: .85 }),
    chassis: surface('#374047', { type: 'metal', roughness: .54, metalness: .72 }),
    rim: surface('#aaaeb6', { type: 'metal', roughness: .35, metalness: .82 }),
    rubber: surface('#35353a', { type: 'rubber', roughness: .92 }),
    fabric,
    glass: surface('#243852', { type: 'metal', roughness: .22, metalness: .4, clearcoat: 1 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#ffd3a2', emissive: '#ff561f', emissiveIntensity: 2.8 }),
    exhaust: new THREE.MeshBasicMaterial({ color:'#b6f9ff', transparent:true, opacity:.93, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false }),
    ...Object.fromEntries(pelts)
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
        if (!look.root.visible) wheel.matrixWorld.scale(zero);
        for (const mesh of meshes) mesh.setMatrixAt(i * 4 + j,wheel.matrixWorld);
      });
    });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  };
}

function plushDriver(avatar, mats) {
  const [coat, cream, trim, shape] = drivers[avatar] ?? drivers.fox;
  const [fur, light, dark] = [mats[coat],mats[cream],mats[trim]];
  const group = new THREE.Group();
  group.position.set(0,1.55,-.25);
  const pieces = [
    [sphere,fur,0,.04,0,.37,.34,.33], [sphere,light,0,-.065,.245,.27,.19,.135],
    [sphere,mats.glass,-.128,.085,.29,.042,.057,.039],[sphere,mats.glass,.128,.085,.29,.042,.057,.039]
  ];
  const solos = new THREE.ConeGeometry(.9,1.8,11);
  for (const x of [-1,1]) {
    if (shape === 'point') pieces.push([solos,fur,x*.25,.34,-.01,.17,.22,.12],[solos,light,x*.26,.34,.067,.075,.135,.06]);
    if (shape === 'long') pieces.push([sphere,fur,x*.18,.44,-.06,.11,.25,.092],[sphere,dark,x*.18,.47,.014,.055,.176,.024]);
    if (shape === 'round') pieces.push([sphere,dark,x*.27,.27,-.02,.15,.14,.101],[sphere,fur,x*.27,.27,.061,.084,.084,.027]);
    if (shape === 'eyes') pieces.push([sphere,fur,x*.20,.26,.10,.155,.145,.15],[sphere,light,x*.2,.27,.21,.098,.087,.06],
      [sphere,mats.glass,x*.2,.27,.252,.039,.052,.035]);
    if (shape === 'owl') pieces.push([sphere,light,x*.134,.08,.258,.139,.15,.103],[sphere,mats.glass,x*.134,.086,.347,.047,.065,.036],
      [solos,fur,x*.26,.32,-.045,.115,.14,.08]);
    if (avatar === 'panda') pieces.push([sphere,dark,x*.131,.083,.288,.097,.11,.049],[sphere,mats.glass,x*.13,.082,.334,.043,.055,.032]);
  }
  if (shape === 'beak' || shape === 'owl') pieces.push([sphere,dark,0,-.075,.36,.093,.067,.11]);
  else pieces.push([sphere,dark,0,-.036,.365,.065,.045,.056]);
  if (avatar === 'fox') pieces.push([sphere,fur,0,-.56,-.47,.22,.15,.30],[sphere,light,0,-.57,-.65,.15,.123,.19]);
  if (avatar === 'rabbit') pieces.push([sphere,light,0,-.51,-.39,.14,.14,.15]);
  if (avatar === 'cat') pieces.push([sphere,fur,0,-.54,-.51,.09,.11,.26]);
  batch(group,pieces);
  solos.dispose();
  return group;
}

export function createKartModel(color, number, mats, halo, avatar, style = 1) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = mats.paint.clone();
  paint.color.set(color);
  const { rubber, chassis, rim, fabric, glass, lamp, exhaust } = mats;
  const front = round([1.59,1.36,1.78][style],[.44,.52,.47][style],[1.56,1.28,1.32][style],.20);
  const bumper = round(2.17,.28,.33,.135);
  const deck = round(1.94,.39,2.86,.17);
  const sill = round(.52,.47,1.82,.15);
  const rear = round([1.63,1.46,1.82][style],[.60,.53,.72][style],.73,.19);
  const lampBar = round(.41,.125,.10,.05);
  const fin = round([1.86,1.16,1.56][style],.12,style === 2 ? .27 : .45,.055);
  batch(body, [
    [deck,chassis,0,.45,-.05],[bumper,chassis,0,.43,1.49],[bumper,chassis,0,.43,-1.52],
    [front,paint,0,.73,.75],[rear,paint,0,.72,-1.08],
    [sill,paint,-.89,.66,-.01],[sill,paint,.89,.66,-.01],
    [fin,paint,0,style === 0 ? 1.26 : 1.17,-1.18],[axle,rim,0,.48,.92,2.46,1,1],[axle,rim,0,.48,-1.04,2.46,1,1],
    [lampBar,lamp,-.51,.76,-1.443],[lampBar,lamp,.51,.76,-1.443],
    [sphere,fabric,0,.83,-.2,.52,.38,.39],[sphere,fabric,0,1.13,-.26,.36,.39,.30],
    [sphere,fabric,-.39,1.12,.19,.13,.14,.27],[sphere,fabric,.39,1.12,.19,.13,.14,.27],
    [sphere,rubber,0,1.16,.32,.31,.10,.17],[sphere,rim,-.62,.54,-1.48,.14,.14,.17],
    [sphere,rim,.62,.54,-1.48,.14,.14,.17]
  ]);
  const head = plushDriver(avatar,mats);
  body.add(head);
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

  const flame = new THREE.ConeGeometry(.24,2.4,9).translate(0,1.19,0).rotateX(-Math.PI/2);
  const jet = new THREE.Group();
  jet.position.set(0,.54,-1.58);
  for (const x of [-.62,.62]) {
    const cone = new THREE.Mesh(flame,exhaust);
    cone.position.x = x;
    jet.add(cone);
  }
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
  return { root, body, head, wheels, pivots, jet, glow, guard };
}
