export default {
  id: 'canoe', title: '카누 젓기',
  blurb: '양쪽을 번갈아 저어요. 친구와 박자를 맞춰요!',
  tags: ['협동', '모션'], duration: 82, controlHint: '폰을 왼쪽이나 오른쪽으로 기울인 채 아래로 톡 저어요.',
  players: [1, 4], pose: 'wheel', roles: [{ id: 'teal', name: '청록 카누', limit: 2, roleHint: '같은 카누에서 반대쪽을 번갈아 저어요.' }, { id: 'gold', name: '금빛 카누', limit: 2, roleHint: '같은 카누에서 반대쪽을 번갈아 저어요.' }],
  options: [{ id: 'river', name: '물길', default: 'river', choices: [
    { id: 'river', name: '잔잔한 물길' }, { id: 'rapids', name: '급류' }, { id: 'canyon', name: '협곡' }
  ] }],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'turn', direction: 'left' }, { kind: 'turn', direction: 'right' }, { kind: 'flick', direction: 'down' }],
  score: { label: '경주 점수', unit: 'pts', better: 'higher' },
  variant: options => 'sprint-' + (options.river ?? 'river')
};
