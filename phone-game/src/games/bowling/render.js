import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HEAD, RADIUS } from './lane.js';
import { makeLaneTextures } from './art.js';

function contactMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  gradient.addColorStop(0, '#0b0500aa');
  gradient.addColorStop(.5, '#0b05004a');
  gradient.addColorStop(1, '#0b050000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}

// 정적인 레인 소품을 재질별로 묶어 GPU 호출을 줄여요.
function mergeSetDressing(hall) {
  const batches = new Map();
  const source = new Set();
  for (const object of [...hall.children]) {
    if (!object.isMesh) continue;
    const key = object.material.id + ':' + object.receiveShadow;
    const batch = batches.get(key) ?? { source: [], material: object.material, shadow: object.receiveShadow };
    object.updateMatrix();
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    geometry.applyMatrix4(object.matrix);
    batch.source.push(geometry);
    batches.set(key, batch);
    source.add(object.geometry);
    object.removeFromParent();
  }
  for (const { source: parts, material, shadow } of batches.values()) {
    const batch = new T.Mesh(mergeGeometries(parts), material);
    batch.receiveShadow = shadow;
    hall.add(batch);
    parts.forEach(geometry => geometry.dispose());
  }
  source.forEach(geometry => geometry.dispose());
}

export function createLaneView(container, bumpers, neon = false) {
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = neon ? .67 : 1.06;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.prepend(renderer.domElement);
  const art = makeLaneTextures();
  let disposed = false;
  const canvas = renderer.domElement;
  art.ready.then(() => { if (!disposed) canvas.dataset.artReady = 'true'; });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(52, 1, .05, 52);
  scene.background = new T.Color(0x10132a);
  scene.fog = new T.FogExp2(0x15122a, .026);
  const hall = new T.Group();
  hall.scale.z = -1;
  scene.add(hall);
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, .04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = .66;

  const standard = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const maple = new T.MeshPhysicalMaterial({
    map: art.maple, color: 0xf4d7ab, roughnessMap: art.laneRough, roughness: .77,
    bumpMap: art.laneRough, bumpScale: .0025, clearcoat: .76, clearcoatRoughness: .24
  });
  const material = (map, color, roughness, metalness = 0) =>
    new T.MeshStandardMaterial({ map, color, roughness, metalness });
  const rail = material(art.metal, 0x9fabc5, .37, .67);
  const gutter = material(art.metal, 0x8194ab, .40, .53);
  gutter.side = T.DoubleSide;
  const blue = material(art.carpet, 0xa1a8cf, .92);
  const cloth = material(art.cloth, 0xc9b6d0, .87);
  const black = material(art.returnRubber, 0x77758d, .73, .10);
  const copper = material(art.brass, 0xc7a296, .37, .66);
  const pinHood = new RoundedBoxGeometry(1.42, .21, .27, 2, .055);
  const artPanel = (map, color = 0xffffff) => new T.MeshBasicMaterial({ map, color, toneMapped: false });
  const panorama = artPanel(art.panorama);
  const acrylic = artPanel(art.acrylic, 0x6f6887);
  const crest = artPanel(art.crest);
  const arrow = artPanel(art.arrow);
  const dot = artPanel(art.dot);
  for (const decal of [arrow, dot]) decal.alphaTest = .35;
  const pick = new T.PlaneGeometry(1, 1);
  const glow = (color, intensity) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity) });
  const cyan = glow(0x65e9fa, 2.7), amber = glow(0xffb268, 2.4), magenta = glow(0xdb6eac, 1.2);
  function mesh(geo, mat, x, y, z, parent = hall) {
    const item = new T.Mesh(geo, mat);
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  const cube = new T.BoxGeometry(1, 1, 1);
  function box(mat, x, y, z, w, h, l) {
    const item = mesh(cube, mat, x, y, z);
    item.scale.set(w, h, l);
    return item;
  }
  box(blue, 0, -.24, 8, 12, .35, 36);
  box(cloth, 0, 1.8, 21, 12, 4.15, .25);
  box(black, 0, 3.32, 8, 12, .18, 32);
  const wall = mesh(pick, panorama, 0, 2.25, 19.98);
  wall.rotation.y = Math.PI;
  wall.scale.set(7.9, 1.99, 1);
  box(copper, 0, 1.32, 19.86, 8.16, .055, .12);
  box(copper, 0, 3.23, 19.87, 8.16, .06, .12);
  for (let i = -2; i <= 2; i++) {
    const x = i * 1.65;
    const surface = box(maple, x, -.06, 8.45, 1.054, .12, 22.75);
    surface.receiveShadow = i === 0;
    box(black, x, .55, 20.06, 1.43, 1.10, .19);
    mesh(pinHood, copper, x, 1.18, 20.04);
    box(i === 0 ? cyan : magenta, x, 1.24, 19.88, 1.32, .02, .028);
    box(blue, x, .018, 0, 1.045, .014, .035);
    for (let side of [-1, 1]) {
      const channel = new T.CylinderGeometry(.115, .115, 22.5, 12, 1, true, Math.PI / 2, Math.PI);
      channel.rotateX(-Math.PI / 2);
      mesh(channel, gutter, x + side * .635, -.008, 8.35);
      if (i === 0 && bumpers) box(cyan, side * .55, .045, 9.0, .065, .085, 18);
    }
    box(rail, x + .825, .005, 8.4, .11, .12, 22.5);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * .123;
    const inlay = mesh(pick, arrow, x, .003, 3.4 + (3 - Math.abs(i)) * .16);
    inlay.rotation.set(-Math.PI / 2, 0, Math.PI);
    inlay.scale.set(.067, .085, 1);
    const spot = mesh(pick, dot, x, .004, .82);
    spot.rotation.x = -Math.PI / 2;
    spot.scale.set(.043, .043, 1);
  }
  for (let i = 0; i < 9; i++) {
    const z = -2 + i * 2.65;
    box(black, 0, 3.06, z, 11, .19, .47);
    for (const x of [-3.86, -1.08, 1.08, 3.86]) {
      const light = i % 3 === 0 ? amber : x > 0 ? magenta : cyan;
      box(copper, x, 2.967, z, 1.21, .055, .23);
      box(light, x, 2.927, z, 1.11, .022, .15);
    }
    for (const side of [-1, 1]) {
      box(cloth, side * 4.55, 1.49, z, .18, 3.19, 2.61);
      box(blue, side * 4.42, .6, z, .10, 1.07, 2.49);
      box(copper, side * 4.41, 1.19, z, .09, .08, 2.55);
      box(side < 0 ? cyan : magenta, side * 4.36, 1.24, z, .045, .018, 2.45);
      box(copper, side * 4.36, 1.65, z - 1.18, .09, 2.96, .088);
      const window = mesh(pick, acrylic, side * 4.435, 1.97, z);
      window.rotation.y = -side * Math.PI / 2;
      window.scale.set(1.32, .91, 1);
      if (i % 2 === 0) {
        const sign = mesh(pick, crest, side * 4.41, 1.97, z);
        sign.rotation.y = -side * Math.PI / 2;
        sign.scale.set(.45, .45, 1);
      }
    }
  }
  for (const x of [-4.18, 4.18]) {
    const sign = mesh(pick, crest, x, 2.39, 19.8);
    sign.rotation.y = Math.PI;
    sign.scale.set(.59, .59, 1);
  }
  for (const x of [-.66, .66]) {
    box(copper, x, -.014, -.67, .030, .040, 1.05);
  }

  const bench = new RoundedBoxGeometry(.45,.12,1.24,3,.047);
  mesh(bench,rail,.85,.055,-.52);
  const runner = new T.CylinderGeometry(.024,.024,1.27,12);
  for (const side of [-1,1]) {
    const beam=mesh(runner,copper,.85+side*.15,.238,-.53);
    beam.rotation.x=Math.PI/2+.13;
    box(rail,.85+side*.15,.12,-.96,.035,.24,.045);
    box(rail,.85+side*.15,.17,-.13,.035,.32,.045);
    const trim=box(side>0?magenta:cyan,.85+side*.18,.155,-.54,.013,.025,1.13);
    trim.rotation.x=.12;
  }
  mesh(new RoundedBoxGeometry(.40,.28,.21,3,.064),rail,.85,.22,.11);
  box(cyan,.85,.298,.003,.29,.018,.014);
  const sphere = new T.SphereGeometry(RADIUS, 32, 24);
  for (const [i,color] of [0xe371c4,0x93d4ff,0xffc185].entries()) {
    mesh(sphere,material(art.resin,color,.22,.24),.85,.36+i*.025,-.84+i*.28);
  }
  // 기름을 바른 레인에 천장 조명의 길고 흐린 반사광을 더해요.
  const glints = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: {oilSide:{value:0}},
    vertexShader: `
      varying vec2 lightUV;
      void main() {
        lightUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 lightUV;
      uniform float oilSide;
      void main() {
        vec2 uv = lightUV;
        float band = smoothstep(.53, .93, .5 + .5 * cos((uv.y + .03) * 53.0));
        float ends = smoothstep(.01, .12, uv.y) * (1.0 - smoothstep(.73, .999, uv.y));
        float cyan = exp(-pow((uv.x - .22) * 8.4, 2.0));
        float pink = exp(-pow((uv.x - .82) * 9.2, 2.0));
        vec3 tint = cyan * vec3(.08, .58, .92) + pink * vec3(.88, .13, .42);
        gl_FragColor = vec4(tint, ends * (.035 + band * .28) + .065 * exp(-pow((uv.x-.5-oilSide)*5.,2.)));
        #include <colorspace_fragment>
      }`
  });
  for (let lane = -2; lane <= 2; lane++) {
    const reflection = mesh(pick, glints, lane * 1.65, .002, 9.3);
    reflection.rotation.x = -Math.PI / 2;
    reflection.scale.set(1.04, 18.0, 1);
  }
  mergeSetDressing(hall);
  const holeMaterial = standard(0x14121c, .82);
  const ballMaterial = new T.MeshPhysicalMaterial({
    color: 0xaeedf4, map: art.resin, roughness: .22, metalness: .19,
    clearcoat: .92, clearcoatRoughness: .17, envMapIntensity: 1.2
  });
  const ball = mesh(sphere, ballMaterial, 0, RADIUS, 0);
  const hole = new T.CircleGeometry(.012, 12);
  for (const [x, y] of [[-.021, .052], [.015, .052], [0, .012]]) {
    const z = Math.sqrt(RADIUS ** 2 - x ** 2 - y ** 2);
    const h = mesh(hole, holeMaterial, x, y, -z - .001, ball);
    h.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), h.position.clone().normalize());
  }

  const profile = [[0,0],[.04,0],[.047,.006],[.052,.02],[.059,.075],[.060,.109],[.054,.14],
    [.043,.174],[.03,.212],[.023,.248],[.023,.273],[.029,.305],[.031,.335],[.024,.365],[.01,.379],[0,.381]];
  const pinGeo = new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), 20);
  const pinMat = new T.MeshPhysicalMaterial({
    color: 0xfff3e3, emissive: neon ? 0x4ecdf0 : 0x000000, emissiveIntensity: .38, map: art.enamel, bumpMap: art.enamel, bumpScale: .0016,
    roughness: .34, clearcoat: .45, clearcoatRoughness: .32
  });
  pinMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float pinHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npinHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float pinHeight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif ((pinHeight > .248 && pinHeight < .262) || (pinHeight > .277 && pinHeight < .291)) diffuseColor.rgb *= vec3(.85, .038, .075);');
  };
  const pins = Array.from({ length: 10 }, () => {
    const turn = new T.Group();
    hall.add(turn);
    const shape = mesh(pinGeo, pinMat, 0, 0, 0, turn);
    shape.castShadow = true;
    return { turn, shape };
  });
  const aoMat = new T.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const aoGeo = new T.PlaneGeometry(.31, .31);
  const contacts = Array.from({ length: 11 }, () => {
    const shadow = mesh(aoGeo, aoMat, 0, .008, 0);
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
  });

  const sparks = Array.from({ length: 10 }, () => {
    const flash = new T.Sprite(new T.SpriteMaterial({
      map: art.spark, blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false
    }));
    scene.add(flash);
    return flash;
  });

  scene.add(new T.HemisphereLight(0x9dbefa, 0xb0634c, neon ? .66 : 1.3));
  const sun = new T.DirectionalLight(0xffd4a4, 1.75);
  sun.position.set(-2, 5, -17);
  sun.target.position.set(0, 0, -18.4);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -2.2, near: .1, far: 8 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = .016;
  sun.castShadow = true;
  scene.add(sun, sun.target);
  const deckLight = new T.PointLight(0x66d9ff, 4.8, 8, 2);
  deckLight.position.set(-.55, 1.7, -18.85);
  const magentaRim = new T.PointLight(0xff61c2, 6, 9, 2);
  magentaRim.position.set(1.3, 1.5, -17.85);
  const approachLight = new T.PointLight(0x5bc9ff, 4, 6, 2);
  approachLight.position.set(-1.2, 1.8, -.9);
  scene.add(deckLight, magentaRim, approachLight);
  const dotPath = new T.InstancedMesh(new T.SphereGeometry(.042,8,5),
    new T.MeshBasicMaterial({color:0x146d99,toneMapped:false}), 36);
  dotPath.instanceMatrix.setUsage(T.DynamicDrawUsage);
  dotPath.frustumCulled = false;
  hall.add(dotPath);
  const pocketMarker=document.createElement('div');
  pocketMarker.className='bw-pocket-marker';
  pocketMarker.hidden=true;
  pocketMarker.setAttribute('aria-hidden','true');
  container.append(pocketMarker);
  const pocketScreen=new T.Vector3();
  const wedgeShape=new T.Shape().moveTo(0,-.46).lineTo(-.20,.31).lineTo(.20,.31).closePath();
  const pocketWedge=mesh(new T.ShapeGeometry(wedgeShape),
    new T.MeshBasicMaterial({color:0x31e2ff,transparent:true,opacity:.35,depthWrite:false,side:T.DoubleSide}),0,.024,HEAD-.31);
  pocketWedge.rotation.x=Math.PI/2;
  const sweep=new T.SpotLight(0xffddab,0,5,.5,.6);
  sweep.visible=false;
  scene.add(sweep,sweep.target);
  const dotMatrix = new T.Matrix4();
  let previousGuide;
  const trophyStandGeo=new T.CylinderGeometry(.16,.21,.12,28);
  const podium=Array.from({length:4},(_,index)=>{
    const mat=new T.MeshPhysicalMaterial({map:art.brass,color:[0xffc87b,0xa8b9f5,0xcb855b,0xafa8d6][index],metalness:.70,roughness:.27,clearcoat:.6});
    const award=mesh(pinGeo,mat,0,.16,18.7);
    const stand=mesh(trophyStandGeo,copper,0,.07,18.7);
    award.visible=stand.visible=false;
    const portrait=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false,toneMapped:false}));
    portrait.visible=false;
    scene.add(portrait);
    return {award,stand,portrait};
  });
  const avatarLoader=new T.TextureLoader();
  const fireGeo=new T.BufferGeometry();
  const firePositions=new Float32Array(78*3);
  fireGeo.setAttribute('position',new T.BufferAttribute(firePositions,3).setUsage(T.DynamicDrawUsage));
  const fireMaterial=new T.PointsMaterial({size:.045,color:0xffc878,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending});
  const firework=new T.Points(fireGeo,fireMaterial);
  firework.frustumCulled=false;
  firework.visible=false;
  scene.add(firework);
  const slotTint = new T.Color();
  const aimLine = box(cyan, 0, .012, 1, .013, .01, 2);
  const target = mesh(new T.RingGeometry(.043, .066, 24), cyan, 0, .014, 3);
  target.rotation.x = -Math.PI / 2;

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), .28, .42, 1.72);
  const output = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  const gl = renderer.getContext();
  const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = gl.getParameter(gpuInfo?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  let tier = /SwiftShader|llvmpipe|software/i.test(gpu) ? 0 : 3;
  let frame = 0, measuredMs = 0, warmup = 8;
  const samples = [];
  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setPixelRatio([.5, .68, .83, 1][tier]);
    renderer.setSize(w, h, false);
    if (tier === 3) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    }
    renderer.shadowMap.enabled = tier >= 2;
    renderer.domElement.dataset.quality = String(tier);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  const cameraWant = new T.Vector3();
  const lookWant = new T.Vector3();
  const cameraPivot = new T.Vector3();
  camera.position.set(-.18, .87, 2.8);
  cameraPivot.set(0, .17, -10);
  function draw(state, delta) {
    const b = state.ball;
    const rolling = state.phase === 'roll';
    const replay = state.phase === 'replay';
    const finale = state.phase === 'finale';
    const big = ['strike','turkey'].includes(state.kind);
    const highlight = finale || (state.revealed && state.replayTime<1 && (big || state.kind === 'spare'));
    const pulse = highlight ? (finale ? .87 : .56 + Math.sin(state.replayTime*11)*.18) : 0;
    slotTint.set(state.color || '#63d9fc');
    panorama.color.set(0xffffff).lerp(slotTint,pulse*.38);
    deckLight.color.set(0x66d9ff).lerp(slotTint,pulse);
    deckLight.intensity = 4.8 + pulse * 9;
    cyan.color.set(0x65e9fa).lerp(slotTint,pulse).multiplyScalar(2.7+pulse);
    magenta.color.set(0xdb6eac).lerp(slotTint,pulse*.85).multiplyScalar(1.2+pulse);
    amber.color.set(0xffb268).lerp(slotTint,pulse).multiplyScalar(2.4+pulse);
    glints.uniforms.oilSide.value = [0,.22,-.18][state.round%3] ?? 0;
    if(state.ballColor) ballMaterial.color.set(state.ballColor);
    for(const [i,entry] of podium.entries()) {
      const {award,stand,portrait}=entry;
      award.visible=stand.visible=finale && i<state.trophies;
      portrait.visible=award.visible && Boolean(portrait.material.map);
      if(!award.visible)continue;
      const x=state.trophies===1 ? -.66 : state.trophies===4 ? [-.57,-.94,-.19,-1.28][i] : [-.53,-1,-.07][i];
      award.position.x=stand.position.x=x;
      portrait.position.set(x,.15,-18.49);
      portrait.scale.setScalar(state.trophies===4?.16:.21);
      if (!entry.loaded && state.avatars?.[i]) {
        entry.loaded=true;
        avatarLoader.load(state.avatars[i],texture=>{
          if(disposed) { texture.dispose(); return; }
          texture.colorSpace=T.SRGBColorSpace;
          portrait.material.map=texture;
          portrait.material.needsUpdate=true;
        });
      }
      award.rotation.y+=delta*(i===0?2:1.15);
      award.rotation.z=.10;
      award.scale.setScalar(i===0?1.63:1.24);
    }
    firework.visible=finale;
    if(finale) {
      const beat=Math.max(0,state.finaleTime-.22)%1.42;
      const radius=(1-Math.exp(-4*beat))*.68;
      fireMaterial.opacity=state.finaleTime<.22 ? 0 : Math.max(0,1-beat/1.22);
      for(let i=0;i<78;i++) {
        const angle=i*2.39996;
        const ray=radius*(.36+(i%13)*.051);
        firePositions[i*3]=(i<39 ? -1.12 : .08)+Math.cos(angle)*ray;
        firePositions[i*3+1]=1.15+Math.sin(angle)*ray-beat*beat*.13+(i<39?.04:.16);
        firePositions[i*3+2]=-19.25+Math.sin(i*.7)*ray*.3;
      }
      fireGeo.attributes.position.needsUpdate=true;
    }
    sweep.visible=finale;
    if(finale) {
      sweep.intensity=43;
      sweep.position.set(-.55+Math.cos(state.finaleTime*2.4)*1.3,1.3,-17.85);
      sweep.target.position.set(-.57,.52,-18.7);
    }
    if (previousGuide !== state.guide) {
      previousGuide = state.guide;
      dotPath.count = state.guide?.length ?? 0;
      state.guide?.forEach((position,i)=>dotPath.setMatrixAt(i,dotMatrix.makeTranslation(position.x,.043,position.z)));
      dotPath.instanceMatrix.needsUpdate = true;
    }
    dotPath.visible = pocketWedge.visible = state.phase === 'ready' && Boolean(state.guide) && !state.presentation;
    pocketWedge.position.x=state.pocket;
    const z = b.z;
    ball.position.set(b.x, b.gutter ? RADIUS - .115*Math.min(1,Math.max(0,state.gutterAge)*5) : RADIUS, z);
    ball.rotation.x = -z / RADIUS;
    ball.rotation.z = b.x / RADIUS;
    ball.visible = z < 19.86;
    aimLine.visible = target.visible = state.phase === 'ready' && !state.guide && !state.presentation;
    aimLine.position.set(b.x + Math.tan(state.aim) * 1.46, .011, 1.46);
    aimLine.rotation.y = state.aim;
    aimLine.scale.z = 2.92;
    target.position.set(b.x + Math.tan(state.aim) * 3, .014, 3);
    for (let i = 0; i < pins.length; i++) {
      const p = state.rack[i], { turn, shape } = pins[i], shadow = contacts[i];
      const flash = sparks[i];
      turn.visible = shadow.visible = Boolean(p) && !finale;
      flash.visible = Boolean(p && p.tip > .13 && p.tip < 1.05);
      if (!p) continue;
      if (flash.visible) {
        const scale = .08 + p.tip * .42;
        flash.position.set(p.x, .12 + p.tip * .22, -p.z);
        flash.scale.setScalar(scale);
        flash.material.opacity = (1 - p.tip) * .87;
        flash.material.rotation = i * 1.28 + p.tip;
      }
      turn.position.set(p.x, .006 + Math.sin(p.tip) * .055, p.z);
      turn.rotation.y = p.axis;
      shape.rotation.x = p.tip;
      shadow.position.set(p.x + Math.sin(p.axis) * p.tip * .07, .008, p.z + Math.cos(p.axis) * p.tip * .07);
    }
    contacts[10].visible = ball.visible && !b.gutter;
    contacts[10].position.set(b.x, .008, z);
    if (finale) {
      const angle=-.34+state.finaleTime*.20;
      cameraWant.set(.22+Math.sin(angle)*.72,.93+Math.sin(angle)*.17,-18.65+Math.cos(angle)*2.05);
      lookWant.set(.22,.51,-18.72);
    } else if (replay || state.contact || (state.presentation==='hero' && b.z>14)) {
      cameraWant.set(big ? 1.16 : 1.52, big ? .63 : .79, big ? -17.02 : -16.67);
      lookWant.set(0, .16, -HEAD - .38);
    } else if (rolling) {
      const gutter = b.gutter && state.gutterAge >= 0;
      const shake = gutter ? Math.sin(state.gutterAge*69)*Math.max(0,.038-state.gutterAge*.077) : 0;
      cameraWant.set(gutter ? b.x * .6 + Math.sign(b.x)*.67 + shake : b.x*.6-.14,
        gutter ? .93+shake : .68, -Math.min(z - 2.8, 15.1));
      lookWant.set(b.x * .23, .12, -Math.min(z + 7, 19));
    } else {
      cameraWant.set(state.presentation ? -.33 : -.23,state.presentation ? .42 : state.guide ? 1.02 : .71,state.presentation ? 1.72 : 2.42);
      lookWant.set(0,state.presentation ? .22 : .17,-10);
    }
    const pace = 1 - Math.exp(-(replay || state.contact ? 17 : 7) * delta);
    camera.position.lerp(cameraWant, pace);
    cameraPivot.lerp(lookWant, pace);
    camera.lookAt(cameraPivot);
    if (pocketWedge.visible) {
      camera.updateMatrixWorld();
      pocketScreen.set(state.pocket,.023,-HEAD+.53).project(camera);
      pocketMarker.style.left=(50+pocketScreen.x*50)+'%';
      pocketMarker.style.top=(50-pocketScreen.y*50)+'%';
    }
    pocketMarker.hidden=!pocketWedge.visible;
    if (tier >= 2 && frame++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
    if (tier === 3) composer.render();
    else renderer.render(scene, camera);

    if (document.visibilityState !== 'visible' || delta <= 0) return;
    if (warmup > 0) { warmup--; return; }
    samples.push(delta * 1000);
    measuredMs += delta * 1000;
    if (samples.length >= 75 || (samples.length >= 12 && measuredMs > 1200)) {
      samples.sort((a, b) => a - b);
      const median = samples[Math.floor(samples.length / 2)], index = Math.floor(samples.length * .95);
      const canvas = renderer.domElement;
      canvas.dataset.frameMedianMs = String(samples[Math.floor(samples.length / 2)].toFixed(1));
      canvas.dataset.frameP95Ms = String(samples[index].toFixed(1));
      canvas.dataset.measuredTier = String(tier);
      if (tier > 0 && (median > 19 || samples[index] > 29)) {
        tier--;
        warmup = 6;
        resize();
      }
      measuredMs = 0;
      samples.length = 0;
    }
  }
  function dispose() {
    disposed = true;
    pocketMarker.remove();
    for (const {portrait} of podium) portrait.material.map?.dispose();
    observer.disconnect();
    bloom.dispose();
    output.dispose();
    composer.dispose();
    sun.shadow.dispose();
    const resources = new Set();
    scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      if (!o.material) return;
      resources.add(o.material);
      if (o.material === aoMat) resources.add(o.material.map);
    });
    art.dispose();
    resources.forEach(r => r.dispose());
    env.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { draw, dispose };
}
