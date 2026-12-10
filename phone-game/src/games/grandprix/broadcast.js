import {
  BoxGeometry, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3
} from 'three';
import { avatarIcon } from '../../platform/player-avatar.js';
import { lapText, raceOrder, trackLimitText } from './race.js';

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

export function podiumView(world, drivers) {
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
  drivers.forEach((entry, index) => {
    const x = (index - (drivers.length - 1) / 2) * 5.75;
    const y = Math.max(.66, 1.52 - index * .34);
    const color = entry.player.color;
    box([5.23,y,6.95], '#202733', x, y / 2, 0);
    box([5.26,.145,7.02], color, x, y, 0);
    box([4.9,.075,.08], color, x, y * .74, 3.52).material.emissive.set(color);
    const car = entry.look.near.clone(true);
    car.visible = true;
    car.position.set(x, y + .11, 0);
    car.rotation.y = -.31;
    stands.add(car);
    const disk = new Mesh(new CylinderGeometry(.29,.29,.035,24).rotateX(Math.PI/2),
      new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .35 }));
    disk.position.set(x, y * .44, 3.51);
    stands.add(disk);
    meshes.push(disk);
  });
  box([300,.24,300], '#273247', 0, -.19, 0, .05);
  const span = Math.max(25, drivers.length * 7.2);
  box([span,6.3,.35], '#172642', 0, 2.68, -8.65, .12);
  for (let i = 0; i < 10; i++) {
    const x = (i - 4.5) * span / 10;
    box([span / 10 - .13,5.85,.17], i % 2 ? '#273452' : '#1b2743', x, 2.68, -8.38);
  }
  for (const y of [1.15, 4.8, 5.72]) {
    const rail = box([span,.065,.04], '#91b9e8', 0, y, -8.27);
    rail.material.emissive.set('#91b9e8').multiplyScalar(y > 5 ? .7 : .19);
  }
  for (const side of [-1, 1]) {
    const x = side * (drivers.length * 2.85 + 1);
    box([.18,8,.3], '#273044', x, 4, -4.8);
    const lightBar = box([.11,5.9,.04], '#b9e6ff', x, 4.67, -4.63);
    lightBar.material.emissive.set('#96cfff').multiplyScalar(2);
  }
  scene.add(stands);
  const camera = new PerspectiveCamera(40, 1, .1, 165);
  return {
    scene,
    camera,
    update(dt, width, height) {
      camera.aspect = width / height;
      const distance = Math.max(12.4, (drivers.length * 9.1 + 3) / camera.aspect);
      camera.position.set(Math.max(0, .82 - dt * .22), 4.9 + distance * .10, distance);
      camera.lookAt(0, 1.55, 0);
      camera.updateProjectionMatrix();
    },
    dispose() { for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); } }
  };
}

