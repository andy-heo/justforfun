import qrcode from 'qrcode-generator';
import { isRoomCode, makeRoomCode, normalizeRoomCode } from './protocol.js';

export function hostRoom() {
  const hash = normalizeRoomCode(location.hash.slice(1));
  const room = isRoomCode(hash) ? hash : makeRoomCode();
  if (location.hash !== '#' + room) history.replaceState(null, '', '#' + room);
  return room;
}

export function roomQr(address) {
  const code = qrcode(0, 'M');
  code.addData(new URL(address, location.origin).href);
  code.make();
  return code.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
}
