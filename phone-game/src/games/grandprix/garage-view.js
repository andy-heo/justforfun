import {
  AgXToneMapping, Color, CylinderGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RingGeometry, Scene, WebGLRenderer
} from 'three';
import { createCarMaterials, createCarModel } from './model.js';

export function createGarageView(root, initialTeam, initialSlot, initialColor, large = false) {
  let renderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: true }); }
  catch { return null; }
  renderer.setPixelRatio(1);
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.domElement.setAttribute('aria-label', '선택한 머신의 3D 모습');
  const scene = new Scene();
  scene.background = new Color('#111727');
  const camera = new PerspectiveCamera(33, 1, .1, 35);
  const stage = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: '#171b2c', roughness: .78 }));
  stage.position.y = -.19;
  const deck = new Mesh(new CylinderGeometry(3.38,3.46,.19,64), new MeshStandardMaterial({
    color: '#303b54', roughness:.62, metalness:.21
  }));
  deck.position.y = -.096;
  const edge = new Mesh(new RingGeometry(3.18,3.23,64).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color:'#8ab9ff' }));
  edge.position.y = .011;
  scene.add(stage, deck, edge, new HemisphereLight('#e2eaff', '#8678a1', 2));
  for (const [color, brightness, x, y, z] of [['#fff1d9',3.6,-4,7,2],['#67cfff',3.2,4,3,-4]]) {
    const light = new DirectionalLight(color, brightness);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const materials = createCarMaterials();
  let look;
  let previous = '';
  let timer = 0;
  let last = 0;
  let time = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resources = (model, shared) => {
    const items = new Set();
    model.traverse(({ geometry, material }) => {
      if (geometry) items.add(geometry);
      if (material && !shared.has(material)) items.add(material);
      for (const key of ['map', 'roughnessMap']) if (material?.[key] && !shared.has(material[key]) && !shared.has(material)) items.add(material[key]);
    });
    for (const item of items) item.dispose();
  };
  const shared = new Set(Object.values(materials));
  const set = (team, slot, color, machine) => {
    const key = `${team.id}/${slot}/${color}`;
    if (previous !== key) {
      if (look) { scene.remove(look.model); resources(look.model, shared); }
      previous = key;
      look = createCarModel(team, slot, materials, color, machine);
      scene.add(look.model);
    }
    look.setMachine(machine);
  };
  const draw = (pose = time) => {
    const w = Math.min(large ? 1280 : 660, root.clientWidth);
    const h = Math.min(large ? 850 : 340, root.clientHeight);
    if (!w || !h) return;
    if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const radius = large ? Math.max(9.35, 12.8 / camera.aspect) : camera.aspect < 1.7 ? 10.5 : 9.1;
    camera.position.set(Math.cos(pose) * radius, large ? 3.9 : 4, Math.sin(pose) * radius);
    camera.lookAt(0, .46, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const frame = (now) => {
    timer = requestAnimationFrame(frame);
    if (now - last < 35 || !root.offsetWidth) return;
    if (!reducedMotion) time += Math.min(60, now - last) * .00032;
    last = now;
    draw(.73 + time);
  };
  set(initialTeam, initialSlot, initialColor, 'wing');
  root.replaceChildren(renderer.domElement);
  timer = requestAnimationFrame(frame);
  return {
    set,
    draw,
    canvas: renderer.domElement,
    dispose() {
      cancelAnimationFrame(timer);
      resources(scene, new Set());
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
