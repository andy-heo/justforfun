import * as T from 'three';
import { round } from '../logroll/round.js';
import { Impulse } from '../logroll/impulse.js';
import { rules, boatState, center, crews, drift, paddleSide, courses, hazardsFor, raceScore, stroke } from './logic.js';
import game from './game.js';
import { dressBanks } from './banks.js';
import { makeHull } from './hull.js';
import { chips, nameOf, projectChips, raceStrip } from '../redlight/broadcast.js';
import { signal } from '../redlight/feedback.js';

export function createGame(ctx) {
  return round(ctx, game, { water: true, duration: rules.duration, setup({ world, entries, view, tone, cue, hud }) {
    const course = courses[ctx.options.river] ?? courses.river;
    const hazards = hazardsFor(course);
    const selected = entries.every(e => e.p.role === 'teal' || e.p.role === 'gold')
      ? ['teal', 'gold'].map(role => entries.filter(e => e.p.role === role)).filter(team => team.length)
      : crews(entries);
    const plaques = chips(hud, entries.map(e => ({ ...e, height: 1.55 })));
    const boats = selected.map((crew, i) => {
      const x = i === 0 ? -2.7 : 2.7;
      const boat = { crew, x, color: i ? '#ffb347' : '#32cfb5', state: boatState(x), hull: world?.group(world.scene) };
      if (world) {
        boat.shadow = world.effects.shadow(x, -.486, 54, 2.1, 5.1);
        makeHull(world, boat);
        const outline = new T.Shape();
        outline.moveTo(0, -2.05);
        outline.bezierCurveTo(.67, -1.48, .68, 1.31, 0, 2.05);
        outline.bezierCurveTo(-.68, 1.31, -.67, -1.48, 0, -2.05);
        const deck = world.mesh(new T.ShapeGeometry(outline), '#75543b', boat.hull, 0, -.29, 0);
        world.art.surface(deck.material, 'wood');
        deck.rotation.x = -Math.PI / 2;
        deck.scale.set(.85, .89, 1);
        for (const z of [-.85, .85]) world.box(.86, .105, .3, '#dcb57a', boat.hull, 0, -.02, z);
      }
      for (const [index, e] of crew.entries()) {
        e.boat = boat;
        e.seat = index;
        e.zero = e.p.calibration?.find(s => s.kind === 'hold')?.orientation;
        e.motion = new Impulse();
        e.lastStroke = -Infinity;
        e.packet = null;
        e.side = index ? 1 : -1;
        if (world) {
          boat.hull.add(e.actor.root);
          e.actor.root.position.set(0, -.33, crew.length === 1 ? 0 : (index ? -.77 : .77));
          e.actor.root.rotation.y = Math.PI;
          e.paddle = world.group(e.actor.root);
          world.cylinder(.037, .037, 1.8, '#dcba85', e.paddle, 0, 0, 0);
          world.ball(.13, '#dc8f31', e.paddle, 0, -.88, 0).scale.set(1.1, 2.45, .28);
        }
      }
      return boat;
    });

    if (world) {
      const { scene, box, mesh, cylinder } = world;
      dressBanks(world);
      const crest = world.mesh(new T.PlaneGeometry(13.4, .44), '#ef895c', scene, center(rules.length), .65, 54 - rules.length, { side: T.DoubleSide });
      world.art.surface(crest.material, 'fabric');
      for (const b of boats) b.finishRibbon = crest;
      for (let s = -6; s <= 120; s += 5) {
        for (const side of [-1, 1]) {
          world.art.tree(center(s) + side * 9.05, -.16, 54-s, 1.9, 1.02, 6);
          if (s % 3 === 0) {
            const x = center(s) + side * 11;
            const height = 4.3 + .6 * Math.sin(s * 1.37);
            world.art.tree(x, .44, 54 - s, height * .62, height, s % 2 ? 3 : 2);
            world.art.tree(x + side * (3.2 + .7 * Math.cos(s)), .64, 56.5 - s, height * .88, height * 1.18, s % 2 ? 5 : 3);
            world.art.tree(x + side * 2, .57, 51.4 - s, height * .41, height * .47, 6);
          }
        }
      }
      for (const [s, x] of hazards) {
        const rock = mesh(new T.DodecahedronGeometry(1, 0), '#78817b', scene, center(s) + x, -.3, 54 - s);
        rock.scale.set(.75, .68, .86);
        world.art.surface(rock.material, 'rock');
        world.effects.shadow(center(s) + x, -.488, 54 - s, 2.8, 2.7);
      }
      const finishX = center(rules.length);
      for (const sign of [-1, 1]) cylinder(.13, .18, 4.2, '#e9d6a7', scene, finishX + sign * 6.7, 1.5, 54 - rules.length);
      for (let i = 0; i < 18; i++) {
        const flag = box(.75, .46, .13, i % 2 ? '#f1e6c6' : '#334952', scene, finishX - 6.375 + i * .75, 3.45, 54 - rules.length);
        world.art.surface(flag.material, 'fabric', 1, false);
      }
    }

    const track = raceStrip(hud, boats.map(b => ({ color: b.color, name: b.crew.map(e => nameOf(e.p)).join(' + ') })));
    const roster = hud.querySelector('.party-roster');
    roster.replaceChildren();
    for (const boat of boats) {
      const row = document.createElement('div');
      row.className = 'pixel-panel';
      row.style.borderBottomColor = boat.color;
      const progress = document.createElement('b');
      row.append(boat.crew.map(e => nameOf(e.p)).join(' + '), progress);
      roster.append(row);
      boat.progress = progress;
    }
    let puffAt = 0;
    function paddle(e, side, t) {
      if (t < 0 || t - e.lastStroke < rules.repeat || e.boat.state.score !== null) return;
      e.side = side;
      e.lastStroke = t;
      if (world) {
        const b = e.boat.state;
        world.effects.burst(center(b.s) + b.x + side * .82, -.39, 54 - b.s + (e.seat ? -.48 : .65), 'water', 16);
      }
      if (stroke(e.boat.state, side, e.p.id, t, e.boat.crew.length === 2)) {
        for (const mate of e.boat.crew) signal(mate.p, 'sync');
        cue('sync');
      } else { tone(245 + side * 42, .08); signal(e.p, 'input'); }
    }

    return {
      reset() {
        for (const b of boats) b.state = boatState(b.x);
        for (const e of entries) e.lastStroke = -Infinity;
      },
      event(e, event, t) {
        if (event.type === 'paddle' && (event.side === -1 || event.side === 1)) paddle(e, event.side, t);
      },
      tick(t, dt, count, wallDt) {
        for (const e of entries) {
          const packet = e.p.input?.alive ? e.p.input.state : null;
          if (!ctx.demo && !e.fallback && packet !== e.packet) {
            if (e.motion.sample(packet?.a, t, rules.stroke)) {
              const side = paddleSide(packet?.o, e.zero);
              if (side) paddle(e, side, count ? -1 : t);
            }
            e.packet = packet;
          }
          const period = e.boat === boats[0] ? 1.05 : 1.23;
          const beat = Math.floor((t - e.seat * .19) / period);
          if (ctx.demo && !count && e.beat !== beat) {
            const side = (e.seat ? 1 : -1) * (beat % 2 ? 1 : -1);
            paddle(e, side, t);
            e.beat = beat;
          }
          if (e.actor) {
            const elapsed = t - e.lastStroke;
            const power = elapsed >= 0 && elapsed < .55 ? Math.sin(elapsed / .55 * Math.PI) : 0;
            e.actor.pose('paddle', t, .76 + .34 * power);
            e.paddle.position.set(e.side * (.52 + power * .21), .53, power * .63);
            e.paddle.rotation.set(-.8 + power * 1.8, 0, e.side * (.12 + power * .43));
          }
          e.label.textContent = e.boat.state.score === null ? Math.round(e.boat.state.s / rules.length * 100) + '%' : '도착!';
        }
        for (const boat of boats) {
          const b = boat.state;
          const beforeScore = b.score;
          let impact = false;
          if (!count) {
            let step = Math.min(.22, wallDt ?? dt);
            while (step > 0) {
              const slice = Math.min(step, 1/45);
              impact = drift(b, t, slice, course, hazards) || impact;
              step -= slice;
            }
          }
          if (beforeScore === null && b.score !== null) {
            cue('win');
            boat.crew.forEach(e => signal(e.p, 'win'));
            world?.effects.burst(center(b.s) + b.x, 1.22, 54 - b.s, 'cheer', 42);
            if (boat.finishRibbon) boat.finishRibbon.visible = false;
          }
          if (impact) {
            for (const e of boat.crew) signal(e.p, 'hit');
            cue('hit');
            const b = boat.state;
            world?.effects.burst(center(b.s) + b.x, -.42, 54 - b.s, 'water', 43);
          }
          boat.progress.textContent = b.score === null ? Math.ceil(rules.length-b.s) + ' m 남음' : b.score.toFixed(1) + '초';
          if (boat.hull) {
            const b = boat.state;
            boat.hull.position.set(center(b.s) + b.x, -.19 + .035 * Math.sin(t * 5), 54 - b.s);
            boat.shadow.position.set(boat.hull.position.x, -.485, boat.hull.position.z);
            boat.shadow.rotation.z = -b.yaw;
            const kick = Math.max(0, .27-(t-b.hitAt));
            boat.hull.rotation.set(.03 * Math.sin(t*4) - b.velocity*.017, -b.yaw, .06*Math.sin(t*4+b.x) + kick*1.2);
            if (t >= puffAt && b.velocity > .45 && b.score === null) {
              world.effects.burst(boat.hull.position.x - .52, -.47, boat.hull.position.z + 1.3, 'water', 3);
              world.effects.burst(boat.hull.position.x + .52, -.47, boat.hull.position.z + 1.3, 'water', 3);
            }
          }
        }
        const lead = boats.reduce((a, b) => a.state.s > b.state.s ? a : b);
        const tail = Math.min(...boats.map(b => b.state.s));
        const s = (tail + lead.state.s) * .5;
        const spread = lead.state.s - tail;
        if (t >= puffAt) puffAt = t + .095;
        track(boats.map(b => b.state.s / rules.length));
        if (world) {
          const x = center(s);
          const lift = Math.min(25, spread * .47);
          const shake = Math.max(0, ...boats.map(boat => .25 - (t-boat.state.hitAt)));
          world.camera.position.set(x + 5.4 + lift * .7 + Math.sin(t * 36)*shake, 4.1 + lift, 54 - s + 10.6 + spread*.38);
          world.camera.fov = 42 + Math.min(5, lead.state.velocity * 1.1);
          world.camera.updateProjectionMatrix();
          world.camera.lookAt(x, .45, 54 - s - 3.1);
          plaques.forEach((plate, i) => plate.value.textContent = entries[i].boat === lead ? '▲' : '');
          projectChips(plaques, world.camera, spread < 24);
        }
        const combo = boats.find(b => t - b.state.comboAt < 1.25);
        view(lead.state.score !== null ? '도착!' : combo ? '박자가 맞아요!' : '카누를 저어요', '반대쪽으로 번갈아 저어요');
        return boats.every(b => b.state.score !== null);
      },
      podium(stars, age, dt) {
        if (!world) return;
        const first = stars[0]?.boat ?? boats.reduce((a, b) => a.state.s >= b.state.s ? a : b);
        const focus = first.hull.position;
        const target = new T.Vector3(focus.x + 5.6, 4.5, focus.z - 6.4);
        world.camera.position.lerp(target, 1 - Math.exp(-dt * 3));
        world.camera.lookAt(focus.x, .68, focus.z);
        for (const e of first.crew) {
          e.paddle.rotation.set(.22, 0, e.side * .5);
          e.paddle.position.y = .44;
          if (!stars.includes(e)) continue;
          e.actor.root.position.y = .01 + .09 * Math.abs(Math.sin(age * 10));
        }
      },
      result(e) {
        const b = e.boat.state;
        const detail = e.boat.crew.map(m => nameOf(m.p)).join(' + ') + ' · ' + (b.score === null ? b.s.toFixed(1) + ' m' : b.score.toFixed(2) + '초') + ' · 박자 ' + Math.round(200*b.combos/Math.max(1,b.strokes)) + '%';
        return { score: raceScore(b), detail };
      },
      status(e, t) { return { remaining: Math.ceil(rules.length - e.boat.state.s), next: e.lastStroke < 0 ? (e.seat ? 1 : -1) : -e.side, sync: Math.min(1, 2*e.boat.state.combos / Math.max(1,e.boat.state.strokes)), teammate: e.boat.crew.find(m => m !== e)?.p && nameOf(e.boat.crew.find(m => m !== e).p), progress: e.boat.state.s / rules.length, pair: e.boat.crew.length === 2, arrived: e.boat.state.score !== null, combo: t - e.boat.state.comboAt < .75, side: paddleSide(e.p.input?.state?.o, e.zero) }; }
    };
  } });
}
