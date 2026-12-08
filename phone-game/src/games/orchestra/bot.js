// 시연용 연주자: 사람처럼 가끔 틀리고 박자가 조금씩 흔들려요.
import { makeRandom } from './dsp.js';

// 사람이 칠 음표마다 {i, dt} (dt=null이면 놓침)를 미리 정해 둬요.
export function planBot(notes, { skill = .92, jitter = .03, seed = 1 } = {}) {
  const random = makeRandom(seed);
  const gauss = () => (random() + random() + random() - 1.5) * 2;
  const plan = [];
  for (const note of notes) {
    if (note.auto) continue;
    plan.push({ i: note.i, dt: random() < skill ? gauss() * jitter : null });
  }
  return plan;
}
