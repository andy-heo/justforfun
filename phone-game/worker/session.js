// 서명 쿠키(HMAC-SHA-256)와 우리 쪽 로그인 세션.

import { fromBase64Url, fromUtf8, toBase64Url, utf8, parseCookies } from './util.js';

export const SESSION_COOKIE = 'qa_session';
export const LOGIN_COOKIE = 'qa_login';
export const SESSION_SECONDS = 12 * 60 * 60;
export const LOGIN_SECONDS = 10 * 60;
const MIN_SECRET = 16;

export function hasSecret(secret) {
  return typeof secret === 'string' && secret.length >= MIN_SECRET;
}

function hmacKey(secret, usage) {
  return crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

// 값 = base64url(JSON) + '.' + base64url(서명). exp(밀리초)는 payload 안에 둔다.
export async function signValue(secret, payload) {
  const body = toBase64Url(utf8(JSON.stringify(payload)));
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), utf8(body));
  return `${body}.${toBase64Url(new Uint8Array(mac))}`;
}

// 서명이 틀리거나 만료됐거나 모양이 이상하면 null.
export async function verifyValue(secret, value, now = Date.now()) {
  if (!hasSecret(secret) || typeof value !== 'string') return null;
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  const mac = fromBase64Url(parts[1]);
  if (!mac) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), mac, utf8(parts[0]));
  if (!ok) return null;
  const bytes = fromBase64Url(parts[0]);
  if (!bytes) return null;
  try {
    const payload = JSON.parse(fromUtf8(bytes));
    if (!payload || typeof payload !== 'object' || typeof payload.exp !== 'number') return null;
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

function cleanText(value, max, fallback) {
  const text = Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, max)
    .join('');
  return text || fallback;
}

export function cleanPicture(value) {
  if (typeof value !== 'string' || value.length > 300) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

// 우리가 보관하는 사용자 정보는 이것뿐이다: sub, 이름, 사진, 학원 id / 이름.
export function makeUser({ sub, name, picture, academyId, academyName }) {
  const id = cleanText(sub, 64, '');
  const academy = cleanText(academyId, 40, '');
  if (!id || !academy) return null;
  return {
    sub: id,
    name: cleanText(name, 40, '학생'),
    picture: cleanPicture(picture),
    aid: academy,
    an: cleanText(academyName, 60, '학원')
  };
}

export async function createSessionCookieValue(secret, user, now = Date.now()) {
  return signValue(secret, { k: 'session', ...user, exp: now + SESSION_SECONDS * 1000 });
}

// 요청의 쿠키에서 세션을 읽는다. 없거나 틀리면 null.
export async function readSession(secret, cookieHeader, now = Date.now()) {
  const value = parseCookies(cookieHeader)[SESSION_COOKIE];
  if (!value) return null;
  const payload = await verifyValue(secret, value, now);
  if (payload?.k !== 'session') return null;
  return makeUser({ sub: payload.sub, name: payload.name, picture: payload.picture, academyId: payload.aid, academyName: payload.an });
}

// 화면에 내보내는 모습(sub는 내보내지 않는다).
export function publicUser(user) {
  return { name: user.name, picture: user.picture, academy: { id: user.aid, name: user.an } };
}

// 중계 서버가 게임 화면과 폰에 알려 주는 모습: 이름과 사진만.
export function relayUser(user) {
  return { name: user.name, picture: user.picture };
}

// 같은 탭의 다른 계정과 기록을 분리해요. 계정 번호는 브라우저에 보내지 않아요.
export async function personalBestScope(secret, tab, sub) {
  const data = utf8(JSON.stringify(['personal-best', tab, sub]));
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), data);
  return toBase64Url(new Uint8Array(mac));
}
