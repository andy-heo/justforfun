import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshBasicMaterial, Raycaster, Scene, Vector3 } from 'three';
import { CAR, bump, createCar, stepCar } from '../src/games/drive/car.js';
import { applyCourseHazards, makeCourseHazards, moveCourseHazards } from '../src/games/drive/course-hazards.js';
import game, { courses } from '../src/games/drive/game.js';
import { itemShake } from '../src/games/drive/item-gesture.js';
import { ITEMS, drawItem, hit, stepHazards, useItem } from '../src/games/drive/items.js';
import { kartTypes } from '../src/games/drive/garage.js';
import { nearbyShot } from '../src/games/drive/bot.js';
import { courierDelta, courierProgress, courierTarget } from '../src/games/drive/courier.js';
import { HIT_DURATION, boostPunch, createMotion, spinPose, stepMotion } from '../src/games/drive/motion.js';
import { FINISH_WINDOW, RACE_LIMIT, STEP, advance, createRace, launchResult, secondsLeft, standings, stepRace } from '../src/games/drive/race.js';
import { podiumRacers, raceResults, resultGroups, resultLine, roomHeadline } from '../src/games/drive/standings.js';
import { createTrack } from '../src/games/drive/track.js';
import { trackWalls } from '../src/games/drive/track-props.js';
import { onRaceTile, pickupAppearance, raceTiles } from '../src/games/drive/track-tiles.js';
import { viewLayout, viewportRect } from '../src/games/drive/view-layout.js';

const track = createTrack(courses.mesa.points);
const input = { gas: 1, brake: 0, steer: 0 };
const silent = new Map();
const entrant = (id, bot = true) => ({ id, bot });
const raceWith = (...entrants) => createRace(track, entrants, { random: () => .65 });

test('every boost and jump decal covers 70% of its centered lane, including Caldera’s branch', () => {
  for (const course of Object.values(courses)) {
    const circuit = createTrack(course.points,course);
    for (const tile of raceTiles(circuit).filter(tile => tile.kind !== 'box')) {
      const side = Math.sign(tile.lateral);
      const branch = Math.abs(tile.lateral) > circuit.width ? circuit.width : 0;
      const laneWidth = 2*(Math.abs(tile.lateral)-branch);
      assert.ok(Math.abs(tile.halfWidth*2-laneWidth*.70) < 1e-9);
      for (const step of [-1,0,1]) {
        const row = (tile.index+step+circuit.size)%circuit.size;
        const edge = branch ? circuit.width+circuit.shortcutWidth(row,side) : circuit.width;
        assert.ok(Math.abs(tile.lateral)+tile.halfWidth < edge);
        assert.ok(Math.abs(tile.lateral)-tile.halfWidth > branch);
      }
      assert.equal(onRaceTile(circuit,tile,{ x:tile.x,z:tile.z,y:0 }),true);
      const [x,z] = circuit.point(tile.index,tile.lateral+(tile.halfWidth+.05)*side);
      assert.equal(onRaceTile(circuit,tile,{ x,z,y:0 }),false);
    }
  }
});

test('close rivet opportunities lead a moving rival and permit a rear shot', () => {
  const owner = { car:createCar(0,0,0),item:'rivet',finishedAt:null };
  const front = { car:createCar(.5,12,0),finishedAt:null };
  front.car.vx = 3;
  front.car.vz = 18;
  const shot = nearbyShot(owner,[owner,front]);
  assert.equal(shot.rear,false);
  assert.ok(shot.heading > Math.atan2(front.car.x,front.car.z));
  const tail = { car:createCar(0,-11,0),finishedAt:null };
  assert.equal(nearbyShot(owner,[owner,tail]).rear,true);
  assert.equal(nearbyShot(owner,[owner,{car:createCar(17,13,0),finishedAt:null}]),null);
  front.car.grace = .7;
  assert.equal(nearbyShot(owner,[owner,front]),null);
});

test('pickup detail scales to 60 percent at range and only fades up close', () => {
  assert.deepEqual(pickupAppearance(25),{ scale:.60,opacity:1 });
  assert.deepEqual(pickupAppearance(2),{ scale:1,opacity:.72 });
  assert.deepEqual(pickupAppearance(6),{ scale:1,opacity:1 });
  const row = raceTiles(track).slice(0,3);
  assert.ok(row[1].index > row[0].index);
  assert.equal(row[0].index,row[2].index);
});

