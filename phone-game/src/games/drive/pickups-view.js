import * as T from 'three';
import { canvasTexture, surface } from './materials.js';
import { pickupAppearance } from './track-tiles.js';

function pickupBatch(geometry,material,capacity) {
  const opacities = new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('pickupOpacity',opacities);
  material.transparent = true;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float pickupOpacity; varying float itemAlpha;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nitemAlpha = pickupOpacity;');
    shader.fragmentShader = 'varying float itemAlpha;\n'+
      shader.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a *= itemAlpha;\n#include <alphatest_fragment>');
  };
  const mesh = new T.InstancedMesh(geometry,material,capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return {mesh,opacities};
}

export function createPickups(scene,track,tiles,halo) {
  const boxes = tiles.filter(tile => tile.kind === 'box');
  const shell = surface('#9edce1',{ type:'metal', roughness:.28, metalness:.34, clearcoat:1 });
  shell.emissive.set('#37dbe6');
  shell.emissiveIntensity = .89;
  const belt = new T.MeshStandardMaterial({
    color:'#ffeca8', metalness:.6, roughness:.36, emissive:'#eb8d26', emissiveIntensity:.65
  });
  const icon = canvasTexture(64,64,ctx => {
    ctx.fillStyle = '#283b51';
    ctx.fillRect(0,0,64,64);
    ctx.textAlign = 'center';
    ctx.font = '900 49px system-ui';
    ctx.fillStyle = '#edffed';
    ctx.fillText('?',32,49);
  });
  const crystals = pickupBatch(new T.OctahedronGeometry(1.12),shell,boxes.length);
  const belts = pickupBatch(new T.TorusGeometry(.82,.075,6,16).rotateX(Math.PI/2),belt,boxes.length);
  const cards = pickupBatch(new T.PlaneGeometry(.9,.9).translate(0,0,.68),new T.MeshBasicMaterial({map:icon}),boxes.length);
  const lights = pickupBatch(new T.PlaneGeometry(3.36,3.36),new T.MeshBasicMaterial({
    map:halo,color:'#4beeff',blending:T.AdditiveBlending,opacity:.31,depthWrite:false
  }),boxes.length);
  const solids = [crystals,belts,cards], batches = [...solids,lights];
  scene.add(...batches.map(({mesh}) => mesh));
  const position = new T.Vector3();
  const transform = new T.Object3D();

  return (camera,time,effects) => {
    let count = 0;
    for (const {x,z,index,cooldown} of boxes) {
      if (cooldown > 0) continue;
      position.set(x,track.y[index]+1.12+Math.sin(time*3+x)*.13,z);
      const distance = position.distanceTo(camera.position);
      if (distance > 155) continue;
      const {scale,opacity} = pickupAppearance(distance);
      transform.scale.setScalar(scale);
      transform.position.copy(position);
      transform.rotation.set(0,time*1.35+x,0);
      transform.updateMatrix();
      for (const {mesh,opacities} of solids) {
        mesh.setMatrixAt(count,transform.matrix);
        opacities.setX(count,opacity);
      }
      if (effects) {
        transform.quaternion.copy(camera.quaternion);
        transform.updateMatrix();
        lights.mesh.setMatrixAt(count,transform.matrix);
        lights.opacities.setX(count,opacity);
      }
      count++;
    }
    for (const {mesh,opacities} of batches) {
      mesh.count = mesh === lights.mesh && !effects ? 0 : count;
      mesh.instanceMatrix.needsUpdate = true;
      opacities.needsUpdate = true;
    }
  };
}
