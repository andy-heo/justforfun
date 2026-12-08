export const playerColors = ['#f2c14e', '#35c9a5', '#f0624d', '#5b8def'];

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function button(text, action, className = '') {
  const node = element('button', className, text);
  node.type = 'button';
  node.onclick = action;
  return node;
}

export function loginLink(text, returnPath = location.pathname + location.search + location.hash) {
  const node = element('a', 'action', text);
  node.href = '/auth/login?' + new URLSearchParams({ return: returnPath });
  return node;
}

export const serverWaiting = '순위 서버를 준비하고 있어요';

export async function json(url, options) {
  try {
    const response = await fetch(url, options);
    if (response.ok) return await response.json();
  } catch {}
  return null;
}
