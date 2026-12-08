import { element } from './ui.js';

const arrows = {
  right: ['M161 59 Q215 71 209 125', 'M202 113l7 12 10-10'],
  left: ['M79 59 Q25 71 31 125', 'M21 115l10 10 7-12'],
  up: ['M187 132 Q215 96 188 62', 'M187 75l1-13 13 4'],
  down: ['M188 62 Q215 96 187 132', 'M189 119l-2 13 13-4'],
  shake: ['M39 102H17 M201 102H223', 'M26 93l-9 9 9 9m188-18 9 9-9 9'],
  aim: ['M120 90 V51', 'M114 60l6-9 6 9'],
  swipeRight: ['M80 105 H156', 'M146 95l10 10-10 10'],
  swipeLeft: ['M156 105 H80', 'M90 95l-10 10 10 10'],
  swipeUp: ['M120 146 V69', 'M111 79l9-10 9 10'],
  swipeDown: ['M120 69 V146', 'M111 136l9 10 9-10']
};

export function guide(pose, step, progress = 0) {
  const node = element('div', 'cal-guide');
  node.dataset.pose = step.kind === 'aim-center' ? 'gun' : pose;
  node.dataset.motion = step.kind;
  node.dataset.direction = step.direction ?? '';
  const direction = step.kind === 'swipe'
    ? 'swipe' + step.direction[0].toUpperCase() + step.direction.slice(1)
    : step.kind === 'aim-center' ? 'aim'
      : step.kind === 'shake' ? 'shake' : step.direction;
  node.innerHTML = `
    <svg viewBox="0 0 240 207" aria-hidden="true">
      <circle class="guide-ring-bg" cx="120" cy="103" r="97" />
      <circle class="guide-ring" cx="120" cy="103" r="97" pathLength="100" transform="rotate(-90 120 103)" />
      <path class="guide-grid" d="M120 18V189 M35 103H205 M72 55l96 96m0-96-96 96" />
      <g class="guide-target"><circle cx="120" cy="32" r="15"/><circle cx="120" cy="32" r="5"/><path d="M120 12v8m0 24v8m-20-20h8m24 0h8"/></g>
      <g class="guide-device">
        <g class="guide-hands">
          <path d="M92 109c-7-10-14-8-16-3-2 5 1 11 0 14l-8-11c-7-8-15-1-12 5l12 25c4 9 11 13 15 21l8 9 21-14-11-31z"/>
          <path d="M148 109c7-10 14-8 16-3 2 5-1 11 0 14l8-11c7-8 15-1 12 5l-12 25c-4 9-11 13-15 21l-8 9-21-14 11-31z"/>
        </g>
        <rect class="guide-frame" x="87" y="42" width="66" height="123" rx="14"/>
        <rect class="guide-screen" x="92" y="47" width="56" height="113" rx="10"/>
        <path class="guide-glass" d="M96 70V58q0-7 9-7h30L96 114z"/>
        <path class="guide-notch" d="M112 52h16m-13 101h10"/>
        <path class="guide-cross" d="M112 103h16m-8-8v16"/>
      </g>
      <path class="guide-arrow" d="${arrows[direction]?.[0] ?? ''}"/>
      <path class="guide-arrowhead" d="${arrows[direction]?.[1] ?? ''}"/>
      <circle class="guide-touch" cx="120" cy="103" r="12"/>
    </svg>`;
  updateGuide(node, progress);
  return node;
}

export function updateGuide(node, progress, status) {
  node.querySelector('.guide-ring').style.strokeDashoffset = 100 * (1 - progress);
  node.dataset.status = status ?? '';
}
