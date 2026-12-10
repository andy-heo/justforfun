import { DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, MeshBasicMaterial, Shape, TorusGeometry, Vector3 } from 'three';

export function createActors(kit) {
  const { material: m, box, bevel, tube, round, primitive } = kit;
  const steel = m(0x5f7285, 'metal');
  const black = m(0x282e3b, 'metal');
  const joint = m(0x3a4553, 'fabric');
  const litCore = m(0x78f3e3, 'light');
  const chargingCore = m(0xff6640, 'light');
  const dimCore = m(0x283447, 'metal');
  const hotCore = m(0xfff6df, 'light');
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
    const shield = target.archetype === 'shield';
    const sentry = target.archetype === 'sentry';
    const paint = m(shield ? 0x45617c : sentry ? 0x575ab5 : 0x258a79, 'gloss');
    const band = m(shield ? 0xe5aa57 : sentry ? 0xffbde0 : 0x75e7d0, 'light');
    const gold = m(0xffb04c, 'light');
    const brace = m(0xc1a782, 'metal');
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
      if (shield) {
        const trackX = side * .51;
        bevel(group, black, trackX, .36, 0, .49, .75, 1.30);
        for (const wheelZ of [-.32, .31]) {
          tube(group, steel, trackX + side * .23, .35, wheelZ, .55, .082, .55).rotation.z = Math.PI / 2;
          tube(group, brace, trackX + side * .28, .35, wheelZ, .22, .058, .22).rotation.z = Math.PI / 2;
        }
        for (let j = 0; j < 7; j++) box(group, joint, trackX, .72, j * .16 - .48, .49, .074, .08);
      } else {
        bevel(hip, trousers, 0, -.20, 0, .294, .55, .35);
        bevel(knee, guard ? steel : trousers, side * .009, -.17, -.016, .272, .46, .32);
        bevel(knee, guard ? black : leather, side * .014, -.379, .091, .30, .24, .60);
        box(knee, joint, side * .014, -.455, .11, .306, .052, .553);
      }
      if (guard && !shield) {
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
        box(shoulder, band, side * .025, .033, .196, .195, .045, .023);
        bevel(elbow, black, side * .038, -.09, .177, .238, .285, .30);
        box(elbow, chargingCore, side * .038, -.059, .335, .121, .040, .026);
        if (shield) {
          bevel(shoulder, brace, side * .18, -.078, .03, .35, .32, .43);
          bevel(elbow, paint, side * .14, -.095, .24, .295, .33, .38);
          tube(elbow, steel, side * .18, -.18, .46, .21, .17, .21).rotation.x = Math.PI / 2;
        } else if (sentry && side === 1) {
          bevel(elbow, black, .11, -.031, .233, .21, .23, .61);
          tube(elbow, chargingCore, .11, -.031, .56, .11, .045, .11).rotation.x = Math.PI / 2;
        }
      } else {
        box(torso, m(0xf7dd70, 'fabric'), side * .197, 1.45, .245, .075, .45, .031).rotation.z = side * .15;
        bevel(torso, leather, side * .277, 1.04, .17, .147, .166, .147);
      }
      limbs.push({ side, hip, knee, shoulder, elbow });
    }
    bevel(torso, guard ? joint : leather, 0, .975, 0, .73, .22, .42);
    bevel(torso, guard ? steel : vest, 0, 1.334, .003, .79, .64, .49);
    if (shield) {
      bevel(torso, paint, 0, 1.185, .105, 1.37, .91, .71);
      bevel(torso, brace, 0, .88, .50, 1.01, .182, .20);
      for (const side of [-1, 1]) {
        const gutter = bevel(torso, steel, side * .44, 1.42, .49, .21, .37, .16);
        gutter.rotation.z = side * .32;
        box(torso, gold, side * .49, 1.17, .475, .09, .067, .032);
      }
      bevel(head, paint, 0, 1.93, .04, 1.12, .76, .76);
      const ring = primitive(torus, head, brace, 0, 1.927, .426, .82, .82, .74);
      ring.rotation.z = Math.PI / 4;
      tube(head, black, 0, 1.93, .433, .72, .20, .72).rotation.x = Math.PI / 2;
      round(head, gold, 0, 1.93, .545, .53, .52, .29);
      const shutter = bevel(head, steel, 0, 1.927, .652, .53, .50, .105);
      shutter.userData.closedOnly = true;
      box(head, litCore, 0, 2.27, .315, .42, .061, .08);
    } else if (guard) {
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
      if (sentry) {
        tube(head, brace, .22, 2.32, .092, .058, .31, .058);
        round(head, chargingCore, .22, 2.482, .092, .115, .12, .115);
      }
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
      headCenter: shield ? new Vector3(0, 1.93, .59) : new Vector3(0, 2.015, .42),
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
    const shape = target.archetype;
    group.scale.set(pose.scale * (shape === 'shield' ? 1.12 : shape === 'runner' ? .85 : .87),
      pose.scale * (shape === 'sentry' ? 1.18 : shape === 'runner' ? .84 : 1), pose.scale);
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
    const flashParts = new Map();
    const flashMaterial = new MeshBasicMaterial({
      color: 0xfff4db, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    for (const model of models) {
      model.group.traverse((part) => {
        if (!part.isMesh) return;
        const key = part.geometry.id + ':' + part.material.id;
        if (!batches.has(key)) batches.set(key, []);
        batches.get(key).push({ part, model });
        if (!part.material.transparent) {
          if (!flashParts.has(part.geometry)) flashParts.set(part.geometry, []);
          flashParts.get(part.geometry).push({ part, model });
        }
      });
    }
    function batch(parts, material) {
      const { part } = parts[0];
      const instances = new InstancedMesh(part.geometry, material, parts.length);
      instances.count = 0;
      instances.instanceMatrix.setUsage(DynamicDrawUsage);
      instances.frustumCulled = false;
      instances.castShadow = Boolean(material.isMeshStandardMaterial && !material.transparent);
      parent.add(instances);
      return { instances, parts };
    }
    const meshes = [...batches.values()].map((parts) => batch(parts, parts[0].part.material));
    const flashes = [...flashParts.values()].map((parts) => batch(parts, flashMaterial));
    return {
      frame(elapsed) {
        for (const { instances, parts } of meshes) {
          let count = 0;
          for (const { model, part } of parts) {
            if (!model.group.visible) continue;
            if (part.userData.closedOnly && model.target.open !== false) continue;
            if (model.target.downAt !== null && part.material.isMeshBasicMaterial && model.group.scale.x < .92) continue;
            instances.setMatrixAt(count++, part.matrixWorld);
          }
          instances.count = count;
          instances.instanceMatrix.needsUpdate = true;
        }
        for (const { instances, parts } of flashes) {
          let count = 0;
          for (const { part, model } of parts) {
            const { target } = model;
            if (!model.group.visible || !target.lastWeak || target.freezeUntil - elapsed < .027) continue;
            if (part.userData.closedOnly && target.open !== false) continue;
            instances.setMatrixAt(count++, part.matrixWorld);
          }
          instances.count = count;
          if (count) instances.instanceMatrix.needsUpdate = true;
        }
      },
      dispose() {
        for (const { instances } of [...meshes, ...flashes]) {
          instances.removeFromParent();
          instances.dispose();
        }
        flashMaterial.dispose();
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

  function coreState(model, target, time, frozen) {
    const charge = target.victim !== null;
    model.gem.material = frozen ? hotCore : target.hp ? charge ? chargingCore : litCore : dimCore;
    if (!frozen) {
      model.gem.scale.setScalar(target.hp ? .42 + Math.sin(time * (charge ? 17 : 5)) * .037 : .34);
      model.cage.rotation.z = time * (charge ? 2.7 : .94);
    }
  }

  function practice(parent, target) {
    const mount = new Group();
    mount.position.set(target.x, 0, target.z - .32);
    parent.add(mount);
    bevel(mount, black, 0, .12, 0, 1.42, .24, .86).castShadow = true;
    bevel(mount, steel, 0, .82, -.12, .20, 1.40, .23).castShadow = true;
    const panel = bevel(mount, black, 0, target.y, 0, 1.68, 1.42, .22);
    panel.rotation.z = .105;
    for (const side of [-1, 1]) {
      box(mount, litCore, side * .66, target.y + side * .061, .13, .08, .50, .05);
      bevel(mount, steel, side * .34, .32, -.11, .75, .12, .21).rotation.z = side * .43;
    }
    const model = core(mount);
    model.group.position.set(0, target.y, .16);
    model.group.scale.setScalar(1.24);
    return model;
  }

  return { person, posed, pool, drone, core, coreState, practice };
}
