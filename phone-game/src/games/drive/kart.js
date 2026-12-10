import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, surface } from './materials.js';
import { drivers } from './garage.js';
import { kartBody } from './kart-bodies.js';
import { exhaustFlame, magneticBubble } from './kart-fx.js';

const sphere = new THREE.SphereGeometry(1, 18, 12);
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
    stripe: surface('#f1e5ca',{ type:'metal', roughness:.42, clearcoat:.26 }),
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
  const torso = new THREE.Group();
  torso.position.set(0,.87,-.23);
  const head = new THREE.Group();
  head.position.set(0,.72,-.02);
  torso.add(head);
  batch(torso,[[sphere,mats.fabric,0,.24,0,.37,.38,.30]]);
  const pieces = [
    [sphere,fur,0,.04,0,.37,.34,.33], [sphere,light,0,-.065,.245,.27,.19,.135],
    [sphere,mats.glass,-.128,.085,.29,.042,.057,.039],[sphere,mats.glass,.128,.085,.29,.042,.057,.039]
  ];
  const solos = new THREE.ConeGeometry(.9,1.8,11);
  const ears = [], arms = [];
  for (const x of [-1,1]) {
    const arm = new THREE.Group();
    arm.position.set(x*.30,.26,.08);
    batch(arm,[[sphere,mats.fabric,x*.08,-.02,.18,.13,.133,.24],[sphere,fur,x*.03,-.005,.35,.108,.067,.085]]);
    torso.add(arm);
    arms.push(arm);
    if (['point','long','round','owl'].includes(shape)) {
      const ear = new THREE.Group();
      ear.position.set(x*(shape === 'long' ? .18 : .25),.25,-.03);
      const tuft = {
        point:[[solos,fur,0,.085,0,.17,.22,.12],[solos,light,x*.01,.085,.065,.075,.135,.06]],
        long:[[sphere,fur,0,.22,-.006,.11,.25,.092],[sphere,dark,0,.248,.063,.055,.176,.024]],
        round:[[sphere,dark,0,.03,0,.15,.14,.101],[sphere,fur,0,.03,.075,.084,.084,.027]],
        owl:[[solos,fur,0,.07,-.012,.115,.14,.08]]
      };
      batch(ear,tuft[shape]);
      head.add(ear);
      ears.push(ear);
    }
    if (shape === 'eyes') pieces.push([sphere,fur,x*.20,.26,.10,.155,.145,.15],[sphere,light,x*.2,.27,.21,.098,.087,.06],
      [sphere,mats.glass,x*.2,.27,.252,.039,.052,.035]);
    if (shape === 'owl') pieces.push([sphere,light,x*.134,.08,.258,.139,.15,.103],[sphere,mats.glass,x*.134,.086,.347,.047,.065,.036],
    );
    if (avatar === 'panda') pieces.push([sphere,dark,x*.131,.083,.288,.097,.11,.049],[sphere,mats.glass,x*.13,.082,.334,.043,.055,.032]);
  }
  if (shape === 'beak' || shape === 'owl') pieces.push([sphere,dark,0,-.075,.36,.093,.067,.11]);
  else pieces.push([sphere,dark,0,-.036,.365,.065,.045,.056]);
  const tail = new THREE.Group();
  tail.position.set(0,.12,-.24);
  const tails = {
    fox:[[sphere,fur,0,0,-.23,.22,.15,.29],[sphere,light,0,.04,-.40,.15,.123,.18]],
    rabbit:[[sphere,light,0,.03,-.14,.14,.14,.15]],
    cat:[[sphere,fur,0,.04,-.23,.088,.11,.26]]
  };
  if (tails[avatar]) batch(tail,tails[avatar]);
  torso.add(tail);
  batch(head,pieces);
  solos.dispose();
  return { torso,head,ears,arms,tail };
}

export function createKartModel(color, number, mats, halo, avatar, style = 1) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = mats.paint.clone();
  paint.color.set(color);
  const { rubber, fabric } = mats;
  const parts = kartBody(style,mats,paint);
  batch(body, [
    ...parts.pieces,
    [sphere,fabric,0,.77,-.23,.46,.27,.37],
    [sphere,rubber,0,1.15,.35,.31,.10,.17]
  ]);
  const driver = plushDriver(avatar,mats);
  body.add(driver.torso);
  parts.owned.forEach(geometry => geometry.dispose());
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
  badge.position.set(...parts.rear);
  badge.rotation.y = Math.PI;
  body.add(badge);
  const bonnet = new THREE.Mesh(new THREE.PlaneGeometry(.72,.36), badgeMat);
  bonnet.position.set(...parts.bonnet);
  bonnet.rotation.x = -Math.PI / 2;
  body.add(bonnet);

  const wheels = [];
  const pivots = [];
  for (const [axle,z] of [parts.tyres.front,parts.tyres.rear].entries()) for (const side of [-1,1]) {
    const wheel = new THREE.Group(), pivot = new THREE.Group();
    wheel.scale.set(...parts.tyres.sizes[axle]);
    pivot.position.set(side*parts.tyres.x,.46*wheel.scale.y,z);
    root.add(pivot);
    pivot.add(wheel);
    wheels.push(wheel);
    pivots.push(pivot);
  }

  const { group:jet, flame, flare:glow } = exhaustFlame(parts.nozzles,halo);
  body.add(jet);
  const guard = magneticBubble();
  root.add(guard);
  jet.visible = guard.visible = false;
  return { root, body, driver, wheels, pivots, jet, flame, glow, guard };
}
