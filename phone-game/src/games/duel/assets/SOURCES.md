# 물빛 아레나

Round 3 replaces `deck.webp` and `deck-rough.webp` with a crop and luminance-derived roughness map from a new OpenAI ImageGen source. Prompt: “Square 1024x1024 seamless physically based albedo texture seen exactly top down: old weathered deep teal blue painted long cedar deck planks for a festive alpine reservoir fighting sports raft, 8 long horizontal planks running left to right, fine scratches and exposed blue gray wood grain, muted rich petrol teal, natural golden abrasion only near nailheads, low contrast and matte for readable yellow and mint robot feet, no symbols no signs no characters no text, no directional lighting no shadows. Beautiful hand-painted realistic sport game material, narrow seams.”

All artwork below is original and generated with OpenAI ImageGen. There are no downloaded assets. The platform and rig are rendered procedurally using these textures and layered cut-outs. Sound is synthesized in `host.js`.

The existing 960×540 `../cover.webp` is original ImageGen artwork of amber and mint practice-sword robots on the alpine reservoir. `../preview.webm` is a fresh capture of the in-game demo.

## Alpine panorama

`reservoir.webp`

Cropped/resized to 2048×819 with a subtle focus blur. The existing Duel cover anchored the reference.

> Wide 2.5:1 background plate for a premium stylized 3D sports game, for the same turquoise alpine reservoir as the reference. Cinematic painterly realism, detailed jagged mountain peaks at broad distance, conifer trees along rocky alpine shoreline and a few tiny amber buoy accents. Lake horizon/shoreline exactly centered vertically; lower half tranquil deep turquoise open water and faint reflections; upper half layered purple-blue and granite mountains, lush forests, and late afternoon warm clouds against powder blue sky. Open luminous central pass into distance behind play area; dark distinctive geological strata and varied foliage towards sides. View from just above the lake with an unobstructed shallow downward angle. No people, robots, platforms, structures, swords, text, letters, logos or overlays. Sharp readable midground with gentle far haze.

## Articulated robot sheet

`robot-gold.webp`, `robot-mint.webp`, `robot-coral.webp`, `robot-blue.webp`

Keyed and packed into four 768×1024 atlases. The three extra face cells below use the expression source, and the colorways remap only amber armor.

