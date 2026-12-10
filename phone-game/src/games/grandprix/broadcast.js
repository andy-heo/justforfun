import {
  BoxGeometry, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3
} from 'three';
import { avatarIcon } from '../../platform/player-avatar.js';
import { lapText, raceOrder } from './race.js';

export function driverLabels(hud, focus, entries) {
  const mark = new Vector3();
  const labels = entries.filter((entry) => entry !== focus).map((entry) => {
    const node = document.createElement('span');
    node.className = 'gp-driver-label';
    node.hidden = true;
    node.style.setProperty('--mark', entry.player?.color ?? '#a5b8c8');
    if (entry.player) node.append(avatarIcon(entry.player.avatar));
    const label = document.createElement('b');
    label.textContent = entry.name;
    const gap = document.createElement('small');
    node.append(label, gap);
    hud.append(node);
    return { entry, node, gap };
  });
  return (camera, active, order, metresPerSample) => {
    const position = order.indexOf(focus);
    for (const { entry, node, gap } of labels) {
      const adjacent = Math.abs(order.indexOf(entry) - position) === 1;
      const distance = entry.look.model.position.distanceToSquared(camera.position);
      if (!active || distance > (entry.player ? 60 : 36) ** 2 || !entry.player && !adjacent) {
        node.hidden = true;
        continue;
      }
      mark.copy(entry.look.model.position);
      mark.y += 1.77;
      mark.project(camera);
      node.hidden = mark.z > 1 || Math.abs(mark.x) > .89 || Math.abs(mark.y) > .88;
      if (node.hidden) continue;
      node.style.left = `${50 + mark.x * 50}%`;
      node.style.top = `${50 - mark.y * 50}%`;
      const seconds = (focus.timer.distance - entry.timer.distance) * metresPerSample / Math.max(18, focus.car.speed);
      const value = adjacent && Math.abs(seconds) < 8 && focus.car.speed > 12 ? `${seconds < 0 ? '−' : '+'}${Math.abs(seconds).toFixed(1)}` : '';
      if (gap.textContent !== value) gap.textContent = value;
    }
  };
}

export function podiumView(world, order) {
  const scene = new Scene();
  scene.background = world.background;
  scene.environment = world.environment;
  scene.environmentIntensity = .85;
  scene.fog = new Fog('#43526c', 28, 72);
  scene.add(new HemisphereLight('#f0ecff', '#384561', 2));
  const light = new DirectionalLight('#ffd89e', 3.2);
  light.position.set(-7, 9, 11);
  scene.add(light);
  const accent = new DirectionalLight('#8ed9ff', 2.05);
  accent.position.set(8, 4, -10);
  scene.add(accent);
  const stands = new Group();
  const meshes = [];
  const box = (size, color, x, y, z, metalness = .31) => {
    const piece = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ color, roughness: .56, metalness }));
    piece.position.set(x, y, z);
    stands.add(piece);
    meshes.push(piece);
    return piece;
  };
  const place = [[0,1.52,.05,'#edb748'],[-5.6,.95,.67,'#9aafcb'],[5.6,.62,.91,'#b07868']];
  order.slice(0,3).forEach((entry, i) => {
    const [x, y, z, color] = place[i];
    box([5.19,y,6.75], '#202733', x, y / 2, z);
    box([5.26,.145,6.83], color, x, y, z);
    box([4.9,.075,.08], color, x, y * .74, z + 3.39);
    const car = entry.look.near.clone(true);
    car.visible = true;
    car.position.set(x, y + .11, z);
    car.rotation.y = i === 0 ? -.36 : i === 1 ? .23 : -.64;
    stands.add(car);
    const disk = new Mesh(new CylinderGeometry(.38,.38,.035,32).rotateX(Math.PI/2),
      new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .22 }));
    disk.position.set(x, y * .47, z + 3.4);
    stands.add(disk);
    meshes.push(disk);
  });
  box([300,.24,300], '#273247', 0, -.19, 0, .05);
  scene.add(stands);
  const camera = new PerspectiveCamera(40, 1, .1, 165);
  return {
    scene,
    camera,
    update(dt, width, height) {
      camera.aspect = width / height;
      camera.position.set(4.1 - Math.min(4.1, dt*.75), 7.1 - Math.min(1, dt*.19), 16.0);
      camera.lookAt(0, 1.32, 0);
      camera.updateProjectionMatrix();
    },
    dispose() { for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); } }
  };
}

