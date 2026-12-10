import { ACESFilmicToneMapping, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { clamp, wrapAngle } from './car.js';
import { createEffects } from './effects.js';
import { createKartModel, createWheelSet, kartMaterials } from './kart.js';
import { boostPunch, createMotion, stepMotion } from './motion.js';
import { createPodium } from './podium.js';
import { podiumRacers } from './standings.js';
import { viewLayout, viewportRect } from './view-layout.js';
import { createWorld } from './world.js';

const tiers = [
  { scale:.55, shadow:0, effects:false }, { scale:.67, shadow:0, effects:false },
  { scale:.78, shadow:0, effects:false }, { scale:.9, shadow:0, effects:true },
  { scale:1, shadow:0, effects:true }, { scale:1, shadow:1024, effects:true }
];

export function createRenderer(stage, canvas, track, key, race, views, presentation) {
  const renderer = new WebGLRenderer({ canvas, antialias: views.length < 3, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.autoClear = false;
  const world = createWorld(renderer,track,key,race.tiles,race.courseHazards,race.pace,race.laps);
  const podium = createPodium(world.scene,track);
  const fx = createEffects(world.scene, world, key === 'frost');
  const mats = kartMaterials();
  const poseWheels = createWheelSet(world.scene,race.racers.length,mats);
  for (const racer of race.racers) {
    racer.look = createKartModel(racer.color,racer.number,mats,world.halo,racer.avatar,racer.tune?.style);
    racer.look.root.rotation.order = 'YXZ';
    racer.camera = new PerspectiveCamera(58,1,.25,780);
    racer.view = racer.car.heading;
    racer.cameraY = racer.car.ground;
    racer.shakeUntil = -Infinity;
    racer.cameraKick = 0;
    racer.kickVelocity = 0;
    racer.motion = createMotion();
    world.scene.add(racer.look.root);
  }

  let quality = tiers.length - (views.length >= 3 ? 2 : 1);
  const originalMaterials = new Map();
  function simplifyMaterials() {
    world.scene.traverse(mesh => {
      const original = mesh.material;
      if (!original?.isMeshStandardMaterial) return;
      if (!originalMaterials.has(original)) {
        const { color, map, emissive, emissiveMap, emissiveIntensity, transparent, opacity, depthWrite, side, fog, vertexColors } = original;
        originalMaterials.set(original,new MeshLambertMaterial({
          color,map,emissive,emissiveMap,emissiveIntensity,transparent,opacity,depthWrite,side,fog,vertexColors
        }));
        originalMaterials.get(original).onBeforeCompile = original.onBeforeCompile;
      }
      mesh.material = originalMaterials.get(original);
    });
  }
  const updateTier = () => {
    const setting = tiers[quality];
    const shadowSize = setting.shadow;
    renderer.setPixelRatio(setting.scale * Math.min(1,window.devicePixelRatio || 1));
    renderer.setSize(Math.max(1,stage.clientWidth),Math.max(1,stage.clientHeight),false);
    renderer.shadowMap.enabled = Boolean(shadowSize);
    if (shadowSize && world.sun.shadow.mapSize.x !== shadowSize) {
      world.sun.shadow.map?.dispose();
      world.sun.shadow.map = null;
      world.sun.shadow.mapSize.setScalar(shadowSize);
    }
    if (!setting.shadow && !originalMaterials.size) simplifyMaterials();
    canvas.dataset.quality = String(quality);
  };
  const resize = new ResizeObserver(updateTier);
  resize.observe(stage);
  updateTier();

  function pose(racer, dt, time, winner) {
    const { car, look, camera } = racer;
    const motion = racer.motion;
    if (!motion.impact && car.hit) racer.hud?.feedback('hit');
    if (!Number.isFinite(motion.boostAge) && car.boost) racer.hud?.feedback('boost');
    stepMotion(motion,car,dt);
    const impact = motion.impact;
    const spin = impact?.yaw ?? 0;
    const up = track.y[(racer.index+1)%track.size];
    const down = track.y[(racer.index+track.size-1)%track.size];
    const slope = (up-down) * track.size / (2*track.length) * Math.cos(car.heading-track.heading(racer.index));
    look.root.position.set(car.x,car.ground+car.y+(impact?.lift ?? 0),car.z);
    look.root.visible = true;
    const celebrating = racer.finishedAt !== null;
    const elapsed = celebrating ? race.elapsed - racer.finishedAt : 0;
    const age = celebrating && winner === racer ? elapsed-Math.min(1,elapsed)*.5 : elapsed;
    look.root.rotation.y = car.heading + spin + (celebrating ? Math.min(age,1.12)*Math.PI*2/1.12 : 0);
    look.root.rotation.x = -Math.atan(slope) * (1 - Math.min(1,car.y));
    const idle = Math.sin(time*5+racer.number)*.02;
    const rev = racer.holding || car.boost ? Math.sin(time*25+racer.number)*.019 : 0;
    look.body.position.y = motion.suspension + rev;
    look.body.rotation.set(motion.pitch,0,motion.bank);
    const {torso,head,arms,ears,tail} = look.driver;
    torso.rotation.set(motion.pitch*.63 + (impact ? -.27*impact.recoil : .035) + idle,motion.headTurn*.25,motion.lean);
    torso.position.y = .87 + motion.suspension*.29 + rev;
    head.rotation.set(-motion.pitch*.71-idle,motion.headTurn,-motion.lean*.55);
    arms.forEach((arm,i) => {
      const side = i === 0 ? -1 : 1;
      arm.rotation.set(side*car.steer*.26 - (impact?.recoil ?? 0)*.53,.20*side*motion.lean,side*motion.headTurn*.41);
    });
    ears.forEach((ear,i) => {
      const side = i === 0 ? -1 : 1;
      ear.rotation.set(motion.pitch*-1.8+rev*4,0,side*(.11+idle) + motion.earFollow*.52);
    });
    tail.rotation.set(motion.pitch*1.7, -motion.earFollow*1.25, idle*2);
    look.guard.visible = car.guard > 0;
    if (look.guard.visible) look.guard.material.uniforms.time.value = time+racer.number*.19;
    look.jet.visible = car.boost > 0 && !impact;
    look.glow.visible = look.jet.visible;
    if (look.jet.visible) {
      look.flame.material.uniforms.time.value = time+racer.number*.29;
      look.glow.material.opacity = .36 + Math.sin(time*46+racer.number)*.13;
    }
    look.pivots.forEach((pivot,i) => {
      const side = i % 2 ? 1 : -1;
      pivot.rotation.y = i < 2 ? -car.steer*.47 : 0;
      pivot.position.y = .46*look.wheels[i].scale.y+motion.bank*side*.17 + motion.suspension*.21;
    });
    for (const wheel of look.wheels) wheel.rotation.x += car.speed*dt/(.48*wheel.scale.y);

    racer.view += wrapAngle(car.heading - racer.view) * (1 - Math.exp(-7 * dt));
    racer.cameraY += (car.ground + car.y - racer.cameraY) * (1 - Math.exp(-5 * dt));
    const target = car.boost && !celebrating ? 1 : 0;
    // Substep the spring so a long browser frame cannot launch the camera.
    for (let remaining = dt; remaining > 0;) {
      const step = Math.min(remaining,1/90);
      racer.kickVelocity += ((target-racer.cameraKick)*195-racer.kickVelocity*17)*step;
      racer.cameraKick += racer.kickVelocity*step;
      remaining -= step;
    }
    const grid = clamp((-race.elapsed+.55)/.8,0,1);
    const shake = Math.sin(time * 75) * clamp((racer.shakeUntil - race.elapsed)*.7,0,.27);
    const dip = (impact?.recoil ?? 0) * .61;
    const backing = 6.25 + racer.cameraKick*.84 + grid*1.55;
    const orbit = celebrating ? Math.min(age,1) * 2.18 : 0;
    const angle = racer.view + orbit + (presentation === 'hero' ? .55 : 0);
    camera.position.set(car.x - Math.sin(angle)*backing + shake,3.05 + racer.cameraY + grid*1.62 + shake*.37 - dip,
      car.z - Math.cos(angle)*backing);
    const ahead = celebrating || presentation === 'hero' ? .45 : 5.15;
    camera.lookAt(car.x+Math.sin(racer.view)*ahead,1.20+racer.cameraY+slope*2.6,car.z+Math.cos(racer.view)*ahead);
    camera.rotateZ(dip*.078*(car.hitDir||1));
    camera.fov = 54 + clamp(car.speed,0,44)*.19 + racer.cameraKick*4 + boostPunch(motion.boostAge);
  }

  const samples = [];
  const point = new Vector3(), worldPoint = new Vector3();
  let phase = race.phase, layout = viewLayout(phase,views.length), renderCount = 0, podiumStart = 0;
  let slowWindows = 0, podiumBurst = 0, leaders;
  function markers(racer) {
    const hud = racer.hud;
    if (!hud) return;
    const { car, camera } = racer;
    const dx = Math.sin(car.heading), dz = Math.cos(car.heading);
    let target = null, closest = Infinity;
    for (const [rival,tag] of hud.tags) {
      const x = rival.car.x - car.x, z = rival.car.z - car.z;
      const distance = Math.hypot(x,z);
      const ahead = x * dx + z * dz;
      worldPoint.set(rival.car.x,rival.car.ground+rival.car.y+2.35,rival.car.z);
      point.copy(worldPoint).project(camera);
      const visible = distance < 40 && point.z < 1 && point.z > 0 && Math.abs(point.x) < .89 && Math.abs(point.y) < .7;
      tag.hidden = !visible;
      tag.classList.remove('kart-target');
      if (!visible) continue;
      tag.style.left = `${(point.x*.5+.5)*100}%`;
      tag.style.top = `${(.5-point.y*.5)*100}%`;
      if (ahead > 2 && Math.abs(dx*z-dz*x) < Math.max(2,ahead*.28) && distance < closest) {
        target = tag;
        closest = distance;
      }
    }
    target?.classList.add('kart-target');
  }
  function draw(time,dt,frame) {
    if (phase !== race.phase) {
      phase = race.phase;
      layout = viewLayout(phase,views.length);
      samples.length = 0;
      if (phase === 'podium') { podiumStart = time; podiumBurst = 0; leaders = podiumRacers(race.ordered); }
    }
    const { shared, boxes } = layout;
    if (!boxes.length) return;
    const focused = shared ? (leaders ??= podiumRacers(race.ordered))[0] : views[0];
    podium.stage.visible = shared;
    if (shared) {
      const age = time - podiumStart;
      podium.pose(race.racers,leaders,age);
      if (age >= podiumBurst * .48 && podiumBurst < 3 && focused.finishedAt !== null && !focused.assisted) {
        const { x,y,z } = focused.look.root.position;
        fx.burst({ car:{ x,z,y:0,ground:y,heading:podium.stage.rotation.y } },34,'confetti');
        podiumBurst++;
      }
    }
    else {
      const winner = race.ordered.find(racer => !racer.assisted && (presentation || !racer.bot) && racer.finishedAt !== null);
      for (const racer of race.racers) pose(racer,dt,time,winner);
    }
    poseWheels(race.racers);
    const setting = tiers[quality];
    world.animate(time,setting.effects,race.elapsed);
    fx.draw(race,dt,setting.effects,time);
    if (setting.shadow && renderCount++ % 2 === 0) {
      const center = shared ? podium.stage.position : focused.car;
      world.followSun(center.x,center.z);
      renderer.shadowMap.needsUpdate = true;
    }
    const pixelRatio = renderer.getPixelRatio();
    renderer.info.reset();
    renderer.setScissorTest(false);
    renderer.setClearColor(0x161438);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const [index, box] of boxes.entries()) {
      const racer = shared ? focused : views[index];
      const [x,y,w,h] = viewportRect(box,canvas.width,canvas.height);
      renderer.setViewport(x / pixelRatio,y / pixelRatio,w / pixelRatio,h / pixelRatio);
      renderer.setScissor(x / pixelRatio,y / pixelRatio,w / pixelRatio,h / pixelRatio);
      const camera = shared ? podium.camera : racer.camera;
      camera.aspect = w / Math.max(1,h);
      camera.updateProjectionMatrix();
      world.pickupView(camera,time,setting.effects);
      renderer.render(world.scene,camera);
      if (!shared && !presentation) markers(racer);
    }

    if (!shared && phase === 'race' && race.elapsed > 1 && document.visibilityState === 'visible' && frame > 0) samples.push(frame);
    if (samples.length >= 60) {
      samples.sort((a,b) => a-b);
      const median = samples[Math.floor(samples.length * .5)], p95 = samples[Math.floor(samples.length * .95)];
      canvas.dataset.frameMedianMs = median.toFixed(1);
      canvas.dataset.frameP95Ms = p95.toFixed(1);
      canvas.dataset.measuredTier = String(quality);
      canvas.dataset.calls = String(renderer.info.render.calls);
      slowWindows = median > 17.5 || p95 > 27 ? slowWindows+1 : 0;
      if (quality > 0 && (median > 23 || slowWindows >= 2)) {
        slowWindows = 0;
        quality--;
        updateTier();
      }
      samples.length = 0;
    }
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    resize.disconnect();
    fx.dispose();
    const resources = new Set([world.sky.map]);
    function cleanupMaterial(material) {
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      resources.add(material);
    }
    for (const mat of Object.values(mats)) cleanupMaterial(mat);
    for (const mat of originalMaterials.keys()) cleanupMaterial(mat);
    world.scene.traverse(({ geometry, material }) => {
      if (geometry) resources.add(geometry);
      if (material) cleanupMaterial(material);
    });
    resources.forEach(resource => resource.dispose());
    world.environment.dispose();
    world.sun.shadow.dispose();
    renderer.dispose();
  }
  return { run: loop => renderer.setAnimationLoop(loop), draw, burst: fx.burst, dispose };
}