test('best genuine human leads at their actual overall place ahead of assisted context', () => {
  const race = raceWith(entrant('AI'),entrant('assisted',false),entrant('human',false),entrant('DNF',false));
  race.racers[0].finishedAt = 40;
  Object.assign(race.racers[1],{ finishedAt:42,assisted:true });
  Object.assign(race.racers[2],{ finishedAt:48,name:'노을' });
  race.ordered = standings(race.racers);
  const {humans,context,lead} = resultGroups(raceResults(race).rows);
  assert.equal(roomHeadline(lead,3),'노을 · 3위');
  assert.deepEqual(humans.map(row => row.id),['human','DNF']);
  assert.deepEqual(context.map(row => row.id),['AI','assisted']);
  assert.deepEqual(podiumRacers(race.ordered).map(row => row.id),['human']);
});

test('the starter courier offers a real target immediately and uses a previous best when available', () => {
  const starter = courierTarget(track,3,null);
  assert.ok(starter > 60);
  assert.equal(courierTarget(track,3,74.31),74.31);
  assert.equal(courierProgress(track,3,starter,starter*.5),track.size*1.5);
  assert.ok(courierDelta(track,3,starter,starter*.5-2,track.size*1.5) < 0);
  assert.ok(courierDelta(track,3,starter,starter*.5+2,track.size*1.5) > 0);
});

test('a timed-out race shares the full classified grid while preserving the human DNF', () => {
  const race = raceWith(entrant('human',false),...Array.from({length:5},(_,i) => entrant(`bot-${i}`)));
  race.racers[0].progress = 9;
  race.racers.slice(1).forEach((racer,i) => { racer.finishedAt=51+i; racer.bestLap=16+i; });
  const summary = raceResults(race);
  assert.deepEqual(summary.rows.map(row => row.id),['bot-0','bot-1','bot-2','bot-3','bot-4','human']);
  assert.equal(summary.rows[2].gap,2);
  assert.equal(summary.rows.at(-1).time,null);
  assert.equal(resultLine(summary.rows.at(-1),summary.laps),'6위 · 미완주 (1/3바퀴)');
  assert.equal(resultLine(summary.rows[0],summary.laps),'1위 · 0:51.00');
});

test('an item throws the car away from its source and clears boost', () => {
  const car = createCar(4,0,0);
  Object.assign(car,{ vx:0,vz:29,boost:1.1 });
  const racer = { car,finishedAt:null };
  const actions = [];
  hit(racer,'rivet',(_racer,action) => actions.push(action),{ x:5,z:0 });
  assert.equal(car.hit,HIT_DURATION);
  assert.equal(car.hitDir,-1);
  assert.ok(car.vx < -5 && car.vz < 16);
  assert.equal(car.boost,0);
  assert.deepEqual(actions,['hit']);
  assert.equal(spinPose(.24,-1).yaw,-Math.PI);
  assert.equal(spinPose(HIT_DURATION).yaw,Math.PI*2);
  assert.equal(spinPose(.15).recoil,Math.sin(Math.PI));
});

test('boost punches the camera for 100 ms and suspension compresses then recovers at touchdown', () => {
  assert.equal(boostPunch(0),0);
  assert.equal(boostPunch(.1),10);
  assert.ok(boostPunch(.3) < 2);
  const motion = createMotion(), car = createCar();
  car.air = .86;
  stepMotion(motion,car,STEP);
  assert.ok(motion.suspension < 0);
  car.air = .43;
  for (let i=0;i<6;i++) stepMotion(motion,car,STEP);
  assert.ok(motion.suspension > .05);
  car.air = 0;
  for (let i=0;i<4;i++) stepMotion(motion,car,STEP);
  assert.ok(motion.suspension < 0);
  for (let i=0;i<60;i++) stepMotion(motion,car,STEP);
  assert.ok(Math.abs(motion.suspension) < .001);
});

test('each kart has a measurable advantage and the three choices can be shared', () => {
  const entries = Object.values(kartTypes).map(tune => createCar(0,0,0,tune));
  const [comet,dart,spool] = entries;
  for (let i=0;i<40;i++) for (const car of entries) stepCar(car,input,true,STEP);
  assert.ok(spool.speed > comet.speed && spool.speed > dart.speed);
  for (let i=0;i<250;i++) for (const car of entries) stepCar(car,input,true,STEP);
  assert.ok(comet.speed > dart.speed && comet.speed > spool.speed);
  for (const car of entries) stepCar(car,{ ...input, steer:.70 },true,STEP);
  assert.ok(Math.abs(dart.heading) > Math.abs(spool.heading));
  assert.equal(game.roles.length,3);
  assert.ok(game.roles.every(role => role.roleHint && role.limit == null));
});

