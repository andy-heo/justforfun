import { courses } from './courses.js';
import { kartTypes } from './garage.js';

export { courses };

if (typeof document !== 'undefined') {
  const previews = {
    comet:new URL('./assets/kart-comet.webp',import.meta.url),
    dart:new URL('./assets/kart-dart.webp',import.meta.url),
    spool:new URL('./assets/kart-spool.webp',import.meta.url)
  };
  for (const [id,url] of Object.entries(previews)) {
    document.documentElement.style.setProperty(`--spark-${id}-art`,`url("${url.href}")`);
  }
  import('./garage-ui.css');
  try {
    if (sessionStorage.getItem('quest-spark-kart-results')) {
      import('./race-results.js').then(({ recoverRaceResults }) => recoverRaceResults());
    }
  } catch {}
}

export default {
  id: 'drive',
  title: '스파크 카트',
  blurb: '폰을 핸들처럼 돌려요. 아이템을 던지고 드리프트로 치고 나가요.',
  players: [1, 4],
  pose: 'wheel',
  roles: Object.entries(kartTypes).map(([id,{ name,stats }]) => ({
    id,name,roleHint:stats.map((stat,i) => `${['속도','조향','회복'][i]} ${'▪'.repeat(stat)}${'▫'.repeat(5-stat)}`).join('  ·  ')
  })),
  tags: ['레이싱', '아이템 배틀'],
  duration: 90,
  controlHint: '한 손으로 가속을 눌러요. 폰을 돌리면서 다른 손으로 아이템을 써요.',
  options: [
    { id: 'track', name: '코스', choices: Object.entries(courses).map(([id, { name }]) => ({ id, name })), default: 'mesa' },
    { id: 'laps', name: '바퀴 수', choices: ['2', '3', '4'].map(id => ({ id, name: id + '바퀴' })), default: '3' },
    { id: 'bots', name: 'AI 카트', choices: [{ id: 'fill', name: '여섯 자리 채우기' }, { id: 'off', name: '친구끼리만' }], default: 'fill' }
  ],
  calibration: [
    { kind: 'hold', seconds: .8 },
    { kind: 'turn', direction: 'left' },
    { kind: 'turn', direction: 'right' }
  ],
  score: { label: '완주 시간', unit: 's', better: 'lower' },
  variant: (options = {}) => `${options.track ?? 'mesa'}-${options.laps ?? '3'}-${options.bots ?? 'fill'}`
};
