import { roomPersonalBest } from './room-records.js';
import game from './game.js';
import { glyph } from './ui.js';
import cover from './cover.webp?url';
import preview from './preview.webm?url';
import '../../platform/pixel.css';
import './rudolph.css';

export function createLobby(ctx) {
  const panel = document.createElement('div');
  panel.className = 'rd-lobby pixel-ui';
  panel.innerHTML = `
    <video class="rd-lobby-media" aria-label="눈길 시범 경기" muted playsinline autoplay loop></video>
    <div class="rd-lobby-how">
      <article class="pixel-panel"><b>${glyph('jump')} 바위를 넘어요</b><p>폰을 위로 튕기거나 화면을 위로 밀어요.</p></article>
      <article class="pixel-panel"><b>${glyph('duck')} 가지 아래로 숙여요</b><p>폰을 아래로 내리거나 화면을 아래로 밀어요.</p></article>
    </div>
    <p class="rd-lobby-best pixel-badge" hidden></p>
  `;
  const clip = panel.querySelector('video');
  clip.poster = cover;
  clip.src = preview;
  clip.defaultMuted = true;
  clip.muted = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) clip.removeAttribute('autoplay');
  const best = panel.querySelector('.rd-lobby-best');
  function update() {
    const variant = game.variant(ctx.options);
    const top = Math.max(0, ...ctx.players.map((player) => roomPersonalBest(player, variant) ?? 0));
    best.hidden = top <= 0;
    if (top > 0) best.textContent = '이 방 최고 ' + top.toFixed(2) + '초';
  }
  ctx.root.append(panel);
  update();
  const timer = setInterval(update, 600);
  return { dispose() { clearInterval(timer); clip.pause(); panel.remove(); } };
}
