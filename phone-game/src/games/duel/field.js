import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function mesh(parent, geometry, material, x, y, z) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

const painted = map => new T.MeshBasicMaterial({ map, alphaTest: .43, side: T.DoubleSide, toneMapped: false });
const white = new T.Color(0xffffff);

function lineGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 2;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createLinearGradient(0, 0, canvas.width, 0);
  fade.addColorStop(0, '#ffffff00');
  fade.addColorStop(.5, '#ffffff');
  fade.addColorStop(1, '#ffffff00');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new T.CanvasTexture(canvas);
}

function floorLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 106;
  const ink = canvas.getContext('2d');
  ink.fillStyle = '#0a2531';
  ink.fillRect(4, 4, 248, 98);
  ink.strokeStyle = '#f6f5f0';
  ink.lineWidth = 5;
  ink.strokeRect(6, 6, 244, 94);
  ink.fillStyle = '#fff';
  ink.font = '900 57px "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText('안전선', 128, 55);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function makeField(scene, art) {
  const deck = new T.Group();
  scene.add(deck);
  const hull = new T.MeshStandardMaterial({ map: art.hull, color: '#c7d9e7', roughness: .56, metalness: .36 });
  const wood = new T.MeshStandardMaterial({
    map: art.deck, roughnessMap: art.rough, bumpMap: art.rough, bumpScale: .025, roughness: 1
  });
  const tread = new T.MeshStandardMaterial({ map: art.edge, roughness: .88, metalness: .07 });
  const brass = new T.MeshStandardMaterial({ color: '#c49c57', roughness: .41, metalness: .48 });
  const glow = new T.MeshStandardMaterial({ color: '#fac57c', emissive: '#c3833d', emissiveIntensity: 1.2 });
  mesh(deck, new RoundedBoxGeometry(12, .72, 4.0, 2, .15), hull, 0, -.42, 0);
  mesh(deck, new T.BoxGeometry(11.82, .10, 4.02), hull, 0, -.69, 0);
  mesh(deck, new T.PlaneGeometry(11.62, 3.76), wood, 0, .01, 0).rotation.x = -Math.PI / 2;
  mesh(deck, new T.PlaneGeometry(2.78, 2.78), painted(art.mark), 0, .021, 0).rotation.x = -Math.PI / 2;
  const stripe = new T.PlaneGeometry(.27, 3.75);
  const beam = new T.BoxGeometry(11.55, .045, .061);
  const flags = [];
  const boundaries = [];
  const safetyBacking = new T.MeshBasicMaterial({ color: '#241a19', toneMapped: false });
  const labelMap = floorLabel();
  const glowMap = lineGlow();
  const labelPaint = painted(labelMap);
  const dangerPaint = new T.MeshBasicMaterial({ color: '#ff9e3d', transparent: true, opacity: .27, depthWrite: false });
  const wavePaint = new T.MeshBasicMaterial({ map: art.ripple, color: '#81faff', blending: T.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false });
  const waves = [];
  const flagGeo = new T.PlaneGeometry(1.30, .82, 14, 1);
  const flagMaterial = painted(art.pennant);
  const buoyMaterial = painted(art.buoy);
  const helmMaterial = painted(art.plaque);
  const buoyGeo = new T.PlaneGeometry(.67, 1.0);
  for (const side of [-1, 1]) {
    const edge = mesh(deck, stripe, tread, side * 5.675, .023, 0);
    edge.rotation.x = -Math.PI / 2;
    const rail = new T.Group();
    deck.add(rail);
    const color = side < 0 ? '#ffd34e' : '#61fff1';
    const safetyPaint = new T.MeshBasicMaterial({ color, toneMapped: false });
    const halo = new T.MeshBasicMaterial({ color, map: glowMap, transparent: true, opacity: .25, depthWrite: false, toneMapped: false });
    mesh(rail, new T.PlaneGeometry(.44, 3.84), halo, 0, .055, 0).rotation.x = -Math.PI / 2;
    mesh(rail, new T.BoxGeometry(.205, .024, 3.82), safetyBacking, 0, .047, 0);
    const safety = mesh(rail, new T.PlaneGeometry(.15, 3.80), safetyPaint, 0, .064, 0);
    safety.rotation.x = -Math.PI / 2;
    mesh(rail, new T.BoxGeometry(.22, .10, .055), safetyPaint, 0, -.008, 1.94);
    mesh(rail, new T.PlaneGeometry(1.04, .63), labelPaint, side * -.96, .071, 1.28).rotation.x = -Math.PI / 2;
    const danger = mesh(deck, new T.PlaneGeometry(1, 3.79), dangerPaint, 0, .051, 0);
    danger.rotation.x = -Math.PI / 2;
    const wave = mesh(deck, new T.PlaneGeometry(1.25, 3.7), wavePaint, 0, .051, 0);
    wave.rotation.x = -Math.PI / 2;
    wave.renderOrder = 2;
    boundaries.push({ side, rail, danger, safetyPaint, halo, color });
    waves.push({ side, wave });
    mesh(deck, beam, brass, 0, -.17, side * 2.02);
    mesh(deck, new T.CylinderGeometry(.044, .094, 2.16, 10), hull, side * 5.65, 1.07, -1.87);
    const pennant = mesh(deck, flagGeo.clone(), flagMaterial, side * 5.0, 1.65, -1.80);
    if (side === 1) pennant.rotation.y = Math.PI;
    flags.push(pennant);
    const buoy = mesh(deck, buoyGeo, buoyMaterial, side * 6.53, -.89, -1.3);
    buoy.rotation.y = side * -.20;
    const rimPlate = mesh(deck, new T.PlaneGeometry(1.65, .50), helmMaterial, side * 3.82, -.43, 2.02);
    if (side < 0) rimPlate.scale.x = -1;
    mesh(deck, new T.PlaneGeometry(1.12, .62), helmMaterial, side * 6.25, -.77, -4.41).rotation.y = side * -.12;
    const bollard = new T.CylinderGeometry(.079, .118, .20, 10);
    mesh(deck, bollard, hull, side * 4.97, .10, 1.68);
    mesh(deck, bollard, hull, side * 4.61, .10, 1.68);
    const loop = mesh(deck, new T.TorusGeometry(.21, .042, 6, 19), tread, side * 4.79, .17, 1.68);
    loop.rotation.x = -Math.PI / 2;
    mesh(deck, new T.CylinderGeometry(.1, .13, .28, 9), brass, side * 5.68, .19, -1.59);
    mesh(deck, new T.CylinderGeometry(.072, .072, .15, 8), glow, side * 5.68, .36, -1.59);
    mesh(deck, new T.ConeGeometry(.105, .09, 8), brass, side * 5.68, .46, -1.59);
  }
  return { flags, boundaries, waves, wavePaint, deck, dispose() { labelMap.dispose(); glowMap.dispose(); } };
}

