// 합주할 캐럴. 모두 저작권이 끝난 전래 캐럴이고, 악보는 이 게임을 위해 직접 적은 편곡이에요.
// melody: 한 번 연주하는 가락(박 단위), chords: 마디마다 코드, repeat/lift: 반복과 반복마다 올리는 반음 수.
// highlight: 총보에 적힌 마디 번호(1부터)와 이어서 들려줄 마디 수.

const JINGLE_VERSE = [
  'G4/1 E5/1 D5/1 C5/1 | G4/3 G4/.5 G4/.5 | G4/1 E5/1 D5/1 C5/1 | A4/3 A4/1 |',
  'A4/1 F5/1 E5/1 D5/1 | B4/3 B4/1 | G5/1 G5/1 F5/1 D5/1 | E5/3 r/1 |'
].join(' ');
const JINGLE_REFRAIN = [
  'E5/1 E5/1 E5/2 | E5/1 E5/1 E5/2 | E5/1 G5/1 C5/1.5 D5/.5 | E5/4 |',
  'F5/1 F5/1 F5/1.5 F5/.5 | F5/1 E5/1 E5/1 E5/.5 E5/.5 | E5/1 D5/1 D5/1 E5/1 | D5/2 G5/2 |',
  'E5/1 E5/1 E5/2 | E5/1 E5/1 E5/2 | E5/1 G5/1 C5/1.5 D5/.5 | E5/4 |',
  'F5/1 F5/1 F5/1.5 F5/.5 | F5/1 E5/1 E5/1 E5/.5 E5/.5 | G5/1 G5/1 F5/1 D5/1 | C5/4 |'
].join(' ');
const JINGLE_CHORDS = 'C C C F F G G C C C C C F C G G C C C C F C G C'.split(' ');
const SHORT_SONGS = [
  {
    id: 'jingle-bells',
    title: '징글벨',
    highlight: { startBar: 9, bars: 5 }, // 종소리 후렴
    bpm: 120,
    beats: 4,
    melody: JINGLE_VERSE + ' ' + JINGLE_REFRAIN,
    chords: JINGLE_CHORDS,
    repeat: 1,
    drums: 'rock',
    guitar: 'folk',
    colors: ['#c8402f', '#e9b44c']
  },
  {
    id: 'joy-to-the-world',
    title: '기쁘다 구주 오셨네',
    highlight: { startBar: 15, bars: 5 }, // 마지막에 반복되는 가락
    bpm: 116,
    beats: 4,
    melody: [
      'C5/2 B4/1.5 A4/.5 | G4/3 F4/1 | E4/2 D4/2 | C4/3 G4/1 |',
      'A4/3 A4/1 | B4/3 B4/1 | C5/3 C5/1 |',
      'C5/1 B4/1 A4/1 G4/1 | G4/1.5 F4/.5 E4/1 C5/1 |',
      'C5/1 B4/1 A4/1 G4/1 | G4/1.5 F4/.5 E4/1 E4/1 |',
      'E4/1 E4/1 E4/1 E4/.5 F4/.5 | G4/3 F4/.5 E4/.5 |',
      'D4/1 D4/1 D4/1 D4/.5 E4/.5 | F4/3 E4/.5 D4/.5 |',
      'C4/1 C5/2 A4/1 | G4/1.5 F4/.5 E4/1 F4/1 | E4/2 D4/2 | C4/4 |'
    ].join(' '),
    chords: 'C G C C F G C F C F C C C G G7 C C C C'.split(/[ ]+/),
    repeat: 2,
    lift: [0, 0],
    drums: 'rock',
    guitar: 'folk',
    colors: ['#2f8f6a', '#e9b44c']
  },
  {
    id: 'deck-the-halls',
    title: '크리스마스 장식을 달아요',
    highlight: { startBar: 13, bars: 4 }, // 끝의 파라라 후렴
    bpm: 116,
    beats: 4,
    melody: (() => {
      const a = 'G4/1.5 F4/.5 E4/1 D4/1 | C4/1 D4/1 E4/1 C4/1 |';
      const b = 'D4/.5 E4/.5 F4/.5 D4/.5 E4/1.5 D4/.5 | C4/1 B3/1 C4/2 |';
      const c = 'D4/1.5 E4/.5 F4/1 D4/1 | E4/1.5 F4/.5 G4/1 D4/1 |';
      const d = 'E4/.5 F#4/.5 G4/1 A4/.5 B4/.5 C5/1 | B4/1 A4/1 G4/2 |';
      const e = 'A4/.5 A4/.5 A4/.5 A4/.5 G4/1.5 F4/.5 | E4/1 D4/1 C4/2 |';
      return [a, b, a, b, c, d, a, e].join(' ');
    })(),
    chords: 'C C G C C C G C G7 C Am G C C F C'.split(/[ ]+/),
    repeat: 2,
    lift: [0, 0],
    drums: 'rock',
    guitar: 'folk',
    colors: ['#3a8f9f', '#d84f4f']
  },
  {
    id: 'we-wish-you',
    title: '우리 모두 메리 크리스마스',
    highlight: { startBar: 20, bars: 8 }, // 조가 올라간 뒤의 후렴
    bpm: 126,
    beats: 3,
    melody: [
      'r/2 D4/1 |',
      'G4/1 G4/.5 A4/.5 G4/.5 F#4/.5 | E4/1 E4/1 E4/1 | A4/1 A4/.5 B4/.5 A4/.5 G4/.5 | F#4/1 D4/1 D4/1 |',
      'B4/1 B4/.5 C5/.5 B4/.5 A4/.5 | G4/1 E4/1 D4/.5 D4/.5 | E4/1 A4/1 F#4/1 | G4/3 |'
    ].join(' '),
    chords: 'D G C D D G C A7 G'.split(/[ ]+/),
    repeat: 4,
    lift: [0, 0, 2, 2],
    drums: 'waltz',
    guitar: 'waltz',
    colors: ['#8a4fc7', '#e9b44c']
  }
];

