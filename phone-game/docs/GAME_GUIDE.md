# Add a Quest Arcade game

Create a folder under `src/games/` with `game.js`, `host.js`, `pad.js`, and `cover.svg`. The folder name and the manifest ID must match. The arcade discovers the game automatically. Add `preview.webm` in the same folder to play a muted loop on the game card.

This example uses a phone's main button to count taps. Keep your real game-specific drawing, input and assets inside its folder.

### game.js

```js
export default {
  id: 'tap-party',
  title: '톡톡 파티',
  blurb: '폰을 눌러 점수를 모아요.',
  players: [1, 4],
  pose: 'upright',
  roles: null,
  options: [],
  calibration: [{ kind: 'tap' }],
  score: { label: '누른 횟수', unit: 'pts', better: 'higher' },
  variant: () => 'default'
};
```

### host.js

Optional manifest fields `tags: ['파티']`, `duration: 60`, and
`controlHint: '폰을 위로 튕겨요.'` describe a game in the picker and lobby. A role can add
`roleHint: '움직이는 친구를 잡아요.'`. The lobby derives the hold instructions from `pose`.

The host and phone receive the unique room display name as `player.name` (also `displayName`)
and the character's `player.avatar` ID. Use the name in the HUD and the avatar alongside the
slot colour. Use `recap` in a result row for a stat such as `최고 12콤보`, and `place` for a
game-specific finish. The arcade honours explicit places in the round results and uses score
order for the remaining places. With a null score, `place` and `recap` lead the host and phone
with a neutral partial result, including in solo play. For example, `place: 12` and
`recap: '12대 중 12위 · 0.42 / 3 바퀴'` show the standing above the lap progress.
Saved records use the score. Use `score: { label: '파 대비', unit: 'par', better: 'lower' }`
for par-relative totals. Pass integer scores, for example `-2`, `0` or `12` for `−2`, `E`
and `+12`. For equal totals, pass `place` to express the game's round tiebreaker without
adjusting the score sent to the records board.
Use `avatarIcon(player.avatar)` from `../../platform/player-avatar.js` for the same character marker as the lobby.
It reserves a 1.5em square. For a larger portrait pass a class as the second argument and set
`--room-avatar-size` on that class.

The shell shows the round countdown by default and includes the game's `controlHint`. Set
`ownsStartSequence: true` in the game manifest if the game has its own timing, lights or
start prompt. The shell then loads the game directly after calibration or rematch preparation.
Kart and Grand Prix already use this path through the platform's compatibility defaults.
Set `ownsStartSequence: false` explicitly if either moves its countdown into the shell.

The lobby already renders the full room roster, identities, ready states and the play
instructions from the manifest. Use `lobby.js` for game-specific options and previews. A
second set of seats in the hook duplicates the shared roster.

For a competitive crew race, use `ctx.finish(results, { winnerHeadline: '하늘 · 노을 팀이 이겼어요!' })`.
The host, winners' phones and room history use the headline when there is a winner. Each card
keeps its own placing, so crewmates can still share `공동 1위`. Other phones show their place.
Use 1–40 characters of plain text on a single line. A team verdict takes precedence.

For a co-op finish, pass the team verdict alongside the individual results:

```js
ctx.finish(results, {
  team: { outcome: 'clear', headline: '작전 성공!', score: 2400, grade: 'A' }
});
```

Use `clear`, `failed` or `stopped` for `outcome`. The headline takes up to 40 characters, the
grade up to four, and the team score and grade can be `null`. The host and phones lead with
the team's result and keep each player's score and recap visible without ranking the players.
Personal scores still go to the records board and the verdict appears in the room history.

Read `ctx.paused` each frame if your game should stop its clock for the host's end dialog. For
capture, `ctx.presentation === 'clean'` or `'hero'` means a bot-driven demo with no platform UI.
In both modes omit your game HUD. For `'hero'` you may set a separate camera for the cover.

Size your renderer and HUD from `ctx.stage`. The arcade's transient connection alerts and controls sit at the edges of live play.

The preview recorder opens `?clean=1` and writes an eight-second 1080p clip.
Run `node scripts/record-previews.mjs --output-dir <folder> your-game` to review a capture before replacing your game's preview.
Use `node scripts/record-previews.mjs` for the full catalog. Before marking a game complete,
open `?clean=1` and `?hero=1`, confirm the gameplay remains visible with your own HUD hidden,
and check that confirming and dismissing the host's end dialog respects `ctx.paused`.

