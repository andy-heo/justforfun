import * as T from 'three';

export function dressYard(world) {
  const { scene, box, mesh, cylinder, effects } = world;
  const school = world.group(scene, -15, -.48, -15);
  box(5.2, 6, 22, '#bd8569', school, 0, 3, 0);
  box(5.8, .43, 22.5, '#6c4543', school, 0, 6.1, 0);
  for (let z = -9; z < 10; z += 3.6) {
    for (const y of [2, 4.4]) {
      box(.11, 1.45, 2.15, '#e7cfac', school, 2.65, y, z);
      box(.14, 1.2, 1.91, '#456a79', school, 2.72, y, z);
      box(.15, 1.2, .08, '#d5c4a0', school, 2.8, y, z);
    }
  }
  effects.shadow(-12.2, -.486, -15, 7, 23);
  const wing = world.group(scene, -16, -.48, 12.5);
  box(4.6, 3.6, 13.5, '#cf9e7e', wing, 0, 1.8, 0);
  box(5.35, .33, 14.2, '#89594b', wing, 0, 3.64, 0);
  for (const z of [-4.9, -1.65, 1.65, 4.9]) {
    box(.12, 1.64, 2.52, '#e1c795', wing, 2.36, 1.93, z);
    box(.14, 1.38, 2.26, '#436376', wing, 2.43, 1.93, z);
    box(.16, 1.4, .08, '#c4ac7a', wing, 2.51, 1.93, z);
    world.art.tree(-12.4, -.47, z + 12.5, 1.9, .9, 6);
  }
  world.art.tree(-11.4, -.46, 21.9, 5.5, 6.2, 4);
  world.art.tree(-10.4, -.46, 5.9, 4.6, 5.4, 1);
  const court = world.group(scene, -11.5, -.48, 17);
  world.art.surface(box(5.6, .08, 12, '#78948a', court, 0, 0, 0).material, 'court', 2);
  world.art.sign(scene, -7.44, .73, 16.6, Math.PI / 2, 1.35);
  world.art.sign(scene, -7.44, .73, -.5, Math.PI / 2, 1.35);
  world.art.sign(scene, -7.44, .73, -20.5, Math.PI / 2, 1.35);
  cylinder(.11, .16, 3.3, '#64797d', court, 0, 1.6, -4.8);
  box(1.54, .83, .12, '#e4d3b1', court, 0, 3.26, -4.64);
  const hoop = mesh(new T.TorusGeometry(.33, .027, 5, 18), '#a95345', court, 0, 2.91, -4.25);
  hoop.rotation.x = Math.PI / 2;
  box(5.4, .02, .09, '#dfd7ba', court, 0, .046, 0);
  effects.shadow(0, -.21, -22.9, 3.0, 3.1);
  world.art.tree(0, -.48, -25.9, 8.1, 7.4, 0);
  effects.shadow(0, -.48, -25.7, 6, 5);
  for (const z of [-15, -4, 9, 17]) {
    box(1.35, .14, 3, '#b07352', scene, 9, .1, z);
    for (const side of [-1, 1]) box(.85, .6, .14, '#456968', scene, 9, -.18, z + side);
    effects.shadow(9, -.48, z, 2.6, 4);
  }
  for (let x = -6; x <= 6; x += .58) {
    const flag = mesh(new T.ConeGeometry(.24, .42, 3), ['#d66f52','#e0b666','#5c967f'][Math.floor((x+6)/.58)%3], scene, x, 3.6 + x*x*.009, -22.7);
    flag.rotation.z = Math.PI;
    world.art.surface(flag.material, 'fabric', 1, false);
    flag.castShadow = false;
  }
}
