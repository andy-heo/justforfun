import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Each chassis uses its own shell outline, suspension and rear assembly.
export function kartBody(style, materials, paint) {
  const { chassis, lamp, rim, stripe } = materials;
  const pieces = [], owned = [];
  function add(geometry,material,x,y,z,yaw = 0) {
    owned.push(geometry);
    pieces.push([geometry,material,x,y,z,1,1,1,yaw]);
  }
  function box(w,h,d,r,mat,x,y,z,yaw) {
    add(new RoundedBoxGeometry(w,h,d,2,r),mat,x,y,z,yaw);
  }
  function shell(points,thickness,bevel,mat,x,y,z) {
    const shape = new T.Shape(points.map(([px,pz]) => new T.Vector2(px,pz)));
    const geometry = new T.ExtrudeGeometry(shape,{ depth:thickness, bevelEnabled:true,
      bevelSegments:2, steps:1, bevelThickness:bevel, bevelSize:bevel, curveSegments:4 });
    geometry.translate(0,0,-thickness*.5).rotateX(Math.PI/2);
    add(geometry,mat,x,y,z);
  }
  function pipe(points,radius,material) {
    const edges = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
    add(new T.TubeGeometry(edges,10,radius,6,false),material,0,0,0);
  }
  let tyres, rear, bonnet, nozzles;

  if (style === 0) {
    shell([[-1.03,-1.58],[1.03,-1.58],[1.01,-.70],[.88,.26],[.52,1.42],[.19,1.64],
      [-.19,1.64],[-.52,1.42],[-.88,.26],[-1.01,-.70]],.32,.09,chassis,0,.44,0);
    shell([[-.68,-1.38],[.68,-1.38],[.77,-.92],[.59,-.55],[.33,-.63],[.24,.37],
      [.47,.35],[.37,1.16],[.10,1.55],[-.10,1.55],[-.37,1.16],[-.47,.35],
      [-.24,.37],[-.33,-.63],[-.59,-.55],[-.77,-.92]],.31,.10,paint,0,.78,0);
    for (const s of [-1,1]) {
      box(.25,.54,.31,.045,rim,s*.78,1.08,-1.29);
      box(.11,.29,.62,.045,stripe,s*1.25,1.44,-1.27);
      box(.08,.12,.58,.023,lamp,s*1.07,.76,-1.53);
    }
    shell([[-1.24,-.24],[1.24,-.24],[1.11,.18],[.54,.30],[-.54,.30],[-1.11,.18]],.12,.045,paint,0,1.43,-1.27);
    box(1.2,.045,.10,.016,stripe,0,1.51,-1.36);
    tyres = { x:1.18, front:1.04, rear:-1.08, sizes:[[.87,.86,.86],[1.05,1,1]] };
    rear = [0,.72,-1.691]; bonnet = [0,1.046,.80];
    nozzles = [[-.51,.50,-1.68],[.51,.50,-1.68]];
  } else if (style === 1) {
    shell([[-.74,-1.37],[.74,-1.37],[.67,-.62],[.50,.46],[.34,1.28],
      [.12,1.45],[-.12,1.45],[-.34,1.28],[-.50,.46],[-.67,-.62]],.17,.065,chassis,0,.44,0);
    shell([[-.35,-.25],[.35,-.25],[.35,.65],[.24,1.42],[0,1.62],
      [-.24,1.42],[-.35,.65]],.34,.09,paint,0,.76,0);
    for (const s of [-1,1]) {
      pipe([[s*.57,.53,-1.47],[s*.86,.59,-.63],[s*.88,.65,.42],[s*.56,.57,1.39]],.081,rim);
      pipe([[s*.39,.76,-1.05],[s*.48,1.29,-.83],[s*.41,1.49,-.69]],.058,chassis);
      shell([[-.14,-.58],[.16,-.47],[.19,.39],[0,.53],[-.15,.34]],.14,.056,paint,s*.68,.64,.03);
      box(.23,.12,.095,.038,lamp,s*.48,.68,-1.44);
    }
    pipe([[-.87,.46,1.12],[-.59,.48,1.51],[0,.52,1.68],[.59,.48,1.51],[.87,.46,1.12]],.08,rim);
    box(1.16,.22,.30,.08,paint,0,.76,-1.32);
    box(.30,.26,.37,.08,chassis,0,.54,-1.42);
    tyres = { x:1.07, front:1.03, rear:-.96, sizes:[[.80,.86,.86],[.93,.93,.93]] };
    rear = [0,.78,-1.478]; bonnet = [0,1.022,.81];
    nozzles = [[0,.49,-1.62]];
  } else {
    shell([[-1.19,-1.46],[1.19,-1.46],[1.22,.69],[1.06,1.32],[.57,1.57],
      [-.57,1.57],[-1.06,1.32],[-1.22,.69]],.35,.07,chassis,0,.46,0);
    box(1.50,.59,1.04,.14,paint,0,.82,1.00);
    box(2.13,.46,.52,.11,chassis,0,.60,-1.44);
    box(1.17,.82,.74,.14,paint,0,.94,-1.19);
    box(1.08,.12,.72,.04,rim,0,1.43,-1.16);
    box(.51,.30,.41,.09,stripe,0,1.15,.86);
    for (const s of [-1,1]) {
      box(.51,.32,.94,.09,paint,s*.99,1.02,-1.08);
      box(.52,.32,.78,.09,paint,s*.98,1.01,1.05);
      box(.14,.22,.92,.036,rim,s*1.18,.70,.03);
      box(.28,.12,.08,.032,lamp,s*.92,.99,-1.59);
    }
    box(2.05,.19,.34,.084,rim,0,.61,1.54);
    tyres = { x:1.24, front:1.00, rear:-1.02, sizes:[[1.28,1.13,1.13],[1.35,1.20,1.20]] };
    rear = [0,1.11,-1.577]; bonnet = [0,1.126,1.14];
    nozzles = [[-.69,.68,-1.75],[.69,.68,-1.75]];
  }

  for (const [x,y,z] of nozzles) {
    const nozzle = new T.CylinderGeometry(.15,.19,.28,12).rotateX(Math.PI/2);
    add(nozzle,rim,x,y,z+.13);
    box(.20,.16,.07,.045,chassis,x,y,z-.01);
  }
  return { pieces, owned, tyres, rear, bonnet, nozzles };
}
