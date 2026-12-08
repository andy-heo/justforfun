export default {
  id: 'drive',
  title: '폰 핸들 서킷',
  blurb: '폰을 핸들처럼 돌려서 달려요. 세 바퀴 중 가장 빠른 기록에 도전해요.',
  players: [1, 4],
  pose: 'wheel',
  roles: null,
  options: [],
  calibration: [
    { kind: 'hold', seconds: .8 },
    { kind: 'turn', direction: 'left' },
    { kind: 'turn', direction: 'right' }
  ],
  score: { label: '가장 빠른 바퀴', unit: 's', better: 'lower' },
  variant: () => 'default'
};
