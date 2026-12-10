import * as T from 'three';

const urls = {
  reservoir: new URL('./assets/reservoir.webp', import.meta.url).href,
  deck: new URL('./assets/deck.webp', import.meta.url).href,
  rough: new URL('./assets/deck-rough.webp', import.meta.url).href,
  hull: new URL('./assets/hull.webp', import.meta.url).href,
  water: new URL('./assets/water.webp', import.meta.url).href,
  edge: new URL('./assets/edge.webp', import.meta.url).href,
  mark: new URL('./assets/mark.webp', import.meta.url).href,
  pennant: new URL('./assets/pennant.webp', import.meta.url).href,
  buoy: new URL('./assets/buoy.webp', import.meta.url).href,
  plaque: new URL('./assets/plaque.webp', import.meta.url).href,
  gold: new URL('./assets/robot-gold.webp', import.meta.url).href,
  mint: new URL('./assets/robot-mint.webp', import.meta.url).href,
  coral: new URL('./assets/robot-coral.webp', import.meta.url).href,
  blue: new URL('./assets/robot-blue.webp', import.meta.url).href,
  buckler: new URL('./assets/kit-buckler.webp', import.meta.url).href,
  pauldron: new URL('./assets/kit-pauldron.webp', import.meta.url).href,
  fin: new URL('./assets/kit-fin.webp', import.meta.url).href,
  block: new URL('./assets/block.webp', import.meta.url).href,
  hit: new URL('./assets/hit.webp', import.meta.url).href,
  splash: new URL('./assets/splash.webp', import.meta.url).href,
  ripple: new URL('./assets/ripple.webp', import.meta.url).href
};

const slotSheets = { '#35c9a5': 'mint', '#f0624d': 'coral', '#5b8def': 'blue' };
export const sheetFor = color => slotSheets[color.toLowerCase()] ?? 'gold';
const podiumArt = {
  gold: new URL('./assets/podium-gold.webp', import.meta.url).href,
  mint: new URL('./assets/podium-mint.webp', import.meta.url).href,
  coral: new URL('./assets/podium-coral.webp', import.meta.url).href,
  blue: new URL('./assets/podium-blue.webp', import.meta.url).href
};

export function loadArt(onReady) {
  const loader = new T.TextureLoader();
  const art = {};
  let left = Object.keys(urls).length;
  let failed = false;
  let disposed = false;
  const settled = error => {
    failed ||= error;
    if (--left === 0 && !disposed) onReady(failed ? 'partial' : 'ready');
  };
  for (const [key, url] of Object.entries(urls)) {
    const texture = loader.load(url, () => settled(false), undefined, () => settled(true));
    texture.colorSpace = key === 'rough' ? T.NoColorSpace : T.SRGBColorSpace;
    if (['water', 'deck', 'rough', 'hull'].includes(key)) {
      texture.wrapS = texture.wrapT = key === 'water' ? T.MirroredRepeatWrapping : T.RepeatWrapping;
      texture.anisotropy = 4;
    }
    if (key === 'deck' || key === 'rough') texture.repeat.set(2, .8);
    art[key] = texture;
  }
  return {
    ...art,
    dispose() {
      disposed = true;
      for (const texture of Object.values(art)) texture.dispose();
    }
  };
}

export function flatImage(key) {
  const image = new Image();
  image.src = urls[key];
  return image;
}

export function decorateResults(winner, mode, portraitUrl, tiebreak) {
  const screen = document.querySelector('[data-scene="results"]:has(.result-hero)');
  if (!screen) return;
  const decorate = () => {
    const hero = screen.querySelector('.result-hero');
    const list = screen.querySelector('.podium-list');
    if (!hero || !list || hero.classList.contains('duel-score-art')) return;
    hero.classList.add('duel-score-art');
    if (mode === 'solo' || list.querySelector('[data-winner]')) {
      const portrait = document.createElement('img');
      portrait.src = portraitUrl ?? podiumArt[sheetFor(winner?.color ?? '#35c9a5')];
      portrait.alt = '';
      portrait.className = 'duel-hero-portrait';
      hero.append(portrait);
    }
    if (tiebreak) {
      const notes = document.createElement('p');
      notes.className = 'duel-tiebreak';
      const badge = document.createElement('strong');
      badge.textContent = `공동 ${tiebreak.points}점`;
      const labels = { wins: '승수', counters: '반격', hits: '유효타' };
      const reason = tiebreak.metric === 'seat' ? '모든 기록이 같아 먼저 입장한 선수가 앞서요.' :
        `${labels[tiebreak.metric]} ${tiebreak.winnerValue} 대 ${tiebreak.runnerValue}로 순위를 정했어요.`;
      const rule = document.createElement('small');
      rule.textContent = '승수 → 반격 → 유효타 → 입장 순으로 정해요.';
      notes.append(badge, document.createTextNode(reason), rule);
      hero.querySelector('.intro').append(notes);
    }
    const actions = screen.querySelector('.result-actions');
    if (actions) hero.after(actions);
    for (const item of list.children) {
      if (!item.querySelector('.podium-rank')) item.classList.add('duel-unranked');
    }
    if (mode === 'solo') {
      const recap = hero.querySelector('.finish-recap');
      const streak = recap ?? document.createElement('p');
      streak.className = 'duel-solo-streak';
      streak.textContent = `${winner.stats.wins}연승 기록`;
      if (!recap) hero.querySelector('.intro').append(streak);
      const retry = screen.querySelector('.result-actions button');
      if (retry) retry.textContent = '다시 도전';
    }
  };
  decorate();
  // 저장 상태가 바뀌면 공용 결과 화면이 다시 그려져요.
  const observer = new MutationObserver(() => {
    if (screen.dataset.scene === 'results') decorate();
    else observer.disconnect();
  });
  observer.observe(screen, { childList: true, attributes: true, attributeFilter: ['data-scene'] });
}

export function segmentGeometry(index, width, height, inverted = false) {
  const geometry = new T.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv;
  const column = index % 3;
  const row = 3 - Math.floor(index / 3);
  for (let i = 0; i < uv.count; i++) {
    const x = inverted ? 1 - uv.getX(i) : uv.getX(i);
    const y = inverted ? 1 - uv.getY(i) : uv.getY(i);
    uv.setXY(i, (column + x * .98 + .01) / 3, (row + y * .98 + .01) / 4);
  }
  return geometry;
}
