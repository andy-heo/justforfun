import { CIRCUITS, TEAMS, circuitFor } from './tuning.js';
import { GRID_MODES } from './race.js';

export default {
  id: 'grandprix',
  title: '포뮬러 그랑프리',
  blurb: '팀과 머신을 골라요. 폰을 핸들처럼 돌려 결승선을 노려요.',
  tags: ['레이싱', '분할 화면'],
  duration: 120,
  controlHint: '폰을 핸들처럼 기울여요. 오른손으로 가속하고 왼손으로 브레이크를 밟아요.',
  players: [1, 4],
  pose: 'wheel',
  roles: TEAMS.map(({ id, name, livery }) => ({ id, name, limit: 2, roleHint: livery })),
  options: [
    { id: 'track', name: '서킷', choices: CIRCUITS.map(({ id, name, profile }) => ({ id, name: `${name} · ${profile}` })), default: 'glassline' },
    { id: 'laps', name: '바퀴 수', choices: [{ id: 'auto', name: '자동 · 4명이면 3바퀴, 그 외 2바퀴' }, ...[1, 2, 3, 5].map((laps) => ({ id: String(laps), name: `${laps}바퀴` }))], default: 'auto' },
    { id: 'start', name: '출발 방식', choices: GRID_MODES, default: 'random' },
    { id: 'grid', name: 'AI 참가', choices: [{ id: 'none', name: '없어요' }, { id: 'few', name: '3대' }, { id: 'full', name: '12대까지 채워요' }], default: 'full' }
  ],
  calibration: [{ kind: 'hold', seconds: .8 }, { kind: 'turn', direction: 'left' }, { kind: 'turn', direction: 'right' }],
  score: { label: '최고 랩 타임', unit: 'ms', better: 'lower' },
  variant: (options) => circuitFor(options?.track).id
};
