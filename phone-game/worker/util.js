// 서버 여러 곳에서 쓰는 작은 도구들. 웹 표준(WebCrypto)만 쓴다.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 잘못된 글자가 있으면 null을 돌려준다(예외를 던지지 않는다).
export function fromBase64Url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export function utf8(text) {
  return encoder.encode(text);
}

export function fromUtf8(bytes) {
  return decoder.decode(bytes);
}

export function randomToken(bytes = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

// 같은 길이일 때만 의미 있는 비교. 길이는 비밀이 아니다.
export function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function parseCookies(header) {
  const jar = {};
  for (const part of String(header ?? '').split(';')) {
    const cut = part.indexOf('=');
    if (cut < 1) continue;
    const name = part.slice(0, cut).trim();
    if (!(name in jar)) jar[name] = part.slice(cut + 1).trim();
  }
  return jar;
}

export function serializeCookie(name, value, { maxAge, path = '/', secure = false } = {}) {
  let text = `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax`;
  if (secure) text += '; Secure';
  if (maxAge !== undefined) text += `; Max-Age=${maxAge}`;
  return text;
}

export function clearCookie(name, options = {}) {
  return serializeCookie(name, '', { ...options, maxAge: 0 });
}