```js
export function createGame(ctx) {
  const scores = new Map(ctx.players.map((p) => [p.id, 0]));
  const display = document.createElement('p');
  ctx.stage.append(display);
  const draw = () => {
    display.textContent = ctx.players.map((p) => p.name + ' ' + scores.get(p.id)).join(' · ');
  };
  draw();

  const add = (p) => {
    scores.set(p.id, scores.get(p.id) + 1);
    draw();
  };
  const unsubscribe = ctx.onPadEvent((player, event) => {
    if (event.type === 'tap') add(player);
  });
  const finish = () => {
    ctx.finish(ctx.players.map((p) => ({ playerId: p.id, score: scores.get(p.id), detail: '' })));
  };
  const stop = ctx.onEnd(finish);
  const timer = ctx.demo
    ? setInterval(() => ctx.players.forEach(add), 600)
    : setTimeout(finish, 15_000);
  return {
    dispose() {
      unsubscribe();
      stop();
      clearInterval(timer);
      display.remove();
    }
  };
}
```

### pad.js

```js
export function createPad(ctx) {
  const pad = document.createElement('button');
  pad.textContent = '톡!';
  pad.onclick = () => { ctx.vibrate(20); ctx.send({ type: 'tap' }); };
  ctx.root.append(pad);
  return { dispose() { pad.remove(); } };
}
```

- Read continuous input from `player.input` in the host loop. Check `alive` before applying held buttons or axes. Use `ctx.setValues` for analog controls and reliable events for discrete actions.
- The platform displays each player's link. Read the current read-only `player.link` on the host or `ctx.player.link` on the phone. Its `state` includes `checking`, `good`, `okay`, `poor`, `offline`, `asleep`, and `sensors`, plus local waiting and room states on the phone. `delayMs` estimates one-way delay, `rate` is received packets per second, `direct` identifies the WebRTC path, and `silentMs` measures time since the last packet. Unknown measurements are `null`. Keep using `player.input.alive` when applying live input.
- Find calibration results by `kind` in `player.calibration`. Use the `skipped` flag to provide touch controls. For pointing controls, import `aimFromOrientation` from `../../platform/sensors.js` and pass the sensor orientation and the `aim-center` step's `zero`. Recenter by copying the current orientation into your own zero.
- Give each leaderboard variant a stable ID. Finish by returning each player's numeric score or `null` when they have no record. Use `ctx.onEnd` to finish with the current scores when the host presses the end button.
- Join with `/pad/?r=ROOM&sim=1` on a desktop to try the calibration and send simulated shakes. To see the SDK in a full game, start with `src/games/drive/`.

## Optional host lobby extras

Add `lobby.js` to the game folder when you need host-only extras such as an option preview. The arcade loads it on opening the lobby and disposes it when the lobby closes, including when calibration begins. The root stays the same for that lobby visit. `ctx.players` reads the connected roster and `ctx.audio` is the shared AudioContext or `null`. The host offers **소리 켜기** when the shared context is suspended.

```js
export function createLobby(ctx) {
  const note = document.createElement('p');
  ctx.root.append(note);
  const update = (options) => { note.textContent = `선택한 곡 · ${options.song ?? '기본곡'}`; };
  update(ctx.options);
  const unsubscribe = ctx.onOptions((options, changed) => {
    if (changed === 'song') update(options);
  });
  return { dispose() { unsubscribe(); note.remove(); } };
}
```

## Player choices inside a game

The arcade lobby uses `game.roles` and `game.options`. A game with its own setup screen can import `playerMarker` and `rosterGrid` from `../../platform/lobby-ui.js` to reuse the same slot colours and player labels. Pass `playerMarker` an object with `slot`, `name`, and `color`. Pass `rosterGrid(players, roles, { ownId })` your current roster and role definitions. Its optional `ready` and `active` values describe your setup screen and can be supplied on copies of the game players. The helper renders state you provide.

## Pixel HUD and phone controls

Import `../../platform/pixel.css` in your host or pad module. Apply `.pixel-ui` to your own wrapper to use Galmuri and the palette. The shared tokens include `--qa-font`, `--qa-surface`, `--qa-blue`, `--qa-mint`, `--qa-gold`, `--qa-border`, `--qa-panel-shadow`, and `--qa-button-shadow`. Use `.pixel-art` on raster sprites for crisp edges.

```html
<section class="pixel-ui pixel-panel">
  <span class="pixel-badge pixel-player" style="--player-color: #f2c14e">P1</span>
  <progress class="pixel-meter" value="3" max="5" aria-label="남은 에너지"></progress>
  <button type="button" class="pixel-button" data-tone="primary">다시 하기</button>
  <p class="pixel-toast" data-tone="warning" role="status">에너지가 얼마 남지 않았어요.</p>
</section>
```

The button supports `primary` and `warning` tones. The meter uses native `progress` semantics, and the toast uses the role you supply. Galmuri 11 is bundled locally under the [SIL Open Font License 1.1](../src/public/licenses/galmuri-ofl.md).
