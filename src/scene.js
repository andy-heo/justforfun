import {
  AgXToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, EquirectangularReflectionMapping,
  LatheGeometry, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RenderPipeline,
  Scene, Vector2, Vector3, WebGPURenderer
} from 'three/webgpu';
import { pass, uniform } from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import studioEnvironment from './studio_small_08_1k.hdr?url';
import { depthOfField } from './depth-of-field.js';
import { backdropMaterial, ceramicMaterial, custardMaterial, syrupMaterial } from './materials.js';
import { floor, makeSurface } from './mesh.js';

function ceramic() {
  const profile = [
    [0, -.055], [1.53, -.055], [1.60, -.061], [1.66, -.092], [1.73, -.092],
    [1.80, -.045], [2.00, .002], [2.22, .074], [2.39, .147], [2.44, .185],
    [2.445, .214], [2.421, .235], [2.376, .228], [2.307, .200], [2.18, .151],
    [2.02, .113], [1.82, .077], [1.61, .065], [1.35, .061], [0, .061]
  ].map(([r, y]) => new Vector2(r, y * .85));
  const plate = new Mesh(new LatheGeometry(profile, 160), ceramicMaterial());
  plate.castShadow = true;
  plate.receiveShadow = true;
  return plate;
}

function puddleGeometry(x, z, size, phase, mainPool) {
  const count = mainPool ? 128 : 36;
  const rings = mainPool ? 20 : 10;
  const positions = [];
  const thickness = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = Math.max(.001, Math.sin((ring / rings) * Math.PI / 2));
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2;
      const edge = 1 + .08 * Math.cos(angle * 3 + phase) + .031 * Math.sin(angle * 7 - 2 * phase)
        + .018 * Math.cos(angle * 11 + phase);
      const radius = t * edge * size;
      const px = x + Math.cos(angle) * radius;
      const pz = z + Math.sin(angle) * radius * (mainPool ? .93 : .70);
      const r = Math.hypot(px, pz);
      const plateHeight = (.061 + Math.max(0, r - 1.35) * .0154
        + Math.max(0, r - 1.61) * .0417 + Math.max(0, r - 1.82) * .123) * .85;
      const depth = mainPool ? (1 - t ** 7) ** .69 : Math.sqrt(1 - t ** 2);
      const wave = Math.sin(angle * 5 + t * 16) * depth * t;
      positions.push(px, plateHeight + .0018 + depth * (mainPool ? .030 : size * .245)
        + wave * (mainPool ? .0055 : .0008), pz);
      const density = .04 + depth * (mainPool ? .93 : .77) + wave * .10;
      thickness.push(density, density, density);
      if (ring > 0) {
        const a = (ring - 1) * count + i;
        const b = (ring - 1) * count + (i + 1) % count;
        indices.push(a, b, a + count, b, b + count, a + count);
      }
    }
  }
  // Fill the tiny center ring without introducing duplicated center vertices.
  for (let i = 1; i < count - 1; i++) indices.push(0, i + 1, i);
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  mesh.setAttribute('color', new BufferAttribute(new Float32Array(thickness), 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function makeTable() {
  const geometry = new PlaneGeometry(200, 200);
  geometry.rotateX(-Math.PI / 2);
  const table = new Mesh(geometry, backdropMaterial());
  table.position.y = -.082;
  table.receiveShadow = true;
  return table;
}

export async function createScene(stage) {
  const scene = new Scene();
  scene.background = new Color('#b88a6b');
  const camera = new PerspectiveCamera(36, 1, .16, 100);
  const renderer = new WebGPURenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.domElement.setAttribute('aria-label', '마우스와 터치로 누르고 끌 수 있는 캐러멜 푸딩');
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  await renderer.init();
  stage.prepend(renderer.domElement);

  const hdr = await new HDRLoader().loadAsync(studioEnvironment);
  hdr.mapping = EquirectangularReflectionMapping;
  scene.environment = hdr;
  scene.environmentIntensity = .59;
  scene.environmentRotation.y = 1.18;

  const key = new DirectionalLight('#fff2e0', 2.48);
  key.position.set(-3.2, 6.2, 3.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4.8, right: 4.8, top: 4.8, bottom: -4.8, near: .3, far: 14 });
  key.shadow.normalBias = .015;
  key.shadow.radius = 5;
  const rim = new DirectionalLight('#ffd6aa', 1.35);
  rim.position.set(-.8, 2.5, -4.7);
  const fill = new DirectionalLight('#e2ecff', .36);
  fill.position.set(4.5, 2.7, -1);
  scene.add(key, rim, fill, makeTable(), ceramic());

  const sauce = syrupMaterial();
  const pools = [[.10, .13, 1.61, .7], [-1.59, .69, .145, 1.7], [-1.73, .51, .052, 1.1],
    [.89, 1.58, .093, .4], [.77, 1.72, .035, -.4]];
  for (const [index, pool] of pools.entries()) {
    const syrup = new Mesh(puddleGeometry(...pool, index === 0), sauce);
    syrup.receiveShadow = true;
    scene.add(syrup);
  }
  const skin = makeSurface();
  const pudding = new Mesh(skin.geometry, custardMaterial());
  pudding.castShadow = true;
  pudding.receiveShadow = true;
  scene.add(pudding);

  const pipeline = new RenderPipeline(renderer);
  const image = pass(scene, camera);
  const focalDistance = uniform(7);
  const focusPoint = new Vector3();
  pipeline.outputNode = depthOfField(image, focalDistance);

  let stageWidth = 0;
  let stageHeight = 0;
  let nativeRatio = 1;
  let renderScale = 1;

  function setRenderScale(scale) {
    renderScale = scale;
    renderer.setDrawingBufferSize(stageWidth, stageHeight, nativeRatio * renderScale);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (width === 0 || height === 0) return false;
    // Keep the physical pixel budget bounded on high-DPI displays.
    const ratio = Math.min(devicePixelRatio, 1.65, Math.sqrt(1_200_000 / (width * height)));
    if (width === stageWidth && height === stageHeight && ratio === nativeRatio) return false;
    stageWidth = width;
    stageHeight = height;
    nativeRatio = ratio;
    camera.aspect = width / height;
    const span = Math.max(4.02, 5.28 / camera.aspect);
    const halfFov = Math.atan(span / (2 * 7.7));
    camera.fov = 2 * halfFov * 180 / Math.PI;
    const elevation = Math.max(.405, halfFov + .103);
    const horizontal = 8.36 * Math.cos(elevation);
    camera.position.set(horizontal * .429, .43 + 8.36 * Math.sin(elevation), horizontal * .903);
    camera.lookAt(0, .43, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    focusPoint.set(.29, floor + .92, .46).applyMatrix4(camera.matrixWorldInverse);
    focalDistance.value = -focusPoint.z;
    setRenderScale(renderScale);
    return true;
  }
  resize();
  return { renderer, camera, pudding, skin, pipeline, resize, setRenderScale };
}
