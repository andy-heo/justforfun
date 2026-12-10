export default {
  id: 'redlight',
  title: '무궁화 꽃이 피었습니다',
  blurb: '흔들어서 달려요. 술래가 돌아보면 멈춰요!',
  players: [1, 4],
  pose: 'upright',
  roles: [{ id: 'runner', name: '달려요' }, { id: 'tagger', name: '술래', limit: 1 }],
  options: [{ id: 'caught', name: '움직이면', default: 'reset', choices: [
    { id: 'reset', name: '지난 표지로 돌아가요' }, { id: 'out', name: '탈락해요' }
  ] }],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'shake', count: 3 }],
  score: { label: '달리기 점수', unit: 'pts', better: 'higher' },
  variant: options => options.caught === 'out' ? 'yard-out' : 'yard-reset'
};
