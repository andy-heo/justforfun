import {
  BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  Shape, ShapeGeometry, SphereGeometry, TubeGeometry, Vector3
} from 'three';

const finish = (color, roughness = .45, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const glass = finish(0x141f35, .13, .35);
const glassGlint = new MeshStandardMaterial({ color: 0x7094c4, transparent: true, opacity: .15, depthWrite: false });
const dark = finish(0x111822, .32, .35);
const back = finish(0x283347, .32, .35);
const stainless = finish(0x434d5b, .25, .62);
const lens = finish(0x21395b, .15, .5);
const skin = finish(0xa8664c, .66);
const accentSkin = finish(0xb47355, .7);
const nail = finish(0xd89f88, .42);
const flash = finish(0xf2dfb5);
const sphere = new SphereGeometry(1, 14, 10);
const box = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(1, 1, 1, 12);

function shape(w, h, r) {
  const s = new Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r)
    .lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y)
    .quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}
function slab(w, h, radius, thickness, bevel) {
  return new ExtrudeGeometry(shape(w - 2 * bevel, h - 2 * bevel, radius), {
    depth: thickness - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6
  }).translate(0, 0, bevel - thickness / 2);
}

const frameGeometry = slab(.74, 1.54, .069, .084, .012);
const panelGeometry = slab(.718, 1.518, .061, .015, .005);
const screenGeometry = new ShapeGeometry(shape(.68, 1.471, .052), 8);
const bumpGeometry = slab(.282, .292, .054, .032, .005);
const reflection = new ShapeGeometry(new Shape()
  .moveTo(-.32, .66).lineTo(-.28, .71).lineTo(.331, .71).lineTo(.331, .48)
  .lineTo(-.32, .04).closePath());

function place(parent, geometry, material, position, scale) {
  const part = new Mesh(geometry, material);
  part.position.fromArray(position);
  if (scale) part.scale.fromArray(scale);
  parent.add(part);
  return part;
}

export function phone(color) {
  const root = new Group();
  const edge = finish(color, .29, .52);
  const painted = finish(color, .44, .22);
  place(root, frameGeometry, edge, [0, 0, 0]);
  place(root, panelGeometry, painted, [0, 0, -.04]);
  place(root, panelGeometry, dark, [0, 0, .039]);
  place(root, screenGeometry, glass, [0, 0, .047]);
  place(root, reflection, glassGlint, [0, 0, .048]);
  place(root, box, stainless, [0, .705, .049], [.095, .008, .003]);
  place(root, sphere, lens, [.073, .705, .05], [.013, .013, .005]);
  place(root, box, stainless, [0, -.705, .049], [.162, .006, .002]);
  for (const [x, y, h] of [[-.372, .23, .109], [-.372, .41, .092], [.372, .287, .143]]) {
    place(root, box, edge, [x, y, .003], [.024, h, .045]);
  }
  place(root, box, dark, [0, -.77, -.006], [.087, .011, .031]);
  for (const x of [-.151, -.12, -.09, .09, .12, .151]) {
    place(root, sphere, dark, [x, -.771, -.005], [.007, .005, .007]);
  }
  place(root, bumpGeometry, back, [-.177, .575, -.055]);
  for (const [x, y] of [[-.232, .628], [-.122, .561], [-.232, .508]]) {
    const ring = place(root, cylinder, stainless, [x, y, -.076], [.052, .022, .052]);
    ring.rotation.x = Math.PI / 2;
    place(root, sphere, lens, [x, y, -.091], [.041, .041, .009]);
    place(root, sphere, glass, [x + .004, y, -.097], [.023, .023, .005]);
  }
  place(root, sphere, flash, [-.123, .654, -.074], [.022, .022, .008]);
  root.disposeMaterial = () => { edge.dispose(); painted.dispose(); };
  return root;
}

function digit(group, coordinates, radius) {
  const curve = new CatmullRomCurve3(coordinates.map((point) => new Vector3(...point)));
  const tube = new TubeGeometry(curve, 9, radius, 7, false);
  place(group, tube, skin, [0, 0, 0]);
  place(group, sphere, accentSkin, coordinates.at(-1), [radius, radius * .88, radius * .96]);
}

