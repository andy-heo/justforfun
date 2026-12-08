// 중계 서버. 방마다 Durable Object 하나가 폰과 게임 화면 사이에서 메시지를 그대로 넘겨 준다.

import { DurableObject } from 'cloudflare:workers';
import { CLOSE_FULL, CLOSE_REPLACED, frame, isRoomCode, normalizeRoomCode, unframe } from '../src/shared/protocol.js';
import { handleAuth, handleMe, jsonResponse, sessionOf } from './auth.js';
import { Board } from './board.js';
import { cleanGame, cleanVariant, parseResultsBody } from './rank.js';
import { makeUser, relayUser } from './session.js';

export { Board };

const MAX_PADS = 4;
const MAX_MESSAGE = 16 * 1024;
const OPEN = 1;
const PENDING_MS = 10 * 60 * 1000;
const MAX_PENDING = 10;
const USER_HEADER = 'x-qa-user';
const MAX_BODY = 4096;

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

function boardOf(env, academyId) {
  return env.BOARDS.get(env.BOARDS.idFromName(`academy:${academyId}`));
}

// 폰의 웹소켓 요청에서 로그인 정보를 읽어 방에 넘긴다. 바깥에서 온 같은 이름의 헤더는 믿지 않고 지운다.
async function relay(request, env, room) {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('WebSocket only', { status: 426 });
  }
  const forwarded = new Request(request);
  forwarded.headers.delete(USER_HEADER);
  if (new URL(request.url).searchParams.get('role') !== 'host') {
    const user = await sessionOf(request, env);
    if (user) forwarded.headers.set(USER_HEADER, encodeURIComponent(JSON.stringify(user)));
  }
  return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(forwarded);
}

async function postResults(request, env, room) {
  const text = await request.text();
  if (text.length > MAX_BODY) return jsonResponse({ error: 'too-large' }, 413);
  let body;
  try {
    body = parseResultsBody(JSON.parse(text));
  } catch {
    body = null;
  }
  if (!body) return jsonResponse({ error: 'bad-request' }, 400);
  const out = await env.ROOMS.get(env.ROOMS.idFromName(room)).submitResults(body);
  return out.error ? jsonResponse({ error: out.error }, out.status) : jsonResponse({ results: out.results });
}

async function leaderboardAudience(request, env, params) {
  const viewer = await sessionOf(request, env);
  if (viewer) return { viewer, academy: { id: viewer.aid, name: viewer.an } };
  const room = normalizeRoomCode(params.get('room'));
  const academy = isRoomCode(room) ? await env.ROOMS.get(env.ROOMS.idFromName(room)).academy() : null;
  return { viewer, academy };
}

async function getLeaderboard(request, env) {
  const params = new URL(request.url).searchParams;
  const game = cleanGame(params.get('game'));
  const variant = cleanVariant(params.get('variant'));
  if (!game || variant === null) return jsonResponse({ error: 'bad-request' }, 400);
  const { viewer, academy } = await leaderboardAudience(request, env, params);
  if (!academy) return jsonResponse({ academy: null, viewer: 'guest', entries: [] });

  const member = Boolean(viewer);
  const board = await boardOf(env, academy.id).read({ game, variant, member, viewerSub: viewer?.sub ?? null });
  return jsonResponse({
    academy: { name: board.academyName ?? academy.name },
    viewer: member ? 'member' : 'guest',
    entries: board.entries
  });
}

async function listLeaderboards(request, env) {
  const params = new URL(request.url).searchParams;
  const game = params.has('game') ? cleanGame(params.get('game')) : null;
  if ((params.has('game') && !game) || (params.has('room') && !isRoomCode(normalizeRoomCode(params.get('room'))))) {
    return jsonResponse({ error: 'bad-request' }, 400);
  }
  const { viewer, academy } = await leaderboardAudience(request, env, params);
  if (!academy) return jsonResponse({ academy: null, viewer: 'guest', boards: [] });
  const { academyName, boards } = await boardOf(env, academy.id).list(game);
  return jsonResponse({ academy: { name: academyName ?? academy.name }, viewer: viewer ? 'member' : 'guest', boards });
}

