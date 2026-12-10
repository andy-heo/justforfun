export default {
  id: 'jumprope', title: '단체 줄넘기',
  blurb: '줄이 발밑에 오면 다 함께 뛰어요!',
  tags: ['리듬', '모션'], duration: 76, controlHint: '줄이 발밑에 올 때 모두 함께 폰을 위로 톡 들어요.',
  players: [1, 4], pose: 'upright', roles: null,
  options: [{ id: 'trip', name: '줄에 걸리면', default: 'hearts', choices: [
    { id: 'retry', name: '다시 세어요 · 끝까지 연습해요' }, { id: 'hearts', name: '하트 세 개 · 세 번 도전해요' }, { id: 'end', name: '여기서 끝내요 · 한 번만 도전해요' }
  ] }],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'flick', direction: 'up' }],
  score: { label: '최고 연속 횟수 (회)', unit: 'pts', better: 'higher' },
  variant: options => options.trip === 'end' ? 'single' : options.trip === 'hearts' ? 'hearts' : 'retry'
};
