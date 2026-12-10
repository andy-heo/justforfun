import { coverFor } from './catalog.js';
import { element } from './ui.js';

const notes = {
  bowling: ['스포츠', 180, '엄지로 공을 잡고 앞쪽으로 스윙해요.'],
  breach: ['액션', 180, '폰을 화면으로 향하고 로봇을 겨눠요.'],
  canoe: ['협동', 85, '친구와 박자를 맞춰 양쪽으로 노를 저어요.'],
  drive: ['레이싱', 150, '폰을 핸들처럼 돌리고 페달을 눌러요.'],
  duel: ['대결', 90, '공간을 비우고 손목을 가볍게 움직여요.'],
  golf: ['스포츠', 180, '방향을 맞추고 폰을 가볍게 휘둘러요.', '친구와 코스를 돌며 가장 적은 타수에 도전해요.'],
  grandprix: ['레이싱', 180, '핸들을 돌리고 엄지로 가속과 브레이크를 눌러요.'],
  jumprope: ['협동', 75, '줄이 발밑에 올 때 폰을 위로 들어요.'],
  logroll: ['파티', 75, '폰을 기울여 통나무 위에서 균형을 잡아요.'],
  orchestra: ['리듬', 60, '화면을 보며 내 악기의 박자를 맞춰요.', '친구마다 악기 하나를 골라 캐럴을 완성해요.'],
  redlight: ['파티', 75, '달릴 때 흔들고, 술래가 돌아보면 멈춰요.'],
  rudolph: ['파티', 60, '폰을 위로 튕겨 장애물을 뛰어넘어요.']
};

export const holdLabels = { upright: '세로로 들기', wheel: '핸들처럼 들기', gun: '화면으로 향하기', flat: '수평으로 들기' };
export const gameBlurb = (game) => notes[game.id]?.[3] ?? game.blurb;
export const controlHint = (game) => game.controlHint ?? notes[game.id]?.[2] ?? holdLabels[game.pose];

export function tagsFor(game) {
  const [genre, seconds] = notes[game.id] ?? [];
  const duration = game.duration ?? seconds;
  const time = duration > 0 && duration <= 60 ? '약 1분' : duration > 60 ? `약 ${Math.round(duration / 60)}분` : '';
  const tags = Array.isArray(game.tags) ? game.tags : [genre];
  return [holdLabels[game.pose], ...tags, time,
    game.players.join('-') !== '1-4' ? `${game.players.join('–')}명` : ''].filter(Boolean);
}

export function presentedRoles(game) {
  return (game.roles ?? []).map((role) => {
    if (game.id === 'redlight' && role.id === 'runner') {
      return { ...role, name: '달리미', roleHint: role.roleHint ?? '술래가 돌아보기 전에 결승선에 닿아요.' };
    }
    if (game.id === 'redlight' && role.id === 'tagger') {
      return { ...role, roleHint: role.roleHint ?? '돌아보며 움직이는 친구를 잡아요. 비어 있으면 컴퓨터가 맡아요.' };
    }
    if (game.id === 'orchestra' && !role.roleHint) {
      const hints = {
        piano: '건반의 박자에 맞춰 눌러요.', drum: '드럼의 박자에 맞춰 눌러요.',
        guitar: '음표가 다가오면 줄을 튕겨요.', bell: '종 타이밍에 폰을 흔들거나 화면을 눌러요.'
      };
      return { ...role, roleHint: hints[role.id] };
    }
    return role;
  });
}

export function sceneArt(node, game) {
  node.style.setProperty('--scene-art', `url("${coverFor(game.id)}")`);
  return node;
}

export function coverImage(game, className) {
  const image = element('img', className);
  image.alt = '';
  image.src = coverFor(game.id);
  return image;
}

export function gameBanner(game, body) {
  const banner = sceneArt(element('section', 'game-banner'), game);
  const copy = element('div', 'game-banner-copy');
  copy.append(body);
  banner.append(copy);
  return banner;
}
