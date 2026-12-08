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
const frame = 'M120 8H164V14H182V24H199V40H209V63H216V144H209V168H199V183H182V194H164V199H76V194H58V183H41V168H31V144H24V63H31V40H41V24H58V14H76V8Z';
const hand = 'M92 111H84V104H76V125H69V116H59V129H63V142H71V154H80V164H99V156H108V133H102V120H92Z';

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
      <path class="guide-ring-bg" d="${frame}" />
      <path class="guide-ring" d="${frame}" pathLength="100" />
      <path class="guide-grid" d="M120 18V189 M35 103H205 M72 55l96 96m0-96-96 96" />
      <g class="guide-target"><circle cx="120" cy="32" r="15"/><circle cx="120" cy="32" r="5"/><path d="M120 12v8m0 24v8m-20-20h8m24 0h8"/></g>
      <g class="guide-device">
        <g class="guide-hands">
          <path d="${hand}"/>
          <path d="${hand}" transform="translate(240 0) scale(-1 1)"/>
        </g>
        <path class="guide-frame" d="M93 42H147V47H153V160H147V165H93V160H87V47H93Z"/>
        <rect class="guide-screen" x="92" y="49" width="56" height="109"/>
        <path class="guide-glass" d="M96 55H134V63H126V71H118V79H110V87H102V95H96Z"/>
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
