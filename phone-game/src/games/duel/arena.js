import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { charged } from './match.js';
import { lineAngle } from './motion.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const Y = V(0, 1, 0);
const rgb = (color, roughness = .65, metalness = .15) => new T.MeshStandardMaterial({ color, roughness, metalness });
const rounded = (x, y, z, radius = .06) => new RoundedBoxGeometry(x, y, z, 2, radius);
const limit = (n, l = 0, h = 1) => Math.max(l, Math.min(h, n));

function part(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = shadow;
  parent.add(object);
  return object;
}

function surfaceTexture() {
  const size = 128;
  const source = document.createElement('canvas');
  source.width = source.height = size;
  const g = source.getContext('2d');
  g.fillStyle = '#b6a391';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const dark = 110 + Math.floor(50 * Math.sin(y / 4) * Math.cos(y / 11));
    for (let x = 0; x < size; x += 4) {
      g.fillStyle = `rgba(${dark},${dark - 15},${dark - 30},${.09 + .24 * Math.random()})`;
      g.fillRect(x, y, 4, 1);
    }
  }
  const map = new T.CanvasTexture(source);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(2, 1);
  return map;
}

function makeField(scene) {
  const platform = new T.Group();
  scene.add(platform);
  const metal = rgb('#21394b', .34, .65);
  const bumper = rgb('#63868a');
  const led = new T.MeshBasicMaterial({ color: '#80fbd2' });
  const wood = rgb('#bd9a6c', .82, .04);
  wood.map = surfaceTexture();
  wood.bumpMap = wood.map;
  wood.bumpScale = .025;
  const plank = rounded(11.5, .15, .36, .035);
  const footing = rounded(12, .68, 4.1, .18);
  part(platform, footing, metal, 0, -.42, 0);
  part(platform, rounded(11.8, .15, 3.95), bumper, 0, -.76, 0);
  for (let i = 0; i < 10; i++) {
    part(platform, plank, wood, 0, -.075, (i - 4.5) * .375, false).receiveShadow = true;
  }
  const strips = rounded(11.65, .06, .07, .025);
  for (const side of [-1, 1]) {
    part(platform, strips, led, 0, -.22, side * 2.05, false);
    part(platform, rounded(.92, .035, 3.72), rgb('#e6ad4e'), side * 5.27, .013, 0, false);
    for (let i = 0; i < 4; i++) {
      part(platform, rounded(.25, .044, .38, .02), metal, side * (5.24 + i * .14), .022, 1.41, false);
    }
  }
  const paint = new T.MeshBasicMaterial({ color: '#f1efe1', opacity: .76, transparent: true, depthWrite: false });
  const ring = part(platform, new T.RingGeometry(.68, .71, 40), paint, 0, .025, 0, false);
  ring.rotation.x = -Math.PI / 2;
  part(platform, new T.BoxGeometry(.032, .014, 3.6), paint, 0, .021, 0, false);
  for (let i = 0; i < 7; i++) {
    part(platform, rounded(.54, .13, .12, .025), bumper, (i - 3) * 1.6, -.52, 2.04, false);
  }
}