test('the finish countdown uses the earliest human finish and the global race deadline', () => {
  const race = raceWith(entrant(1,false),entrant(2,false),entrant(3));
  race.elapsed = 213;
  assert.equal(secondsLeft(race),27);
  race.racers[0].finishedAt = 212;
  race.racers[1].finishedAt = 201;
  race.racers[2].finishedAt = 200;
  race.ordered = standings(race.racers);
  assert.equal(secondsLeft(race),201+FINISH_WINDOW-race.elapsed);
  race.elapsed = RACE_LIMIT;
  assert.equal(secondsLeft(race),0);
});

test('a reverse crossing cannot overwrite the best lap with a partial split', () => {
  const racer = { index:99, progress:99, laps:0, timedLaps:0, lapStarted:2, finishedAt:null };
  advance(racer,0,100,3,22);
  assert.equal(racer.bestLap,20);
  advance(racer,99,100,3,22.6);
  advance(racer,0,100,3,23);
  assert.equal(racer.bestLap,20);
  assert.equal(racer.lapStarted,22);
});

test('Each player gets a camera from the grid onward and only the podium shares a camera', () => {
  const full = [0,0,1,1];
  const quadrants = [[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]];
  const byCount = [
    [full],
    [[0,0,.5,1],[.5,0,.5,1]],
    quadrants.slice(0,3),
    quadrants
  ];
  for (const [index,boxes] of byCount.entries()) {
    const count = index + 1;
    for (const phase of ['grid','race']) {
      assert.deepEqual(viewLayout(phase,count),{ shared: false, boxes });
    }
    assert.deepEqual(viewLayout('podium',count),{ shared: true, boxes: [full] });
  }
});

test('An odd-size canvas uses common edges between all four viewports', () => {
  const { boxes } = viewLayout('race',4);
  assert.deepEqual(boxes.map(box => viewportRect(box,1601,901)),[
    [0,450,801,451],[801,450,800,451],[0,0,801,450],[801,0,800,450]
  ]);
});

test('All six routes are closed, uniformly sampled, and have separate boards', () => {
  assert.equal(Object.keys(courses).length,6);
  for (const [id,course] of Object.entries(courses)) {
    const t = createTrack(course.points,course);
    assert.ok(t.length > 350 && t.length < 850,id);
    const gap = t.length / t.size;
    for (let i = 0; i < t.size; i++) {
      const n = (i + 1) % t.size;
      assert.ok(Math.abs(Math.hypot(t.x[n] - t.x[i], t.z[n] - t.z[i]) - gap) < .12);
      const [x,z] = t.point(i,2.5);
      const here = t.locate(x,z,i);
      assert.equal(here.index,i);
      assert.ok(Math.abs(here.lateral-2.5) < 1e-4);
    }
  }
  assert.equal(new Set(Object.keys(courses).map(track => game.variant({ track }))).size,6);
  assert.equal(game.score.better,'lower');
  assert.notEqual(game.variant({track:'frost'}),game.variant({track:'mesa'}));
  assert.notEqual(game.variant({laps:'2'}),game.variant({laps:'3'}));
  assert.notEqual(game.variant({bots:'off'}),game.variant({bots:'fill'}));
});

test('The grid holds everyone in place and only a late throttle press triggers launch boost', () => {
  assert.equal(launchResult(-1,true),'stall');
  assert.equal(launchResult(-.4,true),'boost');
  assert.equal(launchResult(-.04,true),'normal');
  assert.equal(launchResult(-.4,false),'normal');
  const race = raceWith(entrant(1,false),entrant(2,false));
  const [a,b] = race.racers;
  const start = [a.car.x,b.car.x];
  const controls = new Map([[1,input]]);
  while (race.elapsed < -.43) stepRace(race,controls);
  controls.set(2,input);
  while (race.phase === 'grid') {
    stepRace(race,controls);
    assert.deepEqual([a.car.x,b.car.x],start);
    assert.equal(a.car.speed,0);
  }
  assert.ok(a.stall > 0);
  assert.ok(b.car.boost > 0);
});

test('Karts turn, charge and release a drift boost and slow down substantially off road', () => {
  const car = createCar(), sand = createCar();
  for (let i=0;i<360;i++) {
    stepCar(car,input,true,STEP);
    stepCar(sand,input,false,STEP);
  }
  assert.ok(car.speed > 29 && car.speed <= CAR.topSpeed);
  assert.ok(sand.speed < car.speed * .45);
  for (let i=0;i<52;i++) stepCar(car,{ ...input, steer: .45, drift: true },true,STEP);
  assert.ok(car.heading < -.3);
  assert.ok(car.charge > .55);
  stepCar(car,input,true,STEP);
  assert.ok(car.boost > .55);
  assert.equal(car.drifting,false);
  const rival = createCar(car.x + .4,car.z);
  car.vx = 7;
  assert.equal(bump(car,rival),true);
  assert.ok(Math.hypot(car.x-rival.x,car.z-rival.z) >= CAR.radius*2 - 1e-6);
  rival.y = 2;
  assert.equal(bump(car,rival),false);
});

