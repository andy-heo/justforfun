import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';

export function createTrackEffects(scene) {
  const limit = 144;
  const positions = new Float32Array(limit * 3);
  const looks = new Float32Array(limit * 3);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const look = new BufferAttribute(looks, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('look', look);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec3 look;
      varying vec3 vLook;
      void main() {
        vLook = look;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(look.y * 320.0 / max(1.0,-view.z), 1.0, 34.0);
      }
    `,
    fragmentShader: `
      varying vec3 vLook;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        vec3 smoke = mix(vec3(0.36, 0.27, 0.18), vec3(0.54, 0.59, 0.64), step(1.6,vLook.z));
        vec3 tint = mix(smoke, vec3(3.5, 1.1, 0.14), 1.0 - step(0.5,vLook.z));
        gl_FragColor = vec4(tint, vLook.x * (1.0 - smoothstep(0.0, 1.0, radius)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  const pool = Array.from({ length: limit }, () => ({ life: 0 }));
  let next = 0;
  function emit(entry, kind, count) {
    const { car } = entry;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    for (let i = 0; i < count; i++) {
      const p = pool[next++ % limit];
      const side = (Math.random() - .5) * 2;
      p.kind = kind;
      p.life = p.max = kind === 0 ? .24 + Math.random() * .32 : .55 + Math.random() * .56;
      p.x = car.x - fx * 1.65 + fz * side;
      p.z = car.z - fz * 1.65 - fx * side;
      p.floor = entry.look.model.position.y + .13;
      p.y = p.floor + .13 + Math.random() * .14;
      const trail = kind === 0 ? .39 : .08;
      p.vx = car.vx * trail + side * (kind === 0 ? 8 : 2);
      p.vz = car.vz * trail + (Math.random() - .5) * (kind === 0 ? 14 : 2);
      p.vy = kind === 0 ? 2 + Math.random() * 3 : .6 + Math.random() * 1.1;
    }
  }
  function update(dt) {
    let alive = 0;
    for (const p of pool) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= dt * (p.kind ? .32 : 9.8);
      p.x += p.vx * dt;
      p.y = Math.max(p.floor, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const age = p.life / p.max;
      positions.set([p.x,p.y,p.z], alive * 3);
      looks.set([age * (p.kind ? .31 : .88), p.kind ? 1.15 + (1 - age) * 2 : .19, p.kind], alive * 3);
      alive++;
    }
    geometry.setDrawRange(0, alive);
    position.needsUpdate = look.needsUpdate = true;
    points.visible = alive > 0;
  }
  return { emit, update, points };
}
