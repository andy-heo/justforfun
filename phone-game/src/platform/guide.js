import { element } from './ui.js';
import { turnDegrees } from './guide-motion.js';
import { loadChunk } from './build-recovery.js';

const motion = {
  left: 'M128 46 Q89 17 47 48 M48 34l-1 14 15-1',
  right: 'M47 46 Q87 17 129 48 M128 34l1 14-15-1',
  up: 'M138 99 Q153 76 138 51 M136 63l2-12 12 3',
  down: 'M138 51 Q153 76 138 99 M136 87l2 12 12-3',
  shake: 'M21 78h28 M31 68 21 78l10 10 M131 78h27 M148 68l10 10-10 10',
  aim: 'M87 78V57 M78 66l9-9 9 9',
  swipeLeft: 'M105 83H68 M78 74 68 83l10 9',
  swipeRight: 'M68 83h37 M95 74l10 9-10 9',
  swipeUp: 'M87 103V66 M78 76l9-10 9 10',
  swipeDown: 'M87 66v37 M78 93l9 10 9-10'
};
const captions = {
  hold: '잠깐 그대로', turn: `약 ${Math.round(turnDegrees)}° 돌려요`, 'aim-center': '폰 끝을 화면 가운데로',
  shake: '좌우로 빠르게', tap: '한 번 톡', swipe: '화면을 길게 밀어요', flick: '폰 끝을 빠르게'
};

function illustration() {
  return `<svg class="guide-still" viewBox="0 0 174 144" aria-hidden="true">
    <g class="still-monitor">
      <rect x="52" y="19" width="70" height="40" rx="3" fill="#384759" stroke="#a9bdd7"/>
      <path d="M87 59v8m-15 1h30m-15-38v13m-7-6h14" stroke="#bcecff" stroke-width="2"/>
    </g>
    <ellipse cx="87" cy="118" rx="39" ry="9" fill="#0b1220" opacity=".55"/>
    <g class="still-pose">
      <path class="still-hand" d="M98 111Q108 102 109 86l3-17q3-6 7-2l6 20q4 16-6 34l-10 10-14-7Z" fill="#bf8a70"/>
      <path class="still-wheel-hand" d="M77 108Q64 100 65 80l-3-12q-3-5-8 2l-5 18q-3 16 7 32l12 10 14-7Z" fill="#bf8a70"/>
      <rect x="65" y="23" width="47" height="91" rx="8" fill="#56657a" stroke="#adc1d8" stroke-width="2"/>
      <rect x="68" y="26" width="41" height="84" rx="6" fill="#17243c"/>
      <path d="M71 32h34v15L71 76Z" fill="#6885a8" opacity=".31"/>
      <path d="M83 30h11m-12 75h13" stroke="#95abc7" stroke-linecap="round"/>
      <path d="M112 46v11m-47-16v8m0 5v7" stroke="#bcc9d9" stroke-linecap="round"/>
      <path class="still-hand" d="M120 94q-9-11-23-13q-7 0-8 4q-1 4 9 8l9 9" fill="#cf9d82"/>
    </g>
  </svg>`;
}

export function poseIllustration(pose) {
  const node = element('div', 'pose-illustration');
  node.dataset.pose = pose;
  node.innerHTML = illustration();
  return node;
}

export function guide(pose, step, progress = 0, { read, color } = {}) {
  const node = element('div', 'cal-guide');
  const effective = step.kind === 'aim-center' ? 'gun' : pose;
  node.dataset.pose = effective;
  node.dataset.motion = step.kind;
  node.dataset.direction = step.direction ?? '';
  const direction = step.kind === 'swipe'
    ? 'swipe' + step.direction[0].toUpperCase() + step.direction.slice(1)
    : step.kind === 'aim-center' ? 'aim' : step.kind === 'shake' ? 'shake' : step.direction;
  const hint = captions[step.kind];
  node.innerHTML = `
    <div class="guide-model">
      <div class="guide-target-view">${illustration()}
        <svg class="guide-motion" viewBox="0 0 174 144" aria-hidden="true">
          <path d="${motion[direction] ?? ''}"/>
          <circle class="guide-touch" cx="87" cy="83" r="8"/>
        </svg>
      </div>
      <div class="guide-twin-view">
        <p class="guide-no-sensor">센서 값을<br>기다리고 있어요</p>
        <p class="guide-no-webgl">폰을 그림과 같이<br>잡아 주세요</p>
      </div>
      <canvas aria-hidden="true"></canvas>
      <svg class="guide-progress" viewBox="0 0 36 36" aria-hidden="true">
        <circle class="guide-ring-bg" cx="18" cy="18" r="14"/>
        <circle class="guide-ring" cx="18" cy="18" r="14" pathLength="100"/>
      </svg>
    </div>
    <div class="guide-labels"><span><strong>따라 할 자세</strong><span>${hint}</span></span><strong>내 폰</strong></div>`;
  updateGuide(node, progress);
  loadChunk(() => import('./guide-scene.js')).then(({ attachGuide }) => attachGuide(node, effective, step, read, color)).catch(() => {});
  return node;
}

export function updateGuide(node, progress, status) {
  node.querySelector('.guide-ring').style.strokeDashoffset = 100 * (1 - progress);
  node.dataset.status = status ?? '';
}