> Create an animation-ready disassembled original sport robot SPRITE ATLAS on a uniform pure solid chroma green background (#00ff00), flat 3 x 3 equally sized square cells, each object centered inside its exact cell with large margin, no gridlines, no text, no shadows outside objects, no overlaps. Controlled 3D painted realism, sharp edges, readable silhouettes, front view orthographic, golden orange panel armor, brushed titanium, graphite waffle-knit flexible liners, black face glass and cool cyan emissions. This durable friendly sporting automaton uses a rounded optical helmet resting on a padded athletic torso, machined parts, visible fasteners, painted caution accents, textural wear, no existing IP. EXACT cell order left to right and then top to bottom: [1 front helmet with two expressive bright cyan angular eyes inside dark glossy face shield, yellow ear covers], [2 front broad armored torso with yellow shoulder yoke and charcoal abdominal plates, no head or limbs], [3 golden bulky shoulder-to-elbow sleeve upper arm hanging vertically, no hand], [4 silver graphite lower arm and bracer vertically with no hands], [5 closed armored gloved fist front], [6 upper leg gold padded thigh mounted vertically], [7 vertically oriented titanium shin and black calf guard, no foot], [8 charcoal low-top sports boot with yellow instep and gray grippy sole, three-quarter view facing the camera], [9 long horizontally oriented, across center only, rounded white foam sport baton with cyan center inlay, wrapped charcoal hilt on left, amber puck-shaped foam crossguard]. Every isolated part exactly within own cell including top/bottom parts. Single evenly spaced sheet, flat illumination to make in-game lighting compatible.

## Helmet expressions

`robot-gold.webp`, `robot-mint.webp`, `robot-coral.webp`, `robot-blue.webp`

The original sport-robot sheet anchored the reference. The three faces share geometry and swap for stance, stagger and victory.

> Create a widescreen horizontal sprite sheet with three equally wide cells, fluorescent flat solid chroma key green background. Re-create ONLY the helmet shown in top left of reference three times, matching its shape, size and forward facing orthographic view throughout, with detailed original gold panel armor, ear attachments, gray central vent stripe and black glass visor. HEADS ONLY, no bodies. Keep each completely inside its third with large margins. Left helmet for a chunky friendly sport robot with cyan angular narrowed eyes in a determined focused expression; center otherwise identical helmet but with two surprised round, uneven turquoise optical eyes for a stagger reaction, no text; right otherwise identical helmet but with two upward arch-shaped happy turquoise eyes for a winner celebration. No typography, no lines demarcating cells, no cast shadows around sprites. Isolated crisp edges.

## Surface atlas

`deck.webp`, `deck-rough.webp`, `hull.webp`, `water.webp`, `edge.webp`

Cropped into four 512×512 tiles. The deck tile also supplies a luminance-derived roughness/bump map.

> Square seamless-style PBR base color material atlas layout, four completely filled equal square quadrants, with no spaces, diagonals or margins, no labels. Upper left: overhead matte honey cedar deck boards, richly believable fine grain and cross-grain knots, narrow straight horizontal plank seams. Upper right: navy brushed marine aluminum panels with matte scratches, shallow vent slots, slender brass seams, hardware and countersunk bolts. Lower left: looking straight down onto deep blue-green turquoise reservoir water, recognizable thin crisscrossing caustic ripples and specular glints with no objects, flat square texture. Lower right: amber non-slip industrial rubber with inset diagonal charcoal safety stripes and fine tread texture. A single well-aligned 2x2 sheet, each tile detailed across its entire area, top-down, no lighting gradients, no perspective.

## Court dressing

`mark.webp`, `pennant.webp`, `buoy.webp`, `plaque.webp`

Cropped, keyed and packed as transparent WebP decals and prop faces.

> Square 2 by 2 art atlas of four isolated tournament props on perfectly solid fluorescent magenta (#ff00ff) background, no outlines around cells. Each object centered in its quadrant, with ample margins on all sides, letter-free. Top left: white stenciled compass rose made from fine geometric lines within a double circle, with golden chevrons, for a wooden arena midpoint decal. Top right: flowing deep navy rectangular fabric safety pennant with a crisp mint triangular wave crest and fine diagonal woven thread; no pole. Bottom left: weathered amber-orange and navy circular marine flotation buoy with white reflective stripes, three-quarter frontal face, restrained sporting design. Bottom right: riveted dark blue and brushed aluminum judging panel, wide landscape plaque with three mint triangular chevrons and an amber corner stripe, no written text. Premium painted 3D physically plausible lighting and materials, for a turquoise alpine lake robot sports arena. No letters, numbers, words, brands, or external shadows.

## Impact sprites

`block.webp`, `hit.webp`, `splash.webp`, `ripple.webp`

Cropped into four 512×512 sprites composited additively.

> Square sport video game visual effect sprite atlas, exact 2 x 2 centered isolated objects on flawless pitch-black background for additive blending, each effect fully contained with a large empty margin, no writing or guides. Top left: crossed cyan and white short energy sparks and prismatic little radial shards from blocking. Top right: small white-hot amber burst on contact with radial golden foam flecks and thin speed lines. Bottom left: foamy turquoise-and-white water splash with separated crisp suspended droplets and thin branching radial arcs, front view. Bottom right: ring of white seafoam seen perfectly overhead, concentric translucent aqua ripples. Delicate subtle glow and crisp detail, original premium game effect art.

## Moment illustrations

`intro.webp`, `winner.webp`, `results.webp`

Cropped as three portraits for calibration, replay and the results heading. The existing Duel cover anchored the reference.

> Square three-panel horizontal strip of original painted game illustrations. Each panel fills one exactly equal vertical third separated by a thin black vertical line. Detailed premium console game art, same palette and same machinery as the reference, no words logos numerals letters or UI. LEFT PANEL a yellow-and-charcoal padded sport robot raising a rounded cyan blade in a guarded pose, cinematic amber rim light, blue water behind. CENTER PANEL the winning mint turquoise and charcoal sport robot lifting its rounded luminous practice baton in celebration, close portrait, drifting spray in evening light. RIGHT PANEL a gloved robot hand resting a trophy-shaped golden polished safety helmet beside a foam baton on a richly grained pier after a bout, glamorous warm and cyan lighting. Croppable vertical compositions with content centered in each third and enough dark blue negative space around the focal subject. Friendly and original.

Round 3 cover update, generated using the original cover as reference. Prompt: Original 16:9 game cover, update the standing scene from the reference. Same two chunky cheerful visored robot athletes, gold to the left and teal mint to the right, detailed athletic foam-tipped training batons, turquoise alpine lake and layered snow mountains in clear warm sunlight. The raft is a clear rectangular sports deck of weathered teal blue planks with a white centered compass marking, fine brass rails and two navy pennants with mint wave motifs at the back corners, wooden floating hull just visible. Show both complete characters framed near centre and clearly separated in asymmetric dramatic defensive versus advancing poses, rounded toy training blades glowing gold and pale mint, beautiful reflections and gentle submerged caustics. Wide hero camera from front, tactile polished original console art, no words numbers text letters logos UI gore watermarks or existing characters.

Round 3 podium images (podium-gold.webp, podium-mint.webp, podium-coral.webp, podium-blue.webp) are keyed crops of an original ImageGen sheet. Reference: a fresh capture of the in-game victory shot. Prompt: Square 2-by-2 sprite atlas of the exact armored robot athlete shown in the reference, head to boots, winner celebration pose with one hand raising its rounded glowing foam sword and the other hand cheering. Glowing curved happy cyan eyes in dark visors, friendly chunky sporting armor. Four different armor colorways, same geometry and friendly expression. Top left: amber gold. Top right: mint teal. Bottom left: coral red. Bottom right: sapphire blue. In each quadrant the single robot is centered with large margins and fully visible, including its upright sword and both boots. Completely uniform solid fluorescent magenta background (#ff00ff) for chroma extraction, no gradients or shadows behind the robot, no text or grids, no UI or logos, original stylized painted sport game key art.

## Style equipment

`kit-buckler.webp`, `kit-pauldron.webp`, and `kit-fin.webp` are alpha crops from an original ImageGen atlas. Reference: the in-game coral and blue athletes. The neutral plates take the player's color at runtime.

> Generate one production 2D game robot accessory sprite atlas matching the painted chipped metal and charcoal rubber of the attached Alpine sports robots. Three completely separate isolated objects, horizontally aligned, at centers x=17%, 50%, 83%, all vertically centered, no overlap, large transparent gutters, every object entirely inside its own third. Left: distinct compact sports forearm buckler, convex wide rounded rectangular/kite shield, three-quarter front view with front facing right, metallic raised rim, two clearly visible black attachment straps peeking from left behind, broad simple white/silver face with center chevron carved, no text. Middle: single genuine broad shoulder pauldron seen oblique from front, crescent lapped armor plates swept toward right over a black rubber socket, silhouette broad horizontally, no arm below it. Right: single curved lightweight tapered swept-back speed fin with compact attachment base, upward rising triangular form. Neutral grayscale silver/white painted panels only so they can be player-colorized, tiny dark bevels. No color, no anatomy or whole robot, no ground, no dropped shadows, no lettering, no outline border. Crisp at 100px. Grayscale hard-surface props, game-ready, transparent alpha. Strong clean silver face contrasts with dark inset.
