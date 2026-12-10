import {
  ACESFilmicToneMapping, BasicShadowMap, Color, DirectionalLight, Fog, Group, HalfFloatType, HemisphereLight,
  Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Scene,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget
} from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { encounter, FLOORS, travelTime } from './rules.js';
import { createActors } from './actors.js';
import { createAtmosphere, createEffects } from './effects.js';
import { createMaterials } from './materials.js';
import { characterMotion, droneFlight, entranceFor } from './motion.js';
import { createQualityController, QUALITY } from './quality.js';
import { buildSet, THEMES } from './sets.js';
import hdri from './assets/studio.hdr?url';

const project = new Vector3();
const hitCenter = new Vector3();
const clamp = (n) => Math.max(0, Math.min(1, n));

export function createWorld(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(47, 1, .08, 125);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const kit = createMaterials(renderer);
  const actors = new Group();
  const actorKit = createActors(kit);
  const atmosphere = createAtmosphere(kit);
  const fx = createEffects(scene, kit, camera);
  scene.add(actors, atmosphere.root);

  const ground = new HemisphereLight(0xaabddb, 0x716575, 1.16);
  const key = new DirectionalLight(0xffd2ab, 1.8);
  key.castShadow = true;
  key.shadow.camera.left = -8.2;
  key.shadow.camera.right = 8.2;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  key.shadow.camera.near = .32;
  key.shadow.camera.far = 28;
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.00012;
  key.shadow.normalBias = .027;
  key.shadow.radius = 3;
  const practicals = [
    new PointLight(0xffdab5, 41, 15, 2), new PointLight(0xa8dfe8, 32, 17, 2)
  ];
  scene.add(ground, key, key.target, ...practicals);

  let disposed = false;
  let environment;
  new HDRLoader().load(hdri, (source) => {
    if (disposed) {
      source.dispose();
      return;
    }
    const pmrem = new PMREMGenerator(renderer);
    environment = pmrem.fromEquirectangular(source);
    scene.environment = environment.texture;
    source.dispose();
    pmrem.dispose();
  });

  const floors = FLOORS.map((_, index) => buildSet(kit, index));
  const shadows = kit.graphic(64, 64, (ctx) => {
    const fade = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
    fade.addColorStop(0, '#10101ed8');
    fade.addColorStop(.51, '#14111f7a');
    fade.addColorStop(1, '#11152500');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
  }, { transparent: true, depthWrite: false });
  const disc = kit.ownGeometry(new PlaneGeometry(2, 2));

  let shownFloor = -1;
  let shownTargets;
  let models = [];
  let drone;
  let rigPool;
  let backdrop;
  let entryProps;
  let barricades;
  let entryKey;
  let doors = [];
  let width = 1;
  let height = 1;
  let baseFov = 47;
  let post;
  let quality;
  const initial = renderer.extensions.has('EXT_color_buffer_float') ? 0 : 1;
  const adaptation = createQualityController(initial);

  function updateSize() {
    const ratio = Math.min(devicePixelRatio, 1920 / width, 1080 / height) * quality.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    baseFov = Math.max(47, 360 / Math.PI * Math.atan(.71 / camera.aspect));
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    if (post) {
      post.composer.setPixelRatio(ratio);
      post.composer.setSize(width, height);
    }
  }

  function dropPost() {
    if (!post) return;
    post.output.dispose();
    post.bloom.dispose();
    post.composer.dispose();
    post = null;
  }

  function configure(next) {
    quality = next;
    canvas.dataset.quality = quality.name;
    renderer.shadowMap.enabled = Boolean(quality.shadow);
    renderer.shadowMap.type = quality.bloom ? PCFShadowMap : BasicShadowMap;
    key.castShadow = Boolean(quality.shadow);
    key.shadow.map?.dispose();
    key.shadow.map = null;
    key.shadow.mapSize.set(quality.shadow || 128, quality.shadow || 128);
    key.shadow.needsUpdate = true;
    if (quality.bloom && !post) {
      const target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples: 2 });
      const composer = new EffectComposer(renderer, target);
      const bloom = new UnrealBloomPass(new Vector2(2, 2), .22, .47, 1.16);
      const output = new OutputPass();
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(output);
      post = { composer, bloom, output };
    } else if (!quality.bloom) dropPost();
    updateSize();
  }

  configure(QUALITY[initial]);

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    updateSize();
  }

  function shadow(x, z, sx, sz) {
    const contact = new Mesh(disc, shadows);
    contact.position.set(x, .014, z);
    contact.rotation.x = -Math.PI / 2;
    contact.scale.set(sx, sz, 1);
    actors.add(contact);
    return contact;
  }

  function cameraRail(mission, shake, ending) {
    const practice = mission.phase === 'practice';
    const t = practice ? clamp(mission.clock / .72)
      : mission.phase === 'travel' ? clamp((mission.clock - mission.phaseAt) / travelTime(mission)) : 1;
    const ease = t * t * (3 - 2 * t);
    const opening = mission.floor === 0 && !mission.wave;
    const startZ = mission.wave ? 8.4 : opening && mission.operationAt ? 12.7 : 15.7;
    const endZ = practice ? 12.7 : mission.wave ? .4 : 8.4;
    const s = (mission.floor + mission.wave) % 2 ? -1 : 1;
    const combat = mission.phase === 'fight' ? mission.clock - mission.phaseAt : 0;
    const drift = Math.sin(t * Math.PI) * s * .76 + Math.sin(combat * .66) * .17;
    const step = Math.sin(t * Math.PI * 5) * Math.sin(t * Math.PI);
    const y = 2.36 + step * .069;
    const glance = s * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) * .83;
    const dolly = Math.min(.83, combat * .083);
    const retreat = Math.min(3.0, ending * 1.21);
    const recoil = reducedMotion.matches ? .22 : 1;
    const fallback = mission.result === 'failed' ? -.22 : .22;
    camera.position.set(drift + shake.x * recoil, y + shake.y * recoil + retreat * fallback, startZ + (endZ - startZ) * ease - dolly + retreat);
    const fov = baseFov + shake.fov * recoil;
    if (Math.abs(fov - camera.fov) > .02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(glance - drift * .42, 1.64 + shake.y * .2 + step * .025, camera.position.z - 10);
    camera.rotateZ(shake.roll * recoil);
    camera.updateMatrixWorld();
    const anchor = mission.wave ? -9.5 : -2.1;
    const z = mission.phase === 'travel' ? camera.position.z - 10 : anchor;
    key.position.set(-3.8, mission.floor === 3 ? 8.4 : 7.8, z + 5.8);
    key.target.position.set(0, 1.12, z);
    practicals[0].position.set(-3.7, mission.floor === 3 ? 4.4 : 4.93, z + 2.6);
    practicals[1].position.set(4.25, mission.floor === 3 ? 3.2 : 4.82, z - 5.25);
  }


  function setEntryProps(mission) {
    const token = mission.phase === 'practice' ? -1 : mission.floor * 2 + mission.wave;
    if (token === entryKey) return;
    entryKey = token;
    if (barricades) kit.releaseBatch(barricades);
    entryProps?.removeFromParent();
    entryProps = new Group();
    barricades = new Group();
    entryProps.add(barricades);
    scene.add(entryProps);
    doors = [];
    if (token === -1) return;
    const { bevel, box, material } = kit;
    const bodies = encounter(mission.floor, mission.wave, mission.players.length, mission.difficulty);
    for (const target of bodies) {
      if (target.kind !== 'guard') continue;
      const entrance = target.archetype === 'runner' ? 'slide' : entranceFor(mission.floor, mission.wave, target.id);
      for (const stop of target.route.cover) {
        bevel(barricades, material(mission.floor === 1 ? 0x61717a : 0x425763, 'metal'),
          stop.x, stop.height * .47, stop.z, .89, stop.height * .94, .58).castShadow = true;
        bevel(barricades, material(0x9ba4a3, 'metal'), stop.x, stop.height - .038, stop.z, .93, .078, .63);
        box(barricades, material(0xe3a974), stop.x, stop.height * .54, stop.z + .301, .63, .032, .019);
      }
      if (entrance === 'door') {
        const gateX = target.route.origin.x;
        const gateZ = target.route.origin.z - .67;
        const iron = material(0x597280, 'metal');
        const silver = material(0x889999, 'metal');
        box(entryProps, iron, gateX, 2.61, gateZ, 2.03, .21, .35);
        for (const side of [-1, 1]) {
          box(entryProps, iron, gateX + side * 1.02, 1.32, gateZ, .18, 2.62, .26);
          const panel = bevel(entryProps, silver, gateX + side * .46, 1.29, gateZ, .90, 2.45, .16);
          doors.push({ panel, side, x: gateX, delay: target.id * .009 });
        }
        box(entryProps, material(0x8defcd, 'light'), gateX, 2.55, gateZ + .18, 1.57, .035, .026);
      }
    }
    kit.batch(barricades);
  }

  function patrols(mission) {
    const patrol = [-1, 1].map((side, index) => {
      const target = {
        id: index, kind: 'guard', archetype: index ? 'runner' : 'sentry', x: side * 6.16, z: mission.wave ? -16 : -8.6,
        victim: null, hitAt: -Infinity, downAt: null
      };
      return { target, ...actorKit.person(target), aim: 0, side };
    });
    if (mission.floor === 0 && mission.wave === 0) {
      const target = { id: 3, kind: 'guard', archetype: 'shield', x: .35, z: 9.2, open: true, victim: null, hitAt: -Infinity, downAt: null };
      patrol.push({ target, ...actorKit.person(target), aim: 0, side: -1, opening: true });
    }
    return patrol;
  }

  function sync(mission) {
    setEntryProps(mission);
    if (shownFloor !== mission.floor) {
      floors[shownFloor]?.set.removeFromParent();
      shownFloor = mission.floor;
      const t = THEMES[shownFloor];
      scene.add(floors[shownFloor].set);
      scene.background = new Color(t.fog);
      scene.fog = new Fog(t.fog, shownFloor === 3 ? 33 : 16, shownFloor === 3 ? 104 : 42);
      scene.environmentIntensity = [.66, .70, .52, .55][shownFloor];
      scene.environmentRotation.y = shownFloor * .83;
      renderer.toneMappingExposure = t.exposure;
      key.color.setHex(t.key);
      key.intensity = [1.3, 1.15, .77, 1.68][shownFloor];
      ground.color.setHex(t.sky);
      ground.intensity = [.83, .82, .69, .76][shownFloor];
      practicals[0].color.setHex(t.practical);
      practicals[0].intensity = [53, 48, 52, 22][shownFloor];
      practicals[1].color.setHex(t.accent);
      practicals[1].intensity = [31, 40, 30, 23][shownFloor];
      fx.reset();
    }
    if (shownTargets === mission.targets) return;
    shownTargets = mission.targets;
    rigPool?.dispose();
    rigPool = null;
    kit.releaseBatch(actors);
    actors.clear();
    backdrop = null;
    drone = null;
    if (mission.targets[0]?.kind === 'core') {
      drone = actorKit.drone(actors);
      drone.hull.position.z = mission.targets[0].z;
      shadow(0, mission.targets[0].z, 3.76, 1.93);
    }
    models = mission.targets.map((target) => {
      if (target.kind === 'practice') return { target, ...actorKit.practice(actors, target) };
      if (target.kind === 'core') return { target, ...actorKit.core(actors) };
      const person = actorKit.person(target);
      const covers = target.route?.cover ?? [];
      return { target, ...person, covers, contact: shadow(target.x, target.z, .82, .65), aim: 0 };
    });
    if (!mission.targets.length) backdrop = patrols(mission);
    const people = backdrop ?? models.filter(({ target }) => target.kind === 'civilian' || target.kind === 'guard');
    if (people.length) rigPool = actorKit.pool(actors, people);
  }

  function point(x, y, z) {
    project.set(x, y, z).project(camera);
    return { x: project.x, y: -project.y };
  }

  function region(target, x, y, z, width, height, part) {
    const center = point(x, y, z);
    return {
      ...center, target, part, z, weak: part === 'weak',
      rx: Math.abs(point(x + width, y, z).x - center.x),
      ry: Math.abs(point(x, y + height, z).y - center.y)
    };
  }


  function bodyRegions(model, regions) {
    const { target, group, head, headCenter, torso, bodyCenter, covers, limbs } = model;
    if (!target.hp || !group.visible || group.position.y < -.45) return;
    function limbRegion(bone, x, y, z, w, h, part = 'body') {
      hitCenter.set(x, y, z).applyMatrix4(bone.matrixWorld);
      if (covers.some((cover) => Math.abs(hitCenter.x - cover.x) < .45
          && hitCenter.y < cover.height + h * .18 && hitCenter.z < cover.z && hitCenter.z > cover.z - 1.5)) return;
      regions.push(region(target, hitCenter.x, hitCenter.y, hitCenter.z, w, h, part));
    }
    if (target.kind === 'civilian') {
      limbRegion(torso, 0, 1.40, .279, .61, .75, 'rescue');
      limbRegion(head, 0, 1.97, .30, .28, .30);
      limbRegion(torso, 0, 1.30, .269, .47, .45);
      for (const { knee } of limbs) limbRegion(knee, 0, -.22, .14, .16, .28);
      return;
    }
    const lens = target.archetype === 'shield';
    limbRegion(head, headCenter.x, headCenter.y, headCenter.z, lens ? .38 : .31, .28, 'weak');
    limbRegion(torso, bodyCenter.x, bodyCenter.y, bodyCenter.z, .48, .45);
    for (const { elbow, knee } of limbs) {
      limbRegion(elbow, 0, -.17, .22, .167, .25);
      limbRegion(knee, 0, -.23, .16, .162, .27);
    }
  }

  function animatePatrols(mission, age, dt) {
    if (!backdrop) return;
    const p = clamp(age / travelTime(mission));
    for (const person of backdrop) {
      const { target, side } = person;
      const clip = characterMotion(target, mission.floor, mission.wave, mission.clock, 2.10 + age);
      clip.moveX = target.x + side * p * 3.2;
      clip.moveZ = target.z - p * 2.5;
      clip.turn = side * 1.1 + Math.sin(age * 1.8) * .29;
      clip.stride = .53;
      clip.waveHand = .46 * Math.sin(age * Math.PI / travelTime(mission)) ** 4;
      clip.visible = p < .94;
      if (person.opening) {
        clip.moveX = .35 - 2.21 * p;
        clip.moveZ = 9.2 - 11.8 * p;
        clip.turn = -.23 * Math.cos(p * Math.PI);
        clip.moveY = .06 * Math.sin(p * 18);
        clip.visible = p < .995;
      }
      actorKit.posed(person, clip, dt);
    }
  }

  function frame(mission, dt = 0, ending = 0) {
    sync(mission);
    cameraRail(mission, fx.frame(dt), ending);
    atmosphere.frame(mission.floor, mission.clock, quality);
    const regions = [];
    const age = mission.clock - mission.phaseAt;
    const doorProgress = mission.phase === 'travel' ? 0 : Math.min(1, age * 4.8);
    for (const { panel, side, x, delay } of doors) {
      panel.position.x = x + side * (.46 + Math.max(0, doorProgress - delay) * .97);
    }
    animatePatrols(mission, age, dt);
    const droneDescent = drone && mission.phase === 'clear' ? Math.min(1.35, age * 1.7) : 0;
    if (drone) {
      const flight = droneFlight(mission.phase === 'clear' ? mission.phaseAt : mission.clock);
      const flying = 1 - clamp(droneDescent / 1.35);
      drone.hull.position.set(flight.x * flying, 2.23 + flight.y * flying - droneDescent, mission.targets[0].z + flight.z * flying);
      drone.hull.rotation.set(0, flight.yaw * flying, flight.roll * flying);
      drone.hull.updateMatrixWorld(true);
      drone.engines.forEach((rotor, i) => { rotor.rotation.y = mission.clock * (i ? 27 : -27); });
      if (droneDescent && !drone.shutdown) {
        drone.shutdown = true;
        fx.droneShutdown(drone.hull.position);
      }
    }
    for (const model of models) {
      const { target, group, contact } = model;
      const { x, z, kind } = target;
      const stop = mission.elapsed < (target.freezeUntil ?? 0);
      if (kind === 'practice') {
        actorKit.coreState(model, target, mission.clock, mission.clock - target.hitAt < .10);
        if (age >= .48) regions.push(region(target, x, target.y, z, .65, .57, 'weak'));
        continue;
      }
      if (kind === 'core') {
        if (!stop) {
          group.position.set(x, target.y - 2.23, .80).applyMatrix4(drone.hull.matrixWorld);
          group.rotation.copy(drone.hull.rotation);
        }
        actorKit.coreState(model, target, mission.clock, stop);
        if (target.hp) regions.push(region(target, group.position.x, group.position.y, group.position.z + .13, .36, .34, 'weak'));
        continue;
      }
      if (!stop) {
        const evacuating = mission.phase === 'clear' && kind === 'civilian';
        const clip = characterMotion(target, mission.floor, mission.wave, mission.clock + ending * .34,
          mission.phase === 'clear' && !evacuating ? 2 + age : age, evacuating);
        if (target.downAt !== null && kind === 'guard') {
          clip.moveX = group.position.x;
          clip.moveZ = group.position.z;
        }
        actorKit.posed(model, clip, dt);
        contact.visible = group.visible;
        contact.position.x = group.position.x;
        contact.position.z = group.position.z;
        contact.scale.set(.82 * clip.scale, .65 * clip.scale, 1);
      }
      if (mission.phase === 'fight') bodyRegions(model, regions);
    }
    rigPool?.frame(mission.elapsed);
    return regions.sort((a, b) => a.target === b.target ? Number(b.weak) - Number(a.weak) : b.z - a.z);
  }

  function draw(frameMs) {
    if (post) post.composer.render();
    else renderer.render(scene, camera);
    const next = adaptation.sample(frameMs);
    if (next) configure(next);
  }

  function dispose() {
    disposed = true;
    dropPost();
    rigPool?.dispose();
    for (const floor of floors) floor.sky?.dispose();
    fx.dispose();
    atmosphere.dispose();
    kit.dispose();
    key.shadow.dispose();
    environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return { resize, frame, draw, shot: fx.shot, incoming: fx.incoming, dispose };
}
