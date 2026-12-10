// 기록을 요청할 때는 실행에서 정한 인원별 대결 방식을 써요.
let automaticMode = 'solo';

export function setAutomaticMode(mode) {
  automaticMode = mode;
}

export default {
  id: 'duel',
  title: '물빛 아레나',
  blurb: '가드를 읽고 푹신한 칼을 휘둘러요. 상대를 물 위 경기장 밖으로 밀어내요!',
  tags: ['대결', '모션', '파티'],
  duration: 100,
  controlHint: '폰을 꽉 잡고 가볍게 휘둘러요. 센서 없이 버튼으로도 할 수 있어요.',
  players: [1, 4],
  pose: 'upright',
  roles: null,
  options: [
    { id: 'mode', name: '대결 방식', default: 'auto', choices: [
      { id: 'auto', name: '인원에 맞춰요' }, { id: 'solo', name: '혼자 도전' },
      { id: 'duel', name: '선승제 대결' }, { id: 'ladder', name: '라운드 로빈' }
    ] },
    { id: 'length', name: '두 명이 대결할 때', default: '3', choices: [
      { id: '3', name: '3판 2선승' }, { id: '5', name: '5판 3선승' }
    ] }
  ],
  // 회전 속도가 필요한 보정은 게임 화면에서 함께 진행해요.
  calibration: [],
  score: { label: '아레나 점수', unit: 'pts', better: 'higher' },
  variant: (options) => {
    const mode = !options.mode || options.mode === 'auto' ? automaticMode : options.mode;
    return mode === 'solo' ? 'solo-streak' : mode === 'ladder' ? 'round-robin' : mode;
  }
};
