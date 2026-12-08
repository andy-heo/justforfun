// 게임 화면이 방을 열 때 공통으로 하는 일: 방 코드 정하기, QR 카드와 안내 문구 띄우기.

import qrcode from 'qrcode-generator';
import { isRoomCode, makeRoomCode, normalizeRoomCode } from './protocol.js';
import './room.css';

// game: 폰 컨트롤러가 어떤 버튼 배치를 보여 줄지 ('drive' 또는 'lab')
// other: 카드 아래에 둘 다른 화면 링크 { href, label }
export function openRoom(game, other) {
  // 방 코드는 주소의 # 뒤에 둔다. 새로 고침해도 같은 방이 유지돼서 폰이 다시 붙는다.
  let room = normalizeRoomCode(location.hash.slice(1));
  if (!isRoomCode(room)) {
    room = makeRoomCode();
    history.replaceState(null, '', `#${room}`);
  }

  const address = new URL('/pad/sensors.html', location.origin);
  address.searchParams.set('r', room);
  address.searchParams.set('g', game);
  const code = qrcode(0, 'M');
  code.addData(address.href);
  code.make();

  const card = document.createElement('section');
  card.className = 'join';
  card.setAttribute('aria-label', '폰 연결');
  card.innerHTML = `
    <p class="join-title">폰 카메라로 QR을 찍어 주세요</p>
    <div class="qr">${code.createSvgTag({ cellSize: 8, margin: 0, scalable: true })}</div>
    <p class="join-code">방 코드 <strong></strong></p>
    <p class="join-address"></p>`;
  card.querySelector('strong').textContent = room;
  card.querySelector('.join-address').textContent = address.href.replace(/^https?:\/\//, '');
  if (other) {
    const link = document.createElement('a');
    link.className = 'join-other';
    link.href = other.href;
    link.textContent = other.label;
    card.append(link);
  }

  const notice = document.createElement('p');
  notice.className = 'notice';
  notice.setAttribute('role', 'status');
  document.body.append(card, notice);

  const localOnly = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const idle = localOnly
    ? '지금 주소는 이 컴퓨터에서만 열려요. 폰으로 하려면 배포한 https 주소에서 이 화면을 열어 주세요.'
    : '';
  function say(text) {
    notice.textContent = text;
    notice.hidden = !text;
  }
  say(idle);

  return {
    room,
    // 폰이 붙으면 QR 카드를 구석으로 치운다.
    dock(docked) {
      card.classList.toggle('docked', docked);
    },
    // HostLink의 status 알림을 그대로 넘기면 된다.
    status({ relay, fatal }) {
      if (fatal === 'replaced') say('같은 방이 다른 창에서 열려서 이 화면은 연결이 끊겼어요.');
      else say(relay ? idle : '중계 서버에 연결하는 중이에요…');
    }
  };
}
