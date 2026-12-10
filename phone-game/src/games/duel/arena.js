import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { charged, kits } from './match.js';
import { lineAngle } from './motion.js';
import { flatImage, loadArt, segmentGeometry, sheetFor } from './art.js';
import { drawBoundaries, flutter, makeField, makeWater } from './field.js';
import { combat } from './tuning.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const Y = V(0, 1, 0);
const silver = new T.Color(0xffffff);
const blockBlue = new T.Color(.22, 2.3, 4.5);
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
  const crusher = new T.Group();
  const swift = new T.Group();
  body.add(crusher, swift);
  const equipment = ['pauldron', 'fin', 'buckler'].map(key => new T.MeshBasicMaterial({
    map: art[key], alphaTest: .4, side: T.DoubleSide, toneMapped: false
  }));
  const shoulders = arms.map((_, i) => {
    const shoulder = part(crusher, new T.PlaneGeometry(.52, .354), equipment[0]);
    shoulder.scale.x = i ? 1 : -1;
    return shoulder;
  });
  for (const side of [-1, 1]) {
    const fin = part(swift, new T.PlaneGeometry(.34, .324), equipment[1], side * .37, 1.69, -.10);
    fin.scale.x = side;
  }
  const shield = part(body, new T.PlaneGeometry(.44, .525), equipment[2]);
  const shieldPaint = new T.Color();
  const styles = [null, crusher, swift, shield];
  const weapon = new T.Group();
  arms[1].extremity.add(weapon);
  sprite(weapon, 8, .238, 1.265, 0, .508, -.016, false, weaponArt);
  part(weapon, new T.PlaneGeometry(.102, .74), energy, 0, .74, .002, false);

  function paint(color) {
    armor.map = art[sheetFor(color)];
    for (const material of equipment) material.color.set(color).lerp(silver, .19);
    shieldPaint.copy(equipment[2].color);
  }

  function flashBlock(strength, position) {
    equipment[2].color.copy(shieldPaint).lerp(blockBlue, strength);
    if (!strength) return;
    (shield.visible ? shield : weapon).getWorldPosition(position);
    position.z += .22;
  }

  const jointBasis = new T.Matrix4();
  const axisX = new T.Vector3();
  const axisY = new T.Vector3();
  const axisZ = new T.Vector3();
  function aimPanel(panel, start, end) {
    axisY.subVectors(end, start).normalize();
    axisX.set(axisY.y, -axisY.x, 0);
    if (axisX.lengthSq() < .0001) axisX.set(1, 0, 0);
    axisX.normalize();
    axisZ.crossVectors(axisX, axisY);
    panel.quaternion.setFromRotationMatrix(jointBasis.makeBasis(axisX, axisY, axisZ));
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
    aimPanel(chain.proximal, origin, bend);
    chain.distal.position.copy(bend);
    aimPanel(chain.distal, bend, end);
    chain.extremity.position.copy(end);
  }

  function pose(fighter, time, wall, fall, dx, won, entrance, seated) {
    styles.forEach((piece, index) => { if (piece) piece.visible = index === fighter.entry.kit; });
    const dir = -fighter.side;
    root.rotation.set(fall * .52, dir * .39, -dir * fall * 1.5);
    root.position.y = -fall * fall * 2.75;
    root.position.z = .07 * fighter.side + fall * .39 +
      Math.sin(limit((fighter.dodgedUntil - time) / .28) * Math.PI) * 1.02;
    const stagger = time - fighter.stagger;
    const wobble = fighter.stagger > 0 ? Math.max(0, 1 - stagger / .48) : 0;
    const lunge = fighter.attack ? Math.sin(Math.PI * limit((time - fighter.attack.start) / .48)) : 0;
    const stumble = wobble * Math.cos(stagger * 21);
    const lean = .045 * Math.sin(wall * .003 + fighter.side) - wobble * .2 + lunge * .20;
    body.rotation.x = lean;
    body.rotation.z = dir * (-lunge * .18 + stumble * .25 + Math.sin(fall * 9) * .22 * fall);
    body.position.y = seated ? -.63 : -.14 * Math.abs(stumble) + (won ? .085 * Math.abs(Math.sin(entrance * 5)) : 0);
    head.rotation.set(wobble * -.15, dir * .12, wobble * dir * .16);
    const expression = won ? 2 : wobble > .1 || fall > .08 ? 1 : 0;
    portraits.forEach((face, index) => { face.visible = index === expression; });
    const breathing = .048 * Math.sin(wall * .005);
    head.position.y = 1.995 + breathing * .39;
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const step = Math.min(.40, Math.abs(dx) * 8 + Math.abs(stumble) * .23);
      const stride = step * Math.sin(wall * .020 + i * Math.PI);
      const tuck = Math.sin(fall * 8 + i * 2) * fall;
      const foot = seated ? V(.32 * s, .74, .64) :
        V(.29 * s + dir * lunge * .19, .13 + Math.max(0, stride) * .72 + Math.abs(tuck) * .47, .14 * s + stride + tuck * .34);
      aim(legs[i], V(.21 * s, 1.03 + breathing, 0), foot, V(s * .18, 0, 1));
      legs[i].extremity.rotation.set(stride * -.4 + tuck * .8, dir * stride, s * .08);
    }
    const isCharged = charged(fighter, time);
    energy.color.set(fighter.entry.color).multiplyScalar(isCharged ? 3.4 : 2.1);
    energy.opacity = fighter.attack?.pending ? .99 : isCharged ? .85 : fighter.guard !== null ? .68 : .19;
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
    hand.x += fall * Math.sin(fall * 9) * .27;
    if (won) theta = Math.PI / 2 - dir * (.34 - Math.sin(entrance * 5) * .19);
    if (seated) { theta = .17; hand.y = 1.16; }
    if (entrance < 1.05) theta -= (1 - limit(entrance / 1.05)) * Math.PI * 1.15;
    aim(arms[1], V(.43, 1.61 + breathing, 0), hand, V(.56, -.5, -.5));
    const braced = fighter.guard !== null && !won;
    const shieldArm = styles[fighter.entry.kit] === shield;
    const brace = shieldArm && braced ? 1 : 0;
    aim(arms[0], V(-.43, 1.61 + breathing, 0),
      V((shieldArm ? -.60 : -.44) - fall * .31 - lunge * .12 + dir * brace * .07,
        1.17 + wobble * .3 + fall * .6 + (won ? .32 : 0) + brace * .19, .31 + brace * .14),
      V(-.5, -.7, -.5));
    if (crusher.visible) {
      shoulders.forEach((shoulder, i) => {
        const side = i ? 1 : -1;
        shoulder.position.copy(arms[i].proximal.position);
        shoulder.position.x += side * .085;
        shoulder.position.y += .014;
        shoulder.position.z += .109;
        shoulder.rotation.z = side * -.14 + arms[i].proximal.rotation.z * .10;
      });
    }
    if (shield.visible) {
      shield.position.copy(arms[0].distal.position).lerp(arms[0].extremity.position, .52);
      shield.position.x += dir * .09;
      shield.position.z += .12;
      shield.rotation.set(-.05 - brace * .10, dir * (.13 + brace * .23), -dir * (.12 - brace * .08));
      shield.scale.x = dir;
    }
    arms[1].extremity.quaternion.setFromUnitVectors(Y, V(dir * Math.cos(theta), Math.sin(theta), .10).normalize());
  }
  return { root, paint, pose, flashBlock, armor, id: null };
}

