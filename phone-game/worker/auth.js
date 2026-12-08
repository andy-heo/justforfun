// /auth/* 와 /api/me 처리. 비밀값·쿠키·토큰·이름은 로그에 남기지 않는다.

import {
  LoginError,
  buildAuthorizeUrl,
  claimsToUserFields,
  exchangeCode,
  revokeToken,
  safeReturnPath,
  TORCH,
  verifyWithTorchKeys
} from './oidc.js';
import {
  LOGIN_COOKIE,
  LOGIN_SECONDS,
  SESSION_COOKIE,
  SESSION_SECONDS,
  createSessionCookieValue,
  hasSecret,
  makeUser,
  publicUser,
  readSession,
  signValue,
  verifyValue
} from './session.js';
import { clearCookie, parseCookies, randomToken, sameText, serializeCookie } from './util.js';

export function publicOrigin(request, env) {
  if (env.PUBLIC_ORIGIN) {
    try {
      const url = new URL(env.PUBLIC_ORIGIN);
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
    } catch {}
  }
  return new URL(request.url).origin;
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });
}

function pageResponse(title, message, link, status = 200) {
  const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1424;color:#eef1f8;font:18px/1.6 system-ui,sans-serif}main{max-width:22em;padding:2em;text-align:center}h1{font-size:1.3em}a{display:inline-block;margin-top:1em;padding:.7em 1.4em;border-radius:2em;background:#7cf5c4;color:#0f1424;text-decoration:none;font-weight:700}</style></head><body><main><h1>${escape(title)}</h1><p>${escape(message)}</p><a href="${escape(link)}">돌아가기</a></main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

function redirect(location, cookies = []) {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 302, headers });
}

function secureFor(origin) {
  return origin.startsWith('https:');
}

function sessionCookie(value, origin) {
  return serializeCookie(SESSION_COOKIE, value, { maxAge: SESSION_SECONDS, secure: secureFor(origin) });
}

const loginCookieOptions = (origin) => ({ path: '/auth', secure: secureFor(origin) });

export async function sessionOf(request, env) {
  return hasSecret(env.SESSION_SECRET) ? readSession(env.SESSION_SECRET, request.headers.get('cookie')) : null;
}

async function login(request, env) {
  const origin = publicOrigin(request, env);
  const ret = safeReturnPath(new URL(request.url).searchParams.get('return'));
  if (!env.TORCH_CLIENT_ID || !env.TORCH_CLIENT_SECRET || !hasSecret(env.SESSION_SECRET)) {
    return pageResponse('로그인이 아직 설정되지 않았어요', '관리자에게 알려 주세요. 로그인 없이도 게임은 할 수 있어요.', ret, 503);
  }
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken();
  const packed = await signValue(env.SESSION_SECRET, { k: 'login', s: state, n: nonce, v: verifier, r: ret, exp: Date.now() + LOGIN_SECONDS * 1000 });
  const url = await buildAuthorizeUrl({ clientId: env.TORCH_CLIENT_ID, origin, state, nonce, verifier });
  return redirect(url, [serializeCookie(LOGIN_COOKIE, packed, { ...loginCookieOptions(origin), maxAge: LOGIN_SECONDS })]);
}

