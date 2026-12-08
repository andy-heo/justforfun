// 폰(pad)·게임 화면(host)·중계 서버가 함께 쓰는 메시지 규칙.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PATTERN = /^[A-HJ-NP-Z2-9]{4}$/;

export const CLOSE_REPLACED = 4001;
export const CLOSE_FULL = 4002;
export const BUTTON = { A: 1, B: 2, CENTER: 4 };

export function makeRoomCode(bytes = crypto.getRandomValues(new Uint8Array(4))) {
  return Array.from(bytes, (byte) => ALPHABET[byte & 31]).join('');
}

export function normalizeRoomCode(text) {
  return String(text ?? '').trim().toUpperCase();
}

export function isRoomCode(text) {
  return typeof text === 'string' && ROOM_PATTERN.test(text);
}

// 중계 서버를 지나는 메시지는 "폰번호|내용" 꼴이다. 번호는 서버가 붙이므로 폰이 속일 수 없다.
export function frame(id, payload) {
  return `${id}|${payload}`;
}

export function unframe(text) {
  const cut = text.indexOf('|');
  if (cut < 1 || cut > 3) return null;
  const id = Number(text.slice(0, cut));
  return Number.isInteger(id) && id >= 0 ? [id, text.slice(cut + 1)] : null;
}

function round(value, digits) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function triple(values, digits) {
  return values ? values.map((value) => round(value, digits)) : null;
}

// n: 순번, o: 방향(alpha, beta, gamma 도), a: 중력 포함 가속도(m/s²), r: 회전 속도(도/초), b: 버튼
export function encodeState(n, sensors, buttons, values, shakes, epoch) {
  return JSON.stringify({
    t: 's',
    n,
    o: triple(sensors.o, 2),
    a: triple(sensors.a, 2),
    r: triple(sensors.r, 1),
    b: buttons,
    v: values,
    k: shakes,
    e: epoch
  });
}

export function decode(text) {
  if (typeof text !== 'string') return null;
  try {
    const message = JSON.parse(text);
    return message && typeof message === 'object' && typeof message.t === 'string' ? message : null;
  } catch {
    return null;
  }
}

function isTriple(value) {
  return value === null || (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite));
}

export function isValues(values) {
  return Array.isArray(values) && values.length <= 8 && values.every(Number.isFinite);
}

export function isState(message) {
  return message?.t === 's'
    && Number.isSafeInteger(message.n) && message.n >= 0
    && Number.isInteger(message.b)
    && (message.v === undefined || isValues(message.v))
    && (message.k === undefined || (Number.isInteger(message.k) && message.k >= 0 && message.k <= 65535))
    && (message.e === undefined || (Number.isSafeInteger(message.e) && message.e >= 0))
    && isTriple(message.o)
    && isTriple(message.a)
    && isTriple(message.r);
}
