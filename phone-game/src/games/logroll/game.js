export default {
  id: 'logroll', title: '통나무 버티기',
  blurb: '기울여 버티고, 파도가 오면 톡 뛰어요!',
  tags: ['균형', '모션'], duration: 78, controlHint: '통나무가 도는 반대쪽으로 폰을 기울이고 파도를 뛰어넘어요.',
  players: [1, 4], pose: 'wheel', roles: null, options: [],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'turn', direction: 'left' }, { kind: 'turn', direction: 'right' }, { kind: 'flick', direction: 'up' }],
  score: { label: '이긴 라운드 수', unit: 'pts', better: 'higher' },
  variant: () => 'balance-heat-wins'
};