export function drawBoundaries(field, round, phase) {
  const sinceStep = round.time % 8;
  const moving = round.current === 1 && round.time >= 8 && sinceStep < .5;
  const slide = moving ? sinceStep / .5 : 1;
  const progress = slide * slide * (3 - 2 * slide);
  const edge = round.edge + (1 - progress) * .45;
  for (const { side, rail, danger, safetyPaint, halo, color } of field.boundaries) {
    safetyPaint.color.set(color).lerp(white, moving ? .76 * (1 - slide) : .12 * (1 + Math.sin(round.time * 2.3)));
    halo.opacity = moving ? .55 * (1 - slide) + .16 : .16 + .07 * (1 + Math.sin(round.time * 2.3));
    rail.position.x = side * edge;
    const width = Math.max(.05, 5.81 - edge);
    danger.scale.x = width;
    danger.position.x = side * (edge + width / 2);
  }
  const cycle = (round.time + 1) % 6;
  const showWave = phase === 'fight' && round.current === 2 && cycle < 1.25 && round.time >= 5;
  field.wavePaint.opacity = showWave ? Math.sin(Math.PI * cycle / 1.25) * .93 : 0;
  for (const { side, wave } of field.waves) {
    wave.visible = showWave;
    wave.position.x = side * (.4 + round.edge * cycle / 1.25);
  }
}

export function flutter(flags, time) {
  flags.forEach((flag, index) => {
    const positions = flag.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      positions.setZ(i, (x + .65) * Math.sin(x * 5.2 - time * 4 + index * .9) * .13);
    }
    positions.needsUpdate = true;
  });
}

export function makeWater(scene, texture) {
  const material = new T.ShaderMaterial({
    transparent: true,
    uniforms: { time: { value: 0 }, art: { value: texture }, viewportHeight: { value: 1 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D art;
      uniform float time;
      uniform float viewportHeight;
      varying vec3 world;
      void main() {
        float screenY = gl_FragCoord.y / viewportHeight;
        if (screenY >= .55) discard;
        vec2 p = world.xz;
        vec2 bend = vec2(sin(p.y*.9+time*.65),sin(p.x*.79-time*.49))*.011;
        vec3 water = texture2D(art, p*.073+bend+vec2(time*.003,-time*.002)).rgb;
        vec3 col = water*.71 + vec3(.014,.075,.10);
        float shade = (1.-smoothstep(1.4,3.08,abs(p.y)))*(1.-smoothstep(5.2,7.4,abs(p.x)));
        col *= 1.-shade*.54;
        float mist = smoothstep(14.,48.,length(cameraPosition-world));
        col = mix(col,vec3(.24,.53,.59),mist*.53);
        float shore = 1.-smoothstep(.39,.55,screenY);
        gl_FragColor = vec4(col,(1.-mist)*shore*.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const lake = mesh(scene, new T.PlaneGeometry(160, 160), material, 0, -1.30, 0);
  lake.rotation.x = -Math.PI / 2;
  return material;
}
