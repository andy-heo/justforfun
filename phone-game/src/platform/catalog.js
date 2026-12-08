const metadata = import.meta.glob('../games/*/game.js', { eager: true, import: 'default' });
const hosts = import.meta.glob('../games/*/host.js');
const pads = import.meta.glob('../games/*/pad.js');
const covers = import.meta.glob('../games/*/cover.svg', { eager: true, query: '?url', import: 'default' });
const previews = import.meta.glob('../games/*/preview.webm', { eager: true, query: '?url', import: 'default' });

export const games = Object.values(metadata);
const asset = (id, name) => `../games/${id}/${name}`;
export const coverFor = (id) => covers[asset(id, 'cover.svg')];
export const previewFor = (id) => previews[asset(id, 'preview.webm')];
export const importGame = (id) => hosts[asset(id, 'host.js')]();
export const importPad = (id) => pads[asset(id, 'pad.js')]();
export const defaultOptions = (game) => Object.fromEntries(game.options.map(({ id, default: value }) => [id, value]));
export const playerColors = ['#f2c14e', '#35c9a5', '#f0624d', '#5b8def'];

export function scoreText(score, unit) {
  if (!Number.isFinite(score)) return '기록 없음';
  const formatted = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: unit === 's' ? 2 : 0 }).format(score);
  return `${formatted}${{ s: '초', ms: ' ms', pts: '점' }[unit] ?? ''}`;
}
