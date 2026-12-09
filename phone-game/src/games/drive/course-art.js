const images = import.meta.glob('./assets/*.webp', { eager: true, query: '?url', import: 'default' });

export function courseImage(key, layer = 'preview') {
  return images[`./assets/${key}-${layer}.webp`];
}
