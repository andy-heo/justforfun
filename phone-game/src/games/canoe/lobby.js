import cover from './cover.webp';
import { lobbyCard } from '../redlight/lobby.js';
export function createLobby(ctx) {
  return lobbyCard(ctx, cover, '폰에서 카누 팀을 골라요. 짝끼리 맞은편을 같은 박자에 저으면 빨라져요.', { teal: '청록 카누', gold: '금빛 카누' });
}
