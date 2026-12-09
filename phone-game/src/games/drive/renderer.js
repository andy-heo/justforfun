import { ACESFilmicToneMapping, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, WebGLRenderer } from 'three';
import { clamp, wrapAngle } from './car.js';
import { createEffects } from './effects.js';
import { createKartModel, createWheelSet, kartMaterials } from './kart.js';
import { viewLayout, viewportRect } from './view-layout.js';
import { createWorld } from './world.js';

const tiers = [
  { scale:.43, shadow:0, effects:false }, { scale:.55, shadow:0, effects:false },
  { scale:.66, shadow:0, effects:false }, { scale:.8, shadow:512, effects:true }, { scale:1, shadow:1024, effects:true }
];

export function createRenderer(stage, canvas, track, key, race, views) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.autoClear = false;
  const world = createWorld(renderer,track,key,race.tiles,race.courseHazards);
  const fx = createEffects(world.scene, world, key === 'frost');
  const mats = kartMaterials();
  const poseWheels = createWheelSet(world.scene,race.racers.length,mats);
  for (const racer of race.racers) {
    racer.look = createKartModel(racer.color,racer.number,mats,world.halo);
    racer.look.root.rotation.order = 'YXZ';
    racer.camera = new PerspectiveCamera(58,1,.25,780);
    racer.view = racer.car.heading;
    racer.cameraY = racer.car.ground;
    racer.shakeUntil = -Infinity;
    world.scene.add(racer.look.root);
  }

  let quality = tiers.length - (views.length >= 3 ? 2 : 1);
  const originalMaterials = new Map();
  function simplifyMaterials() {
    world.scene.traverse(mesh => {
      const original = mesh.material;
      if (!original?.isMeshStandardMaterial || originalMaterials.has(mesh)) return;
      const { color, map, emissive, emissiveMap, emissiveIntensity, transparent, opacity, depthWrite } = original;
      mesh.material = new MeshLambertMaterial({ color, map, emissive, emissiveMap, emissiveIntensity, transparent, opacity, depthWrite });
      originalMaterials.set(mesh,original);
    });
  }
  const updateTier = () => {
    const setting = tiers[quality];
    renderer.setPixelRatio(setting.scale);
    renderer.setSize(Math.max(1,stage.clientWidth),Math.max(1,stage.clientHeight),false);
    renderer.shadowMap.enabled = Boolean(setting.shadow);
    if (setting.shadow && world.sun.shadow.mapSize.x !== setting.shadow) {
      world.sun.shadow.map?.dispose();
      world.sun.shadow.map = null;
      world.sun.shadow.mapSize.setScalar(setting.shadow);
    }
    if (!setting.shadow && !originalMaterials.size) simplifyMaterials();
    canvas.dataset.quality = String(quality);
  };
  const resize = new ResizeObserver(updateTier);
  resize.observe(stage);
  updateTier();

  function pose(racer, dt) {
    const { car, look, camera } = racer;
    const spin = car.hit ? Math.sin(car.hit / .62 * Math.PI) * 1.2 : 0;
    const up = track.y[(racer.index+1)%track.size];
    const down = track.y[(racer.index+track.size-1)%track.size];
    const slope = (up-down) * track.size / (2*track.length) * Math.cos(car.heading-track.heading(racer.index));
    look.root.position.set(car.x,car.ground + car.y + Math.sin(race.elapsed*19+racer.number)*Math.min(.038,Math.abs(car.speed)*.002),car.z);
    look.root.rotation.y = car.heading + spin;
    look.root.rotation.x = -Math.atan(slope) * (1 - Math.min(1,car.y));
    look.body.rotation.z = car.steer * (car.drifting ? .16 : .08) + spin * .17;
    look.body.rotation.x = car.boost ? -.045 : car.air * .12;
    look.guard.visible = car.guard > 0;
    look.jet.visible = car.boost > 0;
    look.glow.visible = look.jet.visible && tiers[quality].effects;
    look.jet.scale.z = .6 + Math.sin(race.elapsed*31)*.24;
    for (const pivot of look.pivots) pivot.rotation.y = -car.steer * .47;
    for (const wheel of look.wheels) wheel.rotation.x += car.speed * dt / .48;

    racer.view += wrapAngle(car.heading - racer.view) * (1 - Math.exp(-7 * dt));
    racer.cameraY += (car.ground + car.y - racer.cameraY) * (1 - Math.exp(-5 * dt));
    const shake = race.elapsed < racer.shakeUntil ? Math.sin(race.elapsed * 71) * .13 : 0;
    const backing = car.boost ? 7.4 : 6.7;
    camera.position.set(car.x - Math.sin(racer.view) * backing + shake,3.18 + racer.cameraY + shake * .3,
      car.z - Math.cos(racer.view) * backing);
    camera.lookAt(car.x+Math.sin(racer.view)*5.2,1.18+racer.cameraY+slope*3,car.z+Math.cos(racer.view)*5.2);
    camera.fov = 56 + clamp(car.speed,0,44) * .21 + (car.boost ? 4 : 0);
  }

  const samples = [];
  let phase = race.phase, layout = viewLayout(phase,views.length), renderCount = 0;
  function draw(time,dt,frame) {
    for (const racer of race.racers) pose(racer,dt);
    poseWheels(race.racers);
    const setting = tiers[quality];
    world.animate(time,setting.effects);
    fx.draw(race,dt,setting.effects,time);

    if (phase !== race.phase) {
      phase = race.phase;
      layout = viewLayout(phase,views.length);
      samples.length = 0;
    }
    const { shared, boxes } = layout;
    if (!boxes.length) return;
    const focused = shared ? race.ordered[0] : views[0];
    if (setting.shadow && renderCount++ % 2 === 0) {
      world.followSun(focused.car.x,focused.car.z);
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
      racer.camera.aspect = w / Math.max(1,h);
      racer.camera.updateProjectionMatrix();
      renderer.render(world.scene,racer.camera);
    }

    if (!shared && document.visibilityState === 'visible' && frame > 0) samples.push(frame);
    if (samples.length >= (quality ? 36 : 72)) {
      samples.sort((a,b) => a-b);
      const median = samples[Math.floor(samples.length * .5)], p95 = samples[Math.floor(samples.length * .95)];
      canvas.dataset.frameMedianMs = median.toFixed(1);
      canvas.dataset.frameP95Ms = p95.toFixed(1);
      canvas.dataset.measuredTier = String(quality);
      canvas.dataset.calls = String(renderer.info.render.calls);
      if (quality > 0 && (median > 19 || p95 > 29)) {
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
    for (const mat of originalMaterials.values()) cleanupMaterial(mat);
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
