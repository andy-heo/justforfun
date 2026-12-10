import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, InstancedMesh, Matrix4,
  MeshBasicMaterial, PlaneGeometry, Points, ShaderMaterial
} from 'three';

const colors = ['#ffc476', '#c9ab76', '#d9e1e7', '#a0be78', '#d9e9f6', '#c09bcf'];

export function createTrackEffects(scene, track) {
  const limit = 450;
  const positions = new Float32Array(limit * 3);
  const appearance = new Float32Array(limit * 4);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const look = new BufferAttribute(appearance, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('look', look);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { paint: { value: colors.map((color) => new Color(color)) }, viewport: { value: 1080 } },
    vertexShader: `
      attribute vec4 look;
      varying vec4 vLook;
      uniform float viewport;
      void main() {
        vLook = look;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(look.y * viewport * 0.73 / max(1.0,-view.z), 1.0, 112.0);
      }
    `,
    fragmentShader: `
      varying vec4 vLook;
      uniform vec3 paint[6];
      float hash(vec2 p) { return fract(sin(dot(p, vec2(51.2,79.9))) * 27245.13); }
      float noise(vec2 p) {
        vec2 f = fract(p), i = floor(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      void main() {
        vec2 uv = gl_PointCoord - .5;
        float c = cos(vLook.w), s = sin(vLook.w);
        uv = mat2(c,-s,s,c) * uv;
        int kind = int(vLook.z + .1);
        float alpha = 0.;
        vec3 tint = paint[kind];
        if (kind == 0) {
          alpha = exp(-130.0*uv.x*uv.x-10.0*uv.y*uv.y) * (1.0-smoothstep(.26,.5,abs(uv.y)));
          tint *= 1.8+3.3*exp(-98.0*dot(uv,uv));
        } else if (kind == 3 || kind == 5) {
          alpha = (1.0-smoothstep(.37,.46,abs(uv.y)))*(1.0-smoothstep(.16,.24,abs(uv.x)));
        } else {
          float swirl = noise(uv * 6.4 + vec2(vLook.w * 3.1));
          alpha = (1.0-smoothstep(.04,.52,length(uv) + .16*swirl)) * (.43 + swirl*.59);
        }
        gl_FragColor = vec4(tint, alpha * vLook.x);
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
  let mark = 0;
  const stamp = document.createElement('canvas');
  stamp.width = 32;
  stamp.height = 64;
  const brush = stamp.getContext('2d');
  const shade = brush.createLinearGradient(0, 0, 32, 0);
  shade.addColorStop(0, '#10101600');
  shade.addColorStop(.23, '#141520a6');
  shade.addColorStop(.79, '#0f1117b9');
  shade.addColorStop(1, '#10101600');
  brush.fillStyle = shade;
  brush.fillRect(0, 0, 32, 64);
  const scuffs = new InstancedMesh(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: new CanvasTexture(stamp), transparent: true, opacity: .6, depthWrite: false }), 320);
  scuffs.count = 0;
  scuffs.frustumCulled = false;
  scuffs.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(scuffs);
  const transform = new Matrix4();
  const rotation = new Matrix4();

  function skid(entry) {
    const { car, index, progress } = entry;
    const heading = car.heading;
    for (const side of [-1,1]) {
      const x = car.x - Math.sin(heading) * 1.55 + Math.cos(heading) * side * 1.19;
      const z = car.z - Math.cos(heading) * 1.55 - Math.sin(heading) * side * 1.19;
      const y = track.heightAt(progress) - track.grades[index] * 1.55 + .105;
      transform.makeScale(.44, 1, Math.max(.65, car.speed * .044));
      transform.premultiply(rotation.makeRotationX(-Math.atan(track.grades[index])));
      transform.premultiply(rotation.makeRotationY(heading)).setPosition(x,y,z);
      scuffs.setMatrixAt(mark % 320, transform);
      scuffs.count = Math.min(320, ++mark);
    }
    scuffs.instanceMatrix.needsUpdate = true;
  }

  function emit(entry, kind, count, wallSide = 0, front = 0) {
    const { car } = entry;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    for (let i = 0; i < count; i++) {
      const p = pool[next++ % limit];
      const side = front ? (Math.random() - .5) * 1.7 : wallSide ? -wallSide * 1.3 : (i % 2 ? 1 : -1) * (.81 + Math.random() * .4);
      p.kind = kind;
      p.life = p.max = kind === 0 ? .32 + Math.random() * .31 : .46 + Math.random() * .64;
      const tail = front ? -front * (2.1 + Math.random() * .3) : kind === 0 && wallSide ? Math.random() * 3 : 1.6 + Math.random() * .35;
      p.x = car.x - fx * tail + fz * side;
      p.z = car.z - fz * tail - fx * side;
      p.floor = track.heightAt(entry.progress) + .09;
      p.y = p.floor + .15 + Math.random() * .13;
      const trail = kind === 0 ? .50 : .14;
      p.vx = car.vx * trail + side * (kind === 0 ? 7 : 2.3);
      p.vz = car.vz * trail + (Math.random() - .5) * (kind === 0 ? 14 : 3.4);
      p.vy = kind === 0 ? 2 + Math.random() * 4 : .55 + Math.random() * 1.35;
      p.angle = Math.random() * 6.28;
    }
  }

  function celebrate(entry) {
    emit(entry, 5, 110);
    for (let i = 1; i <= 110; i++) {
      const p = pool[(next - i) % limit];
      p.life = p.max = 1.4 + Math.random() * 2.5;
      p.y += 2;
      p.vy = 5 + Math.random() * 7;
      p.vx = (Math.random() - .5) * 15;
      p.vz = (Math.random() - .5) * 15;
    }
  }

  function update(dt) {
    let alive = 0;
    for (const p of pool) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= dt * (p.kind === 0 ? 9.8 : p.kind === 3 || p.kind === 5 ? 6.5 : .29);
      p.x += p.vx * dt;
      p.y = Math.max(p.floor, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const age = p.life / p.max;
      const chip = p.kind === 0 || p.kind === 3 || p.kind === 5;
      const i = alive * 3;
      positions[i] = p.x; positions[i+1] = p.y; positions[i+2] = p.z;
      const j = alive * 4;
      appearance[j] = age * (chip ? .94 : p.kind === 4 ? .14 : .43);
      appearance[j+1] = chip ? p.kind === 0 ? .59 : .25 : .87 + (1 - age) * 2.2;
      appearance[j+2] = p.kind;
      appearance[j+3] = p.angle + (1 - age) * 2;
      alive++;
    }
    geometry.setDrawRange(0, alive);
    position.needsUpdate = look.needsUpdate = true;
    points.visible = alive > 0;
  }
  return { emit, update, points, skid, celebrate, size: (height) => { material.uniforms.viewport.value = height; } };
}
