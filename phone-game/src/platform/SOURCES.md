# Calibration guide assets

The phone, monitor, shadows, and static fallback are original platform assets in `guide-model.js`, `guide-scene.js`, and `guide.js`.

The left and right hands are the unmodified `generic-hand` GLBs from the Immersive Web Working Group's `@webxr-input-profiles/assets` npm package, pinned to **1.0.20**. They are copied from `dist/profiles/generic-hand/` and served locally from `assets/hands/`. The package license is **MIT**, copyright (c) 2019 Amazon. The full notice ships with the site in `/licenses/webxr-generic-hand-mit.md`. Each mesh has 25 joints, 1,360 vertices, and 2,314 triangles. The calibration renderer shares the meshes among cards and applies its own grip poses and skin shading. [Upstream package and license](https://github.com/immersive-web/webxr-input-profiles/tree/main/packages/assets)

- `left.glb` is 94,572 bytes, SHA-256 `bc67783144944ea1cda54d9247885825ea5fb9d4651469fe7d00be517a5c2b87`.
- `right.glb` is 94,004 bytes, SHA-256 `291790c14f7f88a7f9bd35330c47392ed8e8d395ae6728f4bb7089f1bc1f2b96`.
