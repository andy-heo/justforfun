export function glyph(name) {
  return `<span class="rd-glyph" data-glyph="${name}" aria-hidden="true"></span>`;
}

export const healthMeter = `
  <div class="rd-health">
    ${glyph('heart')}
    <span class="rd-health-track">
      <progress class="pixel-meter" max="3" value="3" aria-label="남은 하트"></progress>
    </span>
  </div>`;
