export const courses = {
  mesa: { name: '노을 우체국', points: [[0,0],[50,0],[101,8],[123,52],[95,93],[45,87],[7,114],[-54,105],[-80,54],[-57,4]] },
  frost: { name: '빙하 관측소', points: [[0,0],[58,0],[111,29],[98,77],[54,81],[31,126],[-26,139],[-70,110],[-87,62],[-65,15]] }
};

export default {
  id: 'drive',
  title: '스파크 카트',
  blurb: '폰을 핸들처럼 돌려요. 아이템을 던지고 드리프트로 치고 나가요.',
  players: [1, 4],
  pose: 'wheel',
  roles: null,
  options: [
    { id: 'track', name: '코스', choices: Object.entries(courses).map(([id, { name }]) => ({ id, name })), default: 'mesa' },
    { id: 'laps', name: '바퀴 수', choices: ['2', '3', '4'].map(id => ({ id, name: id + '바퀴' })), default: '3' },
    { id: 'bots', name: 'AI 카트', choices: [{ id: 'fill', name: '여섯 자리 채우기' }, { id: 'off', name: '친구끼리만' }], default: 'fill' }
  ],
  calibration: [
    { kind: 'hold', seconds: .8 },
    { kind: 'turn', direction: 'left' },
    { kind: 'turn', direction: 'right' }
  ],
  score: { label: '완주 시간', unit: 's', better: 'lower' },
  variant: (options = {}) => `${options.track ?? 'mesa'}-${options.laps ?? '3'}-${options.bots ?? 'fill'}`
};
