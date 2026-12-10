import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage,
  Group, InstancedMesh, LineBasicMaterial, LineSegments, Object3D,
  PlaneGeometry, PointLight, Points, ShaderMaterial, Sprite, SpriteMaterial, Vector3
} from 'three';
import { seededRandom } from './materials.js';

const GRAVITY = 9.8;
const random = seededRandom(7931);
const ray = new Vector3();
const scratch = new Vector3();
const floorNormal = new Vector3(0, 1, 0);
const facing = new Vector3(0, 0, 1);

function glowGraphic(kit) {
  return kit.graphic(128, 128, (ctx) => {
    const light = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, '#ffffffff');
    light.addColorStop(.13, '#ffffffd2');
    light.addColorStop(.43, '#ffffff47');
    light.addColorStop(1, '#ffffff00');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 128, 128);
  });
}

export function createAtmosphere(kit) {
  const root = new Group();
  const beam = kit.graphic(128, 256, (ctx) => {
    const image = ctx.createImageData(128, 256);
    for (let y = 0; y < 256; y++) {
      const t = y / 256;
      const width = .10 + .42 * t;
      for (let x = 0; x < 128; x++) {
        const edge = Math.max(0, 1 - Math.abs(x / 128 - .5) / width);
        const a = edge ** 2.2 * Math.sin(t * Math.PI) * (1 - t * .63);
        image.data.set([255, 255, 255, Math.round(a * 105)], (x + y * 128) * 4);
      }
    }
    ctx.putImageData(image, 0, 0);
  });
  const shafts = new Group();
  const glow = new SpriteMaterial({ color: 0xe58fae, map: beam.map, transparent: true, blending: AdditiveBlending, depthWrite: false });
  for (const [x, y, z, angle] of [[-3.4, 2.8, -7, .58], [4, 2.59, -16, -.55], [-4.4, 2.7, -22, .62]]) {
    const sprite = new Sprite(glow.clone());
    sprite.material.rotation = angle;
    sprite.position.set(x, y, z);
    sprite.scale.set(3.9, 6.62, 1);
    shafts.add(sprite);
  }
  root.add(shafts);

  const geometry = new BufferGeometry();
  const positions = new Float32Array(176 * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (random() - .5) * 17;
    positions[i + 1] = .3 + random() * 4.9;
    positions[i + 2] = 8 - random() * 34;
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const dust = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { time: { value: 0 }, ratio: { value: 1 } },
    vertexShader: `
      varying float fade;
      uniform float time;
      uniform float ratio;
      void main() {
        vec3 pos = position;
        pos.x += sin(time * .34 + position.z) * .31;
        pos.y += sin(time * .61 + position.x) * .30;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float d = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = ratio * clamp(19.0 / d, 1.0, 5.0);
        fade = (1.0-smoothstep(13.0,30.0,d)) * smoothstep(.7,4.0,d);
      }`,
    fragmentShader: `
      varying float fade;
      void main() {
        float w = 1.0 - smoothstep(.05,.49,length(gl_PointCoord - .5));
        gl_FragColor = vec4(.91,.68,.80,w * fade * .32);
      }`
  });
  const particles = new Points(geometry, dust);
  root.add(particles);

  return {
    root,
    frame(floor, clock, quality) {
      root.visible = floor === 2;
      shafts.visible = quality.beams;
      dust.uniforms.time.value = clock;
      dust.uniforms.ratio.value = quality.scale;
    },
    dispose() {
      glow.dispose();
      for (const sprite of shafts.children) sprite.material.dispose();
      geometry.dispose();
      dust.dispose();
    }
  };
}