function landscape(scene) {
  const water = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 world;
      void main() {
        vec2 p = world.xz;
        float wave = sin(p.x * 2.2 + p.y * 3.4 - time * 1.9) * .46
          + sin(p.x * -.8 + p.y * 7. + time * 1.1) * .30
          + sin(p.x * 4.3 + p.y * 11.4 - time * 2.5) * .16;
        float shade = mix(.40, .75, smoothstep(-.75, .7, wave));
        float sparkle = pow(max(wave, 0.), 9.) * .34;
        vec3 col = mix(vec3(.025,.23,.29), vec3(.13,.62,.65), shade) + sparkle;
        float shadow = (1. - smoothstep(1.25, 3., abs(p.y))) * (1. - smoothstep(5., 7., abs(p.x)));
        col *= 1. - shadow * .44;
        vec3 fog = vec3(.61,.79,.85);
        gl_FragColor = vec4(mix(col,fog,smoothstep(15., 88., length(cameraPosition - world))), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const lake = part(scene, new T.PlaneGeometry(210, 210), water, 0, -1.28, 0, false);
  lake.rotation.x = -Math.PI / 2;
  let seed = 173;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
  const rock = ['#698b98', '#527782', '#48808a', '#6b878a'].map(color => rgb(color, 1, 0));
  for (let row = 0; row < 3; row++) {
    for (let i = -6; i <= 6; i++) {
      const radius = 4.7 + random() * 7.2;
      const height = (5 + row * 3 + random() * 6) * (Math.abs(i) < 2 ? .55 : 1);
      const hill = part(scene, new T.DodecahedronGeometry(radius, 0), rock[(i + 8 + row) % rock.length],
        i * (7.7 + row) + random() * 3, -3.8, -30 - row * 13 - random() * 4, false);
      hill.scale.set(1.28, height / radius, 1);
      hill.rotation.y = random() * Math.PI;
    }
  }
  return water;
}

function robot(scene) {
  const root = new T.Group();
  root.scale.setScalar(1.055);
  const body = new T.Group();
  root.add(body);
  scene.add(root);
  const armor = rgb('#f2c14e', .48, .22);
  const pads = rgb('#273447', .78, .12);
  const trim = rgb('#d9e4e6', .30, .56);
  const dark = rgb('#162331', .48, .19);
  const glass = rgb('#0d2234', .21, .41);
  const diode = new T.MeshBasicMaterial({ color: '#f2c14e' });
  const foam = rgb('#f8f3d8', .47, .02);
  const bladeLight = new T.MeshStandardMaterial({ color: '#fff1ca', emissive: '#f2c14e', emissiveIntensity: 1.65, roughness: .48 });

  part(body, rounded(.62, .24, .39), pads, 0, 1.01);
  const cuirass = part(body, rounded(.83, .62, .49, .16), armor, 0, 1.41);
  cuirass.rotation.x = -.09;
  part(body, rounded(.59, .21, .09), dark, 0, 1.43, .256);
  part(body, rounded(.30, .034, .037, .014), diode, 0, 1.44, .309, false);
  part(body, new T.CylinderGeometry(.12, .15, .13, 10), trim, 0, 1.78);
  const head = new T.Group();
  head.position.set(0, 2.01, 0);
  body.add(head);
  part(head, rounded(.55, .45, .46, .16), armor);
  part(head, rounded(.52, .19, .09, .07), glass, 0, .01, .216);
  for (const side of [-1, 1]) {
    part(head, rounded(.11, .041, .036, .017), diode, side * .12, .03, .268, false);
    const ear = part(head, new T.CylinderGeometry(.09, .09, .08, 12), pads, side * .27);
    ear.rotation.z = Math.PI / 2;
  }

  function limb(upper, lower, radius, leg) {
    const proximal = new T.Group();
    const distal = new T.Group();
    body.add(proximal, distal);
    part(proximal, rounded(radius * 2.05, upper + .06, radius * 2, .07), armor, 0, upper * .47);
    part(distal, new T.CylinderGeometry(radius * .76, radius * .76, .12, 10), dark);
    part(distal, rounded(radius * 1.8, lower * .72, radius * 1.8, .055), trim, 0, lower * .52);
    const extremity = new T.Group();
    body.add(extremity);
    if (leg) {
      part(extremity, rounded(.27, .145, .42), pads, 0, -.02, .068);
      part(extremity, rounded(.25, .09, .24, .04), armor, 0, .043, .107);
    } else {
      part(extremity, rounded(.17, .19, .16, .04), pads);
      part(extremity, rounded(.11, .09, .08, .025), trim, 0, .045, .076);
    }
    return { proximal, distal, extremity, upper, lower };
  }
  const arms = [limb(.40, .38, .117, false), limb(.40, .38, .117, false)];
  const legs = [limb(.51, .51, .142, true), limb(.51, .51, .142, true)];
  const weapon = new T.Group();
  arms[1].extremity.add(weapon);
  part(weapon, new T.CylinderGeometry(.058, .065, .28, 10), dark);
  part(weapon, rounded(.34, .09, .15), trim, 0, .176);
  part(weapon, rounded(.134, .94, .125), foam, 0, .674);
  part(weapon, rounded(.055, .84, .025, .013), bladeLight, 0, .674, .065, false);

  function paint(color) {
    armor.color.set(color);
    diode.color.set(color);
    bladeLight.emissive.set(color);
  }

  function aim(chain, origin, target, hint) {
    const ray = target.clone().sub(origin);
    const reach = limit(ray.length(), .05, chain.upper + chain.lower - .004);
    ray.normalize();
    const height = (chain.upper ** 2 + reach ** 2 - chain.lower ** 2) / (2 * reach);
    const outward = hint.clone().addScaledVector(ray, -hint.dot(ray)).normalize();
    const bend = origin.clone().addScaledVector(ray, height)
      .addScaledVector(outward, Math.sqrt(Math.max(0, chain.upper ** 2 - height ** 2)));
    const end = origin.clone().addScaledVector(ray, reach);
    chain.proximal.position.copy(origin);
    chain.proximal.quaternion.setFromUnitVectors(Y, bend.clone().sub(origin).normalize());
    chain.distal.position.copy(bend);
    chain.distal.quaternion.setFromUnitVectors(Y, end.clone().sub(bend).normalize());
    chain.extremity.position.copy(end);
  }

  function pose(fighter, time, wall, fall, dx) {
    const dir = -fighter.side;
    root.rotation.set(fall * .55, dir * .73, -dir * fall * 1.5);
    root.position.y = -fall * fall * 2.75;
    root.position.z = .07 * fighter.side + fall * .39;
    const stagger = time - fighter.stagger;
    const wobble = fighter.stagger > 0 ? Math.max(0, 1 - stagger / .48) : 0;
    const lean = .045 * Math.sin(wall * .003 + fighter.side) - wobble * .2;
    body.rotation.x = lean;
    head.rotation.y = dir * .17;
    const breathing = .026 * Math.sin(wall * .005);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const step = Math.min(.28, Math.abs(dx) * 6);
      const stride = step * Math.sin(wall * .022 + i * Math.PI);
      const foot = V(.27 * s, .13 + Math.max(0, stride) * .46 + fall * (i * .3), .15 * s + stride);
      aim(legs[i], V(.21 * s, 1.03 + breathing, 0), foot, V(s * .1, 0, 1));
    }
    const isCharged = charged(fighter, time);
    bladeLight.emissiveIntensity = isCharged ? 3.2 : 1.55;
    let theta = fighter.guard ?? Math.PI * .28;
    let hand = V(.45, 1.38 + breathing, .49);
    const attack = fighter.attack;
    if (attack && time <= fighter.ready && wobble === 0) {
      const wind = limit((time - attack.start) / (attack.impact - attack.start));
      const follow = limit((time - attack.impact) / .30);
      const plane = lineAngle(attack.line);
      const curve = wind < 1 ? -1.05 * Math.sin(wind * Math.PI * .85) : .92 * Math.sin(follow * Math.PI);
      theta = plane + Math.PI / 2 + curve;
      const reach = Math.sin(wind * Math.PI / 2) * (1 - follow);
      hand = V(.40 + Math.cos(plane) * curve * .29, 1.49 + Math.sin(plane) * curve * .35, .32 + reach * .35);
    } else if (fighter.guard !== null) {
      hand = V(.15, 1.44 + breathing, .60);
    }
    hand.y += wobble * .18 + fall * .26;
    aim(arms[1], V(.43, 1.61 + breathing, 0), hand, V(.56, -.5, -.5));
    aim(arms[0], V(-.43, 1.61 + breathing, 0), V(-.44, 1.17 + wobble * .3 + fall * .6, .31), V(-.5, -.7, -.5));
    arms[1].extremity.quaternion.setFromUnitVectors(Y, V(dir * Math.cos(theta), Math.sin(theta), .10).normalize());
  }
  return { root, paint, pose, id: null };
}

export function arena(canvas) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    canvas.classList.add('duel-flat');
    const flat = canvas.getContext('2d');
    return {
      draw(round, phase, now, dt, replay) {
        if (!flat) return;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        flat.clearRect(0, 0, w, h);
        const deck = w * .84;
        const floor = h * .62;
        flat.fillStyle = '#17364c';
        flat.fillRect((w - deck) / 2, floor, deck, h * .075);
        flat.fillStyle = '#ac8b64';
        flat.fillRect((w - deck) / 2, floor, deck, h * .031);
        for (const fighter of round?.fighters ?? []) {
          const falls = phase === 'replay' && round.ringout && fighter !== round.winner;
          const fall = falls ? limit(replay / 1.4) : 0;
          const x = w / 2 + fighter.side * deck * (Math.min(5.5, fighter.depth) / 11.5 + fall * .14);
          const y = floor + h * fall ** 2 * .16;
          const size = Math.min(h * .045, w * .056);
          const theta = fighter.attack?.pending ? lineAngle(fighter.attack.line) : fighter.guard ?? .8;
          flat.fillStyle = fighter.entry.color;
          flat.fillRect(x - size * .4, y - size * 1.8, size * .8, size * 1.4);
          flat.fillRect(x - size * .35, y - size * 2.55, size * .7, size * .6);
          flat.fillStyle = '#f3fcf1';
          flat.fillRect(x - size * .3, y - size * 2.35, size * .6, size * .14);
          flat.lineWidth = size * .16;
          flat.lineCap = 'round';
          flat.strokeStyle = fighter.entry.color;
          flat.beginPath();
          flat.moveTo(x, y - size * 1.35);
          flat.lineTo(x - Math.cos(theta) * size, y - size * 1.35 - Math.sin(theta) * size);
          flat.stroke();
        }
      },
      impact() {},
      dispose() {}
    };
  }
  renderer.setClearColor('#bddce8');
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new T.Scene();
  scene.background = new T.Color('#b2d8ea');
  scene.fog = new T.FogExp2('#b2d8ea', .021);
  const camera = new T.PerspectiveCamera(37, 1, .1, 155);
  const sun = new T.DirectionalLight('#fff1d5', 2.3);
  sun.position.set(-4, 9, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -6, far: 35 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .034;
  sun.shadow.radius = 3;
  scene.add(sun, new T.HemisphereLight('#ecfaff', '#667d77', 1.15));
  const studio = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, .055);
  scene.environment = environment.texture;
  scene.environmentIntensity = .64;
  studio.dispose();
  pmrem.dispose();
  const water = landscape(scene);
  makeField(scene);
  const models = [robot(scene), robot(scene)];
  const contact = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 pt; void main(){pt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 pt; void main(){gl_FragColor=vec4(.09,.13,.16,.47*(1.-smoothstep(.06,.5,distance(pt,vec2(.5)))));}`
  });
  const blots = models.map(() => {
    const blot = part(scene, new T.PlaneGeometry(2, 1.4), contact, 0, .055, 0, false);
    blot.rotation.x = -Math.PI / 2;
    return blot;
  });
  const sparks = new T.Group();
  scene.add(sparks);
  const sparkMaterial = new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.5, .52), toneMapped: false });
  const shards = new T.BoxGeometry(.045, .045, .19);
  const particles = Array.from({ length: 20 }, () => part(sparks, shards, sparkMaterial, 0, 0, 0, false));
  let effectAt = -Infinity;
  let effectKind;
  let effectX;
  const foam = part(scene, new T.RingGeometry(.85, 1, 32), new T.MeshBasicMaterial({
    color: '#d6ffff', transparent: true, side: T.DoubleSide, depthWrite: false
  }), 0, -1.25, 0, false);
  foam.rotation.x = -Math.PI / 2;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), .23, .36, 1.19);
  const output = new OutputPass();
  composer.addPass(bloom);
  composer.addPass(output);
  let tier = 2;
  let width = 0;
  let height = 0;
  let sum = 0;
  let samples = 0;
  let warmFrames = 0;
  let shownRound;
  let lastMs = 0;

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const ratio = tier === 2 ? Math.min(devicePixelRatio, 1) : tier === 1 ? .86 : .66;
    renderer.shadowMap.enabled = tier > 0;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    if (tier === 2) {
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    canvas.dataset.quality = ['low', 'medium', 'high'][tier];
  }
  resize();

  return {
    impact(kind, attacker, receiver) {
      effectAt = performance.now();
      effectKind = kind;
      effectX = kind === 'block' ? (attacker.side * attacker.depth + receiver.side * receiver.depth) / 2 :
        receiver.side * Math.min(5.25, receiver.depth - .82);
    },
    draw(round, phase, now, dt, replay) {
      if (width !== canvas.clientWidth || height !== canvas.clientHeight) resize();
      const frameMs = now - lastMs;
      lastMs = now;
      if (warmFrames++ > 10 && !document.hidden) {
        sum += frameMs;
        samples++;
        if (samples >= 90 || sum >= 1500 && samples >= 6) {
          const mean = sum / samples;
          canvas.dataset.frameMs = mean.toFixed(1);
          if (tier > 0 && mean > 19.5) { tier--; resize(); }
          sum = samples = 0;
        }
      }
      water.uniforms.time.value += phase === 'replay' ? dt * .44 : dt;
      const falling = phase === 'replay' && round.ringout;
      const fallSide = falling ? -round.winner.side : 0;
      const zoom = falling ? Math.sin(limit(replay / 2.1) * Math.PI) : 0;
      const fit = Math.max(1, 1.62 / camera.aspect);
      camera.position.set(.22 + fallSide * zoom * .74, 5.3 * fit - zoom * .43, 11.9 * fit - zoom * .73);
      camera.lookAt(fallSide * zoom * 1.31, .79, 0);
      models.forEach((model, i) => {
        const fighter = round?.fighters[i];
        model.root.visible = Boolean(fighter);
        blots[i].visible = Boolean(fighter);
        if (!fighter) return;
        if (model.id !== fighter.entry.id) { model.id = fighter.entry.id; model.paint(fighter.entry.color); }
        const drop = fighter.side === fallSide ? limit((replay - .13) / 1.42) : 0;
        const x = fighter.side * Math.min(5.62, fighter.depth) + fallSide * drop * 1.58;
        const previous = model.root.position.x;
        model.root.position.x = shownRound === round ? T.MathUtils.lerp(previous, x, 1 - Math.exp(-dt * 11)) : x;
        model.pose(fighter, round.time, now, drop, model.root.position.x - previous);
        blots[i].position.x = model.root.position.x;
        blots[i].visible = drop < .33;
      });
      shownRound = round;
      const effect = (now - effectAt) / 460;
      sparks.visible = effect < 1;
      if (sparks.visible) {
        sparks.position.set(effectX, 1.42, .12);
        sparkMaterial.color.set(effectKind === 'block' ? '#aafcff' : '#ffc26d').multiplyScalar(2.6 * (1 - effect));
        particles.forEach((mesh, i) => {
          const angle = i * 2.399;
          mesh.position.set(Math.cos(angle) * effect * (i % 4 + 1), Math.sin(angle) * effect * 1.7, Math.sin(i) * effect);
          mesh.rotation.y = angle;
          mesh.rotation.x = i * .19;
          mesh.scale.setScalar(Math.max(.01, 1 - effect));
        });
      }
      foam.visible = falling && replay > .88;
      if (foam.visible) {
        const ripple = limit((replay - .88) / 1.15);
        foam.position.x = fallSide * 6.48;
        foam.scale.setScalar(.19 + ripple * 2.05);
        foam.material.opacity = .86 * (1 - ripple);
      }
      if (tier === 2) composer.render();
      else renderer.render(scene, camera);
    },
    dispose() {
      const geometry = new Set();
      const materials = new Set();
      scene.traverse(object => {
        if (object.geometry) geometry.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      geometry.forEach(item => item.dispose());
      materials.forEach(item => { item.map?.dispose(); item.dispose(); });
      environment.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
    }
  };
}
