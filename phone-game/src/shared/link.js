// 폰과 게임 화면을 잇는 통로.
// 먼저 중계 서버(WebSocket)로 연결하고, 가능하면 그 위에서 직접 연결(WebRTC)을 협상한다.
// 직접 연결이 열리면 센서 값은 그쪽으로만 보내고, 실패하거나 끊기면 중계 서버로 되돌아간다.

import { CLOSE_FULL, CLOSE_REPLACED, decode, frame, unframe } from './protocol.js';

const ICE_SERVERS = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const PING_EVERY = 500;
const RELAY_PING_WHILE_DIRECT = 10; // 직접 연결 중에는 중계 서버를 5초에 한 번만 잰다
const DIRECT_SILENCE = 2500;
const DIRECT_OPEN_TIMEOUT = 8000;
const DIRECT_RETRY_AFTER = 5000;
const DIRECT_ATTEMPTS = 3;
const canDirect = typeof RTCPeerConnection !== 'undefined';

// 닫히는 중인 채널에 보내면 예외가 난다. 센서 값은 잃어도 되므로 그냥 버린다.
function trySend(channel, text) {
  try {
    channel.send(text);
  } catch {}
}

function relayUrl(room, query) {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}/ws/${room}?${query}`;
}

// 끊기면 스스로 다시 붙는 WebSocket.
class Relay {
  #url;
  #handlers;
  #socket = null;
  #delay = 500;
  #timer = 0;
  #closingTimer = 0;
  #stopped = false;

  constructor(url, handlers) {
    this.#url = url;
    this.#handlers = handlers;
    this.#connect();
  }

  get open() {
    return this.#socket?.readyState === WebSocket.OPEN;
  }

  send(text) {
    if (!this.open) {
      const socket = this.#socket;
      if (socket?.readyState === WebSocket.CLOSING && !this.#closingTimer) {
        // 닫는 중인 연결이 응답하지 않아도 다시 붙어요.
        this.#closingTimer = setTimeout(() => this.#closed(socket), 1500);
      }
      return false;
    }
    this.#socket.send(text);
    return true;
  }

  retryNow() {
    if (this.#stopped || this.#socket) return;
    clearTimeout(this.#timer);
    this.#connect();
  }

  #connect() {
    const socket = this.#socket = new WebSocket(this.#url);
    socket.onopen = () => {
      if (this.#socket === socket) this.#delay = 500;
    };
    socket.onmessage = (event) => {
      if (this.#socket === socket && typeof event.data === 'string') this.#handlers.message(event.data);
    };
    socket.onclose = ({ code }) => this.#closed(socket, code);
  }

  #closed(socket, code) {
    if (this.#socket !== socket) return;
    clearTimeout(this.#closingTimer);
    this.#closingTimer = 0;
    this.#socket = null;
    const fatal = code === CLOSE_REPLACED ? 'replaced' : code === CLOSE_FULL ? 'full' : null;
    this.#stopped = fatal !== null;
    this.#handlers.close(fatal);
    if (this.#stopped) return;
    this.#timer = setTimeout(() => this.#connect(), this.#delay);
    this.#delay = Math.min(this.#delay * 2, 4000);
  }
}

function padKey() {
  const makeKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  try {
    let key = sessionStorage.getItem('pad-key');
    if (!key) {
      key = makeKey();
      sessionStorage.setItem('pad-key', key);
    }
    return key;
  } catch {
    return makeKey();
  }
}

// 폰 쪽. onStatus({ relay, direct, id, host, fatal }), onMessage(message)
export class PadLink {
  status = { relay: false, direct: false, id: 0, host: false, fatal: null, retrying: false };
  tabId = padKey();
  #relay;
  #handlers;
  #peer = null;
  #channel = null;
  #chain = Promise.resolve();
  #generation = 0;
  #attempts = 0;
  #directSeen = 0;
  #openTimer = 0;
  #retryTimer = 0;

  constructor(room, handlers) {
    this.#handlers = handlers;
    this.#relay = new Relay(relayUrl(room, `role=pad&k=${this.tabId}`), {
      message: (text) => this.#fromRelay(text),
      close: (fatal) => {
        if (fatal) this.#dropDirect(false);
        this.#set({ relay: false, host: this.status.direct && this.status.host, fatal, retrying: !fatal });
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.#relay.retryNow();
    });
    addEventListener('online', () => this.#relay.retryNow());
  }

  // 센서 값처럼 조금 잃어도 되는 메시지를 가장 빠른 길로 보낸다.
  send(text) {
    if (this.#channel) {
      if (performance.now() - this.#directSeen > DIRECT_SILENCE) {
        this.#dropDirect(true);
      } else {
        if (this.#channel.bufferedAmount < 4096) trySend(this.#channel, text);
        return;
      }
    }
    this.#relay.send(text);
  }

  sendReliable(message) {
    return this.#relay.send(JSON.stringify(message));
  }

  #set(change) {
    Object.assign(this.status, change);
    this.#handlers.onStatus(this.status);
  }

  #fromRelay(text) {
    const message = decode(text);
    if (!message) return;
    if (message.t === 'welcome') {
      if (message.id !== this.status.id) this.#dropDirect(false);
      this.#handlers.onMessage(message);
      this.#set({ relay: true, id: message.id, host: message.host, fatal: null, retrying: false });
      if (message.host && !this.#channel) this.#startDirect(true);
    } else if (message.t === 'host') {
      this.#set({ host: message.on });
      if (message.on) this.#startDirect(true);
      else this.#dropDirect(false);
      this.#handlers.onMessage(message);
    } else if (message.t === 'ping') {
      this.#relay.send(JSON.stringify({ t: 'pong', k: message.k }));
    } else if (message.t === 'rtc') {
      this.#signal(message);
    } else {
      this.#handlers.onMessage(message);
    }
  }

  #fromDirect(text) {
    const message = decode(text);
    if (!message) return;
    if (message.t === 'ping') {
      this.#directSeen = performance.now();
      if (this.#channel) trySend(this.#channel, JSON.stringify({ t: 'pong', k: message.k }));
    } else {
      this.#handlers.onMessage(message);
    }
  }

  #startDirect(fresh) {
    this.#dropDirect(false);
    if (fresh) this.#attempts = 0;
    if (!canDirect || !this.status.host || this.#attempts >= DIRECT_ATTEMPTS) return;
    this.#attempts++;
    const generation = ++this.#generation;
    const peer = this.#peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const channel = peer.createDataChannel('pad', { ordered: false, maxRetransmits: 0 });
    const signal = (body) => this.#peer === peer && this.#relay.send(JSON.stringify({ t: 'rtc', g: generation, ...body }));

    channel.onopen = () => {
      if (this.#peer !== peer) return;
      clearTimeout(this.#openTimer);
      this.#channel = channel;
      this.#directSeen = performance.now();
      this.#attempts = 0;
      this.#set({ direct: true });
    };
    channel.onmessage = (event) => { if (this.#peer === peer) this.#fromDirect(event.data); };
    channel.onclose = () => {
      if (this.#peer === peer) this.#dropDirect(true);
    };
    peer.onicecandidate = (event) => {
      if (event.candidate) signal({ ice: event.candidate });
    };
    peer.onconnectionstatechange = () => {
      if (this.#peer === peer && peer.connectionState === 'failed') this.#dropDirect(true);
    };
    this.#openTimer = setTimeout(() => this.#dropDirect(true), DIRECT_OPEN_TIMEOUT);
    this.#chain = peer.createOffer()
      .then((offer) => peer.setLocalDescription(offer))
      .then(() => signal({ sdp: peer.localDescription }))
      .catch(() => {
        if (this.#peer === peer) this.#dropDirect(true);
      });
  }

  #signal(message) {
    const peer = this.#peer;
    if (!peer || message.g !== this.#generation) return;
    this.#chain = this.#chain.then(async () => {
      if (this.#peer !== peer) return;
      if (message.sdp) await peer.setRemoteDescription(message.sdp);
      else if (message.ice) await peer.addIceCandidate(message.ice);
    }).catch(() => {});
  }

  #dropDirect(retry) {
    clearTimeout(this.#openTimer);
    clearTimeout(this.#retryTimer);
    const peer = this.#peer;
    this.#peer = null;
    this.#channel = null;
    peer?.close();
    if (this.status.direct) this.#set({ direct: false, host: this.status.host && this.#relay.open });
    if (retry) this.#retryTimer = setTimeout(() => this.#startDirect(false), DIRECT_RETRY_AFTER);
  }
}

// 게임 화면 쪽.
// handlers: status, join(id, user), leave(id), state(id, message), event(id, event),
//           user(id, user), result(message), latency, path, presence
export class HostLink {
  #relay;
  #handlers;
  #peers = new Map();
  #tick = 0;
  #pingKey = 0;

  constructor(room, handlers) {
    this.#handlers = handlers;
    this.#relay = new Relay(relayUrl(room, 'role=host'), {
      message: (text) => this.#fromRelay(text),
      close: (fatal) => this.#handlers.status({ relay: false, fatal })
    });
    setInterval(() => this.#ping(), PING_EVERY);
    addEventListener('online', () => this.#relay.retryNow());
  }

  // 폰으로 보내는 메시지(진동 요청 등). 순서와 도착이 보장되는 중계 서버로 보낸다.
  send(id, message) {
    return this.#relay.send(frame(id, JSON.stringify(message)));
  }

  report(id, message) {
    const channel = this.#peers.get(id)?.channel;
    if (channel) trySend(channel, JSON.stringify(message));
    else this.send(id, message);
  }

  #peerFor(id, user) {
    let peer = this.#peers.get(id);
    if (!peer) {
      peer = { id, connection: null, channel: null, chain: Promise.resolve(), pending: new Map(), directSeen: 0 };
      this.#peers.set(id, peer);
      this.#handlers.join(id, user);
    } else if (user !== undefined) {
      this.#handlers.user?.(id, user);
    }
    return peer;
  }

  #remove(id) {
    const peer = this.#peers.get(id);
    if (!peer) return;
    this.#peers.delete(id);
    this.#closeDirect(peer);
    this.#handlers.leave(id);
  }

  #fromRelay(text) {
    if (text.startsWith('{')) {
      const message = decode(text);
      if (message?.t === 'welcome') {
        this.#handlers.status({ relay: true, fatal: null });
        const present = new Set(message.pads ?? []);
        for (const id of [...this.#peers.keys()]) if (!present.has(id)) this.#remove(id);
        for (const id of present) this.#peerFor(id, message.users?.[id]);
      } else if (message?.t === 'join') {
        // The relay can recycle a wire ID before the previous socket's close is reported.
        this.#remove(message.id);
        this.#peerFor(message.id, message.user);
      } else if (message?.t === 'leave') {
        this.#remove(message.id);
      } else if (message?.t === 'user') {
        this.#peerFor(message.id, message.user);
      } else if (message?.t === 'result') {
        this.#handlers.result?.(message);
      }
      return;
    }
    const framed = unframe(text);
    if (framed) this.#fromPad(this.#peerFor(framed[0]), framed[1], 'relay');
  }

  #fromPad(peer, text, path) {
    const message = decode(text);
    if (!message) return;
    if (message.t === 's') {
      this.#handlers.state(peer.id, message);
    } else if (message.t === 'presence') {
      this.#handlers.presence?.(peer.id, message);
    } else if (message.t === 'pong') {
      const sent = peer.pending.get(message.k);
      if (!sent) return;
      peer.pending.delete(message.k);
      if (sent.path === 'direct') peer.directSeen = performance.now();
      this.#handlers.latency?.(peer.id, sent.path, performance.now() - sent.time);
    } else if (message.t === 'rtc' && path === 'relay') {
      peer.chain = peer.chain.then(() => this.#signal(peer, message)).catch(() => {});
    } else if (message.t === 'event' && path === 'relay') {
      this.#handlers.event?.(peer.id, message.event);
    }
  }

  #ping() {
    const now = performance.now();
    const relayTurn = this.#tick++ % RELAY_PING_WHILE_DIRECT === 0;
    for (const peer of this.#peers.values()) {
      for (const [key, sent] of peer.pending) if (now - sent.time > 5000) peer.pending.delete(key);
      if (peer.channel && now - peer.directSeen > DIRECT_SILENCE) this.#closeDirect(peer);

      const key = ++this.#pingKey;
      const ping = JSON.stringify({ t: 'ping', k: key });
      if (peer.channel) {
        peer.pending.set(key, { time: now, path: 'direct' });
        trySend(peer.channel, ping);
        if (!relayTurn) continue;
        const relayKey = ++this.#pingKey;
        peer.pending.set(relayKey, { time: now, path: 'relay' });
        this.#relay.send(frame(peer.id, JSON.stringify({ t: 'ping', k: relayKey })));
      } else {
        peer.pending.set(key, { time: now, path: 'relay' });
        this.#relay.send(frame(peer.id, ping));
      }
    }
  }

  async #signal(peer, message) {
    if (!canDirect || this.#peers.get(peer.id) !== peer) return;
    if (message.sdp?.type === 'offer') {
      this.#closeDirect(peer);
      const connection = peer.connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const generation = peer.generation = message.g;
      const reply = (body) => peer.connection === connection && this.send(peer.id, { t: 'rtc', g: generation, ...body });
      connection.onicecandidate = (event) => {
        if (event.candidate) reply({ ice: event.candidate });
      };
      connection.ondatachannel = (event) => this.#adopt(peer, connection, event.channel);
      connection.onconnectionstatechange = () => {
        if (peer.connection === connection && connection.connectionState === 'failed') this.#closeDirect(peer);
      };
      await connection.setRemoteDescription(message.sdp);
      await connection.setLocalDescription(await connection.createAnswer());
      reply({ sdp: connection.localDescription });
    } else if (message.ice && peer.connection && message.g === peer.generation) {
      await peer.connection.addIceCandidate(message.ice);
    }
  }

  #adopt(peer, connection, channel) {
    const opened = () => {
      if (peer.connection !== connection || peer.channel === channel) return;
      peer.channel = channel;
      peer.directSeen = performance.now();
      this.#handlers.path?.(peer.id, true);
    };
    channel.onopen = opened;
    channel.onmessage = (event) => {
      if (peer.connection === connection && peer.channel === channel) this.#fromPad(peer, event.data, 'direct');
    };
    channel.onclose = () => {
      if (peer.connection === connection) this.#closeDirect(peer);
    };
    if (channel.readyState === 'open') opened();
  }

  #closeDirect(peer) {
    const wasDirect = peer.channel !== null;
    const connection = peer.connection;
    peer.connection = null;
    peer.channel = null;
    connection?.close();
    if (wasDirect && this.#peers.has(peer.id)) this.#handlers.path?.(peer.id, false);
  }
}
