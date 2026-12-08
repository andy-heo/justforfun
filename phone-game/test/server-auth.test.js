import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoginError, buildAuthorizeUrl, claimsToUserFields, pkceChallenge, safeReturnPath, verifyIdToken } from '../worker/oidc.js';
import { SESSION_SECONDS, createSessionCookieValue, makeUser, readSession, signValue, verifyValue } from '../worker/session.js';
import { toBase64Url, utf8 } from '../worker/util.js';

const SECRET = 'test-secret-only-for-unit-tests-0123456789';

// ---- 서명 쿠키 ----

test('signed cookie round-trips and keeps Korean text', async () => {
  const value = await signValue(SECRET, { a: '김민수', exp: Date.now() + 1000 });
  const payload = await verifyValue(SECRET, value);
  assert.equal(payload.a, '김민수');
});

test('signed cookie rejects tampering, wrong secret, expiry and junk', async () => {
  const now = 1_000_000;
  const value = await signValue(SECRET, { a: 1, exp: now + 1000 });
  const [body, mac] = value.split('.');
  assert.ok(await verifyValue(SECRET, value, now));
  const forgedBody = toBase64Url(utf8(JSON.stringify({ a: 2, exp: now + 1000 })));
  assert.equal(await verifyValue(SECRET, `${forgedBody}.${mac}`, now), null);
  assert.equal(await verifyValue(SECRET, `${body}.${mac.slice(0, -2)}AA`, now), null);
  assert.equal(await verifyValue('another-secret-another-secret', value, now), null);
  assert.equal(await verifyValue(SECRET, value, now + 1000), null, 'expired');
  assert.equal(await verifyValue(SECRET, value, now + 5000), null, 'expired');
  for (const junk of ['', 'a', 'a.b.c', '.', 'x.y', undefined, null, 5]) {
    assert.equal(await verifyValue(SECRET, junk, now), null);
  }
  assert.equal(await verifyValue('short', value, now), null, 'too-short secret is refused');
});

test('session lasts 12 hours and carries only the expected fields', async () => {
  const user = makeUser({ sub: 'u1', name: '이서', picture: 'https://img.example/a.png', academyId: 7, academyName: '퀘스트' });
  const now = 5_000_000;
  const value = await createSessionCookieValue(SECRET, user, now);
  assert.equal(SESSION_SECONDS, 12 * 3600);
  const cookie = `x=1; qa_session=${value}; y=2`;
  assert.deepEqual(await readSession(SECRET, cookie, now + 11 * 3600 * 1000), {
    sub: 'u1', name: '이서', picture: 'https://img.example/a.png', aid: '7', an: '퀘스트'
  });
  assert.equal(await readSession(SECRET, cookie, now + 12 * 3600 * 1000), null);
  assert.equal(await readSession(SECRET, 'x=1', now), null);
  assert.equal(await readSession(SECRET, undefined, now), null);
});

test('a login-state cookie cannot be used as a session', async () => {
  const value = await signValue(SECRET, { k: 'login', sub: 'u1', name: 'a', aid: 'x', an: 'y', exp: Date.now() + 1000 });
  assert.equal(await readSession(SECRET, `qa_session=${value}`), null);
});

test('makeUser cleans input and rejects a missing academy', () => {
  assert.equal(makeUser({ sub: 'u', name: 'a', academyId: '', academyName: 'x' }), null);
  assert.equal(makeUser({ sub: '', name: 'a', academyId: '1', academyName: 'x' }), null);
  const user = makeUser({ sub: 'u', name: '  a\n\tb  ', picture: 'http://insecure/x.png', academyId: '1', academyName: 'x' });
  assert.equal(user.name, 'a b');
  assert.equal(user.picture, null, 'only https pictures');
  assert.equal(makeUser({ sub: 'u', name: 'x'.repeat(100), academyId: '1', academyName: 'x' }).name.length, 40);
});

// ---- PKCE, 주소 ----

test('PKCE S256 challenge matches the RFC 7636 example', async () => {
  assert.equal(
    await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
  );
});

test('authorize URL carries state, nonce, PKCE and an exact redirect_uri', async () => {
  const url = new URL(await buildAuthorizeUrl({ clientId: 'cid', origin: 'https://game.example', state: 'S', nonce: 'N', verifier: 'v'.repeat(43) }));
  assert.equal(url.origin + url.pathname, 'https://lectio.kr/oauth/authorize');
  const p = url.searchParams;
  assert.equal(p.get('response_type'), 'code');
  assert.equal(p.get('client_id'), 'cid');
  assert.equal(p.get('redirect_uri'), 'https://game.example/auth/callback');
  assert.equal(p.get('scope'), 'openid profile academy');
  assert.equal(p.get('state'), 'S');
  assert.equal(p.get('nonce'), 'N');
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('code_challenge'), await pkceChallenge('v'.repeat(43)));
});

test('return path must be a same-origin path', () => {
  assert.equal(safeReturnPath('/'), '/');
  assert.equal(safeReturnPath('/pad?room=ABCD&k=1'), '/pad?room=ABCD&k=1');
  assert.equal(safeReturnPath('/a/b#frag'), '/a/b');
  assert.equal(safeReturnPath('/#ABCD'), '/#ABCD');
  assert.equal(safeReturnPath('/pad/#ABCD'), '/pad/');
  assert.equal(safeReturnPath('/#wrong-room'), '/');
  for (const bad of [
    undefined, null, '', 'pad', 'https://evil.example', '//evil.example', '/\\evil.example', '/\\\\evil',
    'javascript:alert(1)', '/ok\r\nSet-Cookie: x=1', '/x\\y', '/auth/login', '/auth', '/a'.repeat(300),
    '/a/..//evil.example'
  ]) {
    assert.equal(safeReturnPath(bad), '/', String(bad).slice(0, 30));
  }
});

