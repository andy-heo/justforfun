import { CAR } from './car.js';

export function botControls(track, car, index) {
  const ahead = (index + 6 + Math.round(Math.abs(car.speed) * .35)) % track.size;
  const wanted = Math.atan2(track.x[ahead] - car.x, track.z[ahead] - car.z);
  const error = Math.atan2(Math.sin(car.heading - wanted), Math.cos(car.heading - wanted));
  const far = (index + 10 + Math.round(Math.abs(car.speed) * 1.2)) % track.size;
  const delta = track.heading(far) - track.heading(index);
  const bend = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
  const target = bend > .5 ? 17 : bend > .25 ? 26 : CAR.topSpeed;
  return {
    steer: Math.max(-1, Math.min(1, error * 2.5)),
    gas: car.speed < target ? 1 : 0,
    brake: car.speed > target + 3 ? 1 : 0
  };
}
