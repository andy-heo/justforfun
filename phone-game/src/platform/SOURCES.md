# Calibration guide assets

## Player portraits

The eight original Quest character portraits in `assets/avatars/` were generated with Codex's
built-in image generation tool. Each cell of the transparent atlas was exported as a 240×240 WebP,
with no external art or font glyphs used in the portraits.

> Stylized game art asset, a SINGLE 4-column by 2-row sprite atlas of eight original friendly animal racers for the Quest Arcade family party-game collection. Landscape 2:1 transparent PNG image, exact equal grid cells, one character centered in each cell with generous empty margins around it. Top row left to right: a brilliant amber fox, lavender-and-cream cat, jade green frog, cinnamon brown bear. Bottom row left to right: coral-and-cream rabbit, turquoise-and-gold owl, black-and-white panda with mint accents, cobalt penguin with a yellow beak. Each is a readable portrait from the mid-torso up with substantial rounded head, expressive eyes, a recognizable animal silhouette, and one tiny sporty scarf in a contrasting color. Painterly 3D game key-art rendering with warm highlights, soft texture, appealing lively expression, bold clean silhouette, unified lighting and scale, suitable for a 72px profile badge as well as a 160px podium. An original design without existing characters. Cutout artwork on transparent background, no background, no borders, no frame, no floor or shadows below the bust, no text or numbering, no overlapping cells. Keep the eight figures wholly within their assigned cells.

## Calibration

The phone, monitor, shadows, and static fallback are original platform assets in `guide-model.js`, `guide-scene.js`, and `guide.js`.

The left and right hands are the unmodified `generic-hand` GLBs from the Immersive Web Working Group's `@webxr-input-profiles/assets` npm package, pinned to **1.0.20**. They are copied from `dist/profiles/generic-hand/` and served locally from `assets/hands/`. The package license is **MIT**, copyright (c) 2019 Amazon. The full notice ships with the site in `/licenses/webxr-generic-hand-mit.md`. Each mesh has 25 joints, 1,360 vertices, and 2,314 triangles. The calibration renderer shares the meshes among cards and applies its own grip poses and skin shading. [Upstream package and license](https://github.com/immersive-web/webxr-input-profiles/tree/main/packages/assets)

- `left.glb` is 94,572 bytes, SHA-256 `bc67783144944ea1cda54d9247885825ea5fb9d4651469fe7d00be517a5c2b87`.
- `right.glb` is 94,004 bytes, SHA-256 `291790c14f7f88a7f9bd35330c47392ed8e8d395ae6728f4bb7089f1bc1f2b96`.
