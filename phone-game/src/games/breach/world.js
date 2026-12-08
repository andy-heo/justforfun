import {
  AmbientLight, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, DoubleSide, Fog, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderer
} from 'three';
import { FLOORS, travelTime } from './rules.js';

const THEMES = [
  { sky: 0x1e3644, floor: 0x53666e, wall: 0x6e8585, trim: 0x63f5cf, panel: 0x213b46 },
  { sky: 0x242d4f, floor: 0x46516c, wall: 0x535c79, trim: 0x81a7ff, panel: 0x26283f },
  { sky: 0x241d38, floor: 0x403d56, wall: 0x594b65, trim: 0xf88dd9, panel: 0x272236 },
  { sky: 0x406d8a, floor: 0x586d7b, wall: 0x4a667b, trim: 0xffdda2, panel: 0x263e56 }
];

const shade = new Map();
const unitBox = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(.5, .5, 1, 8);
const sphere = new IcosahedronGeometry(.5, 0);
const antenna = new ConeGeometry(.10, .67, 6);
const shadowGeometry = new CircleGeometry(1, 24);
const shadowMaterial = new MeshBasicMaterial({ color: 0x101926, transparent: true, opacity: .44, depthWrite: false });

function material(color, light = false) {
  const key = `${color}:${light}`;
  if (!shade.has(key)) {
    shade.set(key, light ? new MeshBasicMaterial({ color }) : new MeshStandardMaterial({ color, flatShading: true, roughness: .78 }));
  }
  return shade.get(key);
}

function mesh(geometry, parent, color, x, y, z, sx, sy, sz, light) {
  const item = new Mesh(geometry, material(color, light));
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  parent.add(item);
  return item;
}

const box = (parent, ...settings) => mesh(unitBox, parent, ...settings);
const tube = (parent, ...settings) => mesh(cylinder, parent, ...settings);
const crystal = (parent, ...settings) => mesh(sphere, parent, ...settings);

function shadow(parent, x, z, width, depth) {
  const disk = new Mesh(shadowGeometry, shadowMaterial);
  disk.position.set(x, .013, z);
  disk.rotation.x = -Math.PI / 2;
  disk.scale.set(width, depth, 1);
  parent.add(disk);
}