test('Rank weighting gives the pack better catch-up odds and no leader-strike item to first', () => {
  const counts = [1,3,6].map(rank => {
    const items = {};
    for (let i=0;i<900;i++) {
      const item = drawItem(rank,6,i/900);
      items[item] = (items[item] ?? 0) + 1;
    }
    return items;
  });
  assert.equal(counts[0].parcel,undefined);
  assert.ok(counts[2].parcel > counts[1].parcel * 3);
  assert.ok(counts[2].jet > counts[0].jet);
  assert.ok(counts[0].shell > counts[2].shell);
  assert.equal(Object.keys(counts[2]).length,Object.keys(ITEMS).length);
});

test('The item slot is consumed exactly once, with rear aiming and working defence', () => {
  const race = raceWith(entrant(1),entrant(2));
  const [a,b] = race.racers;
  const actions = [];
  race.emit = (r,action) => actions.push([r.id,action]);
  a.item = 'rivet';
  assert.equal(useItem(a,true,race),false);
  race.phase = 'race';
  a.car.heading = 0;
  assert.equal(useItem(a,true,race),true);
  assert.equal(useItem(a,true,race),false);
  const [rivet] = race.hazards;
  assert.ok(rivet.vz < -50 && rivet.z < a.car.z);
  b.car.x = rivet.x;
  b.car.z = rivet.z - 1;
  b.item = 'shell';
  useItem(b,false,race);
  stepHazards(race,STEP);
  assert.equal(b.car.guard,0);
  assert.equal(b.car.hit,0);
  assert.ok(actions.some(([,action]) => action === 'block'));
  b.car.grace = 0;
  a.item = 'haze';
  useItem(a,false,race);
  assert.ok(b.car.fog > 0);
  assert.equal(a.car.fog,0);
  b.item = 'parcel';
  useItem(b,false,race);
  stepHazards(race,1);
  assert.ok(a.car.hit > 0);
  assert.equal(b.car.hit,0);
  hit(a,'rivet',race.emit);
  assert.equal(a.car.hit,.62);
});

test('Line crossings only count after a whole lap and finished karts keep their order', () => {
  const [a,b,c] = raceWith(entrant(1),entrant(2),entrant(3)).racers;
  a.index = 94;
  a.progress = -6;
  for (const next of [99,1,98,2,99,3]) advance(a,next,100,2,1);
  assert.equal(a.laps,0);
  for (let lap=0;lap<2;lap++) {
    for (let i=7;i<100;i+=4) advance(a,i,100,2,12+lap);
    advance(a,2,100,2,13+lap);
  }
  assert.equal(a.finishedAt,14);
  b.finishedAt = 15;
  c.progress = a.progress + 1;
  assert.deepEqual(standings([c,b,a]).map(r => r.id),[1,2,3]);
  advance(a,10,100,2,20);
  assert.equal(a.finishedAt,14);
});

test('Six bots race, drift and use items on every course and naturally reach the podium', () => {
  for (const [name,course] of Object.entries(courses)) {
    const t = createTrack(course.points,course);
    const events = [];
    let drift = 0;
    const race = createRace(t,Array.from({ length:6 },(_,i) => entrant(i)),{
      random: () => .44, emit: (_,type) => events.push(type)
    });
    for (let i=0;i<240/STEP && race.phase !== 'podium';i++) {
      stepRace(race,silent);
      if (race.racers.some(r => r.car.drifting)) drift++;
      for (const r of race.racers) {
        const { lateral } = t.locate(r.car.x,r.car.z,r.index);
        assert.ok(Math.abs(lateral) <= t.wall + t.shortcutWidth(r.index,Math.sign(lateral)) + 2,name);
      }
    }
    assert.equal(race.phase,'podium');
    assert.ok(drift > 50,'bots drift');
    assert.ok(events.filter(type => type === 'use').length >= 9,'bots use items');
    assert.equal(race.racers.filter(r => r.finishedAt !== null).length,6,name);
  }
});

