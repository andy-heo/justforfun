import { newRack, HEAD } from './lane.js';
import { clamp } from './swing.js';
import { swing } from './tuning.js';

export const BALLS = {
  classic: { name: '밸런스', speed: 1, hook: 1, color: '#aeeff7' },
  glide: { name: '훅', speed: .93, hook: 1.55, color: '#e3a0f1' },
  power: { name: '파워', speed: 1.10, hook: .60, color: '#ffbf88' }
};
const oil = [
  { name: '중앙 오일', target: 0, hook: 1 },
  { name: '오른쪽 오일', target: -.027, hook: 1.18 },
  { name: '짧은 오일', target: .025, hook: 1.25 }
];
export const oilFor = frame => oil[frame % oil.length];
export const bandFor = (frame, streak) => ({
  center: [.73,.79,.68][frame%3], width: Math.max(.035,.11-streak*.018)
});
export function touchSpeed(power, frame, streak) {
  const band = bandFor(frame,streak);
  const error = Math.min(.55,Math.abs(power-band.center));
  return swing.minSpeed + (swing.maxSpeed-swing.minSpeed)*clamp((8.05-swing.minSpeed)/(swing.maxSpeed-swing.minSpeed)-error*1.05,0,1);
}
export const touchHook = drag => clamp(drag / 80, -1, 1);
export function fittedShot(shot, id, frame, touch) {
  const ball = BALLS[id] ?? BALLS.classic;
  const pattern = oilFor(frame);
  return { ...shot, aim:shot.aim + (touch ? Math.atan2(pattern.target,HEAD) : 0),
    speed:shot.speed*ball.speed, hook:shot.hook*ball.hook*pattern.hook };
}
const layouts = [[4],[6,9],[1,3,6]];
export const trickName = round => ['한가운데 5번 핀','7–10 스플릿','왼쪽 계단'][round];
export const trickRack = round => newRack().filter((_,index)=>layouts[round].includes(index));
export function trickStars(pins, available) {
  return pins===available ? 3 : pins>0 ? (pins*2>=available ? 2 : 1) : 0;
}
