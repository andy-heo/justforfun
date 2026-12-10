import { CAR, clamp, wrapAngle } from './car.js';

export function nearbyShot(racer,racers) {
  const { car,item } = racer;
  if (item !== 'rivet' && item !== 'foam') return null;
  let closest = 20, shot = null;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  for (const other of racers) {
    if (other === racer || other.finishedAt !== null || other.car.grace || other.car.y >= 1.35) continue;
    const x = other.car.x-car.x, z = other.car.z-car.z;
    const distance = Math.hypot(x,z);
    if (distance < 2.8 || distance >= closest) continue;
    const rear = x*fx+z*fz < 0;
    if (item === 'foam' && (!rear || distance > 12)) continue;
    const axis = car.heading+(rear ? Math.PI : 0);
    const radial = (other.car.vx*x+other.car.vz*z)/distance;
    const flight = item === 'rivet' ? clamp((distance-2.6)/Math.max(15,54-radial),0,.75) : 0;
    const heading = Math.atan2(x+other.car.vx*flight,z+other.car.vz*flight);
    if (Math.abs(wrapAngle(heading-axis)) > (item === 'rivet' ? .34 : .23)) continue;
    closest = distance;
    shot = { rear, heading:item === 'rivet' ? heading : undefined };
  }
  return shot;
}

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
  const shot = elapsed >= racer.useAt-.82 ? nearbyShot(racer,racers) : null;
  const weapon = racer.item === 'rivet' || racer.item === 'foam';
  return {
    steer: clamp(error * 2.9 - car.slip * .023, -1, 1),
    gas: Number(elapsed > -.45 + racer.pace * .13 && car.speed < target),
    brake: Number(car.speed > target + 3 && !car.boost),
    drift: Math.abs(bend) > .26 && Math.abs(error) > .12 && Math.abs(error) < .9 && car.speed > 15,
    use: racer.item && (shot !== null || elapsed > racer.useAt+(weapon ? 2.1 : 0)),
    rear: shot?.rear ?? racer.item === 'foam',
    aimHeading:shot?.heading
  };
}
