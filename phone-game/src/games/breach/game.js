export const difficultyChoices = [
  { id: 'easy', name: '쉬움 · 실드 3회' },
  { id: 'normal', name: '보통 · 실드 2회' },
  { id: 'hard', name: '어려움 · 실드 1회' }
];

const variant = (options) => difficultyChoices.find(({ id }) => id === options?.difficulty)?.id ?? 'normal';

export default {
  id: 'breach',
  title: '타워 브리치',
  blurb: '폰을 겨누고 눌러요. 구조팀과 함께 타워를 옥상까지 되찾아요.',
  players: [1, 4],
  pose: 'gun',
  roles: [{ id: 'rescue', name: '구조대원', roleHint: '쓰러진 친구를 겨누고 길게 눌러 일으켜요.' }],
  tags: ['협동', '슈팅'],
  duration: 80,
  controlHint: '폰 윗부분을 화면으로 향해 겨누고 눌러요. 탄창은 자동으로 채워져요.',
  options: [{ id: 'difficulty', name: '난이도', choices: difficultyChoices, default: 'normal' }],
  calibration: [
    { kind: 'hold', seconds: .7 },
    { kind: 'aim-center', seconds: .65 },
    { kind: 'tap' }
  ],
  score: { label: '작전 점수', unit: 'pts', better: 'higher' },
  variant
};
