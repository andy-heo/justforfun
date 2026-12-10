import * as T from 'three';
import { center, halfWidth } from './logic.js';

export function dressBanks(world, course) {
  const { scene, mesh } = world;
  const stems = new T.InstancedMesh(new T.ConeGeometry(.075, .83, 3),
    new T.MeshStandardMaterial({ color: '#75965c' }), 528);
  const brush = new T.Object3D();
  const tint = new T.Color();
  let index = 0;
  for (const side of [-1, 1]) {
    const pos = [], uv = [], faces = [], colors = [];
    for (let i = 0; i <= 44; i++) {
      const s = i * 3 - 8;
      for (let j = 0; j < 4; j++) {
        const bank = halfWidth(s, course) + [0, 1.6, 5.9, 26.9][j];
        pos.push(center(s, course) + side * (bank + Math.sin(s * .9) * .34),
          [-.47, .06, .79, .71][j] + Math.sin(s * .37 + j) * .13, 54 - s);
        uv.push(bank * .13, s * .14);
        tint.set(['#a7a276','#8d9a64','#718c58','#7a8c59'][j]).multiplyScalar(.95 + .19 * Math.cos(i * 1.51 + j));
        colors.push(tint.r, tint.g, tint.b);
        if (i > 0 && j > 0) {
          const n = (i * 4 + j);
          faces.push(n-4,n-5,n,n-5,n-1,n);
        }
      }
      if (i === 44) continue;
      for (let j = 0; j < 6; j++) {
        brush.position.set(center(s, course) + side * (halfWidth(s, course) + .75 + .4 * Math.sin(i * 5 + j)), -.17, 54 - s + .24 * j);
        brush.rotation.set(Math.cos(j) * .3, j * 1.7, side * .2);
        brush.scale.set(1, .63 + .21 * ((i + j) % 5), 1);
        brush.updateMatrix();
        stems.setMatrixAt(index, brush.matrix);
        stems.setColorAt(index, tint.set(j % 2 ? '#8da25c' : '#547c4b'));
        index++;
      }
    }
    const terrain = new T.BufferGeometry();
    terrain.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    terrain.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    terrain.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    terrain.setIndex(faces);
    terrain.computeVertexNormals();
    const bank = mesh(terrain, '#ffffff', scene, 0, 0, 0, { vertexColors: true, side: T.DoubleSide });
    world.art.surface(bank.material, 'field', 1.25);
    bank.castShadow = false;
  }
  scene.add(stems);
  world.art.surface(stems.material, 'foliage');
  for (let s = 3; s <= 105; s += 26) world.art.sign(scene, center(s, course) + 8.4, .6, 54 - s, -.32, 1.16);
}
