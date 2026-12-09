import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR, bump, createCar, stepCar } from '../src/games/drive/car.js';
import game, { courses } from '../src/games/drive/game.js';
import { ITEMS, drawItem, hit, stepHazards, useItem } from '../src/games/drive/items.js';
import { STEP, advance, createRace, launchResult, standings, stepRace } from '../src/games/drive/race.js';
import { createTrack, WALL_OFFSET } from '../src/games/drive/track.js';
import { viewLayout, viewportRect } from '../src/games/drive/view-layout.js';

const track = createTrack(courses.mesa.points);
const input = { gas: 1, brake: 0, steer: 0 };
const silent = new Map();
const entrant = (id, bot = true) => ({ id, bot });
const raceWith = (...entrants) => createRace(track, entrants, { random: () => .65 });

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

test('Both routes are closed and uniformly sampled, and each ruleset has its own board', () => {
  for (const { points } of Object.values(courses)) {
    const t = createTrack(points);
    assert.ok(t.length > 400 && t.length < 700);
    const gap = t.length / t.size;
    for (let i = 0; i < t.size; i++) {
      const n = (i + 1) % t.size;
      assert.ok(Math.abs(Math.hypot(t.x[n] - t.x[i], t.z[n] - t.z[i]) - gap) < .12);
      const [x,z] = t.point(i, 4);
      const here = t.locate(x,z,i);
      assert.equal(here.index,i);
      assert.ok(Math.abs(here.lateral - 4) < 1e-4);
    }
  }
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

test('Six bots race, drift and use items on both tracks and naturally reach the podium', () => {
  for (const { points } of Object.values(courses)) {
    const t = createTrack(points);
    const events = [];
    let drift = 0;
    const race = createRace(t,Array.from({ length:6 },(_,i) => entrant(i)),{
      random: () => .44, emit: (_,type) => events.push(type)
    });
    for (let i=0;i<240/STEP && race.phase !== 'podium';i++) {
      stepRace(race,silent);
      if (race.racers.some(r => r.car.drifting)) drift++;
      assert.ok(race.racers.every(r => Math.abs(t.locate(r.car.x,r.car.z,r.index).lateral) <= WALL_OFFSET + .7));
    }
    assert.equal(race.phase,'podium');
    assert.ok(drift > 50,'bots drift');
    assert.ok(events.filter(type => type === 'use').length >= 9,'bots use items');
    assert.equal(race.racers.filter(r => r.finishedAt !== null).length,6);
  }
});

test('Silence clears live input and sustained silence can finish a race with assisted results', () => {
  const race = raceWith(entrant(1,false));
  while (race.elapsed < 4) stepRace(race,silent);
  assert.ok(race.racers[0].assisted);
  assert.ok(race.racers[0].car.speed > 5);
  while (race.phase !== 'podium') stepRace(race,silent);
  assert.ok(race.racers[0].finishedAt > 0);
});
