import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HEAD, RADIUS } from './lane.js';

function wood() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  let seed = 24;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 2 ** 32;
  for (let i = 0; i < 26; i++) {
    const x = i * 10;
    const warmth = random();
    for (let j = -1; j < 8; j++) {
      const y = j * 160 + i * 33 % 160;
      ctx.fillStyle = `hsl(${31 + random() * 8}, 52%, ${53 + warmth * 14 + random() * 6}%)`;
      ctx.fillRect(x, y, 10, 160);
      ctx.fillStyle = '#77441b33';
      ctx.fillRect(x, y, 10, 1);
    }
    ctx.fillStyle = '#56300e55';
    ctx.fillRect(x, 0, 1, 1024);
    for (let j = 0; j < 110; j++) {
      ctx.fillStyle = j % 2 ? '#45210b19' : '#fff3bb40';
      ctx.fillRect(x + random() * 9, random() * 1024, .5, 15 + random() * 85);
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapT = T.RepeatWrapping;
  texture.repeat.y = 2;
  texture.anisotropy = 4;
  return texture;
}

function contactMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  gradient.addColorStop(0, '#0b0500aa');
  gradient.addColorStop(.5, '#0b05004a');
  gradient.addColorStop(1, '#0b050000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}

export function createLaneView(container, bumpers) {
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.prepend(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(52, 1, .05, 52);
  scene.background = new T.Color(0x10132a);
  scene.fog = new T.FogExp2(0x171429, .035);
  const hall = new T.Group();
  hall.scale.z = -1;
  scene.add(hall);
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, .04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = .66;

  const standard = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const maple = new T.MeshPhysicalMaterial({
    map: wood(), roughness: .3, clearcoat: .68, clearcoatRoughness: .20
  });
  const rail = standard(0x384154, .30, .65);
  const blue = standard(0x252640, .65);
  const plaster = standard(0x493859, .78);
  const black = standard(0x090c18, .65);
  const copper = standard(0xb27353, .34, .58);
  const marking = standard(0x4c2c25, .65);
  const boardBack = standard(0x1e263d, .39, .3);
  const pinHood = new RoundedBoxGeometry(1.42, .21, .27, 2, .055);
  const fascia = new RoundedBoxGeometry(9.2, 1.35, .27, 2, .09);
  const glow = (color, intensity) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity) });
  const cyan = glow(0x65e9fa, 2.7), amber = glow(0xffb268, 2.4), magenta = glow(0xdb6eac, 1.2);
  function mesh(geo, mat, x, y, z, parent = hall) {
    const item = new T.Mesh(geo, mat);
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  const cube = new T.BoxGeometry(1, 1, 1);
  function box(mat, x, y, z, w, h, l) {
    const item = mesh(cube, mat, x, y, z);
    item.scale.set(w, h, l);
    return item;
  }
  box(blue, 0, -.24, 8, 12, .35, 36);
  box(plaster, 0, 1.8, 21, 12, 4.15, .25);
  box(blue, 0, 3.25, 8, 12, .18, 32);
  for (let i = -2; i <= 2; i++) {
    const x = i * 1.65;
    const surface = box(maple, x, -.06, 8.45, 1.054, .12, 22.75);
    surface.receiveShadow = i === 0;
    box(black, x, .55, 20.06, 1.43, 1.10, .19);
    mesh(pinHood, copper, x, 1.18, 20.04);
    box(i === 0 ? cyan : magenta, x, 1.24, 19.88, 1.32, .02, .028);
    box(blue, x, .018, 0, 1.045, .014, .035);
    for (let side of [-1, 1]) {
      const channel = new T.CylinderGeometry(.115, .115, 22.5, 12, 1, true, Math.PI / 2, Math.PI);
      channel.rotateX(-Math.PI / 2);
      mesh(channel, new T.MeshStandardMaterial({ color: 0x3b4558, roughness: .34, metalness: .5, side: T.DoubleSide }), x + side * .635, -.008, 8.35);
      if (i === 0 && bumpers) box(cyan, side * .55, .045, 9.0, .065, .085, 18);
    }
    box(rail, x + .825, .005, 8.4, .11, .12, 22.5);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * .123;
    const arrow = mesh(new T.ConeGeometry(.023, .063, 3), marking, x, .003, 3.4 + (3 - Math.abs(i)) * .16);
    arrow.rotation.x = Math.PI / 2;
    mesh(new T.CircleGeometry(.012, 12), marking, x, .004, .82).rotation.x = -Math.PI / 2;
  }
  for (let i = 0; i < 9; i++) {
    const z = -2 + i * 2.65;
    box(black, 0, 3.06, z, 11, .19, .47);
    for (const x of [-3.9, -1.06, 1.06, 3.9]) {
      box(i % 3 ? amber : cyan, x, 2.955, z, .88, .025, .06);
    }
    for (let side of [-1, 1]) {
      box(plaster, side * 4.55, 1.48, z, .18, 3.19, 2.58);
      box(blue, side * 4.42, .62, z, .10, 1.07, 2.49);
      box(magenta, side * 4.39, 1.23, z, .045, .034, 2.47);
    }
  }
  mesh(fascia, boardBack, 0, 2.18, 19.93);
  for (let i = -12; i <= 12; i++) {
    const y = 1.76 + Math.sin(i * .38) * .25;
    box(i % 3 ? magenta : cyan, i * .348, y, 19.78, .21, .028, .035);
    box(amber, i * .348, 2.57, 19.78, .21, .015, .027);
  }

  const returnBody = new T.CapsuleGeometry(.22, .68, 6, 18);
  returnBody.rotateX(Math.PI / 2);
  mesh(returnBody, rail, .84, .22, -.94);
  box(black, .84, .24, -1.45, .4, .23, .16);
  box(cyan, .84, .355, -.61, .31, .021, .037);
  const sphere = new T.SphereGeometry(RADIUS, 28, 18);
  const ballMaterial = new T.MeshPhysicalMaterial({ color: 0x239fab, roughness: .24, metalness: .40, clearcoat: 1 });
  ballMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 stone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nstone = normalize(position);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 stone;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ripple = sin(stone.z * 9.0 + stone.x * 4.0 + sin(stone.y * 12.0) * .5);
        float veil = smoothstep(-.5, .85, sin(stone.y * 16.0 + ripple * 2.0));
        diffuseColor.rgb *= mix(vec3(.41, .63, .86), vec3(1.27, 1.1, 1.0), veil);
      `);
  };
  const ball = mesh(sphere, ballMaterial, 0, RADIUS, 0);
  const hole = new T.CircleGeometry(.012, 12);
  for (const [x, y] of [[-.021, .052], [.015, .052], [0, .012]]) {
    const z = Math.sqrt(RADIUS ** 2 - x ** 2 - y ** 2);
    const h = mesh(hole, black, x, y, -z - .001, ball);
    h.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), h.position.clone().normalize());
  }
  mesh(sphere, standard(0x7c3558, .22, .35), .84, .42, -1.19);

  const profile = [[0,0],[.04,0],[.047,.006],[.052,.02],[.059,.075],[.060,.109],[.054,.14],
    [.043,.174],[.03,.212],[.023,.248],[.023,.273],[.029,.305],[.031,.335],[.024,.365],[.01,.379],[0,.381]];
  const pinGeo = new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), 20);
  const pinMat = new T.MeshPhysicalMaterial({ color: 0xfff1dc, roughness: .29, clearcoat: .52 });
  pinMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float pinHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npinHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float pinHeight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif ((pinHeight > .248 && pinHeight < .262) || (pinHeight > .277 && pinHeight < .291)) diffuseColor.rgb *= vec3(.85, .038, .075);');
  };
  const pins = Array.from({ length: 10 }, () => {
    const turn = new T.Group();
    hall.add(turn);
    const shape = mesh(pinGeo, pinMat, 0, 0, 0, turn);
    shape.castShadow = true;
    return { turn, shape };
  });
  const aoMat = new T.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const aoGeo = new T.PlaneGeometry(.31, .31);
  const contacts = Array.from({ length: 11 }, () => {
    const shadow = mesh(aoGeo, aoMat, 0, .008, 0);
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
  });

  scene.add(new T.HemisphereLight(0xbedbff, 0x735038, 1.45));
  const sun = new T.DirectionalLight(0xffd4a4, 2.3);
  sun.position.set(-2, 5, -17);
  sun.target.position.set(0, 0, -18.4);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -2.2, near: .1, far: 8 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = .016;
  sun.castShadow = true;
  scene.add(sun, sun.target);
  const deckLight = new T.PointLight(0x79d9ff, 5.8, 9, 2);
  deckLight.position.set(.2, 2.2, -18.7);
  scene.add(deckLight);
  const aimLine = box(cyan, 0, .012, 1, .013, .01, 2);
  const target = mesh(new T.RingGeometry(.043, .066, 24), cyan, 0, .014, 3);
  target.rotation.x = -Math.PI / 2;

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), .28, .42, 1.72);
  const output = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  const gl = renderer.getContext();
  const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = gl.getParameter(gpuInfo?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  let tier = /SwiftShader|llvmpipe|software/i.test(gpu) ? 0 : 3;
  let frame = 0, measuredMs = 0, warmup = 8;
  const samples = [];
  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setPixelRatio([.5, .68, .83, 1][tier]);
    renderer.setSize(w, h, false);
    if (tier === 3) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    }
    renderer.shadowMap.enabled = tier >= 2;
    renderer.domElement.dataset.quality = String(tier);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  const cameraWant = new T.Vector3();
  const lookWant = new T.Vector3();
  const cameraPivot = new T.Vector3();
  camera.position.set(-.18, .87, 2.8);
  cameraPivot.set(0, .17, -10);
  function draw(state, delta) {
    const b = state.ball;
    const rolling = state.phase === 'roll';
    const replay = state.phase === 'replay';
    const z = b.z;
    ball.position.set(b.x, b.gutter ? .032 : RADIUS, z);
    ball.rotation.x = -z / RADIUS;
    ball.rotation.z = b.x / RADIUS;
    ball.visible = z < 19.86;
    aimLine.visible = target.visible = state.phase === 'ready';
    aimLine.position.set(b.x + Math.tan(state.aim) * 1.46, .011, 1.46);
    aimLine.rotation.y = state.aim;
    aimLine.scale.z = 2.92;
    target.position.set(b.x + Math.tan(state.aim) * 3, .014, 3);
    for (let i = 0; i < pins.length; i++) {
      const p = state.rack[i], { turn, shape } = pins[i], shadow = contacts[i];
      turn.visible = shadow.visible = Boolean(p);
      if (!p) continue;
      turn.position.set(p.x, .006 + Math.sin(p.tip) * .055, p.z);
      turn.rotation.y = p.axis;
      shape.rotation.x = p.tip;
      shadow.position.set(p.x + Math.sin(p.axis) * p.tip * .07, .008, p.z + Math.cos(p.axis) * p.tip * .07);
    }
    contacts[10].visible = ball.visible && !b.gutter;
    contacts[10].position.set(b.x, .008, z);
    if (replay) {
      cameraWant.set(1.52, .79, -16.67);
      lookWant.set(0, .16, -HEAD - .5);
    } else if (rolling) {
      cameraWant.set(b.x * .6 - .14, .68, -Math.min(z - 2.8, 15.1));
      lookWant.set(b.x * .23, .12, -Math.min(z + 7, 19));
    } else {
      cameraWant.set(-.18, .87, 2.8);
      lookWant.set(0, .17, -10);
    }
    const pace = 1 - Math.exp(-(replay ? 16 : 7) * delta);
    camera.position.lerp(cameraWant, pace);
    cameraPivot.lerp(lookWant, pace);
    camera.lookAt(cameraPivot);
    if (tier >= 2 && frame++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
    if (tier === 3) composer.render();
    else renderer.render(scene, camera);

    if (document.visibilityState !== 'visible' || delta <= 0) return;
    if (warmup > 0) { warmup--; return; }
    samples.push(delta * 1000);
    measuredMs += delta * 1000;
    if (samples.length >= 75 || (samples.length >= 12 && measuredMs > 1200)) {
      samples.sort((a, b) => a - b);
      const median = samples[Math.floor(samples.length / 2)], index = Math.floor(samples.length * .95);
      const canvas = renderer.domElement;
      canvas.dataset.frameMedianMs = String(samples[Math.floor(samples.length / 2)].toFixed(1));
      canvas.dataset.frameP95Ms = String(samples[index].toFixed(1));
      canvas.dataset.measuredTier = String(tier);
      if (tier > 0 && (median > 19 || samples[index] > 29)) {
        tier--;
        warmup = 6;
        resize();
      }
      measuredMs = 0;
      samples.length = 0;
    }
  }
  function dispose() {
    observer.disconnect();
    bloom.dispose();
    output.dispose();
    composer.dispose();
    sun.shadow.dispose();
    const resources = new Set();
    scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      if (!o.material) return;
      resources.add(o.material);
      if (o.material.map) resources.add(o.material.map);
    });
    resources.forEach(r => r.dispose());
    env.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { draw, dispose };
}