// 여덟 마디 브리지에서 반주를 낮췄다가 마지막 후렴과 코다로 돌아와요.
const jingleFull = {
  ...SHORT_SONGS[0],
  id: 'jingle-bells-full',
  title: '징글벨 · 전체 버전',
  full: true,
  colors: ['#9d403d', '#ffd990'],
  highlight: { startBar: 41, bars: 5 },
  melody: [
    SHORT_SONGS[0].melody,
    'A4/1 C5/1 E5/2 | F5/1.5 E5/.5 C5/2 | D5/1 F5/1 A4/1 C5/1 | B4/1 D5/1 G5/2 |',
    'E5/1 C5/1 A4/1 C5/1 | A4/1 C5/1 F5/2 | F5/1 E5/1 D5/2 | B4/1 D5/1 G4/2 |',
    JINGLE_VERSE, JINGLE_REFRAIN,
    'G5/1 E5/1 C5/2 | F5/1 D5/1 A4/2 | G4/1 B4/1 D5/1 B4/1 | C5/4 |'
  ].join(' '),
  chords: [...JINGLE_CHORDS, ...'Am F Dm G Am F Dm G'.split(' '), ...JINGLE_CHORDS, 'C', 'Dm', 'G7', 'C'],
  sections: [
    { bar: 0, label: '첫 소절' }, { bar: 8, label: '후렴' }, { bar: 24, label: '브리지', quiet: true },
    { bar: 32, label: '두 번째 소절' }, { bar: 40, label: '마지막 후렴' }, { bar: 56, label: '끝맺음' }
  ]
};

export const SONGS = [...SHORT_SONGS, jingleFull];
export const songDuration = ({ chords, repeat = 1, beats, bpm }) => chords.length * repeat * beats * 60 / bpm;

export const DIFFICULTIES = [
  { id: 'easy', name: '쉬워요', level: 0, perfect: .09, good: .18, look: 2.3, factor: .7 },
  { id: 'normal', name: '보통이에요', level: 1, perfect: .07, good: .14, look: 1.9, factor: .85 },
  { id: 'hard', name: '어려워요', level: 2, perfect: .055, good: .11, look: 1.6, factor: 1 }
];

export const songById = (id) => SONGS.find((song) => song.id === id) ?? SONGS[0];
export const difficultyById = (id) => DIFFICULTIES.find((item) => item.id === id) ?? DIFFICULTIES[1];
