# Quest Arcade — agent guide

A party-game collection where the game runs on a computer screen and phones are the controllers
(like Joy-Cons). A phone scans a QR code, opens a web page with no install, and streams its
orientation / motion sensors and touch input to the game. Up to 4 phones per room.

This file is the contract every agent works against. Read it fully before changing code.
If your task conflicts with it, stop and ask your coordinator instead of improvising.

## Stack and layout

Plain JavaScript ES modules (no TypeScript, no framework), Three.js 0.187, Vite 8, Cloudflare
Workers + Durable Objects, `node --test`. Everything lives in this `phone-game/` folder; never
touch files outside it (the repo root holds an unrelated project).

```
src/
  index.html          host page ("arcade"): one page for home → lobby → calibrate → play → results
  arcade/             host shell UI (game select, leaderboard, results)
  pad/                phone page: one page that stays connected for the whole session
  platform/           SDK shared by all games (host side and pad side)
  shared/             transport and math that already exist (link, protocol, input, steering, …)
  games/<id>/         one folder per game: game.js, host.js, pad.js, assets/, cover.svg, preview.webm
  lab/                sensor test page (keep working)
worker/               Cloudflare Worker: relay rooms, Torch login, leaderboard
test/                 node:test files (pure logic only)
```

`src/drive/` is the current driving game from before the SDK existed.

## How the transport works (already built, verified on real phones)

- `shared/link.js`: phone and host first connect through a WebSocket relay (a Durable Object per
  room), then upgrade to a direct WebRTC data channel when possible. Sensor state goes over the
  fastest path and may be lost or reordered; the relay path is reliable and ordered.
- State packet (`shared/protocol.js`, ~60/s): `{t:'s', n, o:[alpha,beta,gamma], a:[x,y,z], r:[…], b}`.
  `o` degrees, `a` = accelerationIncludingGravity (Android: +9.8 on z when lying flat, screen up;
  iPhone may have the opposite sign — prefer `o` over `a` for anything directional), `b` = button bits.
- Measured on Android over Wi-Fi: 10–20 ms one way. Android needs no permission prompt; iPhone needs
  a tap, then `DeviceOrientationEvent.requestPermission()`. KakaoTalk / Naver in-app browsers work.
- Alpha (yaw) drifts. Gravity-based angles (`shared/steering.js`) do not. Phone position is unknown;
  only orientation, rotation rate and acceleration exist. Vibration works on Android only.
- iPhone cannot lock screen orientation; `pad.css` rotates a landscape UI by 90° with CSS when the
  viewport is portrait, using the sensor to know which way the phone is held. Keep that mechanism.

## Platform flow

One host page and one pad page, no reloads between games (phones stay connected):

