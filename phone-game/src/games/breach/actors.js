import { DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, Shape, TorusGeometry, Vector3 } from 'three';

export function createActors(kit) {
  const { material: m, box, bevel, tube, round, primitive } = kit;
  const steel = m(0x5f7285, 'metal');
  const black = m(0x282e3b, 'metal');
  const joint = m(0x3a4553, 'fabric');
  const litCore = m(0x78f3e3, 'light');
  const chargingCore = m(0xff6640, 'light');
  const dimCore = m(0x283447, 'metal');
  const torus = kit.ownGeometry(new TorusGeometry(.46, .042, 6, 18));
  const plate = new Shape();
  plate.moveTo(-1.21, -.37);
  plate.lineTo(-1.35, .16);
  plate.lineTo(-.79, .60);
  plate.lineTo(.73, .60);
  plate.lineTo(1.35, .16);
  plate.lineTo(1.21, -.37);
  plate.lineTo(.68, -.57);
  plate.lineTo(-.68, -.57);
  plate.closePath();
  const dronePlate = kit.ownGeometry(new ExtrudeGeometry(plate, {
    depth: .91, steps: 1, bevelEnabled: true, bevelSegments: 2, bevelSize: .12, bevelThickness: .14
  }));


  function person(target) {
    const group = new Group();
    const spine = new Group();
    const torso = new Group();
    spine.position.y = .96;
    torso.position.y = -.96;
    group.add(spine);
    spine.add(torso);

    const neck = new Group();
    const head = new Group();
    neck.position.y = 1.77;
    head.position.y = -1.77;
    torso.add(neck);
    neck.add(head);

    const limbs = [];
    const guard = target.kind === 'guard';
    const paint = m(target.color ? 0xbf5a43 : 0x994b49, 'gloss');
    const secondary = m(0xa76854, 'metal');
    const trousers = m(guard ? 0x495b6b : 0x617686, 'fabric');
    const sleeve = guard ? steel : m(0xc1c3b9, 'fabric');
    const vest = m(0xe7b747, 'fabric');
    const leather = m(0x393c47, 'fabric');
    const skin = m(target.id % 2 ? 0xc28d78 : 0xe0a88a);
    for (const side of [-1, 1]) {
      const hip = new Group();
      const knee = new Group();
      hip.position.set(side * .21, .94, 0);
      knee.position.set(side * .02, -.42, 0);
      group.add(hip);
      hip.add(knee);
      bevel(hip, trousers, 0, -.20, 0, .294, .55, .35);
      bevel(knee, guard ? steel : trousers, side * .009, -.17, -.016, .272, .46, .32);
      bevel(knee, guard ? black : leather, side * .014, -.379, .091, .30, .24, .60);
      box(knee, joint, side * .014, -.455, .11, .306, .052, .553);
      if (guard) {
        bevel(knee, paint, 0, -.028, .14, .251, .23, .151);
        bevel(knee, secondary, side * .016, -.26, .13, .172, .29, .13);
        for (let i = 0; i < 3; i++) box(knee, black, 0, -.33 + i * .047, .199, .134, .016, .025);
      }

      const shoulder = new Group();
      const elbow = new Group();
      shoulder.position.set(side * .468, 1.59, .015);
      elbow.position.set(side * .066, -.295, .06);
      torso.add(shoulder);
      shoulder.add(elbow);
      bevel(shoulder, sleeve, side * .025, -.15, 0, .255, .40, .29);
      bevel(elbow, sleeve, side * .023, -.17, .059, .232, .35, .27);
      round(elbow, guard ? black : skin, side * .071, -.311, .158, .201, .252, .21);
      if (guard) {
        bevel(shoulder, paint, side * .014, .021, .012, .377, .247, .375).rotation.z = side * .16;
        bevel(elbow, black, side * .038, -.09, .177, .238, .285, .30);
        box(elbow, chargingCore, side * .038, -.059, .335, .121, .040, .026);
      } else {
        box(torso, m(0xf7dd70, 'fabric'), side * .197, 1.45, .245, .075, .45, .031).rotation.z = side * .15;
        bevel(torso, leather, side * .277, 1.04, .17, .147, .166, .147);
      }
      limbs.push({ side, hip, knee, shoulder, elbow });
    }
    bevel(torso, guard ? joint : leather, 0, .975, 0, .73, .22, .42);
    bevel(torso, guard ? steel : vest, 0, 1.334, .003, .79, .64, .49);
    if (guard) {
      for (const side of [-1, 1]) {
        bevel(torso, paint, side * .202, 1.49, .172, .395, .39, .27).rotation.z = side * .105;
        for (let i = 0; i < 3; i++) tube(torso, black, side * .28, 1.36 + i * .076, .312, .061, .031, .061).rotation.x = Math.PI / 2;
      }
      bevel(torso, black, 0, 1.32, .213, .53, .235, .16);
      box(torso, m(0xffb878, 'light'), 0, 1.391, .300, .19, .034, .024);
      box(torso, steel, 0, 1.74, 0, .34, .23, .27);
      bevel(head, paint, 0, 1.992, .05, .625, .535, .642);
      bevel(head, steel, 0, 2.164, .055, .526, .183, .541);
      bevel(head, black, 0, 1.988, .330, .526, .233, .154);
      for (const side of [-1, 1]) {
        tube(head, steel, side * .306, 1.989, .093, .209, .083, .209).rotation.z = Math.PI / 2;
        box(head, litCore, side * .125, 2.026, .420, .174, .071, .026);
      }
      bevel(head, steel, 0, 1.832, .290, .375, .16, .231);
    } else {
      box(torso, m(0xf0d078, 'fabric'), 0, 1.324, .248, .696, .105, .046);
      box(torso, m(0xe7f5e6), -.129, 1.496, .258, .15, .118, .032);
      box(torso, m(0x50746d), -.129, 1.494, .277, .091, .025, .009);
      round(head, skin, 0, 1.954, .069, .514, .597, .535);
      round(head, m(0x453844, 'fabric'), .006, 2.106, .018, .538, .350, .558);
      for (const side of [-1, 1]) {
        round(head, skin, side * .25, 1.93, .083, .095, .143, .117);
        round(head, m(0x3e343b), side * .118, 1.997, .302, .062, .030, .027);
      }
      round(head, skin, 0, 1.947, .326, .085, .085, .091);
    }

    return {
      group, limbs, spine, neck, head, torso,
      headCenter: new Vector3(0, 2.015, .42),
      bodyCenter: new Vector3(0, 1.29, .27)
    };
  }

  function posed(model, pose, dt) {
    const { group, spine, neck, limbs, target } = model;
    const pedestrian = target.kind === 'civilian';
    const side = target.id % 2 ? -1 : 1;
    model.aim += (pose.aim - model.aim) * (1 - Math.exp(-dt * 11));
    group.visible = pose.visible;
    group.position.set(pose.moveX, pose.moveY - pose.crouch * .36, pose.moveZ);
    group.rotation.set(target.downAt !== null && !pedestrian ? pose.pitch : 0, pose.turn, pose.tilt);
    group.scale.setScalar(pose.scale);
    spine.rotation.set(target.downAt !== null && !pedestrian ? .12 : pose.pitch, pose.headTurn * -.3, pose.tilt * -.32);
    neck.rotation.set(pose.hit * (target.lastWeak ? -.56 : -.12), pose.headTurn, pose.hit * .19 * side);
    for (const limb of limbs) {
      const sign = limb.side;
      const gait = sign * pose.step * pose.stride;
      limb.hip.rotation.set(gait * .94 - pose.crouch * .90, 0, sign * .065);
      limb.knee.rotation.x = Math.max(0, -gait) * .91 + pose.crouch * 1.30 + pose.lift * .45;
      const aim = model.aim * (sign === side ? 1.2 : .8);
      const wave = sign === side ? pose.waveHand : 0;
      limb.shoulder.rotation.set(-gait * .58 - aim - pose.lift * .71 - wave * 1.65
        - pose.crawl * (.74 + gait * .28) + pose.recoil * .24, sign * -.13, sign * (.06 + wave * .31));
      limb.elbow.rotation.x = -.19 - Math.abs(gait) * .59 - aim * .37 - wave * .96 - pose.crouch * (pedestrian ? .50 : .13);
    }
    group.updateMatrixWorld(true);
  }

  function pool(parent, models) {
    const batches = new Map();
    for (const model of models) {
      model.group.traverse((part) => {
        if (!part.isMesh) return;
        const key = part.geometry.id + ':' + part.material.id;
        if (!batches.has(key)) batches.set(key, []);
        batches.get(key).push({ part, model });
      });
    }
    const meshes = [...batches.values()].map((parts) => {
      const { part } = parts[0];
      const instances = new InstancedMesh(part.geometry, part.material, parts.length);
      instances.count = 0;
      instances.instanceMatrix.setUsage(DynamicDrawUsage);
      instances.frustumCulled = false;
      instances.castShadow = Boolean(part.material.isMeshStandardMaterial && !part.material.transparent);
      parent.add(instances);
      return { instances, parts };
    });
    return {
      frame() {
        for (const { instances, parts } of meshes) {
          let count = 0;
          for (const { model, part } of parts) {
            if (!model.group.visible) continue;
            if (model.target.downAt !== null && part.material.isMeshBasicMaterial && model.group.scale.x < .92) continue;
            instances.setMatrixAt(count++, part.matrixWorld);
          }
          instances.count = count;
          instances.instanceMatrix.needsUpdate = true;
        }
      },
      dispose() {
        for (const { instances } of meshes) {
          instances.removeFromParent();
          instances.dispose();
        }
      }
    };
  }

  function drone(parent) {
    const hull = new Group();
    parent.add(hull);
    const armored = m(0x344557, 'gloss');
    const plating = m(0x647e91, 'metal');
    const signal = m(0xffa674, 'light');
    bevel(hull, black, 0, -.078, -.36, 3.49, .87, 1.47).castShadow = true;
    const front = primitive(dronePlate, hull, armored, 0, .345, -.57, 1, 1, 1.13);
    front.castShadow = true;
    front.rotation.x = -.14;
    bevel(hull, plating, 0, .69, -.40, 1.86, .36, 1.32);
    bevel(hull, black, 0, .184, .63, 1.39, .32, .25);
    for (let i = -3; i <= 3; i++) box(hull, steel, i * .151, .183, .765, .047, .251, .028);
    for (const side of [-1, 1]) {
      bevel(hull, plating, side * .82, .415, .495, .70, .146, .28).rotation.z = -side * .31;
      box(hull, signal, side * .82, .468, .636, .39, .046, .054).rotation.z = -side * .32;
    }
    for (const side of [-1, 1]) {
      const wing = bevel(hull, armored, side * 1.75, -.035, -.16, 1.96, .42, 1.26);
      wing.rotation.z = -side * .15;
      wing.castShadow = true;
      bevel(hull, plating, side * 1.93, .159, -.21, 1.21, .15, .78).rotation.z = -side * .15;
      for (let i = 0; i < 3; i++) box(hull, signal, side * (1.78 + .14 * i), .022 + .021 * i, .468, .057, .045, .026);
      for (const y of [-.25, .26]) {
        tube(hull, steel, side * 2.53, y, -.39, 1.31, .16, 1.31);
      }
      tube(hull, black, side * 2.53, .02, -.39, 1.25, .47, 1.25).castShadow = true;
      tube(hull, litCore, side * 2.53, -.345, -.39, .96, .05, .96);
      bevel(hull, black, side * 1.23, -.49, .158, .33, .40, .81);
      bevel(hull, plating, side * 1.23, -.628, .381, .38, .097, .44);
      box(hull, chargingCore, side * 1.23, -.583, .613, .15, .061, .025);
    }
    for (const x of [-.52, .52]) tube(hull, steel, x, 1.04, -.55, .059, .54, .059).rotation.z = x * -.43;
    kit.batch(hull);
    const engines = [];
    for (const side of [-1, 1]) {
      const rotor = new Group();
      hull.add(rotor);
      rotor.position.set(side * 2.53, .375, -.39);
      tube(rotor, joint, 0, 0, 0, .26, .22, .26);
      for (const a of [-1, 1]) {
        const blade = bevel(rotor, plating, 0, 0, a * .37, .24, .045, .82);
        blade.rotation.y = a * .24;
      }
      engines.push(rotor);
    }
    return { hull, engines };
  }

  function core(parent) {
    const group = new Group();
    parent.add(group);
    const socket = tube(group, black, 0, 0, -.121, .86, .36, .86);
    socket.rotation.x = Math.PI / 2;
    const ring = primitive(torus, group, steel, 0, 0, .087, 1, 1, 1);
    const gem = round(group, litCore, 0, 0, .108, .455, .455, .322);
    const cage = new Group();
    group.add(cage);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094;
      const fin = bevel(cage, m(0x7a93a4, 'metal'), Math.sin(a) * .38, Math.cos(a) * .38, .131, .129, .215, .109);
      fin.rotation.z = -a;
    }
    return { group, gem, ring, cage };
  }

  function coreState(model, target, time) {
    const charge = target.victim !== null;
    model.gem.material = target.hp ? charge ? chargingCore : litCore : dimCore;
    model.gem.scale.setScalar(target.hp ? .42 + Math.sin(time * (charge ? 17 : 5)) * .037 : .34);
    model.cage.rotation.z = time * (charge ? 2.7 : .94);
  }

  return { person, posed, pool, drone, core, coreState };
}
