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
  block: new URL('./assets/block.webp', import.meta.url).href,
  hit: new URL('./assets/hit.webp', import.meta.url).href,
  splash: new URL('./assets/splash.webp', import.meta.url).href,
  ripple: new URL('./assets/ripple.webp', import.meta.url).href
};

const slotSheets = { '#35c9a5': 'mint', '#f0624d': 'coral', '#5b8def': 'blue' };
export const sheetFor = color => slotSheets[color.toLowerCase()] ?? 'gold';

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

export function decorateResults(entries, winner, mode) {
  const screen = document.querySelector('[data-scene="results"]:has(.results-intro)');
  if (!screen) return;
  const decorate = () => {
    const title = screen.querySelector('.results-intro');
    if (!title || title.classList.contains('duel-score-art')) return;
    title.classList.add('duel-score-art');
    const podium = document.createElement('ol');
    podium.className = 'duel-podium';
    const ranked = [...entries].sort((a, b) => Number(b === winner) - Number(a === winner) ||
      b.stats.wins - a.stats.wins || b.stats.hits - a.stats.hits);
    ranked.slice(0, mode === 'ladder' ? 3 : 1).forEach((entry, i) => {
      const card = document.createElement('li');
      card.style.setProperty('--player-color', entry.color);
      const name = document.createElement('strong');
      name.textContent = mode === 'solo' ? `${entry.stats.wins}연승` : `${i + 1} · ${entry.name}`;
      const record = document.createElement('small');
      record.textContent = `반격 ${entry.stats.counters}회`;
      card.append(name, record);
      podium.append(card);
    });
    title.after(podium);
    if (mode === 'solo') {
      const retry = screen.querySelector('.actions button');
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
