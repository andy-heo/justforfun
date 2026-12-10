export const drivers = {
  fox:     ['#c87543', '#ffd0a2', '#633d37', 'point'],
  cat:     ['#8599bc', '#e6d9c7', '#4b536d', 'point'],
  frog:    ['#72a46d', '#d2de91', '#244736', 'eyes'],
  bear:    ['#a4785e', '#edc294', '#543a35', 'round'],
  rabbit:  ['#d7acb5', '#ffe5d9', '#b66d82', 'long'],
  owl:     ['#9d7f76', '#ffe1ba', '#d48b55', 'owl'],
  panda:   ['#f0e7d0', '#faf3e6', '#454153', 'round'],
  penguin: ['#536b89', '#fff5db', '#f3a954', 'beak']
};

export const kartTypes = {
  comet: { name: '혜성', roleHint: '최고 속도가 빨라요. 코너는 일찍 준비해요.', speed: 1.07, handling: .93, pickup: .97, style: 0 },
  dart: { name: '제비', roleHint: '코너에서 방향을 빠르게 바꿔요.', speed: .96, handling: 1.11, pickup: 1, style: 1 },
  spool: { name: '실타래', roleHint: '출발하거나 충돌 뒤에 속도를 금방 되찾아요.', speed: .97, handling: .99, pickup: 1.17, style: 2 }
};

export const kartType = id => kartTypes[id] ?? kartTypes.dart;
