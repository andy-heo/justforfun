import { height, lie, slope } from './course.js'
import { clamp } from './swing.js'

export const clubs = [
  { name: '드라이버', range: 172, lift: 19 },
  { name: '아이언', range: 111, lift: 16 },
  { name: '웨지', range: 58, lift: 13 },
  { name: '퍼터', range: 28, lift: 0 }
]
const contact = { fairway: 1, green: 1, sand: .59, rough: .78 }
const friction = { green: 2.7, fairway: 5.8, sand: 12, rough: 9 }
export const distanceToCup = (hole, ball) => Math.hypot(hole.cupX-ball.x, hole.distance-ball.z)
export const headingToCup = (hole, ball) => Math.atan2(hole.cupX-ball.x, hole.distance-ball.z)
export function chooseClub(hole, ball) {
  const distance = distanceToCup(hole, ball)
  if (lie(hole,ball.x,ball.z) === 'green' || distance < 14) return 3
  if (distance < 57 || lie(hole,ball.x,ball.z) === 'sand') return 2
  return distance < 115 ? 1 : 0
}

export function shotPath(hole, start, angle, index, power, face, wind = [0,0]) {
  const club = clubs[index]
  const putting = index === 3
  const strength = clamp(power, .07, 1) * (contact[lie(hole,start.x,start.z)] ?? 1)
  const heading = angle + face * .0038
  const travel = club.range * strength ** 1.45
  const duration = (1.8 + club.lift * .082) * Math.sqrt(strength)
  const bend = face * .013 * travel
  let { x, z } = start
  let y = height(hole,x,z)
  const initialY = y
  let vx = Math.sin(heading) * (putting ? Math.sqrt(2 * friction.green * travel) : travel / duration)
  let vz = Math.cos(heading) * (putting ? Math.sqrt(2 * friction.green * travel) : travel / duration)
  const points = [{x,y,z}]
  let carry = 0
  let landing = { x, z }
  let landingIndex = 0
  let result = 'stop'
  const dt = 1/72
  if (!putting) {
    for (let i = 1; i <= 72 * 6; i++) {
      const t = i * dt
      const curve = bend * (t / duration) ** 2
      x = start.x + vx*t + Math.cos(heading)*curve + wind[0]*t*t*.29
      z = start.z + vz*t - Math.sin(heading)*curve + wind[1]*t*t*.29
      y = initialY + .5 * 9.81 * t * (duration-t)
      const ground = height(hole,x,z)
      points.push({x,y:Math.max(y,ground),z})
      if (y > ground && t < 6) continue
      carry = Math.hypot(x-start.x,z-start.z)
      landing = { x, z }
      landingIndex = points.length-1
      vx = (vx + Math.cos(heading)*2*curve/t + wind[0]*t*.58) * .19
      vz = (vz - Math.sin(heading)*2*curve/t + wind[1]*t*.58) * .19
      break
    }
  }
  let roll = 0
  for (let i = 0; i < 72 * 5; i++) {
    const surface = lie(hole,x,z)
    const speed = Math.hypot(vx,vz)
    if (surface === 'water' || Math.abs(x) > 105 || z < -45 || z > hole.distance+58) {
      result = 'penalty'
      break
    }
    if (distanceToCup(hole,{x,z}) < .49 && speed < 4.8) {
      x = hole.cupX
      z = hole.distance
      points.push({x,y:height(hole,x,z)-.2,z})
      result = 'cup'
      break
    }
    if (speed < .15) break
    const [sx,sz] = slope(hole,x,z)
    const stop = Math.max(0, 1 - friction[surface] * dt / speed)
    vx = vx*stop - sx*5.7*dt
    vz = vz*stop - sz*5.7*dt
    x += vx*dt
    z += vz*dt
    roll += Math.hypot(vx,vz)*dt
    points.push({x,y:height(hole,x,z),z})
  }
  return { points, carry, roll, landing, landingIndex, result, end: result === 'penalty' ? { ...start } : {x,z} }
}
