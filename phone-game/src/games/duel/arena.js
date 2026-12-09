import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { charged } from './match.js';
import { lineAngle } from './motion.js';
import { flatImage, loadArt, segmentGeometry, sheetFor } from './art.js';
import { flutter, makeField, makeWater } from './field.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const Y = V(0, 1, 0);
const limit = (n, l = 0, h = 1) => Math.max(l, Math.min(h, n));

function part(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = shadow;
  parent.add(object);
  return object;
}

function robot(scene, art) {
  const root = new T.Group();
  root.scale.setScalar(1.12);
  const body = new T.Group();
  root.add(body);
  scene.add(root);
  const armor = new T.MeshBasicMaterial({ map: art.gold, alphaTest: .52, side: T.DoubleSide, toneMapped: false });
  const weaponArt = armor.clone();
  const energy = new T.MeshBasicMaterial({
    color: new T.Color(.37, 2.2, 2.6), transparent: true, blending: T.AdditiveBlending,
    depthWrite: false, opacity: .3, toneMapped: false
  });
  function sprite(parent, index, width, height, x, y, z, inverted, material = armor) {
    return part(parent, segmentGeometry(index, width, height, inverted), material, x, y, z);
  }
  sprite(body, 1, .93, .78, 0, 1.36, .07);
  const head = new T.Group();
  head.position.set(0, 1.995, .09);
  body.add(head);
  const portraits = [0, 9, 10].map(index => sprite(head, index, .655, .572, 0, 0, 0, false));
  function limb(upper, lower, leg, side) {
    const proximal = new T.Group();
    const distal = new T.Group();
    const extremity = new T.Group();
    body.add(proximal, distal, extremity);
    sprite(proximal, leg ? 5 : 2, leg ? .31 : .30, upper + .105, 0, upper * .46, -.024 * side, true);
    sprite(distal, leg ? 6 : 3, leg ? .265 : .233, lower + .075, 0, lower * .48, .004, true);
    sprite(extremity, leg ? 7 : 4, leg ? .302 : .205, leg ? .247 : .22, 0, leg ? -.016 : 0, .047);
    return { proximal, distal, extremity, upper, lower };
  }
  const arms = [limb(.40, .38, false, -1), limb(.40, .38, false, 1)];
  const legs = [limb(.51, .51, true, -1), limb(.51, .51, true, 1)];
  const weapon = new T.Group();
  arms[1].extremity.add(weapon);
  sprite(weapon, 8, .238, 1.265, 0, .508, -.016, false, weaponArt);
  part(weapon, new T.PlaneGeometry(.041, .57), energy, 0, .74, .002, false);

  function paint(color) {
    armor.map = art[sheetFor(color)];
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

  function pose(fighter, time, wall, fall, dx, won) {
    const dir = -fighter.side;
    root.rotation.set(fall * .52, dir * .39, -dir * fall * 1.5);
    root.position.y = -fall * fall * 2.75;
    root.position.z = .07 * fighter.side + fall * .39;
    const stagger = time - fighter.stagger;
    const wobble = fighter.stagger > 0 ? Math.max(0, 1 - stagger / .48) : 0;
    const lean = .045 * Math.sin(wall * .003 + fighter.side) - wobble * .2;
    body.rotation.x = lean;
    head.rotation.set(wobble * -.15, dir * .12, wobble * dir * .16);
    const expression = won ? 2 : wobble > .1 || fall > .08 ? 1 : 0;
    portraits.forEach((face, index) => { face.visible = index === expression; });
    const breathing = .026 * Math.sin(wall * .005);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const step = Math.min(.28, Math.abs(dx) * 6);
      const stride = step * Math.sin(wall * .022 + i * Math.PI);
      const foot = V(.27 * s, .13 + Math.max(0, stride) * .46 + fall * (i * .3), .15 * s + stride);
      aim(legs[i], V(.21 * s, 1.03 + breathing, 0), foot, V(s * .1, 0, 1));
    }
    const isCharged = charged(fighter, time);
    energy.opacity = isCharged ? .8 : .18;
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
    hand.y += wobble * .18 + fall * .26 + (won ? .24 : 0);
    if (won) theta = 1.28;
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
    const flat = canvas.getContext('2d');
    const deckArt = flatImage('deck');
    const deckEdge = flatImage('hull');
    const sheets = Object.fromEntries(['gold', 'mint', 'coral', 'blue'].map(key => [key, flatImage(key)]));
    const piece = (sheet, cell, x, y, w, h) => {
      flat.drawImage(sheet, cell % 3 * 256, Math.floor(cell / 3) * 256, 256, 256, x - w / 2, y - h / 2, w, h);
    };
    return {
      draw(round, phase, now, dt, replay) {
        if (!flat) return;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        flat.clearRect(0, 0, w, h);
        const deck = w * .84;
        const floor = h * .62;
        if (deckEdge.naturalWidth) flat.drawImage(deckEdge, (w - deck) / 2, floor, deck, h * .075);
        if (deckArt.naturalWidth) flat.drawImage(deckArt, (w - deck) / 2, floor - h * .031, deck, h * .045);
        for (const fighter of round?.fighters ?? []) {
          const sheet = sheets[sheetFor(fighter.entry.color)];
          if (!sheet.naturalWidth) continue;
          const falls = phase === 'replay' && round.ringout && fighter !== round.winner;
          const fall = falls ? limit(replay / 1.4) : 0;
          const x = w / 2 + fighter.side * deck * (Math.min(5.5, fighter.depth) / 11.5 + fall * .14);
          const y = floor + h * fall ** 2 * .16;
          const size = Math.min(h * .045, w * .056);
          const attack = fighter.attack;
          const theta = attack?.pending ? lineAngle(attack.line) + Math.PI / 2 + Math.sin(now * .012) : fighter.guard ?? .8;
          flat.save();
          flat.translate(x, y);
          flat.rotate(-fighter.side * fall);
          for (const side of [-1, 1]) {
            const lift = fall * size * Math.sin(now * .013 + side) * .22;
            piece(sheet, 5, size * .32 * side, -size * .81 + lift, size * .45, size * .83);
            piece(sheet, 6, size * .42 * side, -size * .35 + lift, size * .40, size * .82);
            piece(sheet, 7, size * .46 * side, -size * .06 + lift, size * .47, size * .37);
          }
          piece(sheet, 1, 0, -size * 1.49, size * 1.38, size * 1.20);
          piece(sheet, fall ? 9 : phase === 'replay' && round.winner === fighter ? 10 : 0, 0, -size * 2.33, size, size * .87);
          const arm = -fighter.side * size * .69;
          piece(sheet, 2, arm, -size * 1.61, size * .44, size * .80);
          piece(sheet, 3, arm * 1.29, -size * 1.36, size * .39, size * .74);
          flat.translate(arm * 1.38, -size * 1.18);
          flat.rotate(-fighter.side * (Math.PI / 2 - theta));
          piece(sheet, 8, 0, -size * .72, size * .32, size * 1.91);
          piece(sheet, 4, 0, 0, size * .34, size * .36);
          flat.restore();
        }
      },
      impact() {},
      dispose() {}
    };
  }
  const art = loadArt(state => { canvas.dataset.art = state; });
  renderer.setClearColor('#315768');
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new T.Scene();
  scene.background = art.reservoir;
  const camera = new T.PerspectiveCamera(37, 1, .1, 155);
  const sun = new T.DirectionalLight('#ffe1b3', 2.28);
  sun.position.set(4, 9, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -6, far: 35 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .034;
  sun.shadow.radius = 3;
  const bounce = new T.HemisphereLight('#d8f6ff', '#3b93a6', 1.62);
  const rim = new T.DirectionalLight('#94d3ff', 1.1);
  rim.position.set(2, 4, -8);
  scene.add(sun, bounce, rim);
  const water = makeWater(scene, art.water);
  const flags = makeField(scene, art);
  const models = [robot(scene, art), robot(scene, art)];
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
  const effectMaterial = map => new T.SpriteMaterial({
    map, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false
  });
  const spark = new T.Sprite(effectMaterial(art.hit));
  const splash = new T.Sprite(effectMaterial(art.splash));
  spark.renderOrder = splash.renderOrder = 4;
  scene.add(spark, splash);
  let effectAt = -Infinity;
  let effectX;
  const foam = part(scene, new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({
    map: art.ripple, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
  }), 0, -1.28, 0, false);
  foam.rotation.x = -Math.PI / 2;
  foam.renderOrder = 3;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), .18, .32, 1.65);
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
    water.uniforms.viewportHeight.value = canvas.height;
    if (tier === 2) {
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
    }
    const span = Math.min(1, width / height / 2.5);
    art.reservoir.repeat.x = span;
    art.reservoir.offset.x = (1 - span) / 2;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    canvas.dataset.quality = ['low', 'medium', 'high'][tier];
  }
  resize();

  return {
    impact(kind, receiver) {
      effectAt = performance.now();
      spark.material.map = kind === 'block' ? art.block : art.hit;
      effectX = receiver.side * Math.min(5.25, receiver.depth - (kind === 'block' ? .38 : .82));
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
          if (tier > 0 && mean > 17.5) { tier--; resize(); }
          sum = samples = 0;
        }
      }
      water.uniforms.time.value += phase === 'replay' ? dt * .44 : dt;
      flutter(flags, water.uniforms.time.value);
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
        model.pose(fighter, round.time, now, drop, model.root.position.x - previous, round.winner === fighter && phase === 'replay');
        blots[i].position.x = model.root.position.x;
        blots[i].visible = drop < .33;
      });
      shownRound = round;
      const effect = (now - effectAt) / 460;
      spark.visible = effect < 1;
      if (spark.visible) {
        spark.position.set(effectX, 1.56, .35);
        spark.scale.setScalar(1.22 + effect * 1.8);
        spark.material.opacity = .95 * (1 - effect ** 2);
        spark.material.rotation = .18 + effect * .47;
      }
      foam.visible = falling && replay > .84;
      splash.visible = foam.visible && replay < 1.69;
      if (foam.visible) {
        const ripple = limit((replay - .84) / 1.25);
        foam.position.x = fallSide * 6.51;
        foam.scale.setScalar(.49 + ripple * 1.85);
        foam.material.opacity = .78 * (1 - ripple);
        if (splash.visible) {
          splash.position.set(fallSide * 6.5, -.76 + ripple * .39, .17);
          splash.scale.set(1.25 + ripple * 1.9, .76 + ripple * 1.45, 1);
          splash.material.opacity = limit((replay - .84) * 16) * (1 - ripple);
        }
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
      materials.forEach(item => item.dispose());
      art.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
    }
  };
}
