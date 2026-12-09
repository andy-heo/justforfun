export default {
  id: 'canoe', title: '카누 젓기',
  blurb: '양쪽을 번갈아 저어요. 친구와 박자를 맞춰요!',
  players: [1, 4], pose: 'wheel', roles: null, options: [],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'flick', direction: 'down' }],
  score: { label: '도착 시간', unit: 's', better: 'lower' },
  variant: () => 'river'
};
