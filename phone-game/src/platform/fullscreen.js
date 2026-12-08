import { pixelIcon } from './brand.js';
import { button } from './ui.js';

export function fullscreenControls() {
  const controls = [];
  let wasFullscreen = Boolean(document.fullscreenElement);
  let lastExit = -Infinity;

  function toggle() {
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.();
    request?.catch(() => {});
  }

  function sync() {
    const active = Boolean(document.fullscreenElement);
    if (wasFullscreen && !active) lastExit = performance.now();
    wasFullscreen = active;
    for (const control of controls) {
      control.setAttribute('aria-pressed', String(active));
      const label = active ? '전체 화면 끄기' : '전체 화면';
      const key = document.createElement('kbd');
      key.className = 'fullscreen-key';
      key.setAttribute('aria-hidden', 'true');
      key.textContent = 'F';
      control.replaceChildren(pixelIcon(active ? 'shrink' : 'expand'), document.createTextNode(label), key);
    }
  }
  document.addEventListener('fullscreenchange', sync);

  return {
    control(id) {
      const control = button('', toggle, 'fullscreen-toggle');
      control.id = id;
      control.disabled = !document.fullscreenEnabled;
      control.title = '전체 화면 켜기 또는 끄기 (F)';
      control.setAttribute('aria-keyshortcuts', 'F');
      controls.push(control);
      sync();
      return control;
    },
    handle(event) {
      if (event.key === 'Escape' && (document.fullscreenElement || performance.now() - lastExit < 180)) {
        event.preventDefault();
        if (document.fullscreenElement && !event.repeat) toggle();
        return true;
      }
      const editing = event.target.closest?.('input, textarea, select, [contenteditable]');
      if ((event.code === 'KeyF' || event.key.toLowerCase() === 'f') && document.fullscreenEnabled && !event.repeat && !event.isComposing
          && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !editing) {
        event.preventDefault();
        toggle();
        return true;
      }
      return false;
    }
  };
}
