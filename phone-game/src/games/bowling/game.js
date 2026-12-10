const toggle = (id, name, initial) => ({ id, name, default: initial, choices: [
  { id: 'off', name: '꺼요' }, { id: 'on', name: '켜요' }
] });
export default {
  id: 'bowling', title: '미드나이트 볼링',
  blurb: '엄지를 떼는 순간, 스윙이 공의 속도와 방향을 정해요.',
  players: [1, 4], pose: 'upright', roles: null,
  options: [
    { id: 'frames', name: '프레임', default: '10', choices: [{ id: '10', name: '10 프레임' }, { id: '5', name: '5 프레임' }] },
    toggle('bumpers', '범퍼', 'off'), toggle('nudge', '굴러가는 공 보정 · 살짝 기울여요', 'on'),
    { id: 'lighting', name: '레인 조명', default: 'classic', choices: [{ id: 'classic', name: '미드나이트' }, { id: 'neon', name: '네온 모드' }] }
  ],
  calibration: [{ kind: 'hold', seconds: 1 }],
  score: { label: '총점', unit: 'pts', better: 'higher' },
  variant: (o = {}) => `${o.frames === '5' ? 5 : 10}-${o.bumpers === 'on' ? 'on' : 'off'}`
};
