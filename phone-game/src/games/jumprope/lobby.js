import cover from './cover.webp';
import { lobbyCard } from '../redlight/lobby.js';
export function createLobby(ctx) {
  return lobbyCard(ctx, cover, '발밑의 원이 밝아지면 폰을 위로 톡! 모두 같은 박자에 뛰어요.');
}
