// 중계 서버. 방마다 Durable Object 하나가 폰과 게임 화면 사이에서 메시지를 그대로 넘겨 준다.

import { DurableObject } from 'cloudflare:workers';
import { CLOSE_FULL, CLOSE_REPLACED, frame, isRoomCode, unframe } from '../src/shared/protocol.js';

const MAX_PADS = 4;
const MAX_MESSAGE = 16 * 1024;
const OPEN = 1;

export default {
  async fetch(request, env) {
    const room = new URL(request.url).pathname.match(/^\/ws\/([^/]+)$/)?.[1];
    if (!isRoomCode(room)) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket only', { status: 426 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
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
    else this.#acceptPad(server, (query.get('k') ?? '').slice(0, 64));
    return new Response(null, { status: 101, webSocket: client });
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
    const pads = this.#open('pad').map((socket) => socket.deserializeAttachment().id);
    send(server, JSON.stringify({ t: 'welcome', pads: [...new Set(pads)] }));
    for (const pad of this.#open('pad')) send(pad, JSON.stringify({ t: 'host', on: true }));
  }

  // 같은 폰이 다시 붙으면(키가 같으면) 이전 번호를 물려받는다.
  #acceptPad(server, key) {
    const pads = this.#open('pad').map((socket) => ({ socket, ...socket.deserializeAttachment() }));
    const previous = key ? pads.find((pad) => pad.key === key) : undefined;
    let id = previous?.id ?? 1;
    if (!previous) {
      const used = new Set(pads.map((pad) => pad.id));
      while (used.has(id)) id++;
    }
    if (id > MAX_PADS) {
      server.accept();
      server.close(CLOSE_FULL, 'full');
      return;
    }
    this.ctx.acceptWebSocket(server, ['pad', `pad:${id}`]);
    server.serializeAttachment({ role: 'pad', id, key });
    previous?.socket.close(CLOSE_REPLACED, 'replaced');
    send(server, JSON.stringify({ t: 'welcome', id, host: this.#open('host').length > 0 }));
    if (!previous) this.#broadcast('host', JSON.stringify({ t: 'join', id }));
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
