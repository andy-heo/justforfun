export default {
  id: 'rudolph',
  title: '가장 빠른 루돌프',
  blurb: '오로라 아래를 달려요. 뛰고 숙여서 친구보다 오래 버텨요!',
  players: [1, 4],
  pose: 'upright',
  roles: null,
  options: [],
  calibration: [
    { kind: 'hold', seconds: .9 },
    { kind: 'flick', direction: 'up' },
    { kind: 'flick', direction: 'down' }
  ],
  score: { label: '생존 시간', unit: 's', better: 'higher' },
  variant: () => 'default'
};
