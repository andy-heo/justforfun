import { CAR, clamp, wrapAngle } from './car.js';

export function botControls(track, racer, elapsed, racers) {
  const { car, index, number } = racer;
  const lookahead = 4 + Math.round(Math.max(0, car.speed) * .22);
  const ahead = (index + lookahead) % track.size;
  const far = (ahead + 7) % track.size;
  const bend = wrapAngle(track.heading(far) - track.heading(index));
  const lane = racer.item ? Math.sin(elapsed * .31 + number) * 3 : racer.lane;
  const [x, z] = track.point(ahead, lane);
  const error = wrapAngle(car.heading - Math.atan2(x - car.x, z - car.z));
  const target = CAR.topSpeed - Math.min(12, Math.abs(bend) * 12) - racer.pace;
  const behind = racers.some(other => other !== racer && other.progress < racer.progress &&
    Math.hypot(other.car.x - car.x, other.car.z - car.z) < 16);
  return {
    steer: clamp(error * 2.9 - car.slip * .023, -1, 1),
    gas: Number(elapsed > -.45 + racer.pace * .13 && car.speed < target),
    brake: Number(car.speed > target + 3 && !car.boost),
    drift: Math.abs(bend) > .26 && Math.abs(error) > .12 && Math.abs(error) < .9 && car.speed > 15,
    use: racer.item && elapsed > racer.useAt,
    rear: racer.item === 'rivet' && behind
  };
}
