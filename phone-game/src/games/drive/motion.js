import { clamp } from './car.js';

export const HIT_DURATION = .62;
const approach = (value,target,dt,rate) => value + (target-value)*(1-Math.exp(-rate*dt));
const smooth = n => n*n*(3-2*n);

export function spinPose(age,direction = 1) {
  const throwTime = clamp(age/.24,0,1);
  const recovery = smooth(clamp((age-.24)/(HIT_DURATION-.24),0,1));
  const yaw = (smooth(throwTime)+recovery)*Math.PI*direction;
  return {
    yaw, lift:.42*Math.sin(Math.PI*throwTime)*(1-.4*throwTime),
    roll:direction*(Math.sin(Math.PI*throwTime)*.33 - Math.sin(Math.PI*recovery)*.15),
    recoil:Math.sin(Math.PI*clamp(age/.15,0,1))
  };
}

export function createMotion() {
  return { bank:0, pitch:0, lean:0, headTurn:0, earFollow:0, speed:0,
    suspension:0, landing:0, airborne:false, boostAge:Infinity };
}

export function stepMotion(pose,car,dt) {
  const airtime = car.air > 0;
  const boost = car.boost > 0;
  const impact = car.hit ? spinPose(HIT_DURATION-car.hit,car.hitDir||1) : null;
  const braking = clamp((pose.speed-car.speed)*.14,-.12,.22);
  if (pose.airborne && !airtime) pose.landing = 1;
  pose.airborne = airtime;
  pose.landing = Math.max(0,pose.landing-dt*3.5);
  const settle = Math.cos((1-pose.landing)*Math.PI*1.65)*pose.landing;
  const windup = car.air > .69 ? (car.air-.69)/.17 : 0;
  const extension = airtime ? Math.sin(car.air/.86*Math.PI) : 0;
  pose.suspension = approach(pose.suspension,-.12*windup+.13*extension-.17*settle,dt,23);
  pose.bank = approach(pose.bank,car.steer*(car.drifting ? .25 : .145)+(impact?.roll ?? 0),dt,12);
  pose.pitch = approach(pose.pitch,braking - (boost ? .092 : 0) + car.air*.21 - pose.suspension*.28,dt,16);
  pose.lean = approach(pose.lean,-car.steer*(car.drifting ? .32 : .21)+(impact?.roll ?? 0)*1.44,dt,9);
  pose.headTurn = approach(pose.headTurn,-car.steer*.57,dt,13);
  pose.earFollow = approach(pose.earFollow,pose.lean,dt,6);
  pose.speed = approach(pose.speed,car.speed,dt,8);
  pose.boostAge = boost ? (Number.isFinite(pose.boostAge) ? pose.boostAge+dt : 0) : Infinity;
  pose.impact = impact;
}

export function boostPunch(age) {
  if (age < .10) return 10*smooth(clamp(age/.10,0,1));
  return 10*Math.exp(-(age-.10)*9.4);
}
