import { center } from './course.js'

export function createMapView(canvas, players) {
  const ctx = canvas.getContext('2d')
  let hole
  return {
    load(next) { hole = next },
    draw(states) {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (canvas.width !== w || canvas.height !== h) { canvas.width=w; canvas.height=h }
      if (!ctx) return
      const sky = ctx.createLinearGradient(0,0,0,h)
      sky.addColorStop(0,'#244e41')
      sky.addColorStop(1,'#152e2a')
      ctx.fillStyle = sky
      ctx.fillRect(0,0,w,h)
      const scale = Math.min(h/(hole.distance+110),w/235)
      const px = x=>w*.5+x*scale
      const py = z=>h*.88-z*scale
      ctx.beginPath()
      for (let z=0;z<=hole.distance;z+=2) {
        if (!z) ctx.moveTo(px(0),py(0))
        else ctx.lineTo(px(center(hole,z)),py(z))
      }
      ctx.lineWidth = 33*scale
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#699650'
      ctx.stroke()
      function stamp(x,z,rx,rz,color) {
        ctx.beginPath()
        ctx.ellipse(px(x),py(z),rx*scale,rz*scale,0,0,Math.PI*2)
        ctx.fillStyle=color
        ctx.fill()
      }
      hole.water.forEach(shape=>stamp(...shape,'#237981'))
      hole.sand.forEach(shape=>stamp(...shape,'#dfc68f'))
      stamp(hole.cupX,hole.distance,13,17,'#8fb764')
      stamp(hole.cupX,hole.distance,2,2,'#153926')
      states.forEach((state,i)=>{
        if (state.sunk) return
        const {x,z}=state.display
        if (!state.path && !state.done) {
          ctx.beginPath()
          ctx.moveTo(px(x),py(z))
          ctx.lineTo(px(x+Math.sin(state.aim)*22),py(z+Math.cos(state.aim)*22))
          ctx.lineWidth=2
          ctx.strokeStyle=players[i].color
          ctx.stroke()
        }
        stamp(x,z,3,3,players[i].color)
      })
    },
    dispose() {}
  }
}
