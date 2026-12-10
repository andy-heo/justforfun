import cover from './cover.webp';
import { lobbyCard } from '../redlight/lobby.js';
export function createLobby(ctx) {
  return lobbyCard(ctx, cover, '폰을 기울여 균형을 잡아요. 파도가 닿을 때 뛰고, 빠지면 선착장에서 쿵!을 눌러요.');
}
