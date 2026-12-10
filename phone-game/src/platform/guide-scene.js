import {
  BoxGeometry, DirectionalLight, Euler, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, WebGLRenderer
} from 'three';
import { matchesPose } from './calibration.js';
import { calibrationDemo, deviceRight, mirrorWheel, poses, RAD } from './guide-motion.js';
import { demonstration, phone } from './guide-model.js';
import { loadHands } from './guide-hands.js';
import { holdSide } from '../shared/steering.js';

const neutral = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const euler = new Euler(0, 0, 0, 'ZXY');
const views = new Set();
let frame = 0;
let renderer;
let renderWidth = 0, renderHeight = 0;
let releaseTimer;
let lastDraw = 0;

function sharedRenderer() {
  clearTimeout(releaseTimer);
  if (renderer) return renderer;
  const created = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer = created;
  created.setClearColor(0, 0);
  created.setScissorTest(true);
  created.domElement.addEventListener('webglcontextlost', () => {
    if (renderer !== created) return;
    for (const view of views) view.dispose();
    created.dispose();
    renderer = null;
    renderWidth = renderHeight = 0;
  }, { once: true });
  return renderer;
}

function idleRenderer() {
  releaseTimer = setTimeout(() => {
    if (views.size || !renderer) return;
    const old = renderer;
    renderer = null;
    renderWidth = renderHeight = 0;
    old.dispose();
    old.forceContextLoss();
  }, 800);
}

function draw(now) {
  frame = 0;
  const interval = views.size > 1 ? 1000 / 30 : 1000 / 60;
  if (now - lastDraw >= interval - 1) {
    for (const view of views) if (view.visible) view.draw(now);
    lastDraw = now;
  }
  wake();
}
function wake() {
  if (!frame && !document.hidden && [...views].some(({ visible }) => visible)) frame = requestAnimationFrame(draw);
}
const visibility = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const view = [...views].find(({ node }) => node === target);
    if (view) view.visible = isIntersecting;
  }
  wake();
});
const removals = new MutationObserver(() => {
  for (const view of views) if (!view.node.isConnected) view.dispose();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
  } else wake();
});

function setOrientation(root, [alpha, beta, gamma]) {
  euler.set(beta * RAD, gamma * RAD, alpha * RAD);
  root.quaternion.setFromEuler(euler).premultiply(neutral);
}

const box = new BoxGeometry(1, 1, 1);
const shadowPlane = new PlaneGeometry(1, 1);
const shadowMaterial = new ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 p; void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p; void main(){float shadow=exp(-22.*dot(p,p))*(1.-smoothstep(.29,.5,length(p)));gl_FragColor=vec4(.016,.028,.044,.58*shadow);}'
});
const screenMaterial = new MeshStandardMaterial({ color: 0x485874, roughness: .45 });
const monitorFrame = new MeshStandardMaterial({ color: 0x232d40, roughness: .59 });
const aimMaterial = new MeshBasicMaterial({ color: 0xaae9ff });

function monitor() {
  const group = new Group();
  const part = (material, x, y, z, w, h, d) => {
    const mesh = new Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
  };
  part(monitorFrame, 0, .08, 0, 1.12, .67, .08);
  part(screenMaterial, 0, .08, .043, 1.03, .58, .02);
  part(monitorFrame, 0, -.32, 0, .081, .22, .061);
  part(monitorFrame, 0, -.446, .022, .5, .037, .22);
  part(aimMaterial, 0, .08, .059, .135, .012, .01);
  part(aimMaterial, 0, .08, .059, .012, .135, .01);
  group.position.set(0, -.08, -1.12);
  return group;
}

