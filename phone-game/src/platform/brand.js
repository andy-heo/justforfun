import hero from './brand/quest-hero.png';

const drawings = {
  expand: 'M1 1h5v2H3v3H1zm9 0h5v5h-2V3h-3zM1 10h2v3h3v2H1zm12 0h2v5h-5v-2h3z',
  shrink: 'M5 1h2v6H1V5h4zm4 0h2v4h4v2H9zM1 9h6v6H5v-4H1zm8 0h6v2h-4v4H9z',
  sensor: 'M5 1h6v1h1v12h-1v1H5v-1H4V2h1zm1 3v8h4V4zm1 9v1h2v-1zM1 5h1v6H1zm13 0h1v6h-1z',
  trophy: 'M4 2h8v1h3v4h-1v1h-3v1h-2v3h3v2H4v-2h3V9H5V8H2V7H1V3h3zm0 3H3v2h1zm8 0v2h1V5z',
  left: 'M10 2h2v12h-2v-2H8v-2H6V8H4V6h2V4h4z',
  right: 'M4 2h2v2h4v2h2v2h-2v2H8v2H6v2H4z'
};

export function pixelIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pixel-icon');
  path.setAttribute('d', drawings[name]);
  svg.append(path);
  return svg;
}

export function mascot(className) {
  const image = document.createElement('img');
  image.className = 'pixel-art ' + className;
  image.src = hero;
  image.alt = '';
  image.width = 96;
  image.height = 96;
  return image;
}