export function createEffects(scene, kit, camera) {
  const geometry = new BufferGeometry();
  const positions = new Float32Array(256 * 6);
  const colors = new Float32Array(positions.length);
  const pAttr = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const cAttr = new BufferAttribute(colors, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', pAttr);
  geometry.setAttribute('color', cAttr);
  const lineMat = new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false });
  const streaks = new LineSegments(geometry, lineMat);
  streaks.frustumCulled = false;
  scene.add(streaks);

  const spot = glowGraphic(kit);
  const flashMat = new SpriteMaterial({ map: spot.map, color: 0xffba68, transparent: true, blending: AdditiveBlending, depthWrite: false });
  const flash = new Sprite(flashMat);
  scene.add(flash);
  const impactMat = flashMat.clone();
  impactMat.toneMapped = false;
  const impact = new Sprite(impactMat);
  scene.add(impact);
  const lamp = new PointLight(0xffab62, 0, 8, 2);
  scene.add(lamp);
  const casingGeometry = new CylinderGeometry(.034, .035, .144, 7);
  const casings = new InstancedMesh(casingGeometry, kit.material(0xb3a36f, 'metal'), 18);
  casings.frustumCulled = false;
  casings.count = 0;
  scene.add(casings);
  const object = new Object3D();

  const mark = kit.graphic(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, '#352c29e8');
    gradient.addColorStop(.18, '#292931f2');
    gradient.addColorStop(.32, '#3535447a');
    gradient.addColorStop(.77, '#4d413a30');
    gradient.addColorStop(1, '#453f4a00');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#bdb0a694';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 17; i++) {
      const a = i * Math.PI * 2 / 17;
      const r = 4 + random() * 6;
      ctx.lineTo(32 + r * Math.cos(a), 32 + r * Math.sin(a));
    }
    ctx.stroke();
  }, { depthWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  const decalGeo = new PlaneGeometry(.22, .22);
  const decals = new InstancedMesh(decalGeo, mark, 24);
  decals.count = 0;
  decals.frustumCulled = false;
  scene.add(decals);
  let decalIndex = 0;

  const sparks = [];
  const tracers = [];
  const shells = [];
  let elapsed = 0;
  let flashAt = -9;
  let impactAt = -9;
  let kickAt = -9;
  let kickDirection = 1;
  let recoil = 0;
  let direction = 1;

  function atView(x, y, depth) {
    ray.set(x, -y, .5).unproject(camera).sub(camera.position).normalize();
    return camera.position.clone().addScaledVector(ray, depth);
  }

  function atDepth(x, y, z) {
    atView(x, y, 1);
    const depth = (camera.position.z - z) / Math.max(.4, -ray.z);
    return camera.position.clone().addScaledVector(ray, depth);
  }

  function groundStrike(x, y) {
    atView(x, y, 1);
    const t = ray.y < -.08 ? -camera.position.y / ray.y : Infinity;
    const depth = Math.min(t, 24);
    const position = camera.position.clone().addScaledVector(ray, depth);
    if (t < 24 && Math.abs(position.x) < 6.65) {
      object.position.copy(position);
      object.position.y = .024;
      object.quaternion.setFromUnitVectors(facing, floorNormal);
      object.rotateZ(random() * 6.283);
      object.scale.setScalar(.72 + .9 * random());
      object.updateMatrix();
      decals.setMatrixAt(decalIndex++ % decals.instanceMatrix.count, object.matrix);
      decals.count = Math.min(decalIndex, decals.instanceMatrix.count);
      decals.instanceMatrix.needsUpdate = true;
    }
    return position;
  }

  function emitSpark(origin, tint, count, spread) {
    for (let i = 0; i < count; i++) {
      if (sparks.length >= 180) sparks.shift();
      const a = 6.283 * random();
      const r = (.4 + random() * 2.8) * spread;
      sparks.push({
        position: origin.clone(), velocity: new Vector3(Math.cos(a) * r, .35 + 3.8 * random(), Math.sin(a) * r),
        age: 0, life: .14 + random() * .4, tint, strength: .45 + random() * .55
      });
    }
  }

  function shot(x, y, hit, result, slot, kill = false) {
    direction = slot % 2 ? 1 : -1;
    if (result === 'weak' || result === 'practice') {
      kickAt = elapsed;
      kickDirection = x < -.10 ? -1 : x > .10 ? 1 : direction;
    }
    recoil = Math.max(recoil, result === 'weak' ? 1.67 : kill ? 1.42 : .82);
    const start = atView(direction * (.40 + slot * .05), .81, 1.77);
    const end = hit && result !== 'miss' ? atDepth(x, y, hit.z) : groundStrike(x, y);
    const tint = new Color(result === 'weak' ? 0xffe3a2 : result === 'blocked' ? 0x9bd6ff : 0xffbc63);
    tracers.push({ start, end, tint, at: elapsed });
    if (tracers.length > 14) tracers.shift();
    flash.position.copy(start);
    lamp.position.copy(start);
    lamp.intensity = 23;
    flashAt = elapsed;
    if (result !== 'civilian') {
      emitSpark(end, tint, result === 'weak' ? 34 : result === 'hit' ? 22 : result === 'blocked' ? 13 : 6, kill ? 1.44 : 1);
      impact.position.copy(end);
      impact.material.color.copy(result === 'weak' || result === 'practice' ? new Color(0xfff4db) : tint);
      impactAt = elapsed;
    }
    if (shells.length === 18) shells.shift();
    shells.push({
      p: start.clone(), v: new Vector3(direction * (1.35 + random()), 1.3 + random(), .74 + random()),
      age: 0, spin: random() * 5, bounce: true, equipment: false
    });
    if (kill && hit?.target.kind === 'guard') {
      if (shells.length === 18) shells.shift();
      const part = end.clone();
      part.y -= hit.weak ? .47 : .12;
      shells.push({
        p: part, v: new Vector3(direction * .52, .34, .53), age: 0,
        spin: 1.3, bounce: true, equipment: true
      });
      for (let i = 0; i < 3 && shells.length < 18; i++) shells.push({
        p: end.clone(), v: new Vector3((random() - .5) * 4, 1.5 + random() * 3, random()), age: .04,
        spin: random() * 4, bounce: true, equipment: false
      });
    }
  }

  function incoming(hit) {
    if (!hit) return;
    const start = atDepth(hit.x, hit.y, hit.z);
    const end = atView((random() - .5) * .6, .75, 1.3);
    tracers.push({ start, end, tint: new Color(0xff654b), at: elapsed });
    recoil = Math.max(recoil, 1.24);
    emitSpark(end, new Color(0xff8c63), 9, .6);
  }

  function droneShutdown(position) {
    impact.position.copy(position);
    impact.position.z += .9;
    impact.material.color.setHex(0xc0fff2);
    impactAt = elapsed;
    for (const offset of [-1.66, 0, 1.66]) {
      const origin = impact.position.clone();
      origin.x += offset;
      emitSpark(origin, new Color(offset ? 0xffc475 : 0x8affec), 28, 1.15);
    }
  }

  function frame(dt) {
    elapsed += dt;
    recoil *= Math.exp(-dt * 14);
    const f = Math.max(0, 1 - (elapsed - flashAt) / .073);
    const h = Math.max(0, 1 - (elapsed - impactAt) / .184);
    const kick = Math.max(0, 1 - (elapsed - kickAt) / .185) ** 1.55;
    flash.visible = f > 0;
    flash.material.opacity = f;
    flash.scale.set(.29 + f * .21, .26 + f * .20, 1);
    lamp.intensity = 42 * f * f;
    impact.visible = h > 0;
    impact.material.opacity = Math.min(1, h * 1.2);
    impact.scale.setScalar(.54 + (1 - h) * .64);
    let offset = 0;
    function line(start, end, tint, alpha) {
      if (offset + 6 > positions.length) return;
      start.toArray(positions, offset);
      end.toArray(positions, offset + 3);
      colors.set([tint.r * alpha, tint.g * alpha, tint.b * alpha], offset);
      colors.set([tint.r * alpha * .56, tint.g * alpha * .56, tint.b * alpha * .56], offset + 3);
      offset += 6;
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const trace = tracers[i];
      const age = elapsed - trace.at;
      if (age > .092) tracers.splice(i, 1);
      else line(trace.start, trace.end, trace.tint, (1 - age / .092) * 2.3);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.age += dt;
      if (spark.age > spark.life) {
        sparks.splice(i, 1);
        continue;
      }
      spark.position.addScaledVector(spark.velocity, dt);
      spark.velocity.y -= GRAVITY * dt;
      scratch.copy(spark.position).addScaledVector(spark.velocity, -.039);
      line(spark.position, scratch, spark.tint, spark.strength * (1 - spark.age / spark.life) * 2.2);
    }
    geometry.setDrawRange(0, offset / 3);
    pAttr.needsUpdate = cAttr.needsUpdate = true;
    for (let i = shells.length - 1; i >= 0; i--) {
      const shell = shells[i];
      shell.age += dt;
      if (shell.age > 1.7) shells.splice(i, 1);
      else {
        shell.v.y -= GRAVITY * dt;
        shell.p.addScaledVector(shell.v, dt);
        if (shell.p.y < .04) {
          shell.p.y = .04;
          if (shell.bounce) {
            shell.v.multiplyScalar(.36);
            shell.v.y = .72;
            shell.bounce = false;
          } else shell.v.set(0, 0, 0);
        }
      }
    }
    casings.count = shells.length;
    shells.forEach((shell, i) => {
      object.position.copy(shell.p);
      object.rotation.set(shell.spin + shell.age * 12, shell.spin * 2, shell.spin * 3);
      object.scale.setScalar(shell.equipment ? 3 : 1);
      object.updateMatrix();
      casings.setMatrixAt(i, object.matrix);
    });
    casings.instanceMatrix.needsUpdate = true;
    return {
      x: Math.sin(elapsed * 43) * recoil * .026 * direction + kick * .12 * kickDirection,
      y: recoil * .028 + kick * .15,
      fov: -recoil * .46 - kick * 3.5,
      roll: kick * -.018 * kickDirection
    };
  }

  function reset() {
    tracers.length = sparks.length = shells.length = 0;
    decals.count = decalIndex = 0;
    flashAt = impactAt = kickAt = -9;
    recoil = 0;
  }

  function dispose() {
    geometry.dispose();
    lineMat.dispose();
    flashMat.dispose();
    impactMat.dispose();
    casingGeometry.dispose();
    decalGeo.dispose();
    casings.dispose();
    decals.dispose();
  }

  return { frame, shot, incoming, droneShutdown, reset, dispose };
}
