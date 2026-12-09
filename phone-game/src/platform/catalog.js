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
export const importGame = (id) => hosts[asset(id, 'host.js')]();
export const importPad = (id) => pads[asset(id, 'pad.js')]();
export const lobbyLoader = (id) => lobbies[asset(id, 'lobby.js')];
export const defaultOptions = (game) => Object.fromEntries(game.options.map(({ id, default: value }) => [id, value]));
