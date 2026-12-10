import test from 'node:test';
import assert from 'node:assert/strict';
import { newBall,newRack,stepLane,STEP } from '../src/games/bowling/lane.js';
import { BALLS, bandFor,fittedShot,oilFor,touchSpeed,trickRack,trickStars } from '../src/games/bowling/skill.js';

function pinfall(frame, aim, hook) {
  const speed=touchSpeed(bandFor(frame,0).center,frame,0);
  const rack=newRack();
  const ball=newBall(fittedShot({x:0,aim,speed,hook},'classic',frame,true));
  for(let time=0;time<4;time+=STEP)stepLane(ball,rack,STEP,false,0);
  return rack.filter(pin=>pin.down).length;
}

test('gold timing alone is not a strike, and the oil gives hook a useful role',()=>{
  for(let frame=0;frame<3;frame++)assert.ok(pinfall(frame,0,0)<10);
  assert.equal(pinfall(0,.00328,0),10);
  assert.equal(pinfall(1,0,-33/122),10);
  assert.notEqual(oilFor(0).name,oilFor(1).name);
  assert.ok(bandFor(0,3).width<bandFor(0,0).width);
  assert.notEqual(bandFor(1,0).center,bandFor(0,0).center);
});

test('ball styles change speed and curvature in opposing directions',()=>{
  const shot={x:0,aim:0,speed:8,hook:.5};
  const glide=fittedShot(shot,'glide',0,true), power=fittedShot(shot,'power',0,true);
  assert.ok(glide.speed<power.speed);
  assert.ok(glide.hook>power.hook);
  assert.notEqual(BALLS.glide.color,BALLS.power.color);
});

test('the three trick racks offer partial and full-star clears',()=>{
  assert.deepEqual([0,1,2].map(i=>trickRack(i).length),[1,2,3]);
  assert.deepEqual([0,1,2,3].map(i=>trickStars(i,3)),[0,1,2,3]);
});