function panel(pose, model, wide) {
  const scene = new Scene();
  const horizontal = pose === 'gun' || pose === 'flat';
  const shadow = new Mesh(shadowPlane, shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = horizontal ? -.55 : pose === 'upright' && wide ? -1.54 : -1.005;
  shadow.scale.set(wide ? 3.1 : 2.35, horizontal ? 2.85 : 1.68, 1);
  scene.add(model, shadow, new HemisphereLight(0xf3f9ff, 0x455172, 2.15));
  const light = new DirectionalLight(0xffe5c9, 2.6);
  light.position.set(-2, 4, 4);
  const rim = new DirectionalLight(0xa7c9ff, 1.4);
  rim.position.set(3, 2, -3);
  scene.add(light, rim);
  const camera = new PerspectiveCamera(34, 1, .1, 25);
  if (horizontal) {
    camera.position.set(.82, 3.43, 3.33);
    camera.lookAt(0, .02, wide && pose === 'gun' ? -.25 : 0);
  } else {
    camera.position.set(.32, pose === 'wheel' ? 1.04 : 1.22, 4.4);
    if (wide && pose === 'wheel') camera.position.multiplyScalar(1.19);
    camera.lookAt(0, -.085, 0);
  }
  return { scene, camera, shadow };
}

export async function attachGuide(node, pose, step, read, color) {
  if (!node.isConnected) return;
  const canvas = node.querySelector('canvas');
  let drawing;
  try {
    drawing = sharedRenderer();
  } catch {
    return;
  }
  const models = await loadHands().catch(() => null);
  const output = canvas.getContext('2d');
  if (!models || !node.isConnected || !output || drawing !== renderer) {
    if (!views.size) idleRenderer();
    return;
  }
  const target = demonstration(0x526b99, pose, step.kind, models);
  const twin = phone(color ?? 0x72ddc4);
  const left = panel(pose, target, true);
  const right = panel(pose, twin, false);
  if (pose === 'gun') left.scene.add(monitor());
  const demo = calibrationDemo(pose, step);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stationary = step.kind === 'hold' || step.kind === 'aim-center';
  const ripple = step.kind === 'tap' ? node.querySelector('.guide-touch') : null;
  const projected = new Vector3();
  const steady = poses[pose];
  let heading;
  let width, height;
  let started;
  let liveX = 0;
  let previousFrame;

  const view = {
    node, visible: true,
    draw(now) {
      if (drawing !== renderer) return;
      const ratio = Math.min(1, 460 / canvas.clientWidth);
      const fullWidth = Math.round(canvas.clientWidth * ratio), fullHeight = Math.round(canvas.clientHeight * ratio);
      if (!(fullWidth > 0 && fullHeight > 0)) return;
      const resized = width !== fullWidth || height !== fullHeight;
      if (resized) {
        width = fullWidth;
        height = fullHeight;
        canvas.width = width;
        canvas.height = height;
      }
      started ??= now;
      const time = reduced.matches ? Math.min(580, demo.duration) : (now - started) % demo.duration;
      const desired = demo.sample(time);
      const sensor = read?.();
      const reported = sensor?.o;
      if (stationary) {
        const state = reported?.join(',') ?? '';
        if (!resized && state === previousFrame) return;
        previousFrame = state;
      }
      if (heading === undefined && reported && matchesPose(pose, reported)) {
        const alpha = pose === 'wheel' && holdSide(reported[1], reported[2]) === 'cw' ? 270 : steady[0];
        heading = reported[0] - alpha;
      }
      const actual = reported ? [reported[0] - (heading ?? 0), reported[1], reported[2]] : steady;
      const inverseWheel = pose === 'wheel' && reported && holdSide(reported[1], reported[2]) === 'cw';
      const shown = inverseWheel ? mirrorWheel(desired.orientation) : desired.orientation;
      setOrientation(target, shown);
      setOrientation(twin, actual);
      const touch = target.moveHands(desired.touch, inverseWheel);
      target.position.x = desired.x * 10;
      left.shadow.position.x = target.position.x * .82;
      const measured = step.kind === 'shake' && sensor?.a
        ? deviceRight(actual).reduce((total, axis, i) => total + axis * sensor.a[i], 0) : 0;
      liveX += (Math.max(-.36, Math.min(.36, measured * -.032)) - liveX) * .21;
      twin.position.x = liveX;
      right.shadow.position.x = liveX * .8;
      twin.visible = Boolean(reported);
      right.shadow.visible = twin.visible;
      if (node.hasAttribute('data-live') !== twin.visible) node.toggleAttribute('data-live', twin.visible);

      const split = Math.round(width * .56);
      if (renderWidth !== width || renderHeight !== height) {
        renderWidth = width;
        renderHeight = height;
        drawing.setSize(width, height, false);
      }
      render(left, 0, split);
      render(right, split, width - split);
      output.clearRect(0, 0, width, height);
      output.drawImage(drawing.domElement, 0, 0);
      if (ripple && touch) {
        touch.getWorldPosition(projected).project(left.camera);
        const scale = Math.min(split / 174, height / 144);
        const x = (87 + projected.x * split / (2 * scale)).toFixed(1);
        const y = (72 - projected.y * height / (2 * scale)).toFixed(1);
        if (ripple.getAttribute('cx') !== x) ripple.setAttribute('cx', x);
        if (ripple.getAttribute('cy') !== y) ripple.setAttribute('cy', y);
      }
    },
    dispose() {
      if (!views.delete(view)) return;
      visibility.unobserve(node);
      target.dispose();
      twin.disposeMaterial();
      node.removeAttribute('data-rendered');
      if (!views.size) {
        removals.disconnect();
        idleRenderer();
      }
    }
  };
  function render({ camera, scene }, x, w) {
    if (camera.aspect !== w / height) {
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
    }
    drawing.setScissor(x, 0, w, height);
    drawing.setViewport(x, 0, w, height);
    drawing.render(scene, camera);
  }

  views.add(view);
  removals.observe(document.body, { childList: true, subtree: true });
  visibility.observe(node);
  node.setAttribute('data-rendered', '');
  wake();
}
