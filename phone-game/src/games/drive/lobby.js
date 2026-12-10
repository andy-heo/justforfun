import * as T from 'three';
import { courseImage } from './course-art.js';
import { courierTarget } from './courier.js';
import { courses } from './courses.js';
import { kartType } from './garage.js';
import { timeText } from './hud.js';
import { createKartModel, createWheelSet, kartMaterials } from './kart.js';
import { canvasTexture } from './materials.js';
import { bestKey, readBest } from './records.js';
import { createTrack } from './track.js';
import './lobby.css';

const hazards = {
  mesa:['⇧', '점프대'], frost:['❄', '빙하 커브'], neon:['▲', '공사 콘'],
  coast:['≈', '밀려오는 파도'], caldera:['◆', '낙석 지름길'], attic:['●', '굴러오는 실타래']
};

function previewKart(canvas,getPlayer) {
  const renderer = new T.WebGLRenderer({ canvas, alpha:true, antialias:true, powerPreference:'low-power' });
  renderer.setSize(240,160,false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const scene = new T.Scene();
  const sky = new T.HemisphereLight('#fff2de','#7c9bde',2.9);
  const light = new T.DirectionalLight('#fff4de',3);
  light.position.set(1,4,3);
  scene.add(sky,light);
  const camera = new T.PerspectiveCamera(36,1.5,.15,25);
  camera.position.set(4.4,2.5,5.1);
  camera.lookAt(0,.86,0);
  const mats = kartMaterials();
  const halo = canvasTexture(4,4,() => {});
  const wheels = createWheelSet(scene,1,mats);
  let look, lastIdentity;
  const shared = Object.values(mats);
  const maps = new Set(shared.flatMap(material => Object.values(material).filter(value => value?.isTexture)));
  const trackResources = object => object.traverse(({geometry,material}) => {
    geometry?.dispose();
    if (material && !shared.includes(material)) {
      if (material.map && !maps.has(material.map)) material.map.dispose();
      material.dispose();
    }
  });
  function draw() {
    if (document.hidden || !canvas.isConnected) return;
    const player = getPlayer();
    const identity = [player?.id,player?.avatar,player?.role].join();
    if (!look || identity !== lastIdentity) {
      if (look) {
        scene.remove(look.root);
        trackResources(look.root);
      }
      look = createKartModel(player?.color ?? '#ffc569',player?.slot ?? 1,mats,halo,player?.avatar,kartType(player?.role).style);
      look.jet.visible = look.glow.visible = look.guard.visible = false;
      scene.add(look.root);
      lastIdentity = identity;
    }
    look.root.rotation.y += matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : .023;
    wheels([{look}]);
    renderer.render(scene,camera);
  }
  const frame = setInterval(draw,42);
  draw();
  return () => {
    clearInterval(frame);
    trackResources(scene);
    maps.forEach(map => map.dispose());
    shared.forEach(material => material.dispose());
    halo.dispose();
    renderer.dispose();
  };
}

export function createLobby(ctx) {
  const preview = document.createElement('figure');
  preview.className = 'kart-course-preview pixel-ui pixel-panel';
  const image = document.createElement('img');
  image.alt = '';
  const caption = document.createElement('figcaption');
  const title = document.createElement('strong'), summary = document.createElement('span');
  caption.append(title,summary);
  const metadata = document.createElement('small');
  const challenge = document.createElement('b');
  challenge.className = 'kart-course-challenge';
  const outline = document.createElementNS('http://www.w3.org/2000/svg','svg');
  outline.setAttribute('viewBox','0 0 100 60');
  outline.setAttribute('aria-label','코스 지도');
  const path = document.createElementNS(outline.namespaceURI,'path');
  outline.append(path);
  const kart = document.createElement('canvas');
  kart.setAttribute('aria-label','방에 연결된 첫 카트 미리보기');
  const figure = document.createElement('div');
  figure.className = 'kart-course-map';
  figure.append(outline,kart);
  caption.append(metadata,challenge,figure);
  preview.append(image,caption);
  ctx.root.append(preview);
  let release = () => {};
  try { release = previewKart(kart,() => ctx.players[0]); } catch { kart.remove(); }

  function update(options) {
    const key = Object.hasOwn(courses,options.track) ? options.track : 'mesa';
    const { name, summary:description } = courses[key];
    image.src = courseImage(key);
    title.textContent = name;
    summary.textContent = description;
    const track = createTrack(courses[key].points,courses[key]);
    const xs = [Math.min(...track.x),Math.max(...track.x)], zs = [Math.min(...track.z),Math.max(...track.z)];
    const ratio = Math.min(90/(xs[1]-xs[0]),52/(zs[1]-zs[0]));
    const points = Array.from(track.x,(x,i) => [
      50+(x-(xs[0]+xs[1])/2)*ratio,30+(track.z[i]-(zs[0]+zs[1])/2)*ratio
    ].map(value => value.toFixed(1)).join(','));
    path.setAttribute('d',`M${points.join('L')}Z`);
    const best = readBest(bestKey(key,options.laps ?? 3,options.bots));
    metadata.textContent = `${Math.round(track.length)} m  ·  ${hazards[key].join(' ')}${best === null ? '' : `  ·  최고 ${timeText(best)}`}`;
    challenge.textContent = `⚑ 배달차에 도전해요 · ${timeText(courierTarget(track,Number(options.laps ?? 3),best))}`;
  }

  update(ctx.options);
  const unsubscribe = ctx.onOptions(update);
  return { dispose() { unsubscribe(); release(); preview.remove(); } };
}