test('academy claims become user fields; accounts without an academy are refused', () => {
  const fields = claimsToUserFields({ sub: 's', name: 'n', picture: null, academy: { id: 12, name: 'A' } });
  assert.deepEqual(fields, { sub: 's', name: 'n', picture: null, academyId: '12', academyName: 'A' });
  assert.throws(() => claimsToUserFields({ sub: 's', name: 'n' }), LoginError);
});

// ---- id_token ----

const ISS = 'https://lectio.kr';
const CLIENT = 'lca_test_client';

async function makeKey(kid) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { ...jwk, kid, use: 'sig', alg: 'ES256' } };
}

async function mint(privateKey, claims, header = { alg: 'ES256', typ: 'JWT', kid: 'k1' }) {
  const head = toBase64Url(utf8(JSON.stringify(header)));
  const body = toBase64Url(utf8(JSON.stringify(claims)));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, utf8(`${head}.${body}`));
  return `${head}.${body}.${toBase64Url(new Uint8Array(signature))}`;
}

const NOW = 1_800_000_000_000;
const goodClaims = () => ({
  iss: ISS, aud: CLIENT, sub: 'u1', exp: NOW / 1000 + 600, iat: NOW / 1000 - 5, nonce: 'n-1',
  name: '김민수', picture: null, role: 'student', academy: { id: 3, name: '퀘스트' }
});
const options = (keys, extra = {}) => ({ keys, clientId: CLIENT, nonce: 'n-1', now: NOW, ...extra });

async function reason(promise) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof LoginError, `unexpected ${error}`);
    return error.message;
  }
  return 'accepted';
}

test('id_token: a good token is accepted', async () => {
  const { privateKey, jwk } = await makeKey('k1');
  const claims = await verifyIdToken(await mint(privateKey, goodClaims()), options([jwk]));
  assert.equal(claims.sub, 'u1');
  assert.equal(claims.academy.name, '퀘스트');
});

test('id_token: audience may be a list containing our client id', async () => {
  const { privateKey, jwk } = await makeKey('k1');
  const token = await mint(privateKey, { ...goodClaims(), aud: ['other', CLIENT] });
  assert.equal((await verifyIdToken(token, options([jwk]))).sub, 'u1');
});

test('id_token: every bad variant is refused for the right reason', async () => {
  const { privateKey, jwk } = await makeKey('k1');
  const other = await makeKey('k1');
  const check = async (token, expected, opts = options([jwk])) => assert.equal(await reason(verifyIdToken(token, opts)), expected);

  await check(await mint(privateKey, { ...goodClaims(), aud: 'someone-else' }), 'bad-audience');
  await check(await mint(privateKey, { ...goodClaims(), aud: ['a', 'b'] }), 'bad-audience');
  await check(await mint(privateKey, { ...goodClaims(), iss: 'https://evil.example' }), 'bad-issuer');
  await check(await mint(privateKey, { ...goodClaims(), iss: undefined }), 'bad-issuer');
  await check(await mint(privateKey, { ...goodClaims(), exp: NOW / 1000 - 3600 }), 'expired');
  await check(await mint(privateKey, { ...goodClaims(), exp: undefined }), 'expired');
  await check(await mint(privateKey, { ...goodClaims(), nonce: 'other' }), 'bad-nonce');
  await check(await mint(privateKey, { ...goodClaims(), nonce: undefined }), 'bad-nonce');
  await check(await mint(privateKey, goodClaims()), 'bad-nonce', options([jwk], { nonce: undefined }));
  await check(await mint(privateKey, { ...goodClaims(), iat: NOW / 1000 + 3600 }), 'bad-iat');
  await check(await mint(privateKey, { ...goodClaims(), sub: undefined }), 'no-subject');

  // 알고리즘
  await check(await mint(privateKey, goodClaims(), { alg: 'none', kid: 'k1' }), 'bad-alg');
  await check(await mint(privateKey, goodClaims(), { alg: 'HS256', kid: 'k1' }), 'bad-alg');
  await check(await mint(privateKey, goodClaims(), { alg: 'RS256', kid: 'k1' }), 'bad-alg');
  await check(await mint(privateKey, goodClaims(), { alg: 'es256', kid: 'k1' }), 'bad-alg');
  await check(`${toBase64Url(utf8('{"alg":"none"}'))}.${toBase64Url(utf8(JSON.stringify(goodClaims())))}.`, 'bad-alg');

  // 서명·키
  await check(await mint(other.privateKey, goodClaims()), 'bad-signature');
  await check(await mint(privateKey, goodClaims(), { alg: 'ES256', kid: 'zzz' }), 'unknown-key');
  await check(await mint(privateKey, goodClaims()), 'unknown-key', options([]));
  const token = await mint(privateKey, goodClaims());
  const parts = token.split('.');
  const tampered = `${parts[0]}.${toBase64Url(utf8(JSON.stringify({ ...goodClaims(), sub: 'admin' })))}.${parts[2]}`;
  await check(tampered, 'bad-signature');

  // 모양
  for (const junk of ['', 'a.b', 'a.b.c.d', '....', null, undefined]) {
    assert.notEqual(await reason(verifyIdToken(junk, options([jwk]))), 'accepted');
  }
});

test('id_token: a key without kid is only used when it is the sole key', async () => {
  const { privateKey, jwk } = await makeKey('k1');
  const second = await makeKey('k2');
  const token = await mint(privateKey, goodClaims(), { alg: 'ES256' });
  assert.equal((await verifyIdToken(token, options([jwk]))).sub, 'u1');
  assert.equal(await reason(verifyIdToken(token, options([jwk, second.jwk]))), 'unknown-key');
});
