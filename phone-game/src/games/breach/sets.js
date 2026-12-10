import {
  BackSide, Color, Group, Mesh, ShaderMaterial, SphereGeometry
} from 'three';
import { FLOORS } from './rules.js';
import { seededRandom } from './materials.js';

export const THEMES = [
  { fog: 0x304764, wall: 0x82736c, frame: 0x334861, accent: 0x70c6ff, practical: 0xffb462, sky: 0x849fd4, key: 0xffdbaf, exposure: 1.07 },
  { fog: 0x465168, wall: 0x97a2ae, frame: 0x424c65, accent: 0x8cbbf1, practical: 0xe0eaff, sky: 0xa0b9e3, key: 0xe0e7ff, exposure: 1.13 },
  { fog: 0x211c30, wall: 0x6c6475, frame: 0x333346, accent: 0x7ed1d7, practical: 0xff8771, sky: 0x7a80a7, key: 0xe2bdd9, exposure: 1.16 },
  { fog: 0x404761, wall: 0x647481, frame: 0x35455d, accent: 0xffc87c, practical: 0xffdfb0, sky: 0x91a5dc, key: 0xffc3a0, exposure: 1.18 }
];

function projectedFixtures(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 breachFloor;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbreachFloor = (modelMatrix * vec4(position,1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 breachFloor;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 opticalRay = normalize(breachFloor - cameraPosition);
      vec2 ceiling = breachFloor.xz + opticalRay.xz * 5.22 / max(.055, -opticalRay.y);
      float barX = abs(abs(ceiling.x) - 4.0);
      float barZ = abs(mod(ceiling.y + 2.5, 5.0) - 2.5);
      float bar = (1.0 - smoothstep(.31, .88, barX)) * (1.0 - smoothstep(1.04, 1.64, barZ));
      float horizon = 1.0 - smoothstep(17.0, 42.0, distance(cameraPosition, breachFloor));
      float fresnel = pow(1.0 - clamp(-opticalRay.y, 0.0, 1.0), 3.0);
      vec2 tile = abs(fract((breachFloor.xz + vec2(.09,.23)) / 1.45) - .5);
      float seam = smoothstep(.490,.498,max(tile.x,tile.y));
      vec2 index = floor((breachFloor.xz + vec2(.09,.23)) / 1.45);
      float panel = .92 + .10 * fract(sin(dot(index,vec2(12.29,47.11)))*203.37);
      float inlay = 1.0 - smoothstep(.026,.037,abs(abs(breachFloor.x)-5.96));
      outgoingLight *= mix(panel, .68, seam * .62);
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(.47,.53,.51), inlay);
      outgoingLight += vec3(1.0,.73,.41) * bar * horizon * (.035 + .32 * fresnel);
      #include <opaque_fragment>
    `);
  };
}

function label(kit, parent, x, y, z, title, number, tint, scale = 1) {
  const mat = kit.graphic(768, 176, (ctx) => {
    ctx.fillStyle = '#111c27';
    ctx.fillRect(0, 0, 768, 176);
    ctx.fillStyle = tint;
    ctx.fillRect(0, 165, 768, 11);
    ctx.fillRect(19, 17, 148, 127);
    ctx.fillStyle = '#14222b';
    ctx.font = '900 74px monospace';
    ctx.fillText(number, 35, 110);
    ctx.fillStyle = '#ebf7f4';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText(title, 199, 108);
  });
  return kit.plane(parent, mat, x, y, z, 5.45 * scale, 1.25 * scale);
}

function planter(kit, set, x, z) {
  const { material: m, bevel, tube, round } = kit;
  bevel(set, m(0x455452, 'wall'), x, .32, z, .77, .64, .74).castShadow = true;
  bevel(set, m(0x303737), x, .64, z, .69, .034, .66);
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4;
    const spread = .19 + i * .038;
    const leaf = round(set, m([0x437760, 0x57875c, 0x32574d][i % 3], 'fabric'),
      x + Math.cos(a) * spread, .79 + i * .071, z + Math.sin(a) * spread, .25, .68 + i * .034, .065);
    leaf.rotation.set(Math.sin(a) * .72, a, Math.cos(a) * .85);
    if (i % 2 === 0) tube(set, m(0x506a47), x + Math.cos(a) * spread * .38, .92, z + Math.sin(a) * spread * .4, .035, .58, .035);
  }
}

function chair(kit, set, x, z, color, direction = 0) {
  const { material: m, bevel, tube, box } = kit;
  const seat = new Group();
  seat.position.set(x, 0, z);
  seat.rotation.y = direction;
  set.add(seat);
  const fabric = m(color, 'fabric');
  const frame = m(0x363f47, 'metal');
  bevel(seat, fabric, 0, .59, 0, .65, .19, .65).castShadow = true;
  bevel(seat, fabric, 0, 1.0, -.32, .62, .65, .16).rotation.x = -.1;
  tube(seat, frame, 0, .29, 0, .09, .51, .09);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const beam = box(seat, frame, Math.sin(a) * .14, .095, Math.cos(a) * .14, .067, .045, .31);
    beam.rotation.y = a;
    tube(seat, frame, Math.sin(a) * .27, .05, Math.cos(a) * .27, .11, .08, .11);
  }
  for (const side of [-1, 1]) {
    box(seat, frame, side * .34, .70, .03, .055, .31, .055);
    bevel(seat, frame, side * .34, .84, 0, .092, .065, .40);
  }
}

function workScreen(kit) {
  return kit.graphic(256, 128, (ctx) => {
    const shade = ctx.createLinearGradient(0, 0, 256, 128);
    shade.addColorStop(0, '#102e42');
    shade.addColorStop(1, '#31717e');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#69c4c7';
    ctx.fillRect(0, 0, 256, 12);
    ctx.fillStyle = '#75bdc7';
    ctx.font = '10px sans-serif';
    ctx.fillText('시설 관리', 11, 29);
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = ['#79b5be', '#4f8f9c', '#a9d5ce'][i % 3];
      ctx.fillRect(14, 42 + i * 7, 29 + (i * 23 % 51), 2);
    }
    ctx.strokeStyle = '#86dbc6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 17; i++) ctx.lineTo(111 + i * 7, 79 + Math.sin(i * 2.1) * 16 - i * 2.9);
    ctx.stroke();
  }, { color: new Color(0xbdf4fc).multiplyScalar(1.45) });
}

function desk(kit, set, x, z, screen, reception = false) {
  const { material: m, box, bevel, plane } = kit;
  const width = reception ? 3.20 : 2.2;
  const structure = m(reception ? 0x65594c : 0x434e59, 'metal');
  bevel(set, m(reception ? 0xc4a582 : 0xd9d5cc, 'gloss'), x, 1.02, z, width, .15, 1.18).castShadow = true;
  if (reception) {
    bevel(set, m(0x766458), x, .51, z + .24, width - .14, 1.0, .56);
    for (let i = 0; i < 12; i++) box(set, structure, x + (i - 5.5) * .235, .51, z + .535, .062, .91, .037);
    box(set, m(0xffd8a6, 'light'), x, .86, z + .554, width - .28, .028, .022);
  } else {
    for (const side of [-1, 1]) {
      box(set, structure, x + side * (width / 2 - .15), .49, z, .088, .98, .78);
    }
    bevel(set, structure, x - .58, .52, z - .26, .63, .77, .68);
    for (let i = 0; i < 3; i++) box(set, m(0x919d9e, 'metal'), x - .58, .28 + .19 * i, z + .085, .28, .038, .022);
  }
  const mx = x + .35;
  bevel(set, structure, mx, 1.10, z, .38, .035, .34);
  box(set, structure, mx, 1.32, z, .074, .43, .14);
  bevel(set, m(0x26323b, 'metal'), mx, 1.55, z, .81, .51, .091);
  plane(set, screen, mx, 1.55, z + .047, .744, .425);
  bevel(set, m(0x49505b), mx, 1.107, z + .35, .54, .035, .20);
  for (let i = 0; i < 4; i++) box(set, m(0x858e9a), mx, 1.129, z + .29 + i * .034, .46, .006, .014);
  bevel(set, m(0xd7d7ca, 'wall'), x - .42, 1.103, z + .30, .36, .037, .27).rotation.y = .24;
  if (!reception) chair(kit, set, x + .34, z + 1.07, 0x43505b, .24);
}

function glassBay(kit, set, side, z, tall) {
  const { material: m, box } = kit;
  const x = side * 7.6;
  const height = tall ? 3.78 : 2.63;
  const frame = m(0x455864, 'metal');
  box(set, m(0x88c0cf, 'glass'), x, height * .5 + .07, z, .029, height, 4.3);
  for (const edge of [-1, 1]) box(set, frame, x, height * .5, z + 2.17 * edge, .13, height, .095);
  box(set, frame, x, height, z, .13, .11, 4.38);
  box(set, frame, x, .11, z, .13, .11, 4.38);
  box(set, m(0xa3b4b1, 'glass'), x - side * .023, 1.31, z, .03, .19, 4.28);
  for (let i = -2; i <= 2; i++) box(set, frame, x, 1.32, z + i * .74, .051, .027, .22);
}

function rack(kit, set, x, z, index) {
  const { material: m, box, bevel, tube } = kit;
  const shell = m(0x404756, 'metal');
  const face = m(0x596171, 'metal');
  const frame = m(0x232836, 'metal');
  bevel(set, shell, x, 1.43, z, 1.36, 2.86, .97).castShadow = true;
  box(set, frame, x, 1.43, z + .508, 1.12, 2.56, .035);
  for (let i = 0; i < 9; i++) {
    const y = .29 + i * .26;
    bevel(set, i % 3 ? face : shell, x, y, z + .549, 1.08, .218, .075);
    box(set, frame, x + .12, y, z + .595, .66, .08, .019);
    for (let k = 0; k < 4; k++) box(set, shell, x - .13 + k * .15, y, z + .608, .014, .075, .012);
    for (let led = 0; led < 3; led++) {
      const color = ['light', 'light', 'metal'][(index + led + i) % 3];
      box(set, m(led ? 0x38cda9 : 0xffb56c, color), x - .46 + led * .048, y, z + .602, .022, .021, .019);
    }
  }
  for (const s of [-1, 1]) {
    box(set, face, x + s * .59, 1.46, z + .572, .046, 2.63, .047);
    tube(set, frame, x + s * .47, 1.48, z + .63, .056, .36, .075);
  }
}

function lobbyFurnishings(kit, set, screen) {
  const { material: m, bevel, box, tube, plane } = kit;
  const skyline = kit.graphic(1280, 380, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 380);
    sky.addColorStop(0, '#254288');
    sky.addColorStop(.64, '#6e75b2');
    sky.addColorStop(1, '#e3a08f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 380);
    const random = seededRandom(9481);
    for (let row = 0; row < 2; row++) {
      let x = 0;
      while (x < 1280) {
        const w = 37 + Math.floor(random() * 63);
        const h = 72 + Math.floor(random() * (row ? 240 : 155));
        const y = 380 - h;
        ctx.fillStyle = row ? '#162e51' : '#3c5181';
        ctx.fillRect(x, y, w, h);
        ctx.fillRect(x + 9, y - 8, w * .55, 10);
        for (let winY = y + 17; winY < 374; winY += 19) for (let winX = x + 8; winX < x + w - 4; winX += 11) {
          if (random() < .40) {
            ctx.fillStyle = random() < .25 ? '#f1bd88' : '#8aaee0';
            ctx.fillRect(winX, winY, 4, 6);
          }
        }
        x += w + 7 + Math.floor(random() * 21);
      }
    }
  });
  plane(set, skyline, 0, 3.0, -26.83, 19.7, 4.31);
  const steel = m(0x26394f, 'metal');
  for (let i = -4; i <= 4; i++) {
    const beam = box(set, steel, i * 2.25, 3.03, -26.72, .12, 4.41, .08);
    beam.rotation.z = i % 2 ? .15 : -.15;
  }
  for (const side of [-1, 1]) {
    box(set, m(0x64b7ff, 'light'), side * 2.66, 5.25, -7.7, .095, .056, 34.9);
    box(set, m(0xf9a463, 'light'), side * 9.18, 1.99, -10.2, .11, 2.63, .11);
    box(set, m(0xffa970, 'light'), side * 9.18, 1.99, 4.9, .11, 2.63, .11);
  }
  for (const side of [-1, 1]) {
    for (const z of [9.5, -3.8, -15.5]) planter(kit, set, side * 7.2, z);
    for (const z of [3, -9.5, -20.2]) glassBay(kit, set, side, z, true);
    desk(kit, set, side * 6.55, -8.2, screen, true);
    const sofa = new Group();
    sofa.position.set(side * 7.5, 0, 1.1);
    sofa.rotation.y = -side * Math.PI * .32;
    set.add(sofa);
    const leather = m(0x65746a, 'fabric');
    bevel(sofa, leather, 0, .43, 0, 2.25, .31, .89).castShadow = true;
    bevel(sofa, leather, 0, .87, -.37, 2.28, .61, .24);
    for (const e of [-1, 1]) {
      bevel(sofa, leather, e * 1.02, .67, .02, .21, .30, .79);
      box(sofa, m(0x384c4b, 'metal'), e * .91, .16, 0, .11, .32, .76);
    }
    tube(set, m(0x838477, 'metal'), side * 6.65, .23, 2.18, .18, .46, .18);
    tube(set, m(0xc5b9a9, 'gloss'), side * 6.65, .49, 2.18, .69, .067, .69);
  }
}

function officeFurnishings(kit, set, screen) {
  const { material: m, bevel, box } = kit;
  for (const side of [-1, 1]) {
    for (const z of [6.8, 1.4, -4.5, -11.9, -19.2]) {
      desk(kit, set, side * 6.94, z, screen);
      bevel(set, m(0x607280, 'fabric'), side * 7.92, .80, z - 1.09, 2.22, 1.55, .16);
      box(set, m(0x8caaa6, 'metal'), side * 7.92, 1.60, z - 1.09, 2.22, .062, .17);
      if (z < -11) desk(kit, set, side * 4.25, z, screen);
    }
    for (const z of [-17.5, -22]) glassBay(kit, set, side, z, false);
    planter(kit, set, side * 6.82, 9.8);
  }
}

function serverFurnishings(kit, set) {
  const { material: m, box, tube } = kit;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = 7.5 - i * 3.0;
      rack(kit, set, side * 7.44, z, i);
      rack(kit, set, side * 8.36, z - .75, i + 1);
    }
    box(set, m(0x64606a, 'metal'), side * 5.7, 4.66, -7.9, 1.08, .13, 34);
    for (let i = 0; i < 4; i++) {
      const cable = tube(set, m([0x546172, 0x636565, 0xa97956, 0x51566e][i]), side * (5.34 + .22 * i), 4.74, -7.9, .073, 34, .073);
      cable.rotation.x = Math.PI / 2;
    }
  }
  for (const z of [-25, -18, -11, -4, 3]) {
    box(set, m(0x5a5661, 'metal'), 0, .006, z, 3.1, .012, .17);
    for (let i = -6; i <= 6; i++) box(set, m(0x3f3d47, 'metal'), i * .22, .014, z, .062, .012, .12);
  }
}

function duskSky(kit, set) {
  const geometry = kit.ownGeometry(new SphereGeometry(92, 24, 12));
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { darkness: { value: new Color(0x192643) }, haze: { value: new Color(0xcd8e78) } },
    vertexShader: `varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec3 direction;
      uniform vec3 darkness;
      uniform vec3 haze;
      void main() {
        vec3 d = normalize(direction);
        float up = smoothstep(-.12, .58, d.y);
        float angle = max(0.0, dot(d, normalize(vec3(.57,.112,-1.0))));
        float warm = pow(angle, 11.0);
        vec3 sky = mix(haze * (.48 + .47 * warm), darkness, up);
        float sun = smoothstep(.9981, .9986, angle);
        sky += vec3(.95,.42,.13) * (.17 * pow(angle, 45.0) + 1.34 * sun);
        float cloud = sin(d.x * 42.0 + d.y * 90.0) * .5 + .5;
        sky += vec3(.20,.082,.034) * warm * cloud * (1.0-smoothstep(.04,.28,d.y)) * smoothstep(-.08,.03,d.y) * .27;
        gl_FragColor = vec4(sky,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome = new Mesh(geometry, material);
  dome.position.z = -10;
  dome.userData.unbatched = true;
  set.add(dome);
  return material;
}

function facade(kit, seed, distant) {
  return kit.graphic(192, 256, (ctx) => {
    const random = seededRandom(seed);
    ctx.fillStyle = distant ? '#41526b' : '#26374e';
    ctx.fillRect(0, 0, 192, 256);
    for (let row = 0; row < 17; row++) for (let col = 0; col < 7; col++) {
      const x = 7 + 26 * col;
      const y = 6 + 15 * row;
      ctx.fillStyle = '#172638';
      ctx.fillRect(x, y, 19, 10);
      if (random() < .34) {
        ctx.fillStyle = ['#ba9c70', '#d7bd94', '#759ba8'][Math.floor(random() * 3)];
        ctx.fillRect(x + 1, y + 1, 16, 6);
      }
      ctx.fillStyle = '#55647a';
      ctx.fillRect(x, y + 10, 19, 1);
    }
  });
}

function rooftop(kit, set, t) {
  const { material: m, box, bevel, tube, plane } = kit;
  const sky = duskSky(kit, set);
  const random = seededRandom(541);
  const windows = [facade(kit, 411, false), facade(kit, 17, false), facade(kit, 3177, true)];
  for (let layer = 0; layer < 2; layer++) {
    for (let i = -10; i <= 10; i++) {
      const x = i * (layer ? 6.3 : 4.1) + (random() - .5) * 2.4;
      const z = (layer ? -63 : -39) - random() * 7;
      const h = 7 + random() * 17;
      const w = 2.7 + random() * 2.6;
      const top = h * .62 - (layer ? 4.4 : 6);
      const body = m(layer ? 0x596478 : 0x385067, 'wall');
      box(set, body, x, top - h / 2, z, w, h, 3.3);
      box(set, body, x + .27, top + .31, z - .32, w * .68, .62, 2.34);
      plane(set, windows[layer ? 2 : (i + 10) % 2], x, top - h / 2, z + 1.661, w * .86, h * .98);
      if ((i + 10) % 4 === 1) {
        tube(set, body, x + .45, top + 1.25, z, .081, 2.48, .085);
        kit.round(set, m(0xff7359, 'light'), x + .45, top + 2.48, z, .13, .14, .13);
      }
    }
  }
  const pad = kit.graphic(512, 512, (ctx) => {
    ctx.strokeStyle = '#d6c996cb';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 239, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(256, 256, 224, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ded0a4b7';
    ctx.fillRect(176, 143, 24, 219);
    ctx.fillRect(310, 143, 24, 219);
    ctx.fillRect(190, 242, 129, 24);
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(256, 256);
      ctx.rotate(i * Math.PI / 4);
      ctx.fillRect(-5, -216, 10, 24);
      ctx.restore();
    }
  }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  plane(set, pad, 0, .017, -13.0, 10.4, 10.4).rotation.x = -Math.PI / 2;
  for (let i = 0; i < 20; i++) {
    const a = i * Math.PI / 10;
    const x = 5.3 * Math.sin(a);
    const z = -13 + 5.3 * Math.cos(a);
    tube(set, m(0x596178, 'metal'), x, .08, z, .28, .15, .28);
    kit.round(set, m(i % 5 ? 0x98efc6 : 0xffd38d, 'light'), x, .173, z, .19, .087, .19);
  }
  const wall = m(t.wall, 'wall');
  box(set, wall, 0, .58, -25.2, 19.9, 1.18, .63);
  box(set, m(0x72798a, 'metal'), 0, 1.18, -25.2, 19.9, .11, .76);
  for (const x of [-7.7, 7.7]) {
    bevel(set, m(0x637384, 'metal'), x, .63, -16.1, 2.63, 1.25, 2.35).castShadow = true;
    for (let i = 0; i < 9; i++) box(set, m(0x303947, 'metal'), x, .24 + i * .098, -14.91, 2.26, .033, .037);
    tube(set, m(0x687782, 'metal'), x, 2.05, -19.0, .12, 3.9, .12);
    kit.round(set, m(0xff7259, 'light'), x, 4, -19, .28, .24, .28);
  }
  return sky;
}

export function buildSet(kit, index) {
  const { material: m, box, bevel, plane, surface } = kit;
  const set = new Group();
  const roof = index === 3;
  const t = THEMES[index];
  const floorMaterial = index === 0 ? surface('stone', 0xb5ad9c, true) : index === 1 ? surface('carpet', 0x9aa6bc)
    : surface('concrete', roof ? 0x9ba6b3 : 0x7f7488);
  if (index === 0) projectedFixtures(floorMaterial);
  const meters = [1.95, 1.08, 2.45, 2.45][index];
  plane(set, floorMaterial, 0, 0, -5, 20, 47, 20 / meters, 47 / meters).rotation.x = -Math.PI / 2;

  const frame = m(t.frame, 'metal');
  const wall = m(t.wall, 'wall');
  const practical = m(t.practical, 'light');
  for (const side of [-1, 1]) {
    const edge = side * 9.91;
    box(set, wall, edge, roof ? .55 : 2.72, -7, .32, roof ? 1.1 : 5.48, 50);
    box(set, frame, side * 9.72, roof ? 1.05 : .20, -7, .18, .19, 49);
    for (let z = -24; z <= 14; z += 4.75) {
      box(set, frame, side * 9.60, roof ? .56 : 2.72, z, .48, roof ? 1.2 : 5.44, .42);
      if (roof) continue;
      const panelColor = index === 2 ? 0x656170 : index === 0 ? 0x476470 : 0x7c939f;
      box(set, m(panelColor, index === 2 ? 'metal' : 'gloss'), side * 9.71, 2.82, z + 2.3, .16, 3.13, 3.89);
      box(set, frame, side * 9.55, 1.28, z + 2.3, .29, .16, 3.89);
      box(set, practical, side * 9.38, 1.27, z + 2.3, .024, .055, 3.55);
    }
  }
  let sky;
  if (roof) {
    sky = rooftop(kit, set, t);
    label(kit, set, 0, 1.66, -24.78, FLOORS[index].label, 'RF', '#ffcf8c', .74);
  } else {
    const ceiling = m(index === 0 ? 0x746b62 : index === 1 ? 0x87939b : 0x414055, 'wall');
    box(set, ceiling, 0, 5.43, -4, 20, .24, 48);
    box(set, wall, 0, 2.72, -27, 20, 5.45, .24);
    for (let z = -25; z < 16; z += 5) {
      if (index !== 1) box(set, frame, 0, 5.06, z - 2.5, 20, .27, index === 0 ? .24 : .46);
      for (const x of index === 1 ? [-5.65, 5.65] : [-4, 4]) {
        const y = index === 1 ? 4.21 : 5.19;
        const wide = index === 0 ? 1.38 : .42;
        bevel(set, frame, x, y, z, wide, .15, index === 1 ? 3.78 : 2.84);
        box(set, practical, x, y - .094, z, wide * .70, .032, index === 1 ? 3.47 : 2.47);
        if (index === 1) {
          for (const side of [-1, 1]) box(set, frame, x, 4.73, z + side * 1.30, .028, 1.0, .036);
        }
      }
      if (index === 0) {
        const bronze = m(0x8b7053, 'metal');
        const olive = m(0x7b6351, 'wall');
        for (const side of [-1, 1]) {
          for (let i = 0; i < 4; i++) box(set, i % 2 ? bronze : olive, side * (7.45 + i * .28), 5.32, z, .083, .12, 4.96);
        }
      }
    }
    const trim = m(t.accent, 'light');
    label(kit, set, 0, 4.03, -26.74, FLOORS[index].label, FLOORS[index].level, ['#86ddc5', '#9bbdfc', '#83c6c9'][index]);
    for (const x of [-5.55, 0, 5.55]) {
      bevel(set, frame, x, 1.52, -26.71, 3.00, 3.04, .34);
      for (const side of [-1, 1]) bevel(set, m(0x899193, 'metal'), x + side * .691, 1.49, -26.48, 1.35, 2.81, .092);
      box(set, trim, x, 2.89, -26.42, 2.67, .072, .035);
    }
    if (index < 2) {
      const screen = workScreen(kit);
      if (index === 0) lobbyFurnishings(kit, set, screen);
      else officeFurnishings(kit, set, screen);
    } else serverFurnishings(kit, set);
  }
  kit.batch(set);
  return { set, sky };
}
