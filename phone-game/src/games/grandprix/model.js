import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
  SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 차체의 폭, 밑면, 윗면을 단면마다 바꿔 코와 옆면을 다듬어요.
function shell(sections, offset = 0) {
  const positions = [];
  const indices = [];
  for (const [z, w, low, high] of sections) {
    positions.push(offset - w, low, z, offset - w, (low + high) / 2, z,
      offset - w * .69, high, z, offset + w * .69, high, z,
      offset + w, (low + high) / 2, z, offset + w, low, z);
  }
  const last = (sections.length - 1) * 6;
  for (let start = 0; start < last; start += 6) {
    for (let i = 0; i < 6; i++) {
      const a = start + i;
      const b = start + (i + 1) % 6;
      indices.push(a, a + 6, b, b, a + 6, b + 6);
    }
  }
  for (let i = 1; i < 5; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const block = (w, h, d, x, y, z, tilt = 0) =>
  new BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
const ellipsoid = (x, y, z, w, h, d) => new SphereGeometry(1, 14, 9).scale(w, h, d).translate(x, y, z);
const tube = (points, radius) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 14, radius, 7, false);

function batch(parts) {
  parts.forEach((geometry) => geometry.deleteAttribute('uv'));
  const merged = mergeGeometries(parts);
  parts.forEach((geometry) => geometry.dispose());
  return merged;
}

function liveryPlate(team, number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const brush = canvas.getContext('2d');
  brush.fillStyle = team.color;
  brush.fillRect(0, 0, 256, 48);
  brush.fillStyle = team.accent;
  brush.fillRect(0, 0, 64, 48);
  brush.fillStyle = team.color;
  brush.font = 'bold 31px sans-serif';
  brush.textAlign = 'center';
  brush.fillText(String(number).padStart(2, '0'), 31, 35);
  brush.fillStyle = team.accent;
  brush.font = 'bold 28px sans-serif';
  brush.fillText(team.name, 157, 34, 170);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const badge = new Mesh(new PlaneGeometry(2.21, .37), new MeshBasicMaterial({ map }));
  badge.rotation.y = Math.PI;
  badge.position.set(0, 1.16, -2.606);
  return badge;
}

export function createCarModel(team, number) {
  const model = new Group();
  const body = new Group();
  const paint = new MeshLambertMaterial({ color: team.color });
  const accent = new MeshLambertMaterial({ color: team.accent });
  const carbon = new MeshLambertMaterial({ color: '#252630' });
  const rubber = new MeshLambertMaterial({ color: '#15151b' });
  const metal = new MeshLambertMaterial({ color: '#a3afbb' });
  const painted = [shell([
    [-2.17, .34, .25, .58], [-1.66, .41, .26, .82], [-1.04, .6, .23, 1.24], [-.68, .58, .23, 1.12],
    [-.23, .49, .23, .79], [.45, .49, .23, .73], [.93, .36, .25, .64], [1.7, .19, .27, .49], [2.42, .12, .2, .32]
  ])];
  const trim = [
    shell([[.52, .13, .73, .74], [1, .12, .645, .655], [1.67, .092, .49, .50], [2.39, .08, .33, .34]]),
    block(2.56, .047, .24, 0, .24, 2.32, -.16), block(2.27, .061, .32, 0, 1.35, -2.27, -.10),
    tube([[-.42,.72,-.71],[-.44,.96,-.33],[-.35,1.02,.12],[0,1.03,.43],[.35,1.02,.12],[.44,.96,-.33],[.42,.72,-.71]], .055),
    tube([[0,1.033,.43],[0,.79,.57],[0,.72,.63]], .048)
  ];
  const dark = [
    block(2.65,.075,.46,0,.155,2.31,.09), block(2.26,.082,.55,0,1.03,-2.3,-.09),
    shell([[-2.48,.73,.13,.32],[-1.34,.97,.14,.29],[.61,.99,.14,.23],[1.04,.66,.16,.21]]),
    ellipsoid(0,.785,-.21,.35,.085,.54), ellipsoid(0,1.02,-.42,.133,.106,.128),
    ellipsoid(0,1.174,-.91,.19,.10,.10),
    block(.18,.66,.19,0,.78,-2.23)
  ];
  for (const side of [-1, 1]) {
    painted.push(shell([[-1.66,.12,.24,.38],[-1.2,.33,.22,.55],[-.38,.39,.23,.69],[.19,.32,.23,.70],[.46,.16,.28,.51]], side * .61));
    trim.push(block(.07,.26,.61,side*1.31,.245,2.32,-.10),
      block(.07,.52,.73,side*1.13,1.16,-2.27,-.16),
      block(.6,.055,.11,side*.66,.649,.115,.06));
    dark.push(block(.48,.16,.095,side*.655,.52,.36), block(.15,.085,.22,side*.56,.75,.36));
    for (const z of [-1.58, 1.56]) {
      dark.push(tube([[side*.28,.35,z-.26],[side*.76,.36,z],[side*1.16,.36,z]], .032),
        tube([[side*.28,.49,z+.29],[side*.76,.48,z+.13],[side*1.16,.42,z]], .029));
    }
  }
  for (const [parts, material] of [[painted, paint], [trim, accent], [dark, carbon]]) {
    body.add(new Mesh(batch(parts), material));
  }
  body.add(new Mesh(ellipsoid(0,.963,-.54,.165,.171,.165), accent), liveryPlate(team, number));
  const brakeLamp = new Mesh(new BoxGeometry(.22,.12,.045), new MeshBasicMaterial({ color: '#671a32' }));
  brakeLamp.position.set(0,.38,-2.51);
  body.add(brakeLamp);

  const wheels = [];
  const steering = [];
  for (const side of [-1, 1]) {
    for (const front of [false, true]) {
      const radius = front ? .367 : .413;
      const width = front ? .335 : .445;
      const pivot = new Group();
      pivot.position.set(side * (front ? 1.14 : 1.19), radius, front ? 1.57 : -1.6);
      const wheel = new Group();
      const tyreGeometry = batch([
        new CylinderGeometry(radius, radius, width - .08, 22).rotateZ(Math.PI / 2),
        new CylinderGeometry(radius - .033, radius, .047, 22).rotateZ(-side * Math.PI / 2).translate(side * (width / 2 - .02),0,0),
        new CylinderGeometry(radius, radius - .033, .047, 22).rotateZ(-side * Math.PI / 2).translate(-side * (width / 2 - .02),0,0)
      ]);
      const hub = new CylinderGeometry(.21, .21, .019, 14).rotateZ(Math.PI / 2).translate(side * (width / 2 + .007),0,0);
      const hubParts = [new CylinderGeometry(.083, .083, .026, 10).rotateZ(Math.PI / 2).translate(side * (width / 2 + .022),0,0)];
      for (let i = 0; i < 6; i++) {
        hubParts.push(block(.028,.155,.026,0,.12,0).rotateX(i * Math.PI / 3).translate(side * (width / 2 + .019),0,0));
      }
      wheel.add(new Mesh(tyreGeometry, rubber), new Mesh(hub, carbon), new Mesh(batch(hubParts), metal));
      pivot.add(wheel);
      model.add(pivot);
      wheels.push({ wheel, radius });
      if (front) steering.push(pivot);
    }
  }
  const shadow = new Mesh(new CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(1.68, 1, 2.75),
    new MeshBasicMaterial({ color: '#0d1016', transparent: true, opacity: .32, depthWrite: false }));
  shadow.position.y = .105;
  model.add(body, shadow);
  return { model, body, wheels, steering, brakeLamp };
}
