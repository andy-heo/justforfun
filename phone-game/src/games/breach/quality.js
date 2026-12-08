export const QUALITY = [
  { name: 'high', scale: 1, shadow: 1024, bloom: true, beams: true },
  { name: 'medium', scale: 1, shadow: 512, bloom: false, beams: true },
  { name: 'low', scale: .84, shadow: 0, bloom: false, beams: true },
  { name: 'minimum', scale: .66, shadow: 0, bloom: false, beams: false }
];

export function createQualityController(initial = 0) {
  let tier = initial;
  let samples = [];
  let seconds = 0;
  let cooldown = 1.8;
  return {
    sample(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || ms > 250) return null;
      const dt = ms / 1000;
      if (cooldown > 0) {
        cooldown -= dt;
        return null;
      }
      samples.push(ms);
      seconds += dt;
      if (samples.length < 12 || seconds < 1.2) return null;
      const average = seconds * 1000 / samples.length;
      const slow = samples.filter((time) => time > 17.8).length / samples.length;
      samples = [];
      seconds = 0;
      if (average < 17.8 || slow < .27 || tier >= QUALITY.length - 1) return null;
      tier++;
      cooldown = 1.4;
      return QUALITY[tier];
    }
  };
}