test('The bridge and attic climb, and the caldera inside lane shortens the bend', () => {
  assert.ok(Math.max(...createTrack(courses.coast.points,courses.coast).y) > 2);
  assert.ok(Math.max(...createTrack(courses.attic.points,courses.attic).y) > 6);
  const course = courses.caldera;
  const track = createTrack(course.points,course);
  const { start,end,side } = course.shortcut;
  const from = Math.floor(start*track.size), to = Math.ceil(end*track.size);
  assert.ok(track.shortcutWidth(Math.round((from+to)/2),side) > 6);
  function length(offsetAt) {
    let total = 0, previous = track.point(from,0);
    for (let i=from+1;i<=to;i++) {
      const point = track.point(i,offsetAt(i));
      total += Math.hypot(point[0]-previous[0],point[1]-previous[1]);
      previous = point;
    }
    return total;
  }
  const inside = length(i => {
    const t = (i/track.size-start)/(end-start);
    return side * (track.width+3) * Math.max(0,Math.min(1,t*6,(1-t)*6));
  });
  assert.ok(inside < length(() => 0)-7);
});

test('Elevated Attic and Caldera slopes expose sidewalls without putting crosspieces through the road', () => {
  for (const key of ['attic','caldera']) {
    const course = courses[key];
    const circuit = createTrack(course.points,course);
    const edge = side => i => side*(circuit.wall+.4+circuit.shortcutWidth(i,side));
    const scene = new Scene();
    const material = new MeshBasicMaterial();
    trackWalls(scene,circuit,edge,material);
    const [wall] = scene.children;
    const ray = new Raycaster();

    for (let i=0;i<circuit.size;i+=2) {
      if (circuit.y[i] < 1) continue;
      const [x,z] = circuit.point(i);
      ray.set(new Vector3(x,circuit.y[i]+1,z),new Vector3(0,-1,0));
      assert.equal(ray.intersectObject(wall).length,0,key);
      for (const side of [-1,1]) {
        const [ox,oz] = circuit.point(i,edge(side)(i)+side);
        const inward = new Vector3(x-ox,0,z-oz).normalize();
        ray.set(new Vector3(ox,circuit.y[i]-.25,oz),inward);
        assert.ok(ray.intersectObject(wall).some(hit => hit.distance < 1.2),key);
      }
    }
    wall.geometry.dispose();
    material.dispose();
  }
});

test('Terrain hazards telegraph, slow grounded karts and leave jumping karts alone', () => {
  const coast = createTrack(courses.coast.points,courses.coast);
  const waves = makeCourseHazards(coast);
  moveCourseHazards(coast,waves,2);
  assert.equal(waves[0].warning,true);
  assert.equal(waves[0].active,false);
  moveCourseHazards(coast,waves,3.4);
  const wave = waves[0];
  assert.equal(wave.active,true);
  const racer = raceWith(entrant(1)).racers[0];
  Object.assign(racer.car,{ x:wave.x,z:wave.z,ground:wave.y,y:2 });
  applyCourseHazards(racer,[wave],3.4,() => {});
  assert.equal(racer.car.slow,0);
  racer.car.y = 0;
  applyCourseHazards(racer,[wave],3.4,() => {});
  assert.ok(racer.car.slow > 0);

  const attic = createTrack(courses.attic.points,courses.attic);
  const spools = makeCourseHazards(attic);
  moveCourseHazards(attic,spools,0);
  const original = { ...spools[0] };
  moveCourseHazards(attic,spools,1.68);
  assert.ok(Math.hypot(spools[0].x-original.x,spools[0].z-original.z) > 6);
});

test('The item gesture needs two fresh shakes with a steady wheel while armed', () => {
  const state = { count:0, angle:null, at:-Infinity };
  const sample = (count,angle,now,armed=true) => itemShake(state,{ count,angle,now,armed });
  assert.equal(sample(1,0,100,false),false);
  assert.equal(sample(2,0,300),false);
  assert.equal(sample(3,.29,510),false,'turning the wheel cancels the pair');
  assert.equal(sample(4,.08,700),false);
  assert.equal(sample(5,.12,940),true);
  assert.equal(sample(5,.12,951),false,'one acknowledgement per pair');
  assert.equal(sample(6,.08,1100),false);
  assert.equal(sample(7,.08,2000),false,'the first shake expired');
  assert.equal(sample(8,null,2200),false,'missing pose cannot authorize a shake');
});

test('Silence clears live input and sustained silence can finish a race with assisted results', () => {
  const race = raceWith(entrant(1,false));
  while (race.elapsed < 4) stepRace(race,silent);
  assert.ok(race.racers[0].assisted);
  assert.ok(race.racers[0].car.speed > 5);
  while (race.phase !== 'podium') stepRace(race,silent);
  assert.ok(race.racers[0].finishedAt > 0);
});
