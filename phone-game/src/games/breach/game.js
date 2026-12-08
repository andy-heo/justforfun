export const difficultyChoices = [
  { id: 'easy', name: '쉬움' },
  { id: 'normal', name: '보통' },
  { id: 'hard', name: '어려움' }
];

const variant = (options) => difficultyChoices.find(({ id }) => id === options?.difficulty)?.id ?? 'normal';

export default {
  id: 'breach',
  title: '타워 브리치',
  blurb: '폰을 겨누고 눌러요. 구조팀과 함께 타워를 옥상까지 되찾아요.',
  players: [1, 4],
  pose: 'gun',
  roles: null,
  options: [{ id: 'difficulty', name: '난이도', choices: difficultyChoices, default: 'normal' }],
  calibration: [
    { kind: 'hold', seconds: .7 },
    { kind: 'aim-center', seconds: .65 },
    { kind: 'shake', count: 3 },
    { kind: 'tap' }
  ],
  score: { label: '작전 점수', unit: 'pts', better: 'higher' },
  variant
};