async function callback(request, env) {
  const origin = publicOrigin(request, env);
  const params = new URL(request.url).searchParams;
  const clearLogin = clearCookie(LOGIN_COOKIE, loginCookieOptions(origin));
  if (!env.TORCH_CLIENT_ID || !env.TORCH_CLIENT_SECRET || !hasSecret(env.SESSION_SECRET)) {
    return pageResponse('로그인이 아직 설정되지 않았어요', '관리자에게 알려 주세요.', '/', 503);
  }
  const saved = await verifyValue(env.SESSION_SECRET, parseCookies(request.headers.get('cookie'))[LOGIN_COOKIE]);
  const login = saved?.k === 'login' ? saved : null;
  const fail = (message) => {
    const response = pageResponse('로그인하지 못했어요', message, login?.r ?? '/', 400);
    response.headers.append('set-cookie', clearLogin);
    return response;
  };

  if (!login || !sameText(String(params.get('state') ?? ''), login.s)) {
    return fail('로그인 시간이 지났어요. 처음부터 다시 해 주세요.');
  }
  // 취소해서 돌아온 경우: 오던 곳으로 보낸다.
  if (params.get('error') === 'access_denied') return redirect(login.r, [clearLogin]);
  if (params.get('error')) return fail('로그인이 끝나지 않았어요. 다시 해 주세요.');
  if (params.get('iss') !== TORCH.issuer) return fail('로그인 서버를 확인하지 못했어요. 다시 해 주세요.');
  const code = params.get('code');
  if (!code || code.length > 2048) return fail('로그인 정보가 없어요. 다시 해 주세요.');

  try {
    const tokens = await exchangeCode({
      code,
      verifier: login.v,
      origin,
      clientId: env.TORCH_CLIENT_ID,
      clientSecret: env.TORCH_CLIENT_SECRET
    });
    const claims = await verifyWithTorchKeys(tokens.id_token, { clientId: env.TORCH_CLIENT_ID, nonce: login.n });
    const user = makeUser(claimsToUserFields(claims));
    if (!user) throw new LoginError('no-academy');
    // Torch 토큰은 보관하지 않는다. 오래 남는 것(리프레시 토큰)은 바로 폐기한다.
    if (typeof tokens.refresh_token === 'string') {
      await revokeToken({ token: tokens.refresh_token, clientId: env.TORCH_CLIENT_ID, clientSecret: env.TORCH_CLIENT_SECRET });
    }
    const value = await createSessionCookieValue(env.SESSION_SECRET, user);
    return redirect(login.r, [sessionCookie(value, origin), clearLogin]);
  } catch (error) {
    if (error instanceof LoginError && error.message === 'no-academy') {
      return fail('학원 계정으로 로그인해야 해요.');
    }
    return fail('로그인이 잘 안 됐어요. 잠시 뒤에 다시 해 주세요.');
  }
}

// 개발용: .dev.vars 에 DEV_LOGIN=1 이 있고 내 컴퓨터(localhost)일 때만 열린다.
async function devLogin(request, env) {
  const url = new URL(request.url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (env.DEV_LOGIN !== '1' || !local || !hasSecret(env.SESSION_SECRET)) {
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  const params = url.searchParams;
  const user = makeUser({
    sub: params.get('sub') || `dev-${randomToken(6)}`,
    name: params.get('name') || '테스트',
    picture: null,
    academyId: params.get('academy') || 'dev-academy',
    academyName: params.get('academy') || 'dev-academy'
  });
  const value = await createSessionCookieValue(env.SESSION_SECRET, user);
  return redirect(safeReturnPath(params.get('return')), [sessionCookie(value, publicOrigin(request, env))]);
}

function logout(request, env) {
  return jsonResponse({ ok: true }, 200, {
    'set-cookie': clearCookie(SESSION_COOKIE, { secure: secureFor(publicOrigin(request, env)) })
  });
}

export async function handleAuth(request, env, path) {
  const method = request.method;
  const only = (expected, run) =>
    method === expected ? run() : new Response('Method not allowed', { status: 405, headers: { allow: expected, 'cache-control': 'no-store' } });
  switch (path) {
    case '/auth/login':
      return only('GET', () => login(request, env));
    case '/auth/callback':
      return only('GET', () => callback(request, env));
    case '/auth/dev-login':
      return only('GET', () => devLogin(request, env));
    case '/auth/logout':
      return only('POST', () => logout(request, env));
    default:
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
}

export async function handleMe(request, env) {
  const user = await sessionOf(request, env);
  return jsonResponse({ user: user ? publicUser(user) : null });
}
