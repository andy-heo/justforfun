import { clamp } from './car.js';

export function pickupAppearance(distance) {
  return {
    scale:1-.4*clamp((distance-10)/15,0,1),
    opacity:.72+.28*clamp((distance-2)/4,0,1)
  };
}

export function padLane(track,index,sideOffset) {
  const side = Math.sign(sideOffset) || 1;
  const branch = Math.min(...[-1,0,1].map(step =>
    track.shortcutWidth((index+step+track.size)%track.size,side)));
  const shortcut = Math.abs(sideOffset) > 1 && branch > 0;
  const laneWidth = shortcut ? branch : track.width;
  return {
    lateral:side*(laneWidth*.5+(shortcut ? track.width : 0)),
    halfWidth:laneWidth*.35,
    halfLength:track.length/track.size
  };
}

export function onRaceTile(track,tile,car) {
  if (car.y >= .7) return false;
  if (tile.kind === 'box') return Math.hypot(car.x-tile.x,car.z-tile.z) < 2.7;
  const dx = car.x-tile.x, dz = car.z-tile.z;
  const { index,halfWidth,halfLength } = tile;
  return Math.abs(dx*track.tx[index]+dz*track.tz[index]) <= halfLength &&
    Math.abs(-dx*track.tz[index]+dz*track.tx[index]) <= halfWidth;
}

export function raceTiles(track) {
  const tiles = [];
  const boxes = track.course.boxes ?? [.065,.28,.51,.78].map(at => [at,[-5.15/7,0,5.15/7]]);
  for (const [frac,lanes] of boxes) {
    const center = Math.round(track.size*frac);
    for (const lane of lanes) {
      const index = (center-(lanes.length === 3 && Math.abs(lane) > .3 ? 1 : 0)+track.size)%track.size;
      const lateral = lane*track.width*(lanes.length === 3 ? .69 : .84);
      const [x,z] = track.point(index,lateral);
      tiles.push({ kind:'box',x,z,index,cooldown:0 });
    }
  }
  const pads = track.course.pads ?? [[.17,-4/7,'boost'],[.40,4/7,'jump'],[.65,-4/7,'boost'],[.89,4/7,'boost']];
  for (const [frac,sideOffset,kind] of pads) {
    const index = Math.round(track.size*frac);
    const bounds = padLane(track,index,sideOffset);
    const [x,z] = track.point(index,bounds.lateral);
    tiles.push({ kind,x,z,index,cooldown:0,...bounds });
  }
  return tiles;
}
