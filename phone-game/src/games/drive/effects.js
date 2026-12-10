import * as T from 'three';
import { foamCan } from './hazard-art.js';

function billboards(capacity, additive) {
  const geometry = new T.PlaneGeometry(1,1);
  const alpha = new T.InstancedBufferAttribute(new Float32Array(capacity),1);
  geometry.setAttribute('fade',alpha);
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    blending:additive ? T.AdditiveBlending : T.NormalBlending,
    vertexShader:`
      attribute float fade;
      varying vec2 vUV;
      varying vec4 tint;
      void main() {
        vUV = uv;
        tint = vec4(instanceColor, fade);
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader:`
      varying vec2 vUV;
      varying vec4 tint;
      void main() {
        vec2 p = vUV * 2.0 - 1.0;
        float glow = max(0.0, 1.0 - dot(p,p));
        float cloud = glow * glow * (0.86 + 0.14*sin(6.0*p.x)*cos(8.0*p.y));
        gl_FragColor = vec4(tint.rgb, tint.a * cloud);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.InstancedMesh(geometry,material,capacity);
  mesh.setColorAt(0,new T.Color());
  return { mesh, alpha };
}

export function createEffects(scene, world, cold) {
  const ground = new T.PlaneGeometry(1,1).rotateX(-Math.PI / 2);
  const skidMat = new T.MeshBasicMaterial({ color: '#211a20', transparent: true, opacity: .39, depthWrite: false });
  const shadowMat = new T.MeshBasicMaterial({ map: world.contact, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3 });
  const shadows = new T.InstancedMesh(ground,shadowMat,6);
  const light = billboards(256,true), vapor = billboards(200,false);
  const sparks = light.mesh, dust = vapor.mesh;
  const colors = Object.fromEntries(Object.entries({
    spark:'#ffe598',dust:cold ? '#e1f6ff' : '#d0ac94',smoke:'#96b3c9',jet:'#37ceff',
    blue:'#41dfff',orange:'#ff8743',violet:'#e074ff',impact:'#fff1bd',
    confetti:'#ffb46c',mint:'#65eed4',rose:'#ff80b4'
  }).map(([key,value]) => [key,new T.Color(value)]));
  const skids = new T.InstancedMesh(ground,skidMat,240);
  for (const mesh of [sparks,dust,skids,shadows]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
  }
  const particle = new T.Object3D();
  const active = [], marks = [];
  let last = 0;
  const hazardMeshes = new Map();
  let makeFoam;
  const foamResources = new Set();
  const rivetGeo = new T.LatheGeometry([[0,-.57],[.16,-.56],[.19,-.47],[.145,-.42],[.145,.23],
    [.27,.30],[.24,.39],[.19,.44],[.10,.61],[0,.69]].map(([r,y])=>new T.Vector2(r,y)),14).rotateX(Math.PI/2);
  const targetGeo = new T.RingGeometry(1.53,1.64,30).rotateX(-Math.PI/2);
  const rivetMat = new T.MeshStandardMaterial({color:'#d59871',emissive:'#ff643a',emissiveIntensity:.57,
    roughness:.35,metalness:.6});
  const targetMat = new T.MeshBasicMaterial({color:'#ff8eaf',transparent:true,opacity:.72,depthWrite:false,toneMapped:false});

  function stamp(mesh,i,x,y,z,sx,sy,sz,yaw = 0) {
    particle.position.set(x,y,z);
    particle.scale.set(sx,sy,sz);
    particle.rotation.y = yaw;
    particle.updateMatrix();
    mesh.setMatrixAt(i,particle.matrix);
  }

  function burst(racer, strength, kind = 'spark') {
    const { car } = racer;
    const jet = kind === 'jet', confetti = kind === 'confetti', impact = kind === 'impact';
    const dx = Math.sin(car.heading), dz = Math.cos(car.heading);
    const scatter = confetti ? 13 : impact ? 16 : 3;
    for (let i=0;i<strength;i++) {
      const offset = (i % 2 ? 1 : -1) * (.53 + Math.random()*.3);
      const behind = impact ? .25 : 1.54;
      const x = car.x - dx * behind + dz * offset, z = car.z - dz * behind - dx * offset;
      const tint = confetti && i%3 ? (i%3 === 1 ? 'mint' : 'rose') :
        impact && i%3 === 0 || jet && i%3 === 0 ? 'orange' : kind;
      active.push({kind,tint,x,z,
        y:car.ground + car.y + (confetti ? 1.8 : impact ? .81 : .52),ground:car.ground,
        vx:(Math.random()-.5)*scatter - dx*(jet ? 3 : 0),
        vy:confetti ? 5+Math.random()*7 : jet ? 0 : .4+Math.random()*(impact ? 6 : 3.5),
        vz:(Math.random()-.5)*scatter - dz*(jet ? 3 : 0),
        age:0,life:confetti ? 1.1+Math.random() : jet ? .24+Math.random()*.14 : .24+Math.random()*.28});
    }
  }

  function draw(race,dt,effects,time) {
    const { racers, hazards } = race;
    racers.forEach(({ car }, i) => {
      stamp(shadows,i,car.x,car.ground+.029,car.z,3.9+car.y*.7,1,5.1+car.y*.7,car.heading);
    });
    shadows.count = racers.length;
    shadows.instanceMatrix.needsUpdate = true;

    if (time - last > (effects ? .042 : .065)) {
      last = time;
      for (const racer of racers) {
        const { car } = racer;
        if (car.boost && car.speed > 4) burst(racer,effects ? 2 : 1,'jet');
        if (car.y > .2 || car.speed < 5) continue;
        if (car.drifting) {
          burst(racer,effects ? 4 : 2,car.charge > 1.18 ? 'violet' : car.charge > .8 ? 'orange' : 'blue');
          burst(racer,effects ? 3 : 1,'smoke');
        }
        if (!racer.surface) burst(racer,effects ? 7 : 3,'dust');
        if (car.drifting) for (const side of [-1,1]) {
          marks.push({ x: car.x - Math.sin(car.heading) - Math.cos(car.heading)*side*1.13,
            z: car.z - Math.cos(car.heading) + Math.sin(car.heading)*side*1.13, y:car.ground, yaw:car.heading, time });
        }
      }
      while (marks.length && (marks.length > 240 || time - marks[0].time > 6)) marks.shift();
      marks.forEach(({x,y,z,yaw},i) => stamp(skids,i,x,y+.016,z,.31,1,1.65,yaw));
      skids.count = marks.length;
      skids.instanceMatrix.needsUpdate = true;
    }
    sparks.count = dust.count = 0;
    for (let i=active.length-1;i>=0;i--) {
      const p = active[i];
      p.age += dt;
      if (p.age >= p.life) { active.splice(i,1); continue; }
      const mist = p.kind === 'dust' || p.kind === 'smoke', jet = p.kind === 'jet';
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= (mist ? 1 : jet ? 0 : 9) * dt;
      const { mesh, alpha } = mist ? vapor : light;
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      const fade = 1 - p.age / p.life;
      const size = mist ? .40 + p.age * 1.6 : jet ? .34 * fade + .06 : .38 * fade + .05;
      const instance = mesh.count++;
      stamp(mesh,instance,p.x,Math.max(p.ground+.13,p.y),p.z,size * (mist ? 1.25 : jet ? 1.65 : .52),size,size);
      mesh.setColorAt(instance,colors[p.tint]);
      alpha.setX(instance,fade*(mist ? .46 : jet ? .64 : .94));
    }
    sparks.instanceMatrix.needsUpdate = dust.instanceMatrix.needsUpdate = true;
    for (const {mesh,alpha} of [light,vapor]) {
      alpha.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    for (const [h, {group,trace}] of hazardMeshes) if (!hazards.includes(h)) {
      scene.remove(group);
      if (trace) scene.remove(trace);
      hazardMeshes.delete(h);
    }
    for (const h of hazards) {
      let visual = hazardMeshes.get(h);
      if (!visual) {
        if (h.item === 'foam') {
          makeFoam ??= foamCan();
          visual = makeFoam();
          visual.group.traverse(({geometry,material})=>{
            if (!geometry) return;
            foamResources.add(geometry).add(material);
            for (const map of [material.map,material.normalMap,material.roughnessMap]) {
              if (map) foamResources.add(map);
            }
          });
          foamResources.add(visual.trace.geometry).add(visual.trace.material).add(visual.trace.material.map);
          scene.add(visual.trace);
        } else {
          const mesh = h.item === 'rivet' ? new T.Mesh(rivetGeo,rivetMat) : new T.Mesh(targetGeo,targetMat);
          visual = { group:mesh };
        }
        scene.add(visual.group);
        hazardMeshes.set(h,visual);
      }
      const { group,trace } = visual;
      const { track } = race;
      const i = track.locate(h.x,h.z,h.owner.index).index;
      const ground = track.elevation(i,h.x,h.z);
      if (trace) {
        const slope = (track.y[(i+1)%track.size]-track.y[(i+track.size-1)%track.size])*track.size/(2*track.length);
        trace.position.set(h.x,ground+.038,h.z);
        trace.rotation.set(-Math.atan(slope),track.heading(i),0,'YXZ');
        trace.visible = h.settle <= 0;
        group.position.set(h.x,ground,h.z);
        group.rotation.y = h.settle > 0 ? time*7 : h.owner.number*1.26;
      } else if (h.item === 'rivet') {
        group.position.set(h.x,ground+.78,h.z);
        group.rotation.y = Math.atan2(h.vx,h.vz);
      } else {
        group.position.set(h.x,h.target.car.ground+h.target.car.y+h.ttl*9,h.z);
        group.scale.setScalar(1+h.ttl*.34);
      }
    }
  }
  function dispose() {
    for (const resource of [rivetGeo,rivetMat,targetGeo,targetMat,...foamResources]) resource.dispose();
  }
  return { burst, draw, dispose };
}