export function arena(canvas, presentation) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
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
        for (const side of [-1, 1]) {
          const x = w / 2 + side * deck * ((round?.edge ?? combat.edge) / 11.5);
          const edge = w / 2 + side * deck / 2;
          flat.fillStyle = '#ff9e3d70';
          flat.fillRect(Math.min(x, edge), floor - h * .031, Math.abs(edge - x), h * .045);
          flat.fillStyle = side < 0 ? '#ffd34e' : '#61fff1';
          flat.fillRect(x - 5, floor - h * .031, 10, h * .047);
        }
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
  const field = makeField(scene, art);
  const { flags, deck } = field;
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
  const dangerRings = models.map(() => {
    const ring = part(deck, new T.RingGeometry(.56, .63, 32),
      new T.MeshBasicMaterial({color: '#ff434f', toneMapped: false}), 0, .073, 0, false);
    ring.rotation.x = -Math.PI / 2;
    return ring;
  });
  const effectMaterial = map => new T.SpriteMaterial({
    map, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false
  });
  const spark = new T.Sprite(effectMaterial(art.hit));
  const trails = models.map(() => {
    const trail = new T.Sprite(effectMaterial(art.block));
    trail.material.color.set('#ffcf83');
    trail.renderOrder = 2;
    scene.add(trail);
    return trail;
  });
  const splash = new T.Sprite(effectMaterial(art.splash));
  const buoy = new T.Sprite(new T.SpriteMaterial({ map: art.buoy, alphaTest: .43, toneMapped: false }));
  buoy.scale.set(.49, .71, 1);
  scene.add(buoy);
  spark.renderOrder = splash.renderOrder = 4;
  scene.add(spark, splash);
  let effectAt = -Infinity;
  let effectX;
  let effectKind;
  let impactSide;
  let impactAngle = 0;
  let holdPoseAt = 0;
  let froze = false;
  let previousAnchors;
  const screen = new T.Vector3();
  const shieldContact = new T.Vector3();
  const foam = part(scene, new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({
    map: art.ripple, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
  }), 0, -1.28, 0, false);
  foam.rotation.x = -Math.PI / 2;
  foam.renderOrder = 3;
  const shock = foam.clone();
  shock.material = foam.material.clone();
  shock.position.y = .047;
  scene.add(shock);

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
  let slowWindows = 0;
  let shownRound;
  let lastMs = 0;

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const ratio = tier > 0 ? Math.min(devicePixelRatio, 1) : .72;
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
    portrait(index, challenger) {
      const model = models[index];
      if (canvas.dataset.art !== 'ready' || !model.root.visible) return;
      const portrait = document.createElement('canvas');
      portrait.width = 384;
      portrait.height = 512;
      const ctx = portrait.getContext('2d');
      if (!ctx) return;

      const studio = new T.Scene();
      const lens = new T.PerspectiveCamera(37, canvas.width / canvas.height, .1, 20);
      if (challenger) {
        model.paint(challenger.entry.color);
        model.armor.color.setScalar(1);
        model.flashBlock(0, shieldContact);
        model.pose({ ...challenger, attack: null, guard: null, stagger: 0, dodgedUntil: 0 },
          2, 0, 0, 0, challenger.entry.stats.wins > 0, 2, false);
      }
      const { x, y, z } = model.root.position;
      lens.position.set(x, y + 1.72, z + 6.95);
      lens.lookAt(x, y + 1.68, z);
      studio.add(model.root);
      renderer.setClearAlpha(0);
      try {
        renderer.render(studio, lens);
        const crop = Math.min(canvas.width, canvas.height * portrait.width / portrait.height);
        const scale = portrait.height / canvas.height;
        ctx.drawImage(canvas, (canvas.width - crop) / 2, 0, crop, canvas.height,
          (portrait.width - crop * scale) / 2, 0, crop * scale, portrait.height);
        return portrait.toDataURL('image/png');
      } catch {
        return undefined;
      } finally {
        renderer.setClearAlpha(1);
        scene.add(model.root);
      }
    },
    impact(kind, receiver, line = 0) {
      effectAt = performance.now();
      effectKind = kind;
      impactSide = receiver.side;
      impactAngle = lineAngle(line);
      holdPoseAt = effectAt + (kind === 'miss' ? 0 : kind === 'block' ? combat.blockStopMs : combat.hitStopMs);
      froze = false;
      canvas.dataset.impact = kind;
      spark.material.map = kind === 'block' ? art.block : art.hit;
      effectX = receiver.side * Math.min(5.25, receiver.depth - (kind === 'block' ? .38 : .82));
    },
    resume(ms) {
      effectAt += ms;
      holdPoseAt += ms;
      lastMs += ms;
    },
    draw(round, phase, now, dt, replay, entrance = 2) {
      if (width !== canvas.clientWidth || height !== canvas.clientHeight) resize();
      const frameMs = now - lastMs;
      lastMs = now;
      if (canvas.dataset.art === 'ready' && warmFrames++ > 35 && !document.hidden) {
        sum += frameMs;
        samples++;
        if (samples >= 90 || sum >= 1500 && samples >= 6) {
          const mean = sum / samples;
          canvas.dataset.frameMs = mean.toFixed(1);
          slowWindows = mean > 17.5 ? slowWindows + 1 : 0;
          if (tier > 0 && slowWindows >= (tier === 2 ? 1 : 2)) {
            tier--;
            slowWindows = 0;
            resize();
          }
          sum = samples = 0;
        }
      }
      const frozen = now < holdPoseAt && phase !== 'calibration';
      canvas.toggleAttribute('data-frozen', frozen);
      if (frozen && froze) return previousAnchors;
      froze = frozen;
      if (!frozen) water.uniforms.time.value += phase === 'replay' ? dt * .44 : dt;
      flutter(flags, water.uniforms.time.value);
      drawBoundaries(field, round, phase);
      const falling = phase === 'replay' && round.ringout;
      if (falling) replay = Math.min(.4, replay) * .4 + Math.max(0, replay - .4);
      const fallSide = falling ? -round.winner.side : 0;
      const zoom = falling ? Math.sin(limit(replay / 2.1) * Math.PI) : 0;
      const fit = Math.max(1, 1.62 / camera.aspect);
      const effect = effectAt === -Infinity ? Infinity : Math.max(0, now - Math.max(effectAt, holdPoseAt)) / 460;
      const recoil = now - holdPoseAt;
      const kick = !frozen && phase !== 'calibration' && recoil >= 0 && recoil < 240 && effectKind !== 'miss' ?
        Math.cos(recoil / 48) * (1 - recoil / 240) ** 1.28 * (effectKind === 'block' ? .27 : .34) : 0;
      const intro = phase === 'calibration' ? 1 - limit(entrance / 4) : 0;
      deck.position.y = -.026 + Math.sin(water.uniforms.time.value * 1.22) * .025;
      deck.rotation.z = round.tilt;
      buoy.visible = phase === 'fight' && round.current !== 0 && round.time > 9.25 && round.time < 11;
      if (buoy.visible) buoy.position.set(0, .42 + .10 * Math.sin(round.time * 9), .16);
      const hero = presentation === 'hero' || phase === 'finale';
      camera.position.set(.15 + fallSide * zoom * .74 + intro * .8 + (hero ? .77 : 0),
        (hero ? 3.75 : 4.85) * fit - zoom * .43 - intro * .50,
        (hero ? 9.1 : 11.5) * fit - zoom * .62 - intro * .42);
      camera.lookAt(fallSide * zoom * 1.31, hero ? 1.03 : .79, 0);
      camera.translateX(kick * Math.cos(impactAngle) * (impactSide ?? 0));
      camera.translateY(kick * Math.sin(impactAngle));
      camera.updateMatrixWorld();
      const anchors = [];
      models.forEach((model, i) => {
        const fighter = round?.fighters[i];
        model.root.visible = Boolean(fighter);
        blots[i].visible = Boolean(fighter);
        dangerRings[i].visible = Boolean(fighter && fighter.depth >= round.edge - .015 && phase !== 'finale');
        if (!fighter) return;
        const kit = kits[fighter.entry.kit] ?? kits[0];
        model.root.scale.set(1.12 * kit.width, 1.12 * kit.height, 1.12);
        if (model.id !== fighter.entry.id) { model.id = fighter.entry.id; model.paint(fighter.entry.color); }
        const drop = fighter.side === fallSide ? limit((replay - .16) / 1.53) : 0;
        const x = phase === 'finale' ? (i ? 2.45 : -.22) :
          fighter.side * Math.min(5.62, fighter.depth) + fallSide * drop * 1.58;
        const previous = model.root.position.x;
        const stop = frozen;
        if (!stop) {
          model.root.position.x = shownRound === round ? T.MathUtils.lerp(previous, x, 1 - Math.exp(-dt * 11)) : x;
          model.pose(fighter, round.time, now, drop, model.root.position.x - previous,
            round.winner === fighter && (phase === 'replay' || phase === 'finale'), entrance, phase === 'finale' && i === 1);
          model.root.position.y += deck.position.y + Math.sin(deck.rotation.z) * model.root.position.x;
        }
        const blocking = effectKind === 'block' && fighter.side === impactSide && effect < 1;
        model.flashBlock(blocking ? (1 - effect) ** 2 : 0, shieldContact);
        model.armor.color.setScalar(stop && fighter.side === impactSide && !blocking ? 4.5 : 1);
        screen.set(model.root.position.x, 2.62 * kit.height + model.root.position.y, model.root.position.z).project(camera);
        anchors.push([(screen.x + 1) * 50, (1 - screen.y) * 50]);
        const trail = trails[i];
        const attack = fighter.attack;
        trail.visible = phase === 'fight' && Boolean(attack?.pending);
        if (trail.visible) {
          trail.position.set(model.root.position.x - fighter.side * .46, 1.78, .28);
          trail.scale.set(2.08, .84, 1);
          trail.material.rotation = lineAngle(attack.line);
          trail.material.opacity = attack.power ? .98 : .83;
        }
        blots[i].position.x = model.root.position.x;
        blots[i].visible = drop < .33;
        dangerRings[i].visible &&= drop < .33;
        dangerRings[i].position.x = model.root.position.x;
      });
      shownRound = round;
      spark.visible = effect < 1 && effectKind !== 'miss';
      if (spark.visible) {
        if (effectKind === 'block') spark.position.copy(shieldContact);
        else spark.position.set(effectX, 1.56, .35);
        spark.scale.setScalar((effectKind === 'power' ? 3.75 : effectKind === 'counter' ? 2.9 : 1.44) + effect * 1.8);
        spark.material.opacity = .95 * (1 - effect ** 2);
        spark.material.rotation = .18 + effect * .47;
      }
      shock.visible = spark.visible;
      if (shock.visible) {
        shock.position.set(effectX, .058, .08);
        shock.scale.setScalar(.32 + effect * (effectKind === 'power' ? 2.1 : 1.49));
        shock.material.opacity = (.95 - effect * .87);
      }
      const contactRipple = effect < 1 && effectKind !== 'miss';
      foam.visible = (falling && replay > .84) || contactRipple;
      splash.visible = falling && replay > .84 && replay < 1.69;
      if (foam.visible) {
        const ripple = splash.visible || falling && replay > .84 ? limit((replay - .84) / 1.25) : effect;
        foam.position.x = falling && replay > .84 ? fallSide * 6.51 : effectX;
        foam.position.z = falling && replay > .84 ? .12 : 2.30;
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
      previousAnchors = anchors;
      return anchors;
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
      field.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
    }
  };
}