export function finishBoard(order, circuit, laps, report, early) {
  const root = document.createElement('section');
  root.className = 'gp-finale';
  const winner = order[0];
  root.innerHTML = `<header><div><small>${circuit.name} · ${laps}바퀴</small><h1>${early ? '현재 순위' : '체커기'}</h1><b></b></div><button class="pixel-button" data-tone="primary" type="button">기록 보기</button></header>
    <div class="gp-finale-cards"></div><details class="gp-classification pixel-panel"><summary>모든 순위와 랩 기록을 봐요</summary><ol></ol></details>`;
  root.querySelector('button').onclick = report;
  const firstHuman = order.find((entry) => entry.player);
  if (early) {
    const { rank, pace } = standing(firstHuman, order);
    root.querySelector('header b').textContent = `${firstHuman.name} · ${order.length}대 중 ${rank}위 · ${pace}`;
  }
  const fastest = order.filter((entry) => entry.timer.best !== null).sort((a,b) => a.timer.best - b.timer.best)[0];
  order.slice(0,3).forEach((entry, i) => {
    const card = document.createElement('article');
    card.className = 'gp-finale-card';
    card.style.setProperty('--driver', entry.player?.color ?? entry.team.accent);
    card.dataset.rank = i + 1;
    const title = document.createElement('strong');
    if (entry.player) title.append(avatarIcon(entry.player.avatar));
    title.append(entry.name);
    const time = document.createElement('time');
    const gap = entry.finishedAt != null && winner.finishedAt != null ? entry.finishedAt - winner.finishedAt : null;
    time.textContent = gap === null ? '미완주' : i === 0 ? lapText(entry.finishedAt) : `+${gap.toFixed(2)}초`;
    const lap = document.createElement('small');
    lap.textContent = entry.timer.best === null ? entry.team.name : `최고 랩 ${lapText(entry.timer.best)}`;
    if (fastest === entry) { lap.className = 'gp-fastest'; lap.textContent = `◆ ${lap.textContent}`; }
    const rank = document.createElement('b');
    rank.textContent = `${i + 1}`;
    card.append(rank, title, time, lap);
    root.querySelector('.gp-finale-cards').append(card);
  });
  for (const [i, entry] of order.entries()) {
    const row = document.createElement('li');
    row.style.setProperty('--slot', entry.player?.color ?? entry.team.accent);
    row.innerHTML = '<b></b><span></span><small></small><time></time>';
    row.children[0].textContent = i + 1;
    row.children[1].textContent = entry.name;
    row.children[2].textContent = entry.finishPlace === null ? '미완주' : lapText(entry.finishedAt);
    row.children[3].textContent = lapText(entry.timer.best);
    if (entry === fastest) row.children[3].className = 'gp-fastest';
    root.querySelector('ol').append(row);
    if (entry.raceLaps?.length) {
      const laps = document.createElement('p');
      laps.className = 'gp-lap-splits';
      laps.textContent = entry.raceLaps.map((time, lap) => `${lap + 1}랩 ${lapText(time)}`).join('  ·  ');
      row.append(laps);
    }
  }
  return root;
}

export function standing(entry, entries) {
  const order = raceOrder(entries);
  const winner = order[0];
  const rank = order.indexOf(entry) + 1;
  const gap = entry.finishedAt != null && winner.finishedAt != null ? entry.finishedAt - winner.finishedAt : null;
  const pace = entry.timer.best === null ? '유효 랩 없이 종료했어요' : `최고 랩 ${lapText(entry.timer.best)}`;
  return { rank, gap, pace };
}
