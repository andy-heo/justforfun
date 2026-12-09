// 좌표와 거리는 미터 단위예요.
export const holes = [
  ['솔숲 입구', 4, 222, 25, 4, [[-32,130,17,22]], [[29,203,10,9]]],
  ['물총새 연못', 3, 113, -12, -4, [[4,66,24,18]], [[-25,108,8,11]]],
  ['바람 고개', 5, 346, -52, 17, [], [[12,138,16,12],[-52,319,11,14]]],
  ['해질녘 둔덕', 4, 237, 50, 13, [[13,186,19,23]], [[61,226,10,7]]],
  ['유리물 골짜기', 3, 142, 19, -12, [[-25,87,24,37]], [[29,126,10,9]]],
  ['쌍솔 언덕', 4, 201, -36, 8, [], [[-13,105,15,12],[-20,190,8,10]]],
  ['갈매기 해안', 5, 370, 51, -10, [[-22,235,35,68]], [[35,173,9,23],[59,357,9,11]]],
  ['모래 계단', 3, 132, -8, 12, [], [[-25,113,9,15],[10,119,11,9],[0,153,17,8]]],
  ['솔바람 만', 4, 254, -43, -7, [[17,115,26,37],[-13,208,16,22]], [[-59,240,8,13]]]
].map(([name, par, distance, bend, climb, water, sand], index) =>
  ({ name, par, distance, bend, climb, water, sand, index, cupX: bend * .62 }))

const ellipse = (x,z,[cx,cz,rx,rz]) => ((x-cx)/rx)**2 + ((z-cz)/rz)**2
export function center(hole, z) {
  const t = Math.max(0, Math.min(1, z / hole.distance))
  return hole.bend * (Math.sin(Math.PI * t) * .72 + t * .62)
}
export function lie(hole, x, z) {
  if (hole.water.some(shape => ellipse(x,z,shape) < 1)) return 'water'
  if (hole.sand.some(shape => ellipse(x,z,shape) < 1)) return 'sand'
  if (ellipse(x,z,[hole.cupX,hole.distance,13,17]) < 1) return 'green'
  if (Math.abs(x - center(hole,z)) < 16 && z > -6 && z < hole.distance + 8) return 'fairway'
  return 'rough'
}
export function fairwayBorder(hole,x,z) {
  return Math.min(16-Math.abs(x-center(hole,z)),z+6,hole.distance+8-z)
}
export function height(hole, x, z) {
  const t = z / hole.distance
  let y = hole.climb * t + Math.sin(t * 10) * 1.6 + Math.sin(x * .09 + t * 12) * 1.4
  const bank = Math.max(0,Math.min(1,(Math.abs(x-center(hole,z))-24)/55))
  y += bank*bank*(4.1*Math.sin(z*.049+x*.038)+3.5*Math.cos(x*.078-z*.023)+4)
  const greenDistance = ellipse(x,z,[hole.cupX,hole.distance,13,17])
  const smoothing = Math.max(0,Math.min(1,(2.2-greenDistance)/1.3))
  const pinHeight = hole.climb+Math.sin(10)*1.6+Math.sin(hole.cupX*.09+12)*1.4
  const grade = (x-hole.cupX)*Math.sin(hole.index*2.4+.7)*.047 + (z-hole.distance)*Math.cos(hole.index*1.36)*.038
  y += (pinHeight+grade-y)*smoothing*smoothing*(3-2*smoothing)
  for (const shape of hole.water) y -= 3.6 * Math.max(0, 1 - ellipse(x,z,shape) * .72)
  for (const shape of hole.sand) y -= 1.15 * Math.max(0, 1 - ellipse(x,z,shape))
  return y
}
export const slope = (hole,x,z) => [
  (height(hole,x+.25,z) - height(hole,x-.25,z)) * 2,
  (height(hole,x,z+.25) - height(hole,x,z-.25)) * 2
]
