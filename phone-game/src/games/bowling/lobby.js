import './style.css';

export function createLobby(ctx) {
  const tip = document.createElement('p');
  tip.className = 'pixel-panel bw-lobby-tip';
  tip.textContent = '굴리는 중 폰을 살짝 기울이면 공의 방향을 보정할 수 있어요. 레인에서 연습 공 한 번을 먼저 굴려요.';
  ctx.root.append(tip);
  return { dispose: () => tip.remove() };
}