export function finishBoard(order, drivers, circuit, laps, progressText, report) {
  const root = document.createElement('section');
  root.className = 'gp-finale';
  root.style.setProperty('--count', drivers.length);
  const firstHuman = drivers[0];
  const completed = firstHuman.finishedAt !== null;
  root.style.setProperty('--winner', completed ? firstHuman.player.color : '#b9cdf1');
  root.innerHTML = '<header><div><small></small><h1></h1><p></p></div>' +
    '<button class="pixel-button" data-tone="primary" type="button">기록 보기</button></header>' +
    '<div class="gp-finale-cards"></div><details class="gp-classification pixel-panel">' +
    '<summary>전체 순위와 랩 기록</summary><div class="gp-classification-label" aria-hidden="true">' +
    '<span>순위</span><span>드라이버</span><span>완주 시간 / 진행</span><span>최고 랩</span></div><ol></ol></details>';
  root.querySelector('header small').textContent = circuit.name + ' · ' + laps + '바퀴 · ' +
    (completed ? '체커기' : '종료 시 순위');
  const headline = root.querySelector('h1');
  headline.append(avatarIcon(firstHuman.player.avatar), firstHuman.name +
    (completed ? firstHuman.finishPlace === 1 ? ' 님이 우승했어요!' : ' 님이 방 1위예요!' : ' 님이 가장 앞섰어요'));
  root.querySelector('header p').textContent = completed && order[0] !== firstHuman ?
    '서킷 선두 · ' + order[0].name + '  ' + lapText(order[0].finishedAt) : '';
  root.querySelector('button').onclick = report;

  if (completed) {
    const confetti = document.createElement('div');
    confetti.className = 'gp-confetti';
    confetti.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 58; i++) {
      const piece = document.createElement('i');
      piece.style.cssText = '--x:' + (i * 31 % 99) + '%;--fall:' + (.95 + i * 13 % 29 / 10) + 's;--wait:' +
        (-.28 + i * 7 % 10 / 34) + 's;--tilt:' + (i * 21 % 180) + 'deg';
      confetti.append(piece);
    }
    root.append(confetti);
  }

  const fastest = order.filter((entry) => entry.timer.best !== null).sort((a,b) => a.timer.best - b.timer.best)[0];
  for (const entry of drivers) {
    const { rank, gap } = standing(entry, order);
    const card = document.createElement('article');
    card.className = 'gp-finale-card';
    card.style.setProperty('--driver', entry.player.color);
    card.innerHTML = '<div><strong></strong><b></b></div><p><time></time><span></span></p><small></small>';
    card.querySelector('strong').append(avatarIcon(entry.player.avatar), entry.name);
    card.querySelector('b').textContent = rank + '위';
    card.querySelector('time').textContent = gap === null ? progressText(entry) : lapText(entry.finishedAt);
    card.querySelector('p span').textContent = gap === null ? order.length + '대 중 ' + rank + '위' :
      gap === 0 ? '서킷 선두' : '선두 +' + gap.toFixed(2) + '초';
    const best = card.querySelector('small');
    best.textContent = entry.timer.best === null ? entry.team.name : '최고 랩 · ' + lapText(entry.timer.best);
    if (fastest === entry) best.className = 'gp-fastest';
    if (entry.timer.penalty) {
      const penalty = document.createElement('small');
      penalty.className = 'gp-penalty';
      penalty.textContent = trackLimitText(entry.timer.penalty);
      card.append(penalty);
    }
    root.querySelector('.gp-finale-cards').append(card);
  }

  for (const [i, entry] of order.entries()) {
    const row = document.createElement('li');
    row.style.setProperty('--slot', entry.player?.color ?? entry.team.accent);
    row.innerHTML = '<b></b><span></span><small></small><time></time>';
    row.children[0].textContent = i + 1;
    if (entry.player) row.children[1].append(avatarIcon(entry.player.avatar));
    row.children[1].append(entry.name, entry.player ? '' : ' · AI');
    if (entry.timer.penalty) {
      const penalty = document.createElement('small');
      penalty.className = 'gp-penalty';
      penalty.textContent = trackLimitText(entry.timer.penalty);
      row.children[1].append(penalty);
    }
    row.children[2].textContent = entry.finishPlace === null ? progressText(entry) : lapText(entry.finishedAt);
    row.children[3].textContent = lapText(entry.timer.best);
    if (entry === fastest) row.children[3].className = 'gp-fastest';
    root.querySelector('ol').append(row);
    if (entry.raceLaps?.length) {
      const lapSplits = document.createElement('p');
      lapSplits.className = 'gp-lap-splits';
      lapSplits.textContent = entry.raceLaps.map((time, lap) => (lap + 1) + '랩 ' + lapText(time)).join('  ·  ');
      row.append(lapSplits);
    }
  }
  return root;
}

export function standing(entry, entries) {
  const order = raceOrder(entries);
  const winner = order[0];
  const rank = order.indexOf(entry) + 1;
  const gap = entry.finishedAt != null && winner.finishedAt != null ? entry.finishedAt - winner.finishedAt : null;
  return { rank, gap };
}
