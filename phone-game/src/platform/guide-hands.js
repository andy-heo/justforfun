import {
  Color, Float32BufferAttribute, Group, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const fingers = ['index', 'middle', 'ring', 'pinky'];
const segments = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'];
const scale = 8.8;
const radians = Math.PI / 180;
const wristStart = -.094, wristEnd = -.054;
const skin = new MeshPhysicalMaterial({
  color: 0xffffff, vertexColors: true, roughness: .6, metalness: 0,
  sheen: .22, sheenColor: 0xb98175, sheenRoughness: .8
});
const wristSkin = skin.clone();
wristSkin.transparent = true;

function tintSkin(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
    #include <roughnessmap_fragment>
    roughnessFactor = mix(.72, .49, clamp((vColor.r - .21) * 7., 0., 1.));
  `);
}
skin.onBeforeCompile = tintSkin;
wristSkin.onBeforeCompile = (shader) => {
  tintSkin(shader);
  shader.vertexShader = `attribute float wristCoordinate;
    varying float handWrist;
    ${shader.vertexShader.replace('#include <begin_vertex>', 'handWrist = wristCoordinate;\n#include <begin_vertex>')}`;
  shader.fragmentShader = `varying float handWrist;
    ${shader.fragmentShader.replace('#include <alphatest_fragment>', `
      diffuseColor.a *= smoothstep(${wristStart}, ${wristEnd}, handWrist);
      if (diffuseColor.a <= 0.0) discard;
      #include <alphatest_fragment>
    `)}`;
};

let loaded;
export function loadHands() {
  if (!loaded) {
    const loader = new GLTFLoader();
    loaded = Promise.all([
      loader.loadAsync(new URL('./assets/hands/left.glb', import.meta.url).href),
      loader.loadAsync(new URL('./assets/hands/right.glb', import.meta.url).href)
    ])
      .then(([left, right]) => ({ left: prepareHand(left.scene, 'left'), right: prepareHand(right.scene, 'right') }))
      .catch((error) => { loaded = null; throw error; });
  }
  return loaded;
}

function basis(forward, normal) {
  const y = forward.clone().normalize();
  const x = y.clone().cross(normal).normalize();
  return new Matrix4().makeBasis(x, y, x.clone().cross(y));
}

export function prepareHand(scene, side) {
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true);
  mesh.skeleton.pose();
  scene.updateMatrixWorld(true);
  const bones = Object.fromEntries(mesh.skeleton.bones.map((bone) => [bone.name, bone]));
  const at = (name) => bones[name].getWorldPosition(new Vector3());
  const knuckles = fingers.map((finger) => at(finger + '-finger-phalanx-proximal'));
  const center = knuckles.reduce((sum, point) => sum.add(point), new Vector3()).multiplyScalar(.25);
  const forward = center.clone().sub(at('wrist')).normalize();
  const normal = knuckles[0].clone().sub(knuckles[3]).cross(forward).normalize()
    .multiplyScalar(side === 'right' ? 1 : -1);
  const toPalm = new Quaternion().setFromRotationMatrix(basis(forward, normal)).invert();
  const axes = {};

  // GLB의 평평한 뼈 목록을 손목과 손가락 관절 계층으로 연결해요.
  const chain = (names) => {
    let parent = bones.wrist;
    for (const [i, name] of names.entries()) {
      const bone = bones[name];
      const next = names[i + 1];
      if (next) {
        const inverse = bone.getWorldQuaternion(new Quaternion()).invert();
        const hinge = at(next).sub(at(name)).normalize().cross(normal).normalize();
        axes[name] = {
          flex: hinge.applyQuaternion(inverse),
          spread: normal.clone().applyQuaternion(inverse)
        };
      }
      parent.attach(bone);
      parent = bone;
    }
  };
  for (const finger of fingers) {
    chain(['metacarpal', ...segments, 'tip'].map((part) => `${finger}-finger-${part}`));
  }
  chain(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']);

  const vertices = mesh.geometry.attributes.position;
  const joints = mesh.geometry.attributes.skinIndex;
  const weights = mesh.geometry.attributes.skinWeight;
  const pads = { index: [], thumb: [] };
  const padJoint = mesh.skeleton.bones.map(({ name }) => {
    if (name.endsWith('-tip') || name.endsWith('-distal')) return name.split('-')[0];
    return '';
  });
  const values = [];
  const wristCoordinates = [];
  const point = new Vector3();
  const base = new Color(0x947267), blush = new Color(0xb98379), warm = new Color(0xae8f83);
  const color = new Color();
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i).sub(center).applyQuaternion(toPalm);
    wristCoordinates.push(point.y);
    const blend = Math.max(0, Math.min(1, (point.y + .055) * 7.5));
    const undertone = Math.max(0, Math.min(.27, (point.z + .005) * 6));
    color.copy(base).lerp(blush, blend * .6).lerp(warm, undertone);
    color.multiplyScalar(.965 + .055 * Math.cos(point.x * 130 + point.y * 95));
    values.push(color.r, color.g, color.b);
    let indexWeight = 0, thumbWeight = 0;
    for (let k = 0; k < 4; k++) {
      const digit = padJoint[joints.getComponent(i, k)];
      if (digit === 'index') indexWeight += weights.getComponent(i, k);
      if (digit === 'thumb') thumbWeight += weights.getComponent(i, k);
    }
    if (indexWeight > .73) pads.index.push(i);
    if (thumbWeight > .62) pads.thumb.push(i);
  }
  mesh.geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
  mesh.geometry.setAttribute('wristCoordinate', new Float32BufferAttribute(wristCoordinates, 1));
  // 손 전체를 투명하게 그리지 않고 흐려지는 손목 삼각형만 나눠요.
  const opaque = [], fading = [];
  const triangles = mesh.geometry.index.array;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
    const group = Math.min(wristCoordinates[a], wristCoordinates[b], wristCoordinates[c]) < wristEnd ? fading : opaque;
    group.push(a, b, c);
  }
  mesh.geometry.setIndex(opaque.concat(fading));
  mesh.geometry.clearGroups();
  mesh.geometry.addGroup(0, opaque.length, 0);
  mesh.geometry.addGroup(opaque.length, fading.length, 1);
  mesh.material = [skin, wristSkin];
  mesh.frustumCulled = false;
  return { scene, center, toPalm, axes, pads };
}

export function rigHand(template) {
  const model = clone(template.scene);
  const mesh = model.getObjectByProperty('isSkinnedMesh', true);
  const root = new Group();
  root.add(model);
  model.scale.setScalar(scale);
  model.quaternion.copy(template.toPalm);
  model.position.copy(template.center).applyQuaternion(model.quaternion).multiplyScalar(-scale);
  const bones = Object.fromEntries(mesh.skeleton.bones.map((bone) => [bone.name, bone]));
  const rest = Object.fromEntries(mesh.skeleton.bones.map((bone) => [bone.name, bone.quaternion.clone()]));
  const rotation = new Quaternion();

  function joint(name, flex, spread = 0) {
    const axes = template.axes[name];
    bones[name].quaternion.copy(rest[name])
      .multiply(rotation.setFromAxisAngle(axes.spread, spread * radians))
      .multiply(rotation.setFromAxisAngle(axes.flex, flex * radians));
  }

  function curl(finger, angles, spread = 0) {
    segments.forEach((part, i) => joint(`${finger}-finger-${part}`, angles[i], i ? 0 : spread));
  }

  function thumb(spread, opposition, knuckle, tip) {
    joint('thumb-metacarpal', opposition, spread);
    joint('thumb-phalanx-proximal', knuckle);
    joint('thumb-phalanx-distal', tip);
  }

  function orient(position, forward, normal) {
    root.position.fromArray(position);
    root.quaternion.setFromRotationMatrix(basis(new Vector3(...forward), new Vector3(...normal)));
  }

  const tipVertex = new Vector3();
  const toPhone = new Matrix4();
  function contactPoint(digit = 'index', frame) {
    frame?.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    if (frame) toPhone.copy(frame.matrixWorld).invert().multiply(mesh.matrixWorld);
    else toPhone.copy(mesh.matrixWorld);
    let closest = null;
    for (const i of template.pads[digit]) {
      mesh.getVertexPosition(i, tipVertex).applyMatrix4(toPhone);
      if (frame && (Math.abs(tipVertex.x) > .34 || Math.abs(tipVertex.y) > .73)) continue;
      if (!closest || tipVertex.z < closest.z) closest = tipVertex.clone();
    }
    return closest;
  }

  return { root, curl, thumb, orient, contactPoint };
}