function sign(parent, x, y, z, title, number, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  const tint = `#${accent.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = '#15222f';
  ctx.fillRect(0, 0, 768, 180);
  ctx.strokeStyle = tint;
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 762, 174);
  ctx.fillStyle = tint;
  ctx.fillRect(25, 28, 142, 124);
  ctx.fillStyle = '#15222f';
  ctx.font = 'bold 72px monospace';
  ctx.fillText(number, 42, 115);
  ctx.fillStyle = tint;
  ctx.font = 'bold 63px sans-serif';
  ctx.fillText(title, 198, 115);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const panel = new Mesh(new PlaneGeometry(5.45, 1.28), new MeshBasicMaterial({ map: texture, side: DoubleSide }));
  panel.position.set(x, y, z);
  panel.userData.sign = true;
  parent.add(panel);
}

function plant(group, x, z) {
  tube(group, 0x253847, x, .28, z, .86, .56, .86);
  tube(group, 0x708789, x, .52, z, .94, .16, .94);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const leaf = crystal(group, i % 2 ? 0x40897c : 0x65ac8d, x + Math.cos(a) * .3, .77 + i * .08, z + Math.sin(a) * .27, .38, 1.03, .36);
    leaf.rotation.set(Math.sin(a) * .6, a, Math.cos(a) * .6);
  }
}

function desk(group, x, z, theme, reception) {
  const width = reception ? 3.4 : 1.95;
  const depth = reception ? 1.15 : 1.05;
  for (const end of [-1, 1]) {
    box(group, theme.panel, x + end * (width / 2 - .13), .46, z, .14, .92, depth);
  }
  box(group, reception ? 0x9e9986 : 0x8796a6, x, .94, z, width, .12, depth);
  box(group, theme.panel, x, .48, z - depth * .38, width - .18, .83, .16);
  box(group, theme.trim, x, .82, z - depth * .47, width - .28, .036, .03, true);
  const mx = x + width / 4;
  box(group, theme.panel, mx, 1.22, z, .11, .49, .13);
  box(group, theme.panel, mx, 1.46, z, .70, .45, .08);
  box(group, theme.trim, mx, 1.47, z + .048, .59, .32, .012, true);
  box(group, 0xabb3c3, mx - .82, 1.015, z + .18, .40, .04, .27);
  shadow(group, x, z, width * .56, depth * .65);
}

function rack(group, x, z, n, theme) {
  box(group, 0x191d30, x, 1.42, z, 1.42, 2.84, .92);
  box(group, 0x384158, x, 2.83, z, 1.51, .14, 1);
  for (let i = 0; i < 9; i++) {
    const y = .34 + i * .25;
    box(group, 0x393b50, x, y, z + .47, 1.22, .19, .055);
    box(group, 0x1e233b, x + .22, y, z + .51, .52, .055, .016);
    box(group, (i + n) % 3 ? 0x70f3d4 : theme.trim, x - .39, y, z + .51, .13, .041, .016, true);
  }
  for (const side of [-1, 1]) box(group, theme.trim, x + side * .66, 1.66, z + .49, .036, 1.9, .018, true);
}

function city(group) {
  const sun = new Mesh(new CircleGeometry(5.4, 44), material(0xffcf91, true));
  sun.position.set(21, 17, -78);
  group.add(sun);
  for (let i = 0; i < 25; i++) {
    const x = (i - 12) * 4.5;
    const z = -38 - (i % 4) * 7;
    const height = 4 + (i * 41 % 13);
    const width = 3 + i % 3 * .6;
    const top = -5 + height * .72;
    const color = [0x38556f, 0x54758a, 0x2b465e, 0x455d79][i % 4];
    box(group, color, x, top - height / 2, z, width, height, 3.2);
    box(group, color, x, top + .22, z, width * .86, .44, 2.55);
    for (let j = 0; j < 5; j++) {
      if ((i * 7 + j * 3) % 8 >= 5) continue;
      box(group, j % 3 ? 0x75949e : 0xd3b08e, x, top - 1.3 - j * 1.18, z + 1.615, width * .69, .12, .02, true);
    }
    if (i % 5 === 1) tube(group, 0x34495d, x, top + 1.35, z, .065, 2.3, .065);
  }
}

function buildFloor(index) {
  const t = THEMES[index];
  const set = new Group();
  const roof = index === 3;
  box(set, t.floor, 0, -.153, -5, 20, .3, 47);
  for (let z = -26; z <= 17; z += 2) {
    box(set, t.panel, 0, .002, z, 19.7, .006, .02);
  }
  for (let x = -8; x <= 8; x += 2) box(set, t.panel, x, .003, -4, .021, .007, 44);
  for (const side of [-1, 1]) {
    box(set, t.panel, side * 7.55, .014, -5, .48, .018, 45);
    box(set, t.trim, side * 7.35, .025, -5, .065, .015, 45, true);
    if (roof) {
      box(set, t.wall, side * 9.75, .44, -8, .4, .9, 38);
      box(set, t.trim, side * 9.75, .95, -8, .48, .09, 38, true);
    } else {
      box(set, t.wall, side * 9.9, 2.8, -7, .28, 5.6, 52);
      for (let z = -28; z < 17; z += 5) {
        box(set, t.panel, side * 9.36, 2.75, z, .85, 5.5, .57);
        box(set, t.panel, side * 9.72, 2.64, z + 2.5, .14, 3, 4.18);
        box(set, t.trim, side * 9.58, 1.33, z + 2.5, .09, .048, 3.75, true);
      }
    }
  }
  if (roof) {
    city(set);
    box(set, t.wall, 0, .52, -25.1, 19.9, 1.04, .48);
    box(set, t.trim, 0, 1.06, -25, 19.8, .065, .33, true);
    const landing = new Mesh(new CircleGeometry(4.75, 32), new MeshBasicMaterial({ color: 0x829594 }));
    landing.rotation.x = -Math.PI / 2;
    landing.position.set(0, .011, -12);
    set.add(landing);
    const center = new Mesh(new CircleGeometry(4.54, 32), material(t.floor));
    center.rotation.x = -Math.PI / 2;
    center.position.set(0, .014, -12);
    set.add(center);
    sign(set, 0, 1.7, -24.8, FLOORS[index].label, 'RF', t.trim);
    for (const x of [-6.8, 6.8]) {
      box(set, 0x344c61, x, .54, -18.5, 2.18, 1.08, 2.15);
      box(set, 0x758f9a, x, 1.1, -18.5, 2.27, .13, 2.23);
      for (let i = 0; i < 8; i++) box(set, 0x182739, x, .2 + i * .106, -17.42, 1.76, .037, .035);
      tube(set, 0x324e65, x, 1.7, -21, .11, 2.5, .11);
      crystal(set, 0xff935e, x, 3, -21, .23, .31, .23, true);
    }
  } else {
    box(set, t.panel, 0, 5.58, -4, 20, .24, 48);
    box(set, t.wall, 0, 2.75, -27, 20, 5.5, .28);
    for (let z = -23; z < 16; z += 5) {
      for (const x of [-5, 5]) box(set, t.trim, x, 5.431, z, 1.5, .045, 2.8, true);
      box(set, t.wall, 0, 5.16, z - 2.5, 20, .4, .42);
    }
    sign(set, 0, 4.02, -26.77, FLOORS[index].label, FLOORS[index].level, t.trim);
    for (const x of [-5.9, 0, 5.9]) {
      box(set, t.panel, x, 1.54, -26.7, 3.38, 3.08, .22);
      box(set, t.wall, x, 1.52, -26.55, 3.03, 2.9, .12);
      box(set, t.trim, x, 2.95, -26.43, 2.95, .08, .05, true);
      box(set, t.panel, x, 1.48, -26.45, .045, 2.84, .04);
    }
    for (const side of [-1, 1]) {
      for (const z of [9, 3, -5, -14, -22]) {
        if (index === 0) {
          plant(set, side * 8.1, z);
          if (z <= -5) desk(set, side * 7.65, z - 1.5, t, true);
        } else if (index === 1) {
          desk(set, side * 7.15, z, t, false);
          if (z < -10) desk(set, side * 4.75, z, t, false);
        } else {
          for (let r = 0; r < 2; r++) rack(set, side * (7.9 + r * .7), z + r * 1.1, z + r, t);
        }
      }
    }
  }
  return set;
}

const WARM = 0xff7959;
const STEEL = 0x30455a;
const CORE = 0x8dfff0;

function makePerson(target) {
  const root = new Group();
  const guard = target.kind === 'guard';
  const armor = guard ? target.color ? 0x965b58 : 0x73475c : 0xe8bc58;
  const neutral = guard ? STEEL : 0x617a91;
  const head = guard ? 0x31455c : target.id % 2 ? 0xb17b62 : 0xe1a787;
  for (const side of [-1, 1]) {
    const leg = box(root, neutral, side * .22, .53, 0, .28, .94, .34);
    leg.rotation.z = side * .065;
    box(root, 0x263447, side * .24, .12, .10, .29, .23, .55);
    const arm = box(root, guard ? armor : 0xe2dfd5, side * .52, 1.24, .03, .24, .64, .29);
    arm.rotation.z = side * (guard ? .28 : .47);
    crystal(root, guard ? neutral : head, side * .66, 1.01, .09, .24, .28, .25);
  }
  box(root, neutral, 0, .96, 0, .73, .27, .42);
  const chest = crystal(root, armor, 0, 1.43, 0, 1.18, 1.04, .78);
  chest.rotation.y = Math.PI * .08;
  box(root, armor, 0, 1.48, .045, .68, .5, .41);
  if (guard) {
    for (const side of [-1, 1]) crystal(root, armor, side * .43, 1.55, .03, .51, .43, .56);
    box(root, neutral, 0, 1.39, .264, .53, .27, .05);
    box(root, WARM, 0, 1.39, .301, .35, .067, .055, true);
    crystal(root, head, 0, 1.94, .08, .65, .64, .60);
    box(root, head, 0, 1.98, .115, .49, .33, .45);
    box(root, 0x192d40, 0, 2.01, .355, .47, .18, .07);
    box(root, CORE, 0, 2.015, .399, .35, .062, .025, true);
  } else {
    crystal(root, head, 0, 1.95, .07, .63, .69, .61);
    crystal(root, 0x444053, 0, 2.13, .015, .65, .37, .62);
    box(root, 0xffedaa, 0, 1.38, .27, .49, .11, .02, true);
    box(root, 0xf7fff9, 0, 1.39, .294, .085, .24, .035, true);
    box(root, 0xf7fff9, 0, 1.39, .301, .23, .079, .032, true);
  }
  return root;
}

function buildDrone(parent) {
  const frame = new Group();
  parent.add(frame);
  crystal(frame, 0x273b57, 0, .09, -.43, 3.8, 1.57, 1.7);
  crystal(frame, 0x708da0, 0, .27, -.19, 2.66, 1.45, 1.66);
  box(frame, 0x30465e, 0, .19, .55, 1.43, .42, .22);
  for (const side of [-1, 1]) {
    const wing = box(frame, 0x52728e, side * 1.72, -.02, -.3, 1.65, .25, 1.11);
    wing.rotation.z = side * -.17;
    tube(frame, STEEL, side * 2.57, -.12, -.29, .98, .43, .98);
    tube(frame, 0x7af0df, side * 2.57, -.35, -.29, .77, .06, .77, true);
    tube(frame, STEEL, side * 2.57, -.41, -.29, .65, .09, .65);
  }
  mesh(antenna, frame, STEEL, 0, .96, -.22, 1, 1, 1);
  return frame;
}

const project = new Vector3();
const clamp = (n) => Math.max(0, Math.min(1, n));

export function createWorld(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  const camera = new PerspectiveCamera(47, 1, .08, 105);
  const floors = FLOORS.map((_, index) => buildFloor(index));
  const actors = new Group();
  scene.add(actors);
  scene.add(new AmbientLight(0xc8e7ff, 1.15));
  const sun = new DirectionalLight(0xffddbb, 2.04);
  sun.position.set(-3, 8, 6);
  scene.add(sun);
  let shownFloor = -1;
  let shownTargets;
  let models = [];
  let drone;

  function resize(width, height) {
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.fov = Math.max(47, 360 / Math.PI * Math.atan(.71 / camera.aspect));
    camera.updateProjectionMatrix();
  }

  function cameraRail(mission) {
    const t = mission.phase === 'travel' ? clamp((mission.clock - mission.phaseAt) / travelTime(mission)) : 1;
    const ease = t * t * (3 - 2 * t);
    const startZ = mission.wave ? 8.4 : 15.7;
    const endZ = mission.wave ? .4 : 8.4;
    const drift = Math.sin(t * Math.PI) * (mission.wave ? -.48 : .60);
    camera.position.set(drift, 2.36 + Math.sin(t * Math.PI * 3) * .035 * (1 - t), startZ + (endZ - startZ) * ease);
    camera.lookAt(-drift * .42, 1.64, camera.position.z - 10);
    camera.updateMatrixWorld();
  }

  function sync(mission) {
    if (shownFloor !== mission.floor) {
      floors[shownFloor]?.removeFromParent();
      shownFloor = mission.floor;
      const theme = THEMES[shownFloor];
      scene.add(floors[shownFloor]);
      scene.background = new Color(theme.sky);
      scene.fog = new Fog(theme.sky, shownFloor === 3 ? 35 : 17, shownFloor === 3 ? 96 : 42);
    }
    if (shownTargets === mission.targets) return;
    shownTargets = mission.targets;
    actors.clear();
    drone = null;
    if (mission.targets[0]?.kind === 'core') {
      drone = buildDrone(actors);
      drone.position.z = mission.targets[0].z;
      shadow(actors, 0, mission.targets[0].z, 3, 1.22);
    }
    models = mission.targets.map((target) => {
      if (target.kind === 'core') {
        const group = new Group();
        actors.add(group);
        tube(group, STEEL, 0, 0, -.13, .68, .34, .68).rotation.x = Math.PI / 2;
        const gem = crystal(group, CORE, 0, 0, .11, .53, .53, .53, true);
        return { target, group, gem };
      }
      const group = makePerson(target);
      actors.add(group);
      shadow(actors, target.x, target.z, .62, .42);
      return { target, group };
    });
  }

  function point(x, y, z) {
    project.set(x, y, z).project(camera);
    return { x: project.x, y: -project.y };
  }

  function region(target, x, y, z, width, height, part) {
    const center = point(x, y, z);
    return {
      ...center, target, part, weak: part === 'weak',
      rx: Math.abs(point(x + width, y, z).x - center.x),
      ry: Math.abs(point(x, y + height, z).y - center.y)
    };
  }

  function frame(mission) {
    sync(mission);
    cameraRail(mission);
    const regions = [];
    const bob = Math.sin(mission.clock * 2.15) * .21;
    if (drone) drone.position.y = 2.23 + bob;
    for (const { target, group, gem } of models) {
      const { x, z, kind } = target;
      const sinceHit = mission.clock - target.hitAt;
      const hurt = Math.max(0, 1 - sinceHit / .27);
      const exit = target.downAt === null ? 0 : clamp((mission.clock - target.downAt) / .42);
      group.visible = exit < 1 || kind === 'core';
      group.scale.setScalar(kind === 'core' ? 1 : 1 - exit * .72);
      const sway = Math.sin(mission.clock * 2.3 + target.id * 1.86) * .21 - hurt * .12;
      const charging = target.victim !== null;
      if (kind === 'core') {
        const y = target.y + bob;
        group.position.set(x, y, z + .60);
        gem.rotation.set(mission.clock, mission.clock * 2.2, 0);
        gem.material = material(target.hp ? charging ? WARM : CORE : 0x223348, true);
        if (target.hp) regions.push(region(target, x, y, z + .8, .34, .33, 'weak'));
      } else {
        group.position.set(x + sway, -exit * .2, z - hurt * .16);
        group.rotation.z = hurt * .18 + exit * (target.id % 2 ? .9 : -.9);
        if (kind === 'civilian' && exit) {
          group.position.x += exit * (x < 0 ? -1.3 : 1.3);
          group.position.z -= exit * 1.9;
          group.rotation.z *= .2;
        }
        if (target.hp) {
          if (kind === 'guard') regions.push(region(target, x + sway, 2.02, z + .33, .34, .32, 'weak'));
          const extent = kind === 'civilian' ? .61 : .69;
          regions.push(region(target, x + sway, 1.11, z + .27, extent, 1.01, 'body'));
        }
      }
    }
    regions.sort((a, b) => b.target.z - a.target.z || Number(b.weak) - Number(a.weak));
    return regions;
  }

  function draw() { renderer.render(scene, camera); }

  function dispose() {
    for (const floor of floors) floor.traverse((object) => {
      if (!object.userData.sign) return;
      object.geometry.dispose();
      object.material.map.dispose();
      object.material.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return { resize, frame, draw, dispose };
}
