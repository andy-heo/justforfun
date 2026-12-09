export default {
  id: 'golf',
  title: '솔바람 골프',
  blurb: '폰을 클럽처럼 잡고 아홉 홀에 도전해요.',
  players: [1, 4],
  pose: 'upright',
  roles: null,
  options: [
    { id: 'holes', name: '홀 수', default: '3', choices: ['3', '6', '9'].map(id => ({ id, name: id + '홀' })) },
    { id: 'wind', name: '바람', default: 'on', choices: [{ id: 'off', name: '꺼요' }, { id: 'on', name: '켜요' }] }
  ],
  calibration: [{ kind: 'hold', seconds: .8 }],
  score: { label: '파 대비 타수', unit: 'pts', better: 'lower' },
  variant: options => 'pine-bay-' + (options.holes ?? '3')
}
