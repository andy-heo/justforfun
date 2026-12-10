import {center} from './course.js'

export function drawHoleMap(canvas,hole,states,wind) {
  const ctx=canvas.getContext('2d')
  const {width:w,height:h}=canvas
  const scale=Math.min(2.45,270/hole.distance)
  const x=v=>w/2+v*scale, y=v=>h-53-v*scale
  ctx.clearRect(0,0,w,h)
  ctx.fillStyle='#102923'
  ctx.fillRect(0,0,w,h)
  ctx.lineCap='round'
  ctx.beginPath()
  for(let z=0;z<=hole.distance;z+=2)ctx.lineTo(x(center(hole,z)),y(z))
  ctx.lineWidth=33*scale
  ctx.strokeStyle='#819e60'
  ctx.stroke()
  function oval(px,pz,a,b,color){
    ctx.beginPath()
    ctx.ellipse(x(px),y(pz),a*scale,b*scale,0,0,Math.PI*2)
    ctx.fillStyle=color
    ctx.fill()
  }
  hole.water.forEach(shape=>oval(...shape,'#408da0'))
  hole.sand.forEach(shape=>oval(...shape,'#e7c998'))
  oval(hole.cupX,hole.distance,12,15,'#b5ce81')
  oval(hole.cupX,hole.distance,3,3,'#ffb98c')
  states.filter(state=>!state.sunk).forEach(({ball,player})=>oval(ball.x,ball.z,2.6,2.6,player.color))
  ctx.font='700 16px system-ui'
  ctx.fillStyle='#ffedc8'
  ctx.fillText('HOLE MAP',16,26)
  ctx.fillText(Math.hypot(...wind)>.1?['↑','↗','→','↘','↓','↙','←','↖'][Math.round((Math.atan2(wind[0],wind[1])*4/Math.PI+8)%8)%8]+' '+Math.hypot(...wind).toFixed(1)+' m/s':'무풍',16,h-17)
}