function grip(root, x, y, rotation, mirror, movableThumb) {
  const group = new Group();
  group.position.set(x, y, .005);
  group.rotation.z = rotation;
  group.scale.y = mirror ? -1 : 1;
  root.add(group);
  place(group, sphere, skin, [.128, -.035, -.096], [.149, .172, .068]).rotation.z = -.20;
  place(group, sphere, skin, [.251, -.17, -.101], [.141, .098, .066]).rotation.z = -.56;
  place(group, sphere, skin, [.364, -.233, -.118], [.155, .086, .061]).rotation.z = -.51;
  for (const [index, length] of [.14, .17, .149, .103].entries()) {
    const y = .117 - index * .062;
    digit(group, [[.131, y, -.102], [.033, y + .028, -.117], [-length, y + .012, -.103],
      [-length - .041, y - .008, -.061]], .029 - index * .002);
  }
  if (!movableThumb) {
    digit(group, [[.153, .048, -.07], [.091, .097, .027], [-.032, .121, .09], [-.134, .097, .077]], .039);
    place(group, sphere, nail, [-.117, .105, .109], [.033, .021, .004]).rotation.z = -.19;
  }
  return group;
}

const up = new Vector3(0, 1, 0);
function thumbRig(root) {
  const joints = Array.from({ length: 3 }, () => place(root, sphere, skin, [0, 0, 0], [.038, .038, .038]));
  const segments = Array.from({ length: 2 }, () => place(root, cylinder, skin, [0, 0, 0]));
  const tipNail = place(root, sphere, nail, [0, 0, 0], [.018, .027, .007]);
  const delta = new Vector3();
  return (base, bend, tip) => {
    [base, bend, tip].forEach((point, i) => joints[i].position.copy(point));
    for (const [i, [a, b]] of [[base, bend], [bend, tip]].entries()) {
      const segment = segments[i];
      const length = delta.subVectors(b, a).length();
      segment.position.addVectors(a, b).multiplyScalar(.5);
      segment.scale.set(.038 - i * .004, length, .035 - i * .004);
      segment.quaternion.setFromUnitVectors(up, delta.normalize());
    }
    tipNail.position.copy(tip);
    tipNail.position.z += .029;
    tipNail.rotation.z = Math.atan2(bend.y - tip.y, bend.x - tip.x) - Math.PI / 2;
  };
}

export function demonstration(color, pose, step) {
  const root = phone(color);
  const hands = new Group();
  root.add(hands);
  const gesture = step === 'tap' || step === 'swipe';
  let thumbBase = [.468, -.24, -.045];
  let touchHand;
  if (pose === 'upright') grip(hands, .365, -.38, 0, false, gesture);
  if (pose === 'wheel') {
    grip(hands, 0, .755, Math.PI / 2, true, gesture);
    grip(hands, 0, -.755, -Math.PI / 2, false, false);
    thumbBase = [-.16, .848, -.038];
  }
  if (pose === 'gun') {
    grip(hands, 0, -.738, -Math.PI / 2, false, gesture);
    thumbBase = [.14, -.784, -.04];
  }
  if (pose === 'flat' && gesture) touchHand = grip(hands, 0, 0, .58, false, true);
  const base = new Vector3(...thumbBase);
  const bend = new Vector3();
  const tip = new Vector3();
  const poseThumb = gesture ? thumbRig(hands) : null;
  root.moveHands = (touch, mirrored) => {
    hands.rotation.z = mirrored ? Math.PI : 0;
    if (!poseThumb || !touch) return;
    const dx = touch.dx * .006, dy = -touch.dy * .009;
    const x = pose === 'wheel' ? dy : dx;
    const y = pose === 'wheel' ? -dx + .23 : dy - .12;
    tip.set(x, y, .082 + (1 - touch.contact) * .15);
    if (touchHand) {
      touchHand.position.set(x + .17, y - .27, tip.z + .105);
      base.set(x + .295, y - .23, tip.z + .03);
    }
    bend.lerpVectors(base, tip, .5);
    bend.z += .064;
    poseThumb(base, bend, tip);
  };
  root.dispose = () => {
    root.disposeMaterial();
    root.traverse((part) => {
      if (part.geometry instanceof TubeGeometry) part.geometry.dispose();
    });
  };
  return root;
}
