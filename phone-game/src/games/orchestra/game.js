import { DIFFICULTIES, SONGS } from './songs.js';

export default {
  id: 'orchestra',
  title: '크리스마스 오케스트라',
  blurb: '피아노, 드럼, 기타, 종을 하나씩 맡아 캐럴을 함께 연주해요. 소리는 컴퓨터에서만 나와요.',
  players: [1, 4],
  pose: 'upright',
  roles: [
    { id: 'piano', name: '피아노', limit: 1 },
    { id: 'drum', name: '드럼', limit: 1 },
    { id: 'guitar', name: '기타', limit: 1 },
    { id: 'bell', name: '종', limit: 1 }
  ],
  options: [
    { id: 'song', name: '노래', choices: SONGS.map(({ id, title }) => ({ id, name: title })), default: SONGS[0].id },
    { id: 'difficulty', name: '난이도', choices: DIFFICULTIES.map(({ id, name }) => ({ id, name })), default: 'normal' }
  ],
  calibration: [{ kind: 'hold', seconds: .8 }, { kind: 'tap' }],
  score: { label: '합주 점수', unit: 'pts', better: 'higher' },
  variant: (options) => (SONGS.some(({ id }) => id === options.song) ? options.song : SONGS[0].id)
};
