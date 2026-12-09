import * as T from 'three';

export function dressLake(world) {
  const { scene, group, mesh, cylinder, box, effects } = world;
  const shore = group(scene, -2, -.45, -10);
  for (let i = 0; i < 20; i++) {
    const x = (i - 9) * 2.5;
    const z = Math.sin(i * 1.23) * .8;
    const bank = mesh(new T.DodecahedronGeometry(1, 0), ['#858557', '#6c8355', '#9a9570'][i % 3], shore, x, -.22, z - 3.85);
    bank.scale.set(2.7, .84 + (i % 4) * .19, 3.6);
    const rock = mesh(new T.DodecahedronGeometry(1, 0), '#717a70', shore, x + .35, -.18, z - .85);
    rock.scale.set(.83, .5, .75);
    if (i % 2 === 0) {
      const h = 2.4 + i % 5 * .37;
      cylinder(.11, .2, h, '#674f40', shore, x, h * .55, z - 5);
      for (let j = 0; j < 2; j++) {
        const crown = mesh(new T.IcosahedronGeometry(1, 1), j ? '#527952' : '#456a59', shore, x + j * .3, h + j * .68, z - 5);
        crown.scale.set(1.08, 1.2, 1);
      }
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
  const dock = group(scene, 5.5, -.16, -8);
  for (let i = 0; i < 13; i++) box(2.05, .14, .31, i % 2 ? '#9d704e' : '#ba8660', dock, 0, 0, i * .33 - 1.75);
  for (const x of [-.83, .83]) {
    for (const z of [-1.6, 1.75]) cylinder(.095, .115, 1.1, '#75543f', dock, x, -.13, z);
  }
  for (let i = 0; i < 3; i++) {
    const spectator = world.person(['#d6a461','#7ea4aa','#ac7462'][i], dock);
    spectator.root.position.set((i-1)*.64, .11, -.68);
    spectator.root.scale.setScalar(.79);
    spectator.pose(i === 1 ? 'cheer' : 'freeze', 1.8 + i);
  }
}
