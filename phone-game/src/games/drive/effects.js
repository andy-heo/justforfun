import * as T from 'three';

export function createEffects(scene, world, cold) {
  const ground = new T.PlaneGeometry(1,1).rotateX(-Math.PI / 2);
  const sparkMat = new T.MeshBasicMaterial({ color: '#ffd088', toneMapped: false });
  const dustMat = new T.MeshStandardMaterial({ color: cold ? '#d8eff9' : '#c99879', transparent: true, opacity: .62 });
  const skidMat = new T.MeshBasicMaterial({ color: '#211a20', transparent: true, opacity: .39, depthWrite: false });
  const shadowMat = new T.MeshBasicMaterial({ map: world.contact, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3 });
  const shadows = new T.InstancedMesh(ground,shadowMat,6);
  const sparks = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),sparkMat,120);
  const dust = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),dustMat,60);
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
  const foamGeo = new T.CylinderGeometry(.42,.55,1.04,9);
  const rivetGeo = new T.ConeGeometry(.29,1.28,8).rotateX(Math.PI/2);
  const targetGeo = new T.TorusGeometry(1.65,.13,9,30).rotateX(Math.PI/2);
  const colored = ['#e6dc60','#ff6844','#ff8eaf'].map(color =>
    new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2, roughness: .4, metalness: .3 }));

  function stamp(mesh,i,x,y,z,sx,sy,sz,yaw = 0) {
    particle.position.set(x,y,z);
    particle.scale.set(sx,sy,sz);
    particle.rotation.y = yaw;
    particle.updateMatrix();
    mesh.setMatrixAt(i,particle.matrix);
  }

  function burst(racer, strength, kind = 'spark') {
    const { car } = racer;
    for (let i=0;i<strength;i++) {
      const x = car.x - Math.sin(car.heading) * 1.15 + (Math.random()-.5) * 1.6;
      const z = car.z - Math.cos(car.heading) * 1.15 + (Math.random()-.5) * 1.6;
      active.push({kind,x,z,y:car.ground + car.y + .38,ground:car.ground,vx:(Math.random()-.5)*8,vy:Math.random()*4,
        vz:(Math.random()-.5)*8,age:0,life:.26+Math.random()*.36});
    }
  }

  function draw(race,dt,effects,time) {
    const { racers, hazards } = race;
    racers.forEach(({ car }, i) => {
      stamp(shadows,i,car.x,car.ground+.029,car.z,3.9+car.y*.7,1,5.1+car.y*.7,car.heading);
    });
    shadows.count = racers.length;
    shadows.instanceMatrix.needsUpdate = true;

    if (time - last > .055) {
      last = time;
      for (const racer of racers) {
        const { car } = racer;
        if (car.y > .2 || car.speed < 5) continue;
        if (effects && car.drifting) burst(racer,2);
        if (effects && !racer.surface) burst(racer,2,'dust');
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
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 9 * dt;
      const mesh = p.kind === 'spark' ? sparks : dust;
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      const size = p.kind === 'spark' ? .09 * (1 - p.age/p.life) : .16 + p.age * .72;
      stamp(mesh,mesh.count++,p.x,Math.max(p.ground+.13,p.y),p.z,size,size,size * 1.7);
    }
    sparks.instanceMatrix.needsUpdate = dust.instanceMatrix.needsUpdate = true;
    for (const [h, model] of hazardMeshes) if (!hazards.includes(h)) {
      scene.remove(model);
      hazardMeshes.delete(h);
    }
    for (const h of hazards) {
      const type = h.item === 'foam' ? 0 : h.item === 'rivet' ? 1 : 2;
      let model = hazardMeshes.get(h);
      if (!model) {
        model = new T.Mesh([foamGeo,rivetGeo,targetGeo][type],colored[type]);
        scene.add(model);
        hazardMeshes.set(h,model);
      }
      const i = race.track.locate(h.x,h.z,h.owner.index).index;
      const elevation = type === 2 ? h.target.car.ground + h.target.car.y + h.ttl * 9 :
        race.track.elevation(i,h.x,h.z) + (type === 1 ? .78 : .58);
      model.position.set(h.x,elevation,h.z);
      model.rotation.y = type === 1 ? Math.atan2(h.vx,h.vz) : time * 3;
    }
  }
  function dispose() {
    [foamGeo,rivetGeo,targetGeo,...colored].forEach(resource => resource.dispose());
  }
  return { burst, draw, dispose };
}
