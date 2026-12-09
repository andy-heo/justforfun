import { upVector } from '../../shared/steering.js'

export const swingLimits = {
  address: 4, backswing: 18, puttBackswing: 7, minSpeed: 82, puttMinSpeed: 33,
  reference: 240, minReference: 110, maxReference: 380, puttScale: .38,
  maxGap: 115, maxSwing: 1000, minBackTime: 45, maxFace: 28, aimStep: .048
}
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const deg = 180 / Math.PI
const dot = (a,b) => a.reduce((sum,value,i)=>sum+value*b[i],0)
const angularDistance = (a,b) => Math.acos(clamp(dot(a,b),-1,1))*deg

function attitude([alpha,beta,gamma]) {
  const [a,b,c] = [alpha,beta,gamma].map(value=>value/(2*deg))
  const [sa,sb,sc] = [a,b,c].map(Math.sin)
  const [ca,cb,cc] = [a,b,c].map(Math.cos)
  return [ca*sb*cc-sa*cb*sc,ca*cb*sc+sa*sb*cc,sa*cb*cc+ca*sb*sc,ca*cb*cc-sa*sb*sc]
}

function twist(zero,current) {
  const [x,y,z,w] = zero
  const [a,b,c,d] = current
  const angle = 2*Math.atan2(w*b+x*c-y*d-z*a,dot(zero,current))*deg
  return ((angle+540)%360)-180
}

export class SwingDetector {
  constructor(orientation, reference = swingLimits.reference) {
    this.zero = upVector(orientation[1],orientation[2])
    this.reference = reference
    this.reset()
  }

  reset() {
    this.previous = null
    this.axis = null
    this.ready = false
    this.motion = 0
    this.visualAxis = null
    this.visualUntil = -Infinity
  }

  sample(orientation, time, addressed, putting = false) {
    if (orientation?.length !== 3 || !orientation.every(Number.isFinite)) return null
    const up = upVector(orientation[1],orientation[2])
    const offset = angularDistance(up,this.zero)
    const visualAxis = this.axis ?? (time <= this.visualUntil ? this.visualAxis : null)
    const visualAngle = visualAxis ? Math.asin(clamp(dot(up,visualAxis),-1,1))*deg : offset
    this.motion = clamp((Math.abs(visualAngle) < 2 ? 0 : visualAngle)/(putting ? 46 : 40),-1,1)
    const limits = swingLimits
    const old = this.previous
    if (old && time <= old.time) return null
    this.previous = { up, time }
    if (!old || time - old.time > limits.maxGap) {
      this.axis = null
      this.ready = false
    }

    const magnitude = putting ? limits.puttBackswing : limits.backswing
    const reference = this.reference * (putting ? limits.puttScale : 1)
    if (this.axis && time - this.backAt > limits.maxSwing) {
      this.axis = null
      this.ready = false
    }
    if (this.axis && old) {
      const along = vector=>Math.asin(clamp(dot(vector,this.axis),-1,1))*deg
      const before = along(old.up), after = along(up)
      if (before > limits.address && after <= limits.address) {
        const speed = (before-after)*1000/(time-old.time)
        const minimum = Math.max(putting ? limits.puttMinSpeed : limits.minSpeed,reference*.27)
        const live = addressed && this.held
        const duration = time-this.backAt
        this.visualAxis = this.axis
        this.visualUntil = time+410
        this.axis = null
        this.ready = false
        if (speed < minimum || duration < limits.minBackTime || offset > limits.address*2.5) return null
        return {
          speed, live, power:clamp(speed/reference,.1,1),
          face:clamp(twist(this.addressAttitude,attitude(orientation)),-limits.maxFace,limits.maxFace)
        }
      }
    }
    if (!this.axis && offset <= limits.address) {
      this.ready = true
      this.addressAttitude = attitude(orientation)
    }
    if (this.ready && !this.axis && offset >= magnitude) {
      const projection = dot(up,this.zero)
      const scale = Math.sin(offset/deg)
      this.axis = up.map((value,i)=>(value-projection*this.zero[i])/scale)
      this.backAt = time
      this.held = addressed
    }
    if (!addressed) this.held = false
    return null
  }
}
