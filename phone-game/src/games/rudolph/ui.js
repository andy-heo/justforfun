export function glyph(name) {
  return `<span class="rd-glyph" data-glyph="${name}" aria-hidden="true"></span>`;
}

export const regions = ['달빛 숲', '등불 마을', '얼어붙은 호수', '새벽 능선'];
export const deerPortrait = new URL('./assets/deer-face.webp', import.meta.url).href;

export const healthMeter = `
  <div class="rd-health" data-hearts="3">
    <span class="rd-heart-icons" aria-hidden="true">${glyph('heart').repeat(3)}</span>
    <progress class="rd-visually-hidden" max="3" value="3" aria-label="남은 하트"></progress>
  </div>`;

export function paintHearts(meter, value) {
  if (meter.value === value) return;
  const bank = meter.parentElement;
  if (value < meter.value) {
    const lost = bank.querySelectorAll('.rd-heart-icons > span')[value];
    if (lost && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      lost.animate([
        { transform: 'scale(1.6) translateY(-6px)', filter: 'brightness(2.4)' },
        { transform: 'scale(.75)', filter: 'brightness(.7)' },
        { transform: 'scale(1)', filter: 'none' }
      ], { duration: 300, easing: 'steps(5,end)' });
    }
  }
  meter.value = value;
  bank.dataset.hearts = value;
}
