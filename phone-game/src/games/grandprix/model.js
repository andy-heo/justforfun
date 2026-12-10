import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NoColorSpace,
  MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, Sprite, SpriteMaterial,
  SRGBColorSpace, TubeGeometry, Vector2, Vector3
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from './materials.js';

// 차체의 폭, 밑면, 윗면을 단면마다 바꿔 코와 옆면을 다듬어요.
function shell(sections, offset = 0) {
  const positions = [];
  const uv = [];
  const indices = [];
  const profile = [[-.73, 0], [-.94, .10], [-1, .34], [-.94, .64], [-.70, .89], [-.34, .985],
    [.34, .985], [.70, .89], [.94, .64], [1, .34], [.94, .10], [.73, 0]];
  const curve = new CatmullRomCurve3(sections.map(([z, w, , high]) => new Vector3(z, w, high)), false, 'catmullrom', .37);
  const resolution = (sections.length - 1) * 3;
  for (let section = 0; section <= resolution; section++) {
    const { x: z, y: w, z: high } = curve.getPoint(section / resolution);
    const a = Math.floor(section / 3);
    const low = sections[a][2] + (sections[Math.min(a + 1, sections.length - 1)][2] - sections[a][2]) * (section % 3 / 3);
    for (let i = 0; i < profile.length; i++) {
      const [width, height] = profile[i];
      positions.push(offset + w * width, low + (high - low) * height, z);
      uv.push(i / (profile.length - 1), (z + 2.6) / 5.2);
    }
  }
  const row = profile.length;
  const last = resolution * row;
  for (let start = 0; start < last; start += row) {
    for (let i = 0; i < row; i++) {
      const a = start + i;
      const b = start + (i + 1) % row;
      indices.push(a, a + row, b, b, a + row, b + row);
    }
  }
  for (let i = 1; i < row - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const block = (w, h, d, x, y, z, tilt = 0) =>
  new BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
const ellipsoid = (x, y, z, w, h, d) => new SphereGeometry(1, 14, 9).scale(w, h, d).translate(x, y, z);
const tube = (points, radius) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 14, radius, 7, false);

function wing(span, chord, thick, y, z, sweep) {
  const profile = [[.50,0],[.39,.65],[.16,1],[-.18,.78],[-.50,.19],[-.49,0],[-.18,-.41],[.16,-.49],[.39,-.33]];
  const ribs = [-.5,-.39,0,.39,.5];
  const points = [], uv = [], triangles = [];
  for (const rib of ribs) for (const [depth, height] of profile) {
    points.push(rib * span, y + height * thick + rib ** 2 * sweep * .44,
      z + depth * chord + Math.abs(rib) * sweep);
    uv.push(rib + .5, depth + .5);
  }
  const row = profile.length;
  for (let i = 0; i < ribs.length - 1; i++) {
    for (let j = 0; j < row; j++) {
      const a = i * row + j;
      const b = i * row + (j + 1) % row;
      triangles.push(a, a + row, b, b, a + row, b + row);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

function batch(parts) {
  const merged = mergeGeometries(parts);
  parts.forEach((geometry) => geometry.dispose());
  return merged;
}

function texture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size[0];
  canvas.height = size[1];
  draw(canvas.getContext('2d'));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function createCarMaterials() {
  const carbonMap = texture([64, 64], (brush) => {
    brush.fillStyle = '#9da5b2';
    brush.fillRect(0, 0, 64, 64);
    for (let x = 0; x < 64; x += 4) {
      for (let y = 0; y < 64; y += 4) {
        brush.fillStyle = (x + y) % 16 < 8 ? '#9099ac' : '#788296';
        brush.fillRect(x, y, 3, 3);
      }
    }
  });
  carbonMap.wrapS = carbonMap.wrapT = RepeatWrapping;
  const rubberMap = texture([128, 128], (brush) => {
    brush.fillStyle = '#b7b9bb';
    brush.fillRect(0, 0, 128, 128);
    const next = seededRandom(40);
    for (let i = 0; i < 1800; i++) {
      brush.fillStyle = next() > .5 ? '#929596' : '#d1d2d2';
      brush.fillRect(next() * 128, next() * 128, 1, .9);
    }
  });
  const sidewall = texture([128, 128], (brush) => {
    brush.fillStyle = '#23262c';
    brush.fillRect(0, 0, 128, 128);
    brush.textAlign = 'center';
    brush.font = 'bold 11px sans-serif';
    brush.fillStyle = '#d8dfeb';
    brush.fillText('VELOFORGE', 64, 19);
    brush.fillStyle = '#8bb8ef';
    brush.fillText('SLICK R3', 64, 116);
    brush.strokeStyle = '#4e555f';
    for (const radius of [45, 61]) {
      brush.beginPath();
      brush.arc(64, 64, radius, 0, Math.PI * 2);
      brush.stroke();
    }
  });
  const shadow = texture([96, 128], (brush) => {
    brush.scale(48, 64);
    const shade = brush.createRadialGradient(1, 1, .15, 1, 1, 1);
    shade.addColorStop(0, 'rgba(12,15,20,.81)');
    shade.addColorStop(.64, 'rgba(12,15,20,.52)');
    shade.addColorStop(1, 'rgba(12,15,20,0)');
    brush.fillStyle = shade;
    brush.fillRect(0, 0, 2, 2);
  });
  const paintRoughness = texture([64, 128], (brush) => {
    const random = seededRandom(37);
    brush.fillStyle = '#e0e0e0';
    brush.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 700; i++) {
      brush.fillStyle = i % 3 ? '#d0d0d0' : '#f1f1f1';
      brush.fillRect(random() * 64, random() * 128, .85, 1);
    }
  });
  const tailGlow = texture([32,32], (brush) => {
    const fade = brush.createRadialGradient(16,16,0,16,16,16);
    fade.addColorStop(0,'#ffdfd9ed');
    fade.addColorStop(.24,'#ff56719e');
    fade.addColorStop(1,'#ff193e00');
    brush.fillStyle = fade;
    brush.fillRect(0,0,32,32);
  });
  paintRoughness.colorSpace = NoColorSpace;
  return {
    paintRoughness,
    tailGlow: new SpriteMaterial({ map:tailGlow, blending:AdditiveBlending, depthWrite:false, opacity:.85 }),
    carbon: new MeshStandardMaterial({ color: '#353a43', map: carbonMap, roughness: .45, metalness: .28 }),
    rubber: new MeshStandardMaterial({ color: '#24272c', map: rubberMap, roughness: .72 }),
    sidewall: new MeshStandardMaterial({ map: sidewall, roughness: .67 }),
    metal: new MeshStandardMaterial({ color: '#8293a4', roughness: .33, metalness: .75 }),
    shadow: new MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })
  };
}

function liveryPlate(team, number) {
  const map = texture([256, 48], (brush) => {
  brush.fillStyle = team.color;
  brush.fillRect(0, 0, 256, 48);
  brush.fillStyle = team.accent;
  brush.fillRect(0, 0, 64, 48);
  brush.fillStyle = team.color;
  brush.font = 'bold 31px sans-serif';
  brush.textAlign = 'center';
  brush.fillText(String(number).padStart(2, '0'), 31, 35);
  brush.fillStyle = team.accent;
    brush.font = '900 21px sans-serif';
    brush.fillText(team.name, 159, 22, 175);
    brush.font = '600 11px monospace';
    brush.fillText('KITEWAVE ENGINEERING', 159, 38, 174);
  });
  const badge = new Mesh(new PlaneGeometry(2.21, .37), new MeshStandardMaterial({ map, roughness: .31, metalness: .12 }));
  badge.rotation.y = Math.PI;
  badge.position.set(0, 1.16, -2.606);
  return badge;
}

export function createCarModel(team, number, finish, slotColor = team.accent, machine = 'wing') {
  const model = new Group();
  const near = new Group();
  const far = new Group();
  const body = new Group();
  const paint = new MeshPhysicalMaterial({ color: team.color, roughness: .29, roughnessMap: finish.paintRoughness,
    metalness: .37, clearcoat: .86, clearcoatRoughness: .19 });
  const accent = new MeshStandardMaterial({ color: team.accent, roughness: .33, metalness: .27 });
  const identity = new MeshStandardMaterial({ color: slotColor, roughness: .29, metalness: .17 });
  const { carbon, rubber, metal, sidewall } = finish;
  const painted = [shell([
    [-2.17, .34, .25, .58], [-1.66, .41, .26, .82], [-1.04, .6, .23, 1.24], [-.68, .58, .23, 1.12],
    [-.23, .49, .23, .79], [.45, .49, .23, .73], [.93, .36, .25, .64], [1.7, .19, .27, .49], [2.42, .12, .2, .32]
  ])];
  const trim = [
    shell([[.52, .13, .73, .74], [1, .12, .645, .655], [1.67, .092, .49, .50], [2.39, .08, .33, .34]]),
    wing(2.56, .27, .033, .245, 2.30, -.16), wing(2.27, .36, .058, 1.34, -2.27, -.075),
    tube([[-.42,.72,-.71],[-.44,.96,-.33],[-.35,1.02,.12],[0,1.03,.43],[.35,1.02,.12],[.44,.96,-.33],[.42,.72,-.71]], .055),
    tube([[0,1.033,.43],[0,.79,.57],[0,.72,.63]], .048)
  ];
  const dark = [
    wing(2.65,.46,.058,.165,2.31,-.12), wing(2.26,.55,.063,1.03,-2.3,.07),
    shell([[-2.48,.73,.13,.32],[-1.34,.97,.14,.29],[.61,.99,.14,.23],[1.04,.66,.16,.21]]),
    ellipsoid(0,.785,-.21,.35,.085,.54), ellipsoid(0,1.02,-.42,.133,.106,.128),
    ellipsoid(0,1.174,-.91,.19,.10,.10),
    block(.18,.66,.19,0,.78,-2.23),
    block(2.55,.042,.33,0,.105,2.17,-.22),
    block(2.23,.060,.29,0,1.18,-2.38,-.12),
    block(1.46,.055,.71,0,.17,-2.08,-.25),
    tube([[.12,.71,.72],[.12,.81,.73],[.12,.92,.73]], .012),
    tube([[-.14,.66,.91],[-.14,.75,.92],[-.14,.86,.92]], .010)
  ];
  for (const x of [-.62,-.38,-.16,.16,.38,.62]) dark.push(block(.032,.24,.66,x,.25,-2.17,-.19));
  const tags = [ellipsoid(0,.963,-.54,.177,.178,.171)];
  for (const side of [-1, 1]) {
    tags.push(block(.082,.26,.57,side * 1.32,.245,2.32,-.10),
      block(.083,.43,.28,side * 1.147,1.17,-2.56,-.12));
    painted.push(shell([[-1.66,.12,.24,.38],[-1.2,.33,.22,.55],[-.38,.39,.23,.69],[.19,.32,.23,.70],[.46,.16,.28,.51]], side * .61));
    trim.push(block(.07,.26,.61,side*1.31,.245,2.32,-.10),
      block(.07,.52,.73,side*1.13,1.16,-2.27,-.16),
      block(.6,.055,.11,side*.66,.649,.115,.06),
      ellipsoid(side*.65,.85,.23,.131,.055,.083));
    dark.push(block(.48,.16,.095,side*.655,.52,.36), block(.15,.085,.22,side*.56,.75,.36));
    dark.push(tube([[side*.34,.64,.30],[side*.48,.73,.28],[side*.65,.83,.23]], .024),
      block(.048,.29,.56,side*.89,.35,.68,-.18), block(.053,.23,.49,side*.99,.32,.41,-.14),
      block(.083,.18,.46,side*.8,.37,-1.37,-.10),
      block(.79,.032,.20,side*.81,.23,2.06,-.24));
    for (const z of [-1.58, 1.56]) {
      dark.push(tube([[side*.28,.35,z-.26],[side*.76,.36,z],[side*1.16,.36,z]], .032),
        tube([[side*.28,.49,z+.29],[side*.76,.48,z+.13],[side*1.16,.42,z]], .029));
    }
  }
  const aeroSet = new Mesh(wing(2.18, .21, .037, 1.48, -2.16, -.123), accent);
  body.add(aeroSet);
  for (const [parts, material] of [[painted, paint], [trim, accent], [dark, carbon], [tags, identity]]) {
    const piece = new Mesh(batch(parts), material);
    piece.castShadow = true;
    body.add(piece);
  }
  const rearMark = liveryPlate(team, number);
  body.add(rearMark);
  const sidePlate = new PlaneGeometry(.84, .14);
  for (const side of [-1, 1]) {
    const sideMark = new Mesh(sidePlate, rearMark.material);
    sideMark.rotation.set(-.28, side * Math.PI / 2, 0, 'YXZ');
    sideMark.position.set(side * .958, .515, -.43);
    body.add(sideMark);
  }
  const visor = new Mesh(ellipsoid(0,.982,-.431,.157,.052,.060),
    new MeshStandardMaterial({ color: '#263648', metalness: .65, roughness: .16 }));
  body.add(visor);
  const noseNumber = texture([128, 128], (brush) => {
    brush.fillStyle = team.accent;
    brush.fillRect(0, 0, 128, 128);
    brush.fillStyle = team.color;
    brush.font = '900 73px monospace';
    brush.textAlign = 'center';
    brush.fillText(String(number).padStart(2, '0'), 64, 91);
  });
  const noseBadge = new Mesh(new PlaneGeometry(.17,.23), new MeshStandardMaterial({ map: noseNumber, roughness: .33, metalness: .2 }));
  noseBadge.rotation.x = -Math.PI / 2 - .12;
  noseBadge.position.set(0,.535,1.51);
  body.add(noseBadge);
  const brakeLamp = new Mesh(new BoxGeometry(.22,.12,.045), new MeshBasicMaterial({ color: '#671a32' }));
  brakeLamp.position.set(0,.38,-2.51);
  const glow = new Sprite(finish.tailGlow);
  glow.position.set(0,.38,-2.56);
  glow.scale.set(.85,.58,1);
  glow.visible = false;
  body.add(brakeLamp, glow);

  const wheels = [];
  const steering = [];
  for (const side of [-1, 1]) {
    for (const front of [false, true]) {
      const radius = front ? .367 : .413;
      const width = front ? .335 : .445;
      const pivot = new Group();
      pivot.position.set(side * (front ? 1.14 : 1.19), radius, front ? 1.57 : -1.6);
      const wheel = new Group();
      const tyreGeometry = new LatheGeometry([
        [.21,-.5],[radius-.082,-.52],[radius-.033,-.48],[radius-.009,-.39],
        [radius,-.26],[radius,.26],[radius-.009,.39],[radius-.033,.48],[radius-.082,.52],[.21,.5]
      ].map(([r,y])=>new Vector2(r,y*width)), 24).rotateZ(Math.PI / 2);
      const hub = new CylinderGeometry(.21, .21, .019, 14).rotateZ(Math.PI / 2).translate(side * (width / 2 + .007),0,0);
      const hubParts = [new CylinderGeometry(.083, .083, .026, 10).rotateZ(Math.PI / 2).translate(side * (width / 2 + .022),0,0)];
      hubParts.push(new LatheGeometry([[.199,0],[.211,0],[.211,.014],[.199,.014],[.199,0]].map(([r,y])=>new Vector2(r,y)),
        24).rotateZ(-side * Math.PI/2).translate(side * (width/2+.023),0,0));
      for (let i = 0; i < 6; i++) {
        hubParts.push(block(.028,.155,.026,0,.12,0).rotateX(i * Math.PI / 3).translate(side * (width / 2 + .019),0,0));
      }
      const tyre = new Mesh(tyreGeometry, rubber);
      tyre.castShadow = true;
      const lettering = new Mesh(new CircleGeometry(radius - .033, 24), sidewall);
      lettering.rotation.y = side * Math.PI / 2;
      lettering.position.x = side * (width * .521);
      wheel.add(tyre, lettering, new Mesh(hub.translate(side * .027,0,0), carbon), new Mesh(batch(hubParts).translate(side*.025,0,0), metal));
      pivot.add(wheel);
      near.add(pivot);
      wheels.push({ wheel, radius });
      if (front) steering.push(pivot);
    }
  }
  const shadow = new Mesh(new PlaneGeometry(4.1,6.6).rotateX(-Math.PI / 2), finish.shadow);
  shadow.position.y = .069;
  const distantBody = shell([[-2.23,.45,.24,.56],[-1.03,.62,.24,1.17],[.18,.73,.23,.68],[.94,.34,.22,.62],[2.44,.14,.19,.31]]);
  far.add(new Mesh(batch([distantBody, block(1.92,.18,1.97,0,.41,-.44)]), paint));
  far.add(new Mesh(batch([
    block(2.5,.11,.44,0,.21,2.24), block(2.17,.19,.45,0,1.19,-2.25),
    tube([[-.40,.71,-.68],[0,1.03,.39],[.40,.71,-.68]], .04)
  ]), accent));
  const distantWheels = [];
  for (const x of [-1.16, 1.16]) for (const z of [-1.6, 1.56]) {
    distantWheels.push(new CylinderGeometry(.38,.38,.38,12).rotateZ(Math.PI / 2).translate(x,.38,z));
  }
  far.add(new Mesh(batch(distantWheels), rubber));
  far.visible = false;
  near.add(body);
  model.add(near, far, shadow);
  function setMachine(id) {
    aeroSet.position.y = id === 'spark' ? -.14 : 0;
    aeroSet.visible = id !== 'arrow';
  }
  setMachine(machine);
  return { model, body, wheels, steering, brakeLamp, glow, near, far, paint, setMachine };
}
