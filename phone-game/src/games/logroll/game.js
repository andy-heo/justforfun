export default {
  id: 'logroll', title: '통나무 버티기',
  blurb: '기울여 버티고, 파도가 오면 톡 뛰어요!',
  players: [1, 4], pose: 'wheel', roles: null, options: [],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'turn', direction: 'left' }, { kind: 'turn', direction: 'right' }, { kind: 'flick', direction: 'up' }],
  score: { label: '버틴 시간', unit: 's', better: 'higher' },
  variant: () => 'balance-r2'
};
