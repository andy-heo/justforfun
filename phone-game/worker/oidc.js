// Torch(OpenID Connect) 로그인에 필요한 순수 로직. 네트워크 호출은 맨 아래 함수들만 한다.

import { isRoomCode } from '../src/shared/protocol.js';
import { fromBase64Url, fromUtf8, sameText, toBase64Url, utf8 } from './util.js';

export const TORCH = {
  issuer: 'https://lectio.kr',
  authorize: 'https://lectio.kr/oauth/authorize',
  token: 'https://lectio.kr/api/v1/platform/oauth/token',
  jwks: 'https://lectio.kr/api/v1/platform/oauth/jwks',
  revoke: 'https://lectio.kr/api/v1/platform/oauth/revoke'
};
export const SCOPE = 'openid profile academy';
const CLOCK_SKEW_SECONDS = 60;

export class LoginError extends Error {}

export async function pkceChallenge(verifier) {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(verifier))));
}

// 돌아갈 곳은 같은 사이트 안의 경로만 허용한다(열린 리디렉션 금지).
export function safeReturnPath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return '/';
  let url;
  try {
    url = new URL(value, 'https://same-origin.invalid');
  } catch {
    return '/';
  }
  if (url.origin !== 'https://same-origin.invalid' || url.pathname.startsWith('//')) return '/';
  if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) return '/';
  const room = url.pathname === '/' && isRoomCode(url.hash.slice(1)) ? url.hash : '';
  return url.pathname + url.search + room;
}

export function redirectUri(origin) {
  return `${origin}/auth/callback`;
}

export async function buildAuthorizeUrl({ clientId, origin, state, nonce, verifier }) {
  const url = new URL(TORCH.authorize);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri(origin));
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', await pkceChallenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

function decodePart(part) {
  const bytes = fromBase64Url(part);
  if (!bytes) throw new LoginError('bad-token');
  try {
    return JSON.parse(fromUtf8(bytes));
  } catch {
    throw new LoginError('bad-token');
  }
}

// id_token을 검사한다. ES256만 받는다. keys는 JWKS의 keys 배열.
// 통과하면 claims를, 아니면 LoginError를 던진다.
export async function verifyIdToken(token, { keys, issuer = TORCH.issuer, clientId, nonce, now = Date.now() }) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new LoginError('bad-token');
  const header = decodePart(parts[0]);
  if (header?.alg !== 'ES256') throw new LoginError('bad-alg');

  const list = Array.isArray(keys) ? keys.filter((key) => key?.kty === 'EC' && key.crv === 'P-256') : [];
  const jwk = header.kid ? list.find((key) => key.kid === header.kid) : list.length === 1 ? list[0] : undefined;
  if (!jwk) throw new LoginError('unknown-key');

  const signature = fromBase64Url(parts[2]);
  if (!signature || signature.length !== 64) throw new LoginError('bad-signature');
  let key;
  try {
    key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  } catch {
    throw new LoginError('bad-key');
  }
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, utf8(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new LoginError('bad-signature');

  const claims = decodePart(parts[1]);
  if (!claims || typeof claims !== 'object') throw new LoginError('bad-token');
  if (claims.iss !== issuer) throw new LoginError('bad-issuer');
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(clientId)) throw new LoginError('bad-audience');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now - CLOCK_SKEW_SECONDS * 1000) {
    throw new LoginError('expired');
  }
  if (typeof claims.iat === 'number' && claims.iat * 1000 > now + CLOCK_SKEW_SECONDS * 1000) {
    throw new LoginError('bad-iat');
  }
  if (typeof nonce !== 'string' || !sameText(String(claims.nonce ?? ''), nonce)) throw new LoginError('bad-nonce');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new LoginError('no-subject');
  return claims;
}

// claims에서 우리가 쓰는 것만 뽑는다. 학원이 없는 계정은 받지 않는다.
export function claimsToUserFields(claims) {
  const academy = claims.academy;
  if (!academy || typeof academy !== 'object' || academy.id === undefined || academy.id === null) {
    throw new LoginError('no-academy');
  }
  return {
    sub: claims.sub,
    name: claims.name,
    picture: claims.picture ?? null,
    academyId: String(academy.id),
    academyName: academy.name
  };
}

export function basicAuth(clientId, clientSecret) {
  return `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
}

// ---- 네트워크 ----

let jwksCache = { keys: null, at: 0 };
const JWKS_TTL_MS = 10 * 60 * 1000;

export async function fetchJwks(fetcher = fetch, force = false) {
  if (!force && jwksCache.keys && Date.now() - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const response = await fetcher(TORCH.jwks, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new LoginError('jwks-failed');
  const body = await response.json();
  if (!Array.isArray(body?.keys)) throw new LoginError('jwks-failed');
  jwksCache = { keys: body.keys, at: Date.now() };
  return body.keys;
}

// 키가 바뀌었을 수 있으니, 모르는 키라면 한 번만 새로 받아 다시 확인한다.
export async function verifyWithTorchKeys(token, options, fetcher = fetch) {
  try {
    return await verifyIdToken(token, { ...options, keys: await fetchJwks(fetcher) });
  } catch (error) {
    if (!(error instanceof LoginError) || error.message !== 'unknown-key') throw error;
    return verifyIdToken(token, { ...options, keys: await fetchJwks(fetcher, true) });
  }
}

export async function exchangeCode({ code, verifier, origin, clientId, clientSecret }, fetcher = fetch) {
  const response = await fetcher(TORCH.token, {
    method: 'POST',
    headers: {
      authorization: basicAuth(clientId, clientSecret),
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json'
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(origin),
      code_verifier: verifier
    })
  });
  if (!response.ok) throw new LoginError('token-failed');
  const body = await response.json();
  if (typeof body?.id_token !== 'string') throw new LoginError('token-failed');
  return body;
}

export async function revokeToken({ token, clientId, clientSecret }, fetcher = fetch) {
  try {
    await fetcher(TORCH.revoke, {
      method: 'POST',
      headers: { authorization: basicAuth(clientId, clientSecret), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token, token_type_hint: 'refresh_token' })
    });
  } catch {}
}