`home` (pick a game) → `lobby` (phones pick role / slot, host picks options) → `calibrate`
(every phone completes the game's guided steps) → `play` → `results` (scores, login, leaderboard)
→ back to `home` or replay.

The host tells every phone which scene to show with reliable messages. Any phone can leave or
rejoin at any time; a rejoining phone keeps its number (relay keys it by a per-tab id).

Requirements that apply everywhere:

- 1–4 players in every game. Slot colours: P1 `#f2c14e`, P2 `#35c9a5`, P3 `#f0624d`, P4 `#5b8def`.
- Players can freely change role and position in the lobby from their own phone (swap, not lock).
- Calibration runs before every game, with a friendly animated guide on both screens: show how to
  hold the phone, arrows for the direction to rotate, a progress ring. It must be skippable per
  player after a few seconds if a sensor is missing (then the game uses touch fallback).
- The phone UI is a first-class screen: big touch targets, clear state, slot colour, haptics.
  Never show a debug-looking page to players.
- UI text and code comments are Korean (해요체, short, no jargon). Identifiers are English.

## Game contract

`src/games/<id>/game.js` — metadata, imported by both host and pad (must not import three):

```js
export default {
  id: 'rudolph',                       // folder name, [a-z0-9-]
  title: '가장 빠른 루돌프',
  blurb: '한 줄 설명',
  players: [1, 4],
  pose: 'upright',                     // 'upright' | 'wheel' | 'gun' | 'flat' → pad orientation + guide art
  roles: null,                         // or [{ id, name, limit, roleHint? }] picked per phone in the lobby
  tags: ['파티'],                      // optional short Korean genres or styles
  duration: 60,                       // optional typical round length in seconds
  controlHint: '폰을 위로 튕겨요.',    // optional one-line instruction for the lobby
  options: [],                         // [{ id, name, choices: [{ id, name }], default }] picked on the host
  calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'flick', direction: 'up' }],
  score: { label: '생존 시간', unit: 's', better: 'higher' },   // unit: 's' | 'ms' | 'pts' | 'par'
  variant: (options) => 'default'      // leaderboard is kept per game + variant (≤ 40 chars)
};
```

For par-relative totals set `score.unit: 'par'` and `score.better: 'lower'`. Submit an integer
total such as `-2`, `0`, or `12`. The shell displays it as `−2`, `E`, or `+12`. Use explicit
`place` for round tiebreakers. The records board stores and compares the numeric score.

`src/games/<id>/lobby.js` (optional) — `export function createLobby(ctx)` returns `{ dispose() }`:

- The host imports it when this game's lobby opens and calls `dispose()` on leaving the lobby.
- `ctx.root` is the host element next to the game options for the game's lobby extras.
- `ctx.options` is the current options object. `ctx.onOptions((options, changed) => …)` fires when
  either screen changes an option, with the changed option's ID, and returns an unsubscribe callback.
- `ctx.audio` is the shared AudioContext or `null`. The host offers **소리 켜기** while it is
  suspended. `ctx.players` reads the current connected roster.

`src/games/<id>/host.js` — `export function createGame(ctx)` returns `{ dispose() }`:

- `ctx.stage`: the game creates its own canvas / DOM inside this element and sizes them from its dimensions.
- `ctx.players`: `[{ id, slot, name, color, role, calibration, input, send(message), buzz(ms) }]`.
  `input` exposes the latest phone state: `state` (packet or null), `buttons`, `values`, `shakes`
  (monotonic count), `alive` (false when the phone has been silent > 0.5 s — treat as hands off).
- `player.name` is unique among players in the room or the current run. The optional
  `player.displayName` aliases it, and `player.avatar` is an icon ID (`fox`, `cat`, `frog`,
  `bear`, `rabbit`, `owl`, `panda`, `penguin`) on host and phone. The display name is for play.
  Guest score saves still use the guest's original nickname.
- `player.link` is a read-only snapshot `{ state, delayMs, rate, direct, silentMs }`, refreshed
  during play. The phone's `ctx.player.link` includes its local connection state. States include
  `checking`, `good`, `okay`, `poor`, `offline`, `asleep`, and `sensors`; phones also report
  `connecting`, `no-host`, `full`, and `replaced`. `delayMs` is estimated as half the round trip,
  `rate` is received packets per second, and `silentMs` is time since the last controller packet.
  Metrics and `direct` can be `null` while unknown. Read `player.link` again for a fresh snapshot.
  The platform shows the link badge and disconnect notices.
- `ctx.options`, `ctx.audio` (`AudioContext` or `null` if unavailable),
  `ctx.onPadEvent((player, event) => …)`. The host unlocks audio on its first interaction.
  If a phone starts play before the host has interacted, the host can tap **소리 켜기**.
- `ctx.onEnd(callback)`: call `ctx.finish` with the current scores when the host ends a session.
  Both listener registration functions return an unsubscribe callback.
- `ctx.demo`: true when the arcade plays the game by itself for a preview (no phones). The game
  must then drive every player with a bot and loop for at least 12 s.
- The optional `ctx.presentation` is `clean` or `hero`. The capture queries `?clean=1` and
  `?hero=1` set it when starting a demo, with `ctx.demo` still true.
  It is undefined for live play and ordinary demos, which still use `ctx.demo`.
  Games may hide their own HUD in either mode and use a dedicated camera for `hero`. The platform
  hides its chrome in both modes. Demo players supplied by the platform are named `봇 1` through `봇 4`.
- `ctx.paused` is a live boolean on host and phone while the host end dialog is open.
  A game may pause gameplay and its own clock while continuing to render. Reset the frame delta
  or shift clock deadlines on resume. The shell does not suspend a game's renderer or timers.
- `ctx.finish(results)`: `[{ playerId, score, detail, recap?, place? }]`. Use a finite numeric score or `null`
  for an unrecorded attempt, and an optional text detail. The platform submits finite scores
  to the records board. `recap` is a short player-specific stat for the result card. A positive
  integer `place` determines the shell's round standing for a scored player. If omitted, the
  shell orders that player's result by score among the remaining places. Unrecorded attempts
  can supply `place` or `recap` for a neutral partial result headline, even in solo play.
  For example, with `place: 12` and `recap: '12대 중 12위 · 0.42 / 3 바퀴'`, the shell shows
  that standing above the lap progress. Omit both when there is no partial result.
  Competitive games can pass `ctx.finish(results, { winnerHeadline: '하늘 · 노을 팀이 이겼어요!' })`.
  Use 1–40 characters of plain text with no line breaks or control characters. The shell trims
  the headline and shows it on the host, on the winners' phones and in the room history when
  there is a winner. Other phones show their own place. Cards keep their existing place and tie labels.
  A team verdict takes precedence over `winnerHeadline`.
  Co-op games can call `ctx.finish(results, { team: { outcome, headline, score, grade } })`.
  `outcome` is `'clear'`, `'failed'` or `'stopped'`. Use plain text for `headline` (1–40
  characters) and `grade` (1–4 characters or `null`), and a finite `score` or `null`.
  For example, `ctx.finish(results, { team: { outcome: 'clear', headline: '작전 성공!', score: 2400, grade: 'A' } })`.
  Both screens show the team verdict and players' individual results without individual ranks.
  Personal scores are still posted, and the room history includes the team verdict.
  A game keeps the same player objects for the duration of a run.
- Games render split-screen or shared-screen as fits; they must handle 1, 2, 3 and 4 players and a
  phone that goes silent mid-game.

`src/games/<id>/pad.js` — `export function createPad(ctx)` returns `{ dispose() }`:

- `ctx.root`: element inside the pad shell (the shell owns status bar, orientation, wake lock).
- `ctx.player` (`id`, `slot`, `color`, `role`, `name`, `calibration`), `ctx.options`, `ctx.sensors` (live `orientation`,
  `motion`, `shakes`), `ctx.setButton(bit, down)`, `ctx.setValues(numbers)`, `ctx.send(event)`
  (reliable, to the host game), `ctx.onMessage(cb)` (reliable, from the host game), `ctx.vibrate(ms)`.
  `orientation` is `[alpha, beta, gamma]` in degrees or `null`, `motion` is
  `[x, y, z]` with gravity or `null`, and `shakes` counts from phone page start.
  `ctx.onMessage` returns an unsubscribe callback. Reliable events are JSON values sent over
  the connected relay. `send` returns `false` when the relay is unavailable.

Games are discovered with `import.meta.glob('../games/*/game.js')`; adding a game never edits a
shared file. A game owns only its own folder.

### State packet additions

- `v`: up to 8 finite game-defined numbers set with `ctx.setValues` (touch position, scroll offset, …).
- `k`: cumulative shake count (uint16, wraps) from the platform's shake detector. Counted on the
  phone so the host recovers shakes across lost packets using the wrapped difference.
- `e`: increasing, nonnegative safe-integer page epoch. It distinguishes a restart from old
  out-of-order packets. Older senders may omit these fields. `PadInput` exposes `[]` for missing
  values and keeps its monotonic shake total across page epochs.

### Calibration step kinds (provided by the platform)

`hold` (keep the pose still, `seconds`), `turn` (`direction`: left | right, for wheels),
`aim-center` (point at the middle of the screen and hold; optional `seconds`), `shake` (`count`),
`tap`, `swipe` (`direction`: left | right | up | down), `flick` (`direction`: up | down).
`player.calibration` is an ordered array of `{ kind, skipped, orientation?, zero? }`.
`orientation` is the most recent orientation on completion when available. A completed
`aim-center` stores the same orientation as `zero`. A skipped step has no orientation or zero.
The array is available on both host and pad.

`aimFromOrientation(orientation, zero, range = 35)` in `src/platform/sensors.js` maps the
phone's top edge relative to zero to `{ x, y }` in −1..1 (right and down are positive).
Save a new copy of the current orientation as zero to recenter.

## Server contract (`worker/`)

Secrets are Worker secrets (`TORCH_CLIENT_SECRET`, `SESSION_SECRET`); local values go in
`.dev.vars` (git-ignored). Never write a secret into a tracked file, a test, a log or a prompt.

- `GET /auth/login?return=<path>` → Torch OIDC (authorization code + PKCE S256 + state).
  `GET /auth/callback`, `POST /auth/logout`. Session = signed HttpOnly cookie, 12 h.
    A same-origin arcade return path preserves a valid room fragment (`/#ABCD`).
- `GET /api/me` → `{ user: { name, picture, academy: { id, name } } | null }`.
- Relay: a phone's WebSocket carries the cookie; the room remembers which phone is which user.
  Room → host: `{t:'welcome', pads:[ids], users:{[id]:{name,picture}}}`, `{t:'join', id, user}`,
  `{t:'user', id, user}` (a phone logged in later), `{t:'leave', id}`. Room → pad: `welcome` adds `user`.
  An authenticated phone also gets its own opaque `bestScope` for separating local best scores
  by account and tab. The host and other phones do not receive it.
- `POST /api/rooms/<room>/results` body `{ game, variant, better: 'higher' | 'lower', results: [{ pad, score }] }` →
  `{ results: [{ pad, status: 'saved' | 'pending' | 'ignored', best, attempt?, claimUntil? }] }`.
  Logged-in phones are saved at once. Guest phones with a valid per-tab key get a pending attempt
  ID and a 10-minute claim deadline (epoch milliseconds). The room tells each phone
  `{t:'result', game, variant, score, status, attempt?, claimUntil?}`.
- `POST /api/rooms/<room>/results/guest` body `{ key, attempt, nickname }` →
  `{ status: 'guest-saved', best, nickname, expiresAt }`. A connected guest can opt in using its
  own per-tab key and a fresh attempt; the server uses the recorded score. The ranking service
  receives a nickname only on a guest save. It cleans the name (8 characters, no line breaks or control characters),
  refuses defaults or blocklisted names with 422, and limits new saves to 24 per room and 6 per
  phone per minute. The room sends the guest result to the phone and host with the expiry.
  Per board, each tab has one best guest score per game and variant. A new save renews its 24-hour
  expiry even if the best is unchanged. A retry of the same attempt cannot renew expiry. Board
  reads and Durable Object alarms delete expired guest rows. A login in the same tab and room within
  the claim window saves the pending score under the Torch account, transfers the best of a matching
  guest row, and deletes that guest row. Account records have no 24-hour expiry.
- `GET /api/leaderboard?game=&variant=&room=` →
  `{ academy: { name } | null, viewer: 'member' | 'guest', entries: [{ rank, name, picture, score, at, me, guest?, expiresAt? }] }`.
    Account and guest entries rank together. `guest: true` and `expiresAt` (epoch milliseconds)
    mark a guest entry. Returns the top 20 and includes a signed-in member's own entry with its rank
    when it is outside the top 20.
  - `GET /api/leaderboards?game=&room=` →
    `{ academy: { name } | null, viewer: 'member' | 'guest', boards: [{ game, variant, count, at }] }`.
    Both parameters are optional. Lists nonempty boards, optionally filtered by game. The count
    includes accounts and guests, and `at` is the most recent best-score timestamp. Ordered by count
    descending, then by timestamp descending. Invalid game or room values return 400.
    Both reads use a signed-in viewer's own academy. Guest reads use the room's signed-in host's
    academy, otherwise resolve one from signed-in phones. Guest saves use that same room order.
    If no academy resolves, the public board holds only guest records and returns `academy: null`.
- Privacy (most users are minors): full names and pictures only for a logged-in viewer of the same
  academy; everyone else gets masked account names (`김*훈`) and no account pictures. Guests use
  self-chosen nicknames visible to all viewers of their board with a distinct `비로그인` mark.
  Account identity storage remains limited to sub, name, picture, and academy id / name.

## Content rules

- Original work only. No real brands, team names, car liveries, circuit layouts, characters, or
  copyrighted music; use fictional teams and public-domain carols. Do not copy an existing game's
  name, art, levels or look — same genre is fine.
- Friendly for school-age players: stylised low-poly, no blood or gore.
- Art direction: clean low-poly 3D, flat colours, soft shading; dark UI panels (`shared/room.css`
  tokens) with mint `#7cf5c4` and amber `#ffb454` accents. Quest brand blue is `#1823b4`.
- Assets are built as code (procedural Three.js meshes, SVG) or with real tools; no placeholder
  boxes in the finished game, no stock images of unknown licence.

## Owner decisions (do not change without the coordinator)

The owner decided these. A review finding, a simpler design or a refactor is not a reason to
change them. If one blocks your task, stop and ask.

- `cover.webp` is illustrated key art made with an image generation tool, never a screenshot or
  capture of the game. If the game's characters or look change, generate new key art that shows
  them; do not replace the cover with a capture. Record the prompt next to the asset.
- Tower Breach: a reload takes exactly 10 shakes and reviving a teammate takes exactly 50
  (`RELOAD` and `REVIVE` in `src/games/breach/rules.js`).
- Christmas Orchestra: the host screen is real engraved sheet music. 총보 (the full score) is the
  default; 무대 is an optional mode.
- Assets are never an existing part stretched, squashed, recoloured or reused to stand in for a
  different one, and never clay-like placeholder figures. Make the real asset.

## Working rules

- Keep pure logic (physics, scoring, charts, detectors) in modules without DOM / three imports and
  test them with `node --test`. Rendering and wiring are checked by running the page.
- `npm test` must pass and `npx vite build` must succeed before you report done. If a test in a
  file you do not own fails, report it; do not edit it.
- Dev: `npm run dev` (Vite 5173 + Wrangler 8787). If another agent is using those ports, run your
  own on other ports. On Windows, stop what you start with `taskkill /PID <pid> /T /F` — killing
  only the shell leaves the server holding the port.
- Check your work in a real browser (headless Chrome via CDP is fine): a phone page with `&sim=1`
  simulates sensors; the host page accepts keyboard input for player 1 where a game supports it.
- Do not deploy, push, or commit unless your task says so. Do not edit `AGENTS.md`.
- Report: what you built, how you verified it (commands and what you saw), what is unverified, and
  anything you were unsure about. Say plainly if something does not work.
