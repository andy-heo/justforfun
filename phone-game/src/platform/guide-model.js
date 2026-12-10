import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, SphereGeometry, Vector3
} from 'three';
import { rigHand } from './guide-hands.js';
import { thumbFrame } from './guide-thumb.js';

const finish = (color, roughness = .45, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const glass = finish(0x141f35, .13, .35);
const glassGlint = new MeshStandardMaterial({ color: 0x7094c4, transparent: true, opacity: .15, depthWrite: false });
const dark = finish(0x111822, .32, .35);
const back = finish(0x283347, .32, .35);
const stainless = finish(0x434d5b, .25, .62);
const lens = finish(0x21395b, .15, .5);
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
  root.setTint = (value) => { edge.color.set(value); painted.color.set(value); };
  root.disposeMaterial = () => { edge.dispose(); painted.dispose(); };
  return root;
}

const fingerNames = ['index', 'middle', 'ring', 'pinky'];
// 중심과 방향은 폰 좌표계에서 맞춰요. 손가락 각도는 도 단위예요.
const gripPoses = {
  wheelLeft: {
    side: 'left', center: [-.021, .87, -.345], forward: [.4619, -.8065, -.3691], normal: [-.2361, -.1189, .9644],
    flex: [23.79, 36.35, 4], thumb: [-45.05, 11.02, 0, 0], thumbContact: [.184, .649]
  },
  wheelRight: {
    side: 'right', center: [-.089, -.896, -.345], forward: [.4292, .6609, -.6157], normal: [-.1432, .0804, .9864],
    flex: [18.86, 72, 46.68], thumb: [43.98, 20.04, 0, 0], thumbContact: [.227, -.608]
  },
  upright: {
    side: 'right', center: [.332, -.763, -.256], forward: [.0433, .9114, -.4093], normal: [-.3842, -.0163, .9231],
    flex: [24.8, 12.78, 50.02], thumb: [53.64, 4.725, 0, 0], thumbContact: [.287, -.469]
  },
  gun: {
    side: 'right', center: [.324, -.742, -.278], forward: [.0632, .8792, -.4723], normal: [-.3624, -.0105, .932],
    flex: [22.97, 29.08, 56.24], thumb: [72.24, 11.32, 0, 3.28], thumbContact: [.1105, -.498]
  },
  flat: {
    side: 'right', center: [-.18, -.197, -.34], forward: [-.8658, .4999, -.022], normal: [.229, .3919, .8911],
    flex: [5.84, 6.84, 4.08], thumb: [10.21, -.18, 11.72, 5.84]
  }
};
const glassHeight = .048;
const contactGeometry = new PlaneGeometry(.19, .23);
const contactShade = new ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 p; void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p; void main(){float s=exp(-16.*dot(p,p))*(1.-smoothstep(.28,.5,length(p)));gl_FragColor=vec4(.025,.015,.012,.43*s);}'
});

function attachContactShadow(target, x, y) {
  const shadow = new Mesh(contactGeometry, contactShade);
  shadow.position.set(x, y, glassHeight + .002);
  target.add(shadow);
  return shadow;
}

function addGrip(target, models, { side, center, forward, normal, flex, thumb, thumbContact }) {
  const hand = rigHand(models[side]);
  hand.orient(center, forward, normal);
  const [base, middle, end] = flex;
  fingerNames.forEach((name, i) => hand.curl(name, [base + 2 * i, middle + 2 * i, end + i]));
  hand.thumb(...thumb);
  target.add(hand.root);
  const shadow = thumbContact && attachContactShadow(target, ...thumbContact);
  return { hand, shadow };
}

function moveGripThumb({ hand, shadow }, pose, touch, frame) {
  const { angles, point } = thumbFrame(pose, touch);
  hand.thumb(...angles);
  const pad = touch.contact === 1 ? hand.contactPoint('thumb', frame) : null;
  if (pad) {
    // 보간 사이의 접촉 높이는 엄지 밑동에서 조금 보정해요.
    const correction = (glassHeight + .0011 - pad.z) / .012;
    angles[1] += Math.max(-.7, Math.min(.7, correction));
    hand.thumb(...angles);
  }
  shadow.position.set(pad?.x ?? point[0], pad?.y ?? point[1], glassHeight + .002);
  shadow.visible = touch.contact > .65;
  return shadow;
}

function addTouchHand(target, template) {
  const hand = rigHand(template);
  hand.orient([0, 0, 0], [.6359, .5924, -.4947], [-.0805, .0927, -.9924]);
  hand.curl('middle', [43, 73, 39]);
  hand.curl('ring', [50, 76, 42]);
  hand.curl('pinky', [56, 79, 46]);
  hand.thumb(-40, 19, 39.9, 38.1);
  const pointIndex = (contact) => hand.curl('index', [8.25, 2 + 6 * contact, 1 + contact]);
  pointIndex(0);
  const raised = hand.contactPoint();
  pointIndex(1);
  const pressed = hand.contactPoint();
  const pad = new Vector3();
  target.add(hand.root);

  const shadow = attachContactShadow(target, 0, 0);
  return (touch) => {
    const x = touch.dx * .005;
    const y = touch.dy * -.009 - .105;
    const lift = (1 - touch.contact) * .16;
    pointIndex(touch.contact);
    pad.lerpVectors(raised, pressed, touch.contact);
    hand.root.position.set(x - pad.x, y - pad.y, glassHeight + .001 + lift - pad.z);
    shadow.position.set(x, y, glassHeight + .002);
    shadow.scale.setScalar(1 + lift * 4);
    shadow.visible = lift < .08;
    return shadow;
  };
}

export function demonstration(color, pose, step, models) {
  const root = phone(color);
  const hands = new Group();
  root.add(hands);
  const gesture = step === 'tap' || step === 'swipe';
  if (pose === 'wheel') addGrip(hands, models, gripPoses.wheelLeft);
  const grip = addGrip(hands, models, gripPoses[pose === 'wheel' ? 'wheelRight' : pose]);
  const thumbGesture = pose === 'wheel' || pose === 'gun';
  const moveTouch = gesture && !thumbGesture ? addTouchHand(hands, models.left) : null;
  root.moveHands = (touch, mirrored) => {
    hands.rotation.z = mirrored ? Math.PI : 0;
    if (touch && thumbGesture) return moveGripThumb(grip, pose, touch, hands);
    if (touch) return moveTouch?.(touch);
  };
  root.dispose = root.disposeMaterial;
  return root;
}