async function handleApi(request, env, path) {
  const method = request.method;
  const only = (expected, run) =>
    method === expected ? run() : new Response('Method not allowed', { status: 405, headers: { allow: expected, 'cache-control': 'no-store' } });

  if (path === '/api/me') return only('GET', () => handleMe(request, env));
  if (path === '/api/me/delete') {
    return only('POST', async () => {
      const user = await sessionOf(request, env);
      if (!user) return jsonResponse({ error: 'login-required' }, 401);
      const { removed } = await boardOf(env, user.aid).remove(user.sub);
      return jsonResponse({ ok: true, removed });
    });
  }
  if (path === '/api/leaderboard') return only('GET', () => getLeaderboard(request, env));
  if (path === '/api/leaderboards') return only('GET', () => listLeaderboards(request, env));
  const room = path.match(/^\/api\/rooms\/([^/]+)\/results$/)?.[1];
  if (room !== undefined) {
    const code = normalizeRoomCode(room);
    if (!isRoomCode(code)) return jsonResponse({ error: 'bad-room' }, 404);
    return only('POST', () => postResults(request, env, code));
  }
  return notFound();
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/auth/')) return handleAuth(request, env, path);
    if (path.startsWith('/api/')) return handleApi(request, env, path);
    const room = path.match(/^\/ws\/([^/]+)$/)?.[1];
    if (!isRoomCode(room)) return new Response('Not found', { status: 404 });
    return relay(request, env, room);
  }
};

function send(socket, text) {
  try {
    socket.send(text);
  } catch {}
}

export class Room extends DurableObject {
  async fetch(request) {
    const query = new URL(request.url).searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    if (query.get('role') === 'host') this.#acceptHost(server);
    else await this.#acceptPad(server, (query.get('k') ?? '').slice(0, 64), this.#userOf(request));
    return new Response(null, { status: 101, webSocket: client });
  }

