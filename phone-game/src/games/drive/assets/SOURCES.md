# Spark Kart course art

The built-in ImageGen tool generated four original atlases. The wide panel supplies the lobby preview and a tighter horizon crop for the race backdrop. The two lower panels are cropped into a road material and a warning or direction sign. The game uses compressed WebP crops. The scenic models are original instanced geometry built in the game.

| Atlas | Prompt |
|---|---|
| neon | Game asset atlas for Spark Kart: two cleanly aligned panels, 3:2 landscape. Top 78% is a wide seamless-looking curved horizon panorama for an original stylized 3D night market go-kart circuit: dense violet and navy buildings, tiny cyan and pink window lights, wet night, distant elevated train viaduct, clear dark blue sky. Ground plane modest; no cars, no words, no letters, no proprietary imagery. Bottom 22% is a straight horizontal strip with left half dark fine-grained top-down tiled wet pavement, right half a high contrast flat cyan chevron sign with dark navy margins. Clear hard horizontal divider, no borders, each panel distinctly readable. Game art, deliberate geometry, clear readable silhouettes. |
| coast | Game asset atlas for Spark Kart: 3:2 landscape. Top 78% is an airy wide wraparound-style panorama for a tropical beach boardwalk go-kart course, turquoise sea, sandy barrier island, cream clouds, coral-orange lifeguard huts, breezy daylight and distant white sails. Ground plane modest; no cars, no words, no lettering, no famous places. Bottom 22% is a straight horizontal strip with left half top-down texture of tightly fitted, weathered honey-colored wooden boards, right half flat stylized surf warning emblem: dark teal triangular wave mark on a warm yellow field. Hard panel boundaries, no frames. Stylized 3D arcade game art, excellent clarity. |
| caldera | Game asset atlas for Spark Kart, 3:2 landscape. Top 78% is a wide wraparound-style game horizon panorama inside a volcanic caldera, steep black basalt spires, thin orange glowing lava flows, wispy ash plumes and a smoky red sunset. Ground plane modest; no cars, no people, no text or branded elements. Bottom 22% is a flat horizontal strip with left half dark, top-down cracked basalt texture with very subtle orange seams, right half an original flat amber diamond warning sign with black angular mountain and falling rock mark. Hard panel boundaries, no framing. Stylized 3D arcade game art, cinematic but readable. |
| attic | Game asset atlas for Spark Kart, 3:2 landscape. Top 78% is a wide playful panoramic scene from an ankle-high toy perspective inside a cozy sunlit craft loft: oversized vintage books, sewing spools and wooden letterless blocks on shelves, a softly glowing round window, teal-painted trim and warm peach walls. Ground plane modest; no cars, no people, no words or logos. Bottom 22% is a horizontal strip with left half top-down dark teal felt crafting mat texture, right half an original flat aubergine sign with a peach double-arrow and tiny simple star. Hard panel boundaries, no frames. Carefully lit stylized 3D arcade game art. |

The mesa and frost previews come from local Spark Kart play captures.

## Mesa sunset, round 2

`mesa-backdrop.webp` is an original image generated using the built-in ImageGen tool and downsampled to 1280 px wide. It wraps around the distant course as a mirrored panorama with a transparent edge gradient. The generation prompt was:

> Create a 3:2 environmental backdrop texture for an original stylized physically lit 3D kart racing game, to be wrapped around a distant cylinder behind the playable track. Only a landscape: sunlit desert of broad layered rust-red mesas, distant stepped orange sandstone buttes and terraced cliffs with clearly delineated horizontal sediment, a tiny hint of low dark vegetation. An airy amber-peach sunset sky occupying the top 60 percent. A few streaks of pale apricot cloud with lavender shadows, one diffuse light source far offscreen. Soft atmospheric depth in mauve and ochre, realistically lit with a restrained painterly touch, matching a handcrafted diorama world. Cliffs all behind the action and lower than 43 percent of the canvas height, no tall feature near the edges, lower 20 percent gently blends to solid warm dusty #b88064. Match shades on the left and right edges so mirrored tiling is discreet. No track, road, foreground scene, wheels, vehicles, characters, props, graphic symbols, text, buildings, fencing, frames, borders, bokeh or gradients that look like a studio photo. Landscape into a tiny atmospheric distance, warm palette but neither bright orange nor muddy purple.

The refreshed cover and Mesa lobby preview use actual captures from the game. The cover uses the clean hero camera.

## Kart garage, round 3

`kart-comet.webp`, `kart-dart.webp` and `kart-spool.webp` are cropped WebP renders of the three actual in-game meshes from a lit off-track turntable. Spark Kart models each original chassis in `kart-bodies.js`. The tyre stacks, suspension, magnetic shield and flame sprites are generated in code.

The round-three cover and Mesa still are cropped in-game frames from the hero camera with the replacement chassis and trackside scenery.
