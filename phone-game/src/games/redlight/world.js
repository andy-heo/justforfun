import * as T from 'three';
import { createEffects } from './effects.js';
import { sceneArt } from './art.js';
import { illustratedActor } from './cutout.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createWorld(canvas, water, game) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.background = new T.Color(water ? '#9eccd5' : '#f1c89b');
  scene.fog = new T.FogExp2(scene.background, .012);
  const generator = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = generator.fromScene(room);
  room.dispose();
  generator.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = .55;
  const art = sceneArt(game, scene);
  const effects = createEffects(scene, art.particles);
  const figures = [];
  const camera = new T.PerspectiveCamera(42, 1, .1, 180);
  const sun = new T.DirectionalLight('#fff0cc', 2.8);
  sun.position.set(-14, 24, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 28, bottom: -28, far: 90 });
  sun.shadow.normalBias = .04;
  const bounce = new T.DirectionalLight(water ? '#ade3db' : '#ffce96', .48);
  bounce.position.set(15, 3, -7);
  scene.add(sun, bounce, new T.HemisphereLight('#d9eced', '#9b6649', 1.17));

  function mesh(geometry, color, parent, x = 0, y = 0, z = 0, properties = {}) {
    const { physical = false, ...settings } = properties;
    const Material = physical ? T.MeshStandardMaterial : T.MeshLambertMaterial;
    const m = new T.Mesh(geometry, new Material({ color, ...settings }));
    art.dress(m.material, geometry);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (w, h, d, c, p, x, y, z) => mesh(new T.BoxGeometry(w, h, d), c, p, x, y, z);
  const cylinder = (a, b, h, c, p, x, y, z) => mesh(new T.CylinderGeometry(a, b, h, 12), c, p, x, y, z);
  const ball = (r, c, p, x, y, z) => mesh(new T.SphereGeometry(r, 12, 8), c, p, x, y, z);
  const group = (p, x = 0, y = 0, z = 0) => {
    const g = new T.Group(); g.position.set(x, y, z); p.add(g); return g;
  };

  let nextStyle = 0;
  function person(color, parent = scene, style = nextStyle++) {
    const root = group(parent);
    const hips = group(root, 0, .81);
    const chest = group(hips, 0, .12);
    const head = group(chest, 0, .73);
    const arms = [-1, 1].map(side => {
      const joint = group(chest, side * .32, .44, 0);
      return [joint, group(joint, 0, -.26)];
    });
    const legs = [-1, 1].map(side => {
      const joint = group(hips, side * .14, -.04);
      const knee = group(joint, 0, -.36);
      return [joint, knee, group(knee, 0, -.32)];
    });
    const actor = illustratedActor(scene, camera, art, { root, hips, chest, head, arms, legs }, color, style);
    figures.push(actor);
    function pose(mode, t, power = 1, direction = 0, age = Infinity) {
      const intensity = Math.min(1, Math.abs(power));
      const run = mode === 'run' ? intensity : 0;
      const balance = mode === 'balance' || mode === 'flail' ? power : 0;
      const risk = mode === 'flail' ? Math.max(.57, Math.abs(direction), intensity) : 0;
      const paddle = mode === 'paddle' ? 1 : 0;
      const jump = mode === 'jump' ? intensity : 0;
      const landing = mode === 'land' || mode === 'brace' ? intensity : 0;
      const cheer = mode === 'cheer' ? .72 + .28 * Math.sin(t * 11) : 0;
      const fall = mode === 'fall' ? intensity : 0;
      const sad = mode === 'sad' ? 1 : 0;
      const stride = t * 2 * Math.PI * (1.65 + .73 * run);
      const pull = paddle && age < .48 ? Math.sin(Math.PI * Math.max(0, age) / .48) : 0;
      const strokeSide = paddle ? Math.sign(direction) : 0;
      const yaw = Math.sin(stride);
      hips.position.y = paddle ? .38 : .79 - .105 * Math.abs(balance) - .20 * landing - .46 * fall + .045 * run * Math.abs(yaw);
      hips.position.x = balance * .20 + yaw * .048 * run;
      hips.rotation.z = -balance * .27;
      hips.scale.set(1 + .065 * landing, 1 - .10 * landing, 1);
      head.rotation.set(.30 * sad - .13 * cheer - .23 * pull, -strokeSide * pull * .44 + yaw * .17 * run,
        balance * .33 + .19 * risk * Math.sin(t * 18));
      actor.mood(mode);
      chest.rotation.x = .36 * run + .24 * paddle + .48 * pull + .46 * landing + .28 * sad - .38 * fall;
      chest.rotation.y = yaw * .29 * run - strokeSide * pull * .51;
      chest.rotation.z = balance * -.48 + .42 * risk * Math.sin(t * 14) - strokeSide * pull * .24;
      root.rotation.z = fall ? -1.48 * fall : -balance * .17;
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const percent = (stride / (2 * Math.PI) + i * .5) % 1;
        const wave = Math.sin(percent * 2 * Math.PI);
        const [arm, elbow] = arms[i];
        const [leg, knee, ankle] = legs[i];
        arm.rotation.x = run * wave * .97 + paddle * (.38 + pull * (strokeSide === side ? 1.12 : .77))
          - .88 * jump - 2.12 * cheer + .99 * risk * Math.sin(t * 18 + i * Math.PI) + fall * (i - .5);
        arm.rotation.z = side * (.16 + Math.abs(balance) * .76 + risk * (.92 + .53 * Math.sin(t * 15 + i))
          + paddle * .24 + cheer * .46 + fall * .91);
        elbow.rotation.x = -.18 - run * (.72 + wave * .20) - paddle * (.74 + pull * .48) - risk * .38;
        leg.rotation.x = -paddle * 1.48 - .52 * jump - .66 * landing + fall * (i ? -.62 : -.98);
        leg.rotation.z = side * (.10 * Math.abs(balance) + .30 * fall);
        knee.rotation.x = paddle * 1.42 + .76 * jump + 1.06 * landing + fall * (i ? 1.12 : .44);
        if (run) {
          // Each foot drives back at track level, then lifts and recovers at the knee.
          const stance = percent < .57;
          const cycle = stance ? percent / .57 : (percent - .57) / .43;
          const z = (stance ? .34 - .68 * cycle : -.34 + .68 * cycle) * run;
          const lift = stance ? 0 : Math.sin(Math.PI * cycle) * .43 * run;
          const y = Math.max(.19, hips.position.y - .085 - lift);
          const bend = Math.acos(Math.min(.999, Math.hypot(y, z) / .72));
          leg.rotation.x = Math.atan2(-z, y) - bend;
          knee.rotation.x = bend * 2;
        }
        ankle.rotation.x = -leg.rotation.x - knee.rotation.x - (run && percent > .57 ? .28 : 0);
      }
    }
    return { root, pose, arms, head };
  }

  const rooftop = game === 'jumprope';
  const ground = box(rooftop ? 20 : 140, 1, rooftop ? 18 : 160,
    water ? '#4e8a9a' : '#b67854', scene, 0, -1, rooftop ? -1 : 0);
  ground.material.dispose();
  ground.material = new T.MeshPhongMaterial({
    color: water ? '#b9e3dc' : '#ead2a0',
    specular: water ? '#26332e' : '#13100d',
    shininess: water ? 14 : 6
  });
  let seed = 819;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  art.surface(ground.material, water ? 'water' : 'field', water ? 16 : 26);
  for (let i = 0; i < (water || rooftop ? 0 : 18); i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (14 + random() * 19);
    const z = -48 + random() * 95;
    const h = 3 + random() * 5;
    art.tree(x, -.5, z, h * .72, h, i % 3 ? 1 : 4);
  }

  let ratio = Math.min(devicePixelRatio, 1);
  let slow = 0;
  let shadowElapsed = .033;
  let flow = 0;
  function render(dt) {
    effects.update(dt);
    if (water && ground.material.map) {
      flow = (flow + dt * .055) % 2;
      ground.material.map.offset.set(flow, flow * .63);
      if (ground.material.specularMap) ground.material.specularMap.offset.copy(ground.material.map.offset);
    }
    shadowElapsed += dt;
    if (shadowElapsed >= .031) {
      renderer.shadowMap.needsUpdate = true;
      shadowElapsed = 0;
    }
    slow = dt > .0195 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 44) {
      ratio = Math.max(.6, ratio * .8);
      renderer.shadowMap.enabled = ratio >= .8;
      slow = 0;
    }
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    art.frame(camera);
    for (const figure of figures) figure.frame();
    renderer.render(scene, camera);
  }

  function dispose() {
    scene.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
    effects.dispose();
    art.dispose();
    env.dispose();
    renderer.dispose();
  }

  return { scene, camera, sun, mesh, group, box, cylinder, ball, person, effects, art, render, dispose };
}