  // 바깥 Worker가 확인해서 붙여 준 로그인 정보. 모양이 이상하면 로그인 안 한 것으로 본다.
  #userOf(request) {
    const raw = request.headers.get(USER_HEADER);
    if (!raw) return null;
    try {
      const user = JSON.parse(decodeURIComponent(raw));
      return makeUser({ sub: user.sub, name: user.name, picture: user.picture, academyId: user.aid, academyName: user.an });
    } catch {
      return null;
    }
  }

  // 같은 방의 로그인한 폰이 속한 학원(순위표를 고를 때 쓴다).
  academy() {
    const counts = new Map();
    for (const socket of this.#open('pad')) {
      const user = socket.deserializeAttachment().u;
      if (user) counts.set(user.aid, { id: user.aid, name: user.an, n: (counts.get(user.aid)?.n ?? 0) + 1 });
    }
    const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
    return top ? { id: top.id, name: top.name } : null;
  }

  // 게임 화면이 보낸 결과를 저장하거나 보류한다.
  async submitResults({ game, variant, better, results }) {
    const now = Date.now();
    this.recent = (this.recent ?? []).filter((at) => now - at < 60_000);
    if (this.recent.length >= 30) return { error: 'rate-limited', status: 429 };
    this.recent.push(now);

    const out = [];
    for (const { pad, score } of results) {
      const socket = this.#open(`pad:${pad}`)[0];
      if (!socket) {
        out.push({ pad, status: 'ignored', best: null });
        continue;
      }
      const { u: user, key } = socket.deserializeAttachment();
      let status = 'ignored';
      let best = null;
      if (user) {
        best = (await boardOf(this.env, user.aid).submit({ game, variant, better, user, score })).best;
        status = 'saved';
      } else if (key) {
        this.#addPending(key, { game, variant, better, score, at: now });
        status = 'pending';
      }
      out.push({ pad, status, best });
      if (status !== 'ignored') send(socket, JSON.stringify({ t: 'result', game, variant, score, status }));
    }
    return { results: out };
  }

  #addPending(key, item) {
    const now = Date.now();
    const old = (this.ctx.storage.kv.get(`pending:${key}`) ?? []).filter((entry) => now - entry.at < PENDING_MS);
    this.ctx.storage.kv.put(`pending:${key}`, [...old, item].slice(-MAX_PENDING));
  }

  // 로그인하지 않았던 폰이 같은 키로 로그인해서 돌아오면, 10분 안의 보류 결과를 저장한다.
  async #claimPending(socket, key, user) {
    const items = this.ctx.storage.kv.get(`pending:${key}`);
    if (!items) return;
    this.ctx.storage.kv.delete(`pending:${key}`);
    const now = Date.now();
    for (const { game, variant, better, score, at } of items) {
      if (now - at >= PENDING_MS) continue;
      await boardOf(this.env, user.aid).submit({ game, variant, better, user, score });
      send(socket, JSON.stringify({ t: 'result', game, variant, score, status: 'saved' }));
    }
  }

  // 로그인해서 다시 붙는 폰이 예전 번호를 되찾도록, 키별 번호를 10분 동안 기억한다.
  #rememberSlot(key, id) {
    const kv = this.ctx.storage.kv;
    const now = Date.now();
    for (const [name, value] of kv.list({ prefix: 'slot:' })) {
      if (now - value.at >= PENDING_MS) kv.delete(name);
    }
    kv.put(`slot:${key}`, { id, at: now });
  }

  #rememberedSlot(key, used) {
    const slot = this.ctx.storage.kv.get(`slot:${key}`);
    const fresh = slot && Date.now() - slot.at < PENDING_MS && Number.isInteger(slot.id);
    return fresh && slot.id >= 1 && slot.id <= MAX_PADS && !used.has(slot.id) ? slot.id : undefined;
  }

  #open(tag) {
    return this.ctx.getWebSockets(tag).filter((socket) => socket.readyState === OPEN);
  }

  #broadcast(tag, text) {
    for (const socket of this.#open(tag)) send(socket, text);
  }

  // 게임 화면은 방에 하나만 둔다. 새로 들어오면 이전 화면을 내보낸다.
  #acceptHost(server) {
    for (const old of this.#open('host')) old.close(CLOSE_REPLACED, 'replaced');
    this.ctx.acceptWebSocket(server, ['host']);
    server.serializeAttachment({ role: 'host' });
    const pads = this.#open('pad').map((socket) => socket.deserializeAttachment());
    const welcome = { t: 'welcome', pads: [...new Set(pads.map((pad) => pad.id))] };
    const users = {};
    for (const pad of pads) if (pad.u) users[pad.id] = relayUser(pad.u);
    if (Object.keys(users).length > 0) welcome.users = users;
    send(server, JSON.stringify(welcome));
    for (const pad of this.#open('pad')) send(pad, JSON.stringify({ t: 'host', on: true }));
  }

  // 같은 폰이 다시 붙으면(키가 같으면) 이전 번호를 물려받는다.
  async #acceptPad(server, key, user) {
    const pads = this.#open('pad').map((socket) => ({ socket, ...socket.deserializeAttachment() }));
    const previous = key ? pads.find((pad) => pad.key === key) : undefined;
    const used = new Set(pads.map((pad) => pad.id));
    let id = previous?.id ?? (user && key ? this.#rememberedSlot(key, used) : undefined) ?? 1;
    if (!previous) {
      while (used.has(id)) id++;
    }
    if (id > MAX_PADS) {
      server.accept();
      server.close(CLOSE_FULL, 'full');
      return;
    }
    this.ctx.acceptWebSocket(server, ['pad', `pad:${id}`]);
    server.serializeAttachment(user ? { role: 'pad', id, key, u: user } : { role: 'pad', id, key });
    if (key) this.#rememberSlot(key, id);
    previous?.socket.close(CLOSE_REPLACED, 'replaced');
    const welcome = { t: 'welcome', id, host: this.#open('host').length > 0 };
    if (user) welcome.user = relayUser(user);
    send(server, JSON.stringify(welcome));
    if (!previous) {
      const join = { t: 'join', id };
      if (user) join.user = relayUser(user);
      this.#broadcast('host', JSON.stringify(join));
    } else if (previous.u?.sub !== user?.sub) {
      this.#broadcast('host', JSON.stringify({ t: 'user', id, user: user ? relayUser(user) : null }));
    }
    if (user && key) await this.#claimPending(server, key, user);
  }

  webSocketMessage(socket, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE) return;
    const from = socket.deserializeAttachment();
    if (from.role === 'pad') {
      this.#broadcast('host', frame(from.id, message));
      return;
    }
    const framed = unframe(message);
    if (!framed) return;
    this.#broadcast(framed[0] === 0 ? 'pad' : `pad:${framed[0]}`, framed[1]);
  }

  webSocketClose(socket) {
    this.#left(socket);
  }

  webSocketError(socket) {
    this.#left(socket);
  }

  #left(socket) {
    const from = socket.deserializeAttachment();
    if (from?.role === 'pad') {
      const stillHere = this.#open(`pad:${from.id}`).some((other) => other !== socket);
      if (!stillHere) this.#broadcast('host', JSON.stringify({ t: 'leave', id: from.id }));
    } else if (from?.role === 'host') {
      const stillHere = this.#open('host').some((other) => other !== socket);
      if (!stillHere) this.#broadcast('pad', JSON.stringify({ t: 'host', on: false }));
    }
  }
}
