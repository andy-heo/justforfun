import { RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';

const images = import.meta.glob('./assets/venues/*.webp', { eager: true, query: '?url', import: 'default' });
export const venueImage = (name) => images[`./assets/venues/${name}.webp`];

export function venueMap(name, repeatX = 1, repeatY = repeatX) {
  const map = new TextureLoader().load(venueImage(name));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  return map;
}
