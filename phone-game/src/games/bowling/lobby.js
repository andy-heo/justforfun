import './style.css';

export function createLobby(ctx) {
  const tip = document.createElement('p');
  tip.className = 'pixel-panel bw-lobby-tip';
  tip.textContent = '굴리는 중 폰을 살짝 기울이면 공의 방향을 보정할 수 있어요. 첫 차례에는 연습 공을 선택할 수 있어요.';
  ctx.root.append(tip);
  return { dispose: () => tip.remove() };
}
