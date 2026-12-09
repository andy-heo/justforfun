import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createWorld(canvas, water) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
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

  function person(color, parent = scene) {
    const root = group(parent);
    const hips = group(root, 0, .91);
    const hipsBody = box(.47, .25, .32, '#243746', hips, 0, 0, 0);
    hipsBody.rotation.z = .02;
    const chest = group(hips, 0, .12);
    cylinder(.32, .235, .52, color, chest, 0, .26, 0).scale.z = .72;
    box(.41, .066, .315, '#e7dbc6', chest, 0, .09, 0);
    cylinder(.103, .1, .12, '#c68760', chest, 0, .56, 0);
    const head = group(chest, 0, .73);
    ball(.245, '#d89e75', head, 0, 0, 0).scale.set(1, 1.06, .95);
    ball(.247, '#27333a', head, 0, .095, -.035).scale.set(1.018, .67, .96);
    for (const side of [-1, 1]) ball(.027, '#26303c', head, side * .083, .013, .215);
    const arms = [-1, 1].map(side => {
      const joint = group(chest, side * .32, .44, 0);
      cylinder(.1, .086, .27, color, joint, 0, -.12, 0);
      const elbow = group(joint, 0, -.26);
      cylinder(.074, .061, .24, '#d89e75', elbow, 0, -.11, 0);
      box(.125, .13, .12, '#d89e75', elbow, 0, -.25, 0);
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
      hips.position.y = paddle ? .61 : .91 + .07 * run * Math.abs(stride);
      chest.rotation.x = .23 * run + .18 * paddle;
      chest.rotation.z = balance * .29;
      root.rotation.z = mode === 'fall' ? -1.1 * power : 0;
      for (let i = 0; i < 2; i++) {
        const wave = (i ? -1 : 1) * stride;
        const [arm, elbow] = arms[i];
        const [leg, knee] = legs[i];
        arm.rotation.x = run * wave * .78 + paddle * (.66 + wave * .3) - (mode === 'jump' ? .58 : 0);
        arm.rotation.z = (i ? 1 : -1) * (.15 + Math.abs(balance) * .9 + paddle * .28);
        elbow.rotation.x = -.18 - run * .8 - paddle * .68;
        leg.rotation.x = -.82 * run * wave - paddle * 1.17 - (mode === 'jump' ? .33 : 0);
        knee.rotation.x = Math.max(0, wave) * run * 1.05 + paddle * .8 + (mode === 'jump' ? .45 : 0);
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
  for (let i = 0; i < 2800; i++) {
    paint.fillStyle = random() > .5 ? '#ececec' : '#a8a8a8';
    paint.fillRect(random() * 128, random() * 128, water ? 4 + random() * 12 : 1, 1);
  }
  const texture = new T.CanvasTexture(textureCanvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(40, 46);
  ground.material.map = texture;
  ground.material.roughness = water ? .25 : .88;
  for (let i = 0; i < 24; i++) {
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

  let ratio = Math.min(devicePixelRatio, 1.25);
  let slow = 0;
  function render(dt) {
    slow = dt > .027 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 55) {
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
    texture.dispose();
    env.dispose();
    renderer.dispose();
  }

  return { scene, camera, sun, mesh, group, box, cylinder, ball, person, render, dispose };
}
