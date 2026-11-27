import { Plane, Raycaster, Triangle, Vector2, Vector3 } from 'three/webgpu';
import { createScene } from './scene.js';
import { SoftBody, stepTime } from './soft-body.js';
import './style.css';

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const backend = document.querySelector('#backend');
const shake = document.querySelector('#shake');
const reset = document.querySelector('#reset');

async function start() {
  const { renderer, pipeline, camera, pudding, skin, resize, setRenderScale } = await createScene(stage);
  const body = new SoftBody();
  skin.deform(body.points, body.rest);

  const canvas = renderer.domElement;
  const raycaster = new Raycaster();
  const cursor = new Vector2();
  const restPoint = new Vector3();
  const restingTriangle = new Triangle();
  const barycentric = new Vector3();
  const plane = new Plane();
  const normal = new Vector3();
  const origin = new Vector3();
  const delta = new Vector3();
  const pad = new Vector3();
  let pointer = null;
  let pendingRelease = 0;
  let heldSteps = 0;
  let hoverEvent = null;
  let redraw = true;

  function aim(event) {
    const box = canvas.getBoundingClientRect();
    cursor.set((event.clientX - box.left) * 2 / box.width - 1, 1 - (event.clientY - box.top) * 2 / box.height);
    raycaster.setFromCamera(cursor, camera);
  }

  function applyPressure(event) {
    const force = event.pointerType === 'mouse' ? .28 : .20 + .15 * (event.pressure || .5);
    body.move(pad.x - force * normal.x, pad.y - force * normal.y, pad.z - force * normal.z);
  }

  canvas.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    aim(event);
    const hit = raycaster.intersectObject(pudding)[0];
    if (!hit) return;
    event.preventDefault();
    hoverEvent = null;
    const { a, b, c } = hit.face;
    const { position, restPosition } = skin.geometry.attributes;
    restingTriangle.a.fromBufferAttribute(position, a);
    restingTriangle.b.fromBufferAttribute(position, b);
    restingTriangle.c.fromBufferAttribute(position, c);
    restingTriangle.getBarycoord(hit.point, barycentric);
    restingTriangle.a.fromBufferAttribute(restPosition, a);
    restingTriangle.b.fromBufferAttribute(restPosition, b);
    restingTriangle.c.fromBufferAttribute(restPosition, c);
    restPoint.copy(restingTriangle.a).multiplyScalar(barycentric.x)
      .addScaledVector(restingTriangle.b, barycentric.y)
      .addScaledVector(restingTriangle.c, barycentric.z);

    pointer = event.pointerId;
    heldSteps = 0;
    pendingRelease = 0;
    canvas.setPointerCapture(pointer);
    canvas.toggleAttribute('data-grab', true);
    origin.copy(hit.point);
    normal.copy(hit.normal ?? hit.face.normal).normalize();
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(delta), origin);
    pad.set(0, 0, 0);
    body.grab(restPoint);
    applyPressure(event);
  });

  canvas.addEventListener('pointermove', event => {
    if (pointer !== null && event.pointerId !== pointer) return;
    if (pointer === null) {
      if (event.pointerType === 'mouse') hoverEvent = event;
      return;
    }
    aim(event);
    if (raycaster.ray.intersectPlane(plane, delta)) {
      pad.copy(delta).sub(origin).clampLength(0, .52);
      applyPressure(event);
    }
  });

  function endContact(event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    canvas.removeAttribute('data-grab');
    if (event.type === 'pointerup' && heldSteps < 7) pendingRelease = 7 - heldSteps;
    else body.release();
  }

  canvas.addEventListener('pointerup', endContact);
  canvas.addEventListener('pointercancel', endContact);
  canvas.addEventListener('lostpointercapture', endContact);
  canvas.addEventListener('pointerleave', () => {
    hoverEvent = null;
    canvas.removeAttribute('data-hover');
  });

  shake.addEventListener('click', () => body.shake());
  reset.addEventListener('click', () => {
    if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = null;
    pendingRelease = 0;
    canvas.removeAttribute('data-grab');
    body.reset();
    skin.deform(body.points, body.rest);
    redraw = true;
  });
  new ResizeObserver(() => {
    if (resize()) redraw = true;
  }).observe(stage);

  pipeline.render();
  status.hidden = true;
  backend.textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  backend.hidden = false;
  shake.disabled = false;
  reset.disabled = false;

  let previous = performance.now();
  let accumulator = 0;
  let moving = false;
  let motionScale = 1;
  let slowFrames = 0;
  await renderer.setAnimationLoop(time => {
    const frameTime = time - previous;
    previous = time;
    if (hoverEvent) {
      aim(hoverEvent);
      canvas.toggleAttribute('data-hover', raycaster.intersectObject(pudding).length > 0);
      hoverEvent = null;
    }

    if (!body.sleeping) {
      if (!moving) {
        moving = true;
        slowFrames = 0;
        if (motionScale < 1) setRenderScale(motionScale);
      } else if (motionScale > .5) {
        // A sustained slowdown lowers GPU cost without changing the XPBD timestep.
        slowFrames = frameTime > 23 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames >= 5) {
          motionScale = Math.max(.5, motionScale * (frameTime > 40 ? .72 : .83));
          setRenderScale(motionScale);
          slowFrames = 0;
        }
      }
      accumulator += Math.max(0, Math.min(.035, frameTime / 1000));
      let stepped = false;
      while (accumulator >= stepTime && !body.sleeping) {
        body.step();
        heldSteps++;
        if (pendingRelease > 0 && --pendingRelease === 0) body.release();
        accumulator -= stepTime;
        stepped = true;
      }
      if (stepped) {
        skin.deform(body.points, body.rest);
        redraw = true;
      }
    } else {
      accumulator = 0;
      if (moving) {
        moving = false;
        if (motionScale < 1) {
          setRenderScale(1);
          redraw = true;
        }
      }
    }
    if (redraw) {
      pipeline.render();
      redraw = false;
    }
  });
}

start().catch(error => {
  console.error(error);
  stage.querySelector('canvas')?.remove();
  status.hidden = false;
  backend.hidden = true;
  shake.disabled = true;
  reset.disabled = true;
  status.textContent = '3D 장면을 열 수 없어요. 그래픽 가속을 지원하는 브라우저에서 다시 열어 주세요.';
});
