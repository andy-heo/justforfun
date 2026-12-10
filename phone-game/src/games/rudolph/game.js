import { utcDay } from './course.js';

export default {
  id: 'rudolph',
  title: '가장 빠른 루돌프',
  blurb: '오로라 아래를 달려요. 뛰고 숙여서 친구보다 오래 버텨요!',
  players: [1, 4],
  tags: ['러너', '반응 속도', '파티'],
  duration: 210,
  controlHint: '폰을 위로 튕기거나 아래로 내려요. 화면을 위아래로 밀어도 돼요.',
  pose: 'upright',
  roles: null,
  options: [{ id: 'route', name: '코스', default: 'race', choices: [
    { id: 'race', name: '매번 다른 경주' }, { id: 'daily', name: '오늘의 눈길' }
  ] }],
  calibration: [
    { kind: 'hold', seconds: .9 },
    { kind: 'flick', direction: 'up' },
    { kind: 'flick', direction: 'down' }
  ],
  score: { label: '생존 시간', unit: 's', better: 'higher' },
  variant: (options) => options?.route === 'daily' ? `daily-${utcDay()}` : 'default'
};
