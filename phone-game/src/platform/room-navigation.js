import { isRoomCode } from '../shared/protocol.js';

export const hostHref = (path, room) => `${path}#${room}`;

export function padHref(path, room, simulated) {
  const query = new URLSearchParams();
  if (isRoomCode(room)) query.set('r', room);
  if (simulated) query.set('sim', '1');
  return query.size ? `${path}?${query}` : path;
}

export function hasJoinedRoom(room) {
  try { return isRoomCode(room) && sessionStorage.getItem('quest-room') === room; } catch { return false; }
}

export function rememberJoinedRoom(room) {
  try { sessionStorage.setItem('quest-room', room); } catch {}
}

export function nextPageEpoch() {
  const now = Date.now();
  try {
    const epoch = Math.max(now, Number(sessionStorage.getItem('quest-page')) + 1);
    sessionStorage.setItem('quest-page', String(epoch));
    return epoch;
  } catch { return now; }
}

export function ignoreLabVisit(room, visit) {
  if (typeof visit !== 'string') return;
  try { sessionStorage.setItem('quest-skip-lab:' + room, visit); } catch {}
}

export function shouldFollowLab(room, visit) {
  if (typeof visit !== 'string') return false;
  try {
    return sessionStorage.getItem('quest-skip-lab:' + room) !== visit;
  } catch { return true; }
}
