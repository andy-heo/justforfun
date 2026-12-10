import test from 'node:test';
import assert from 'node:assert/strict';
import { HEAD, newBall, newRack, stepLane, STEP } from '../src/games/bowling/lane.js';
import { finishRows, orderResults, POCKET, splitLeave, summarize, trailFor } from '../src/games/bowling/round.js';
import { rankRoundResults, roundWinners } from '../src/platform/room-history.js';

test('the lane guide traces a manually aimed straight pocket strike', () => {
  const shot = { x: 0, aim: Math.atan2(POCKET, HEAD), speed: 8.05, hook: 0 };
  const rack = newRack();
  const ball = newBall(shot);
  const path = trailFor(shot,false);
  assert.ok(path.length > 9);
  assert.ok(Math.abs(path.at(-1).x - POCKET) < .004);
  for (let i=0;i<1000;i++) stepLane(ball,rack,STEP,false,0);
  assert.ok(rack.every(pin=>pin.down));
});

test('four tenth frames carry explicit places through the real shell result ranking',()=>{
  const fills=[[0,10,0],[10,0,0],[0,0],[0,0]];
  const entries=fills.map((rolls,id)=>({
    ...summarize([...Array.from({length:9},()=>[0,0]),rolls]),
    player:{id},deliveries:20
  }));
  const {ordered,places,reason}=orderResults(entries);
  assert.equal(reason,'strikes');
  assert.deepEqual(ordered.map(row=>[row.player.id,places.get(row)]),[[1,1],[0,2],[2,3],[3,3]]);
  const shell=rankRoundResults(entries.map(row=>row.player),finishRows(entries,places),'higher');
  assert.deepEqual(shell.map(({playerId,score,rank,tied})=>[playerId,score,rank,tied]),
    [[1,10,1,false],[0,10,2,false],[2,0,3,true],[3,0,3,true]]);
  assert.deepEqual(roundWinners(shell).map(row=>row.playerId),[1]);
});

test('split scoring recognizes 7–10 with the head pin down',()=>{
  const rack=newRack();
  rack.forEach((pin,i)=>{pin.down=i!==6 && i!==9;});
  assert.ok(splitLeave(rack));
  rack[7].down=rack[8].down=false;
  assert.equal(splitLeave(rack),false);
  rack[7].down=rack[8].down=true;
  rack[0].down=false;
  assert.equal(splitLeave(rack),false);
});

test('a tie goes to strikes, then spares, then the last frame, and can still be shared', () => {
  const base={score:100,strikes:2,spares:3,last:14};
  const contender={...base,last:17};
  const leader={...base,strikes:3,last:4};
  assert.equal(orderResults([base,contender]).reason,'last');
  assert.equal(orderResults([base,{...base,spares:4}]).reason,'spares');
  assert.equal(orderResults([base,leader,contender]).reason,'strikes');
  assert.deepEqual(orderResults([base,leader,contender]).ordered,[leader,contender,base]);
  assert.equal(orderResults([base,{...base}]).tied.length,2);
  assert.equal(orderResults([]).tied.length,0);
  assert.equal(orderResults([leader,{...leader},base]).reason,'strikes');
});

test('recap includes settled frame values and tenth-frame bonus marks', () => {
  const s=summarize([[10],[10],[10],[8,2],[10,7,3]]);
  assert.equal(s.score,118);
  assert.equal(s.strikes,4);
  assert.equal(s.spares,2);
  assert.equal(s.best,30);
  assert.equal(s.last,20);
  assert.deepEqual(s.totals,[30,28,20,20,20]);
});
