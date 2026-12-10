import * as T from 'three';

export function dressLake(world) {
  const { scene, group, mesh, cylinder, box, effects } = world;
  const shore = group(scene, -2, -.45, -10);
  for (let i = 0; i < 20; i++) {
    const x = (i - 9) * 2.5;
    const z = Math.sin(i * 1.23) * .8;
    const bank = mesh(new T.DodecahedronGeometry(1, 0), ['#858557', '#6c8355', '#9a9570'][i % 3], shore, x, -.22, z - 3.85);
    bank.scale.set(2.7, .84 + (i % 4) * .19, 3.6);
    world.art.surface(bank.material, 'field', 2, false);
    const rock = mesh(new T.DodecahedronGeometry(1, 0), '#717a70', shore, x + .35, -.18, z - .85);
    rock.scale.set(.83, .5, .75);
    if (i % 2 === 0) {
      const h = 2.4 + i % 5 * .37;
      world.art.tree(x - 2, .12, z - 15, h * .69, h + 1.3, i % 3 ? 2 : 5);
    }
    effects.shadow(x - 2, -.482, z - 11.2, 3.2, 2.8);
  }
  const reeds = new T.InstancedMesh(new T.ConeGeometry(.09, .91, 3), new T.MeshStandardMaterial({ color: '#728944' }), 120);
  const stem = new T.Object3D();
  for (let i = 0; i < 120; i++) {
    const x = (i % 20 - 10) * 2.1 + Math.sin(i * 2.31) * .67;
    stem.position.set(x, -.17, -11.2 + Math.cos(i * 1.62) * .57);
    stem.rotation.set(.13, i * 2.4, .25 * Math.sin(i));
    stem.scale.set(1, .67 + (i % 6) * .14, 1);
    stem.updateMatrix();
    reeds.setMatrixAt(i, stem.matrix);
  }
  scene.add(reeds);
  world.art.surface(reeds.material, 'foliage');
  const dock = group(scene, 5.5, -.16, -8);
  world.art.surface(box(.82, .45, .045, '#e6b470', dock, 0, .34, 2.36).material, 'fabric');
  world.art.sign(dock, 1.03, .58, 1.7, 0, .86);
  for (let i = 0; i < 13; i++) box(2.05, .14, .31, i % 2 ? '#9d704e' : '#ba8660', dock, 0, 0, i * .33 - 1.75);
  for (const x of [-.83, .83]) {
    for (const z of [-1.6, 1.75]) cylinder(.095, .115, 1.1, '#75543f', dock, x, -.13, z);
  }
  const spectators = [];
  for (let i = 0; i < 3; i++) {
    const spectator = world.person(['#d6a461','#7ea4aa','#ac7462'][i], dock);
    spectator.root.position.set((i-1)*.64, .11, -.68);
    spectator.root.scale.setScalar(.79);
    spectators.push(spectator);
  }
  const shallows = new T.BufferGeometry();
  const positions = [], colors = [], triangles = [];
  for (let i = 0; i < 31; i++) {
    const x = -27 + i * 1.8;
    const z = -12 + Math.sin(i * .75) * .65;
    positions.push(x, -.474, z, x, -.474, z + 7.8);
    colors.push(.33, .65, .39, .5, .1, .44, .41, 0);
    if (i) triangles.push(i*2-2, i*2-1, i*2, i*2-1, i*2+1, i*2);
  }
  shallows.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  shallows.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  shallows.setIndex(triangles);
  scene.add(new T.Mesh(shallows, new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide
  })));
  const wash = new T.InstancedMesh(new T.PlaneGeometry(1.6, .2),
    new T.MeshBasicMaterial({ color: '#acd4b5', transparent: true, opacity: .44, depthWrite: false, side: T.DoubleSide }), 40);
  for (let i=0;i<wash.count;i++) {
    stem.position.set(-24 + i * 1.25, -.472, -10.7 + .68 * Math.sin(i * .9));
    stem.rotation.set(-Math.PI/2, 0, .22 * Math.sin(i * 1.21));
    stem.scale.set(.61 + .68 * Math.abs(Math.sin(i)), .8, 1);
    stem.updateMatrix();
    wash.setMatrixAt(i, stem.matrix);
  }
  scene.add(wash);
  world.art.surface(wash.material, 'foam');
  return { spectators, wash };
}
