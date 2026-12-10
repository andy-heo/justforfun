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
  controlHint: '폰을 화면에 겨누고 눌러요. 열 번 흔들어 재장전해요.',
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
