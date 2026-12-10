import { clamp } from './swing.js'

export const impactLeadMs = 690
export const contactHoldMs = 78
const swing = [[-690,0],[-540,.28],[-260,.9],[-150,1],[-83,.63],[0,0],[108,-.83],[260,-1],[530,-.75],[720,-.49]]
const smooth = t => t*t*(3-2*t)

export function replaySwing(ms,power,putting) {
  const end = swing.findIndex(([time])=>time > ms)
  const amplitude = putting ? .23 + power*.15 : .68+power*.32
  if (end === 0) return 0
  if (end < 0) return swing.at(-1)[1]*amplitude
  const [from,a] = swing[end-1], [to,b] = swing[end]
  return (a+(b-a)*smooth(clamp((ms-from)/(to-from),0,1)))*amplitude
}
