import { clamp } from './car.js';

export function courierTarget(track,laps,best) {
  return best ?? Math.ceil(track.length*laps/15+3);
}

export function courierProgress(track,laps,seconds,elapsed) {
  return clamp(elapsed/seconds,0,1)*track.size*laps;
}

export function courierDelta(track,laps,seconds,elapsed,progress) {
  return elapsed-clamp(progress/(track.size*laps),0,1)*seconds;
}
