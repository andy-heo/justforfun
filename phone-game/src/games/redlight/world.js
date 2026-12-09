import * as T from 'three';
import { createEffects } from './effects.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createWorld(canvas, water) {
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
  const effects = createEffects(scene);
  const camera = new T.PerspectiveCamera(42, 1, .1, 180);
  const sun = new T.DirectionalLight('#fff0cc', 2.8);
  sun.position.set(-14, 24, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 28, bottom: -28, far: 90 });
  sun.shadow.normalBias = .04;
  scene.add(sun, new T.HemisphereLight('#ddfaff', '#8f654a', 1.3));

  function mesh(geometry, color, parent, x = 0, y = 0, z = 0, properties = {}) {
    const m = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, ...properties }));
    m.position.set(x, y, z);
    m.castShadow = true;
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
    const hipsBody = box(.47, .25, .32, '#243746', hips, 0, 0, 0);
    hipsBody.rotation.z = .02;
    const chest = group(hips, 0, .12);
    cylinder(.32, .235, .52, color, chest, 0, .26, 0).scale.z = .72;
    box(.41, .066, .315, '#e7dbc6', chest, 0, .09, 0);
    cylinder(.103, .1, .12, '#c68760', chest, 0, .56, 0);
    const head = group(chest, 0, .73);
    const skin = ['#cc8c63', '#e4ae87', '#a76d51', '#d69f75'][style % 4];
    ball(.245, skin, head, 0, 0, 0).scale.set(1, 1.06, .95);
    ball(.248, ['#242d39','#44302d','#30282c','#613b2f'][style % 4], head, 0, .10, -.035).scale.set(1.02, .68, .99);
    if (style % 4 === 0) {
      ball(.22, '#d5a33f', head, 0, .17, -.015).scale.set(1.14, .62, 1.1);
      box(.36, .032, .21, '#d5a33f', head, 0, .14, .2);
    } else if (style % 4 === 1) {
      ball(.105, '#44302d', head, -.14, .18, -.16);
      ball(.11, '#44302d', head, .14, .18, -.16);
    } else if (style % 4 === 2) {
      ball(.145, '#30282c', head, 0, .27, -.064);
      cylinder(.238, .238, .047, '#d45f4e', head, 0, .147, 0);
    } else {
      box(.43, .053, .38, '#4879ac', head, 0, .13, 0);
      box(.055, .05, .058, '#e0d4b7', head, -.105, .133, .19);
    }
    const eyes = [-1, 1].map(side => ball(.029, '#202935', head, side * .083, .016, .216));
    const mouth = ball(.043, '#773e39', head, 0, -.082, .215);
    mouth.scale.set(1, .34, .38);
    const arms = [-1, 1].map(side => {
      const joint = group(chest, side * .32, .44, 0);
      cylinder(.1, .086, .27, color, joint, 0, -.12, 0);
      const elbow = group(joint, 0, -.26);
      cylinder(.074, .061, .24, skin, elbow, 0, -.11, 0);
      box(.125, .13, .12, skin, elbow, 0, -.25, 0);
      return [joint, elbow];
    });
    const legs = [-1, 1].map(side => {
      const joint = group(hips, side * .14, -.04);
      cylinder(.117, .09, .39, '#243746', joint, 0, -.175, 0);
      const knee = group(joint, 0, -.36);
      cylinder(.087, .067, .33, '#415564', knee, 0, -.145, 0);
      box(.18, .13, .31, '#eee3ca', knee, 0, -.34, .064);
      return [joint, knee];
    });
    function pose(mode, t, power = 1) {
      const stride = Math.sin(t * 12);
      const run = mode === 'run' ? power : 0;
      const balance = mode === 'balance' ? power : 0;
      const paddle = mode === 'paddle' ? power : 0;
      const jump = mode === 'jump' ? power : 0;
      const landing = mode === 'land' || mode === 'brace' ? power : 0;
      const cheer = mode === 'cheer' ? .78 + .22 * Math.sin(t * 12) : 0;
      const panic = mode === 'fall' ? power : mode === 'flail' ? .65 + .35 * Math.abs(stride) : 0;
      const sad = mode === 'sad' ? 1 : 0;
      hips.position.y = paddle ? .61 : .81 + .07 * (run + cheer) * Math.abs(stride) - .17 * landing;
      head.rotation.x = .32 * sad - .12 * cheer;
      const blink = (t + style * .31) % 3.4 < .09;
      for (const eye of eyes) eye.scale.y = blink ? .15 : 1 + .25 * panic;
      mouth.scale.set(1 + .4 * cheer, .34 + .95 * panic + .5 * cheer, .38);
      chest.rotation.x = .23 * run + .18 * paddle + .35 * landing + .2 * sad;
      chest.rotation.z = balance * .29 + .26 * panic * stride;
      root.rotation.z = mode === 'fall' ? -1.1 * power : 0;
      for (let i = 0; i < 2; i++) {
        const wave = (i ? -1 : 1) * stride;
        const [arm, elbow] = arms[i];
        const [leg, knee] = legs[i];
        arm.rotation.x = run * wave * .78 + paddle * (.66 + wave * .3) - .65 * jump - 2.22 * cheer + .53 * panic * wave;
        arm.rotation.z = (i ? 1 : -1) * (.15 + Math.abs(balance) * .9 + paddle * .28 + .92 * panic + .45 * cheer);
        elbow.rotation.x = -.18 - run * .8 - paddle * .68;
        leg.rotation.x = -.82 * run * wave - paddle * 1.17 - .33 * jump - .57 * landing;
        knee.rotation.x = Math.max(0, wave) * run * 1.05 + paddle * .8 + .49 * jump + .93 * landing;
      }
    }
    return { root, pose, arms, head };
  }

  const ground = box(140, 1, 160, water ? '#4e8a9a' : '#b67854', scene, 0, -1, 0);
  ground.castShadow = false;
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = textureCanvas.height = 128;
  const paint = textureCanvas.getContext('2d');
  let seed = 819;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  paint.fillStyle = '#d5d5d5';
  paint.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 100; i++) {
    paint.fillStyle = random() > .5 ? '#aaaaaa28' : '#ffffff2a';
    const size = 5 + random() * 18;
    paint.fillRect(random() * 128, random() * 128, water ? size * 1.8 : size, size * .53);
  }
  for (let i = 0; i < 2800; i++) {
    paint.fillStyle = random() > .5 ? '#ececec' : '#a8a8a8';
    paint.fillRect(random() * 128, random() * 128, water ? 4 + random() * 12 : 1, 1);
  }
  const texture = new T.CanvasTexture(textureCanvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(34, 38);
  ground.material.map = texture;
  ground.material.roughness = water ? .25 : .88;
  for (let i = 0; i < (water ? 0 : 18); i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (14 + random() * 19);
    const z = -48 + random() * 95;
    const h = 3 + random() * 5;
    cylinder(.17, .25, h, '#735343', scene, x, h * .4 - 1, z);
    for (let layer = 0; layer < 3; layer++) {
      const crown = mesh(new T.IcosahedronGeometry(h * (.33 - layer * .052), 1),
        ['#315d53', '#477457', '#678451'][layer], scene, x, h * (.55 + layer * .13) - .8, z);
      crown.scale.y = 1.45;
    }
  }

  let ratio = Math.min(devicePixelRatio, 1);
  let slow = 0;
  let shadowElapsed = .033;
  function render(dt) {
    effects.update(dt);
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
    renderer.render(scene, camera);
  }

  function dispose() {
    scene.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
    effects.dispose();
    texture.dispose();
    env.dispose();
    renderer.dispose();
  }

  return { scene, camera, sun, mesh, group, box, cylinder, ball, person, effects, groundTexture: texture, render, dispose };
}
