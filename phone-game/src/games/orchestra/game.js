import { DIFFICULTIES, SONGS } from './songs.js';
import { MEDLEY, MEDLEY_TITLE } from './setlist.js';

export default {
  id: 'orchestra',
  title: '크리스마스 오케스트라',
  blurb: '피아노, 드럼, 기타, 종을 하나씩 맡아 캐럴을 함께 연주해요. 소리는 컴퓨터에서만 나와요.',
  tags: ['리듬', '협동'],
  duration: 48,
  controlHint: '폰으로 악기를 연주해요. 합주 소리는 컴퓨터에서 나와요.',
  players: [1, 4],
  pose: 'upright',
  ownsStartSequence: true,
  roles: [
    { id: 'piano', name: '피아노', roleHint: '색이 같은 건반을 눌러요', limit: 1 },
    { id: 'drum', name: '드럼', roleHint: '고리가 닿는 북이나 심벌을 눌러요', limit: 1 },
    { id: 'guitar', name: '기타', roleHint: '화면을 위아래로 쓸어요', limit: 1 },
    { id: 'bell', name: '종', roleHint: '폰을 흔들거나 종을 눌러요', limit: 1 }
  ],
  options: [
    { id: 'song', name: '노래', choices: [...SONGS.map(({ id, title, full }) => ({ id, name: full ? title : title + ' · 짧게' })), { id: MEDLEY, name: MEDLEY_TITLE }], default: SONGS[0].id },
    { id: 'difficulty', name: '난이도', choices: DIFFICULTIES.map(({ id, name }) => ({ id, name })), default: 'normal' },
    { id: 'display', name: '화면', choices: [{ id: 'score', name: '총보' }, { id: 'stage', name: '무대' }], default: 'score' }
  ],
  calibration: [{ kind: 'hold', seconds: .8 }, { kind: 'tap' }],
  score: { label: '합주 점수', unit: 'pts', better: 'higher' },
  variant: (options) => ((options.song === MEDLEY || SONGS.some(({ id }) => id === options.song)) ? options.song : SONGS[0].id)
};
