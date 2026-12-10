export default {
  id: 'jumprope', title: '단체 줄넘기',
  blurb: '줄이 발밑에 오면 다 함께 뛰어요!',
  players: [1, 4], pose: 'upright', roles: null,
  options: [{ id: 'trip', name: '줄에 걸리면', default: 'retry', choices: [
    { id: 'retry', name: '다시 세어요' }, { id: 'hearts', name: '하트 세 개' }, { id: 'end', name: '여기서 끝내요' }
  ] }],
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'flick', direction: 'up' }],
  score: { label: '최고 연속 횟수 (회)', unit: 'pts', better: 'higher' },
  variant: options => options.trip === 'end' ? 'single' : options.trip === 'hearts' ? 'hearts' : 'retry'
};
