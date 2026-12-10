import { loadChunk } from './build-recovery.js';

export { playerColors } from './ui.js';

const metadata = import.meta.glob('../games/*/game.js', { eager: true, import: 'default' });
const hosts = import.meta.glob('../games/*/host.js');
const pads = import.meta.glob('../games/*/pad.js');
const lobbies = import.meta.glob('../games/*/lobby.js');
const covers = import.meta.glob('../games/*/cover.{webp,svg}', { eager: true, query: '?url', import: 'default' });
const previews = import.meta.glob('../games/*/preview.webm', { eager: true, query: '?url', import: 'default' });

export const games = Object.values(metadata);
const asset = (id, name) => `../games/${id}/${name}`;
export const coverFor = (id) => covers[asset(id, 'cover.webp')] ?? covers[asset(id, 'cover.svg')];
export const previewFor = (id) => previews[asset(id, 'preview.webm')];
export const importGame = (id) => loadChunk(hosts[asset(id, 'host.js')]);
export const importPad = (id) => loadChunk(pads[asset(id, 'pad.js')]);
export function lobbyLoader(id) {
  const load = lobbies[asset(id, 'lobby.js')];
  return load && (() => loadChunk(load));
}
export const gameStartsRound = (game) => game.ownsStartSequence ?? ['drive', 'grandprix'].includes(game.id);
export const defaultOptions = (game) => Object.fromEntries(game.options.map(({ id, default: value }) => [id, value]));
