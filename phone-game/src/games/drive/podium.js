import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { labelTexture, surface } from './materials.js';

export function createPodium(scene,track) {
  const stage = new Group();
  const [x,z] = track.point(0);
  stage.position.set(x,track.y[0],z);
  stage.rotation.y = track.heading(0);
  stage.visible = false;
  scene.add(stage);
  const camera = new PerspectiveCamera(45,1,.25,780);
  const focus = new Vector3();
  const plinth = new RoundedBoxGeometry(4.25,1,4.6,2,.14);
  const colors = ['#f9bf62','#bccaeb','#ff9a83'];
  const levels = [[0,1.7],[-4.48,1.03],[4.48,.67]];
  const baseMat = surface('#32465c',{type:'metal',roughness:.63});
  const base = new Mesh(new RoundedBoxGeometry(15,.36,6.8,2,.16),baseMat);
  base.position.y = .18;
  stage.add(base);
  const platforms = [];
  for (const [index,[side,height]] of levels.entries()) {
    const color = colors[index];
    const step = new Mesh(plinth,surface(color,{type:'metal',metalness:.5,roughness:.47}));
    step.position.set(side,.27+height/2,0);
    step.scale.y = height;
    step.receiveShadow = true;
    stage.add(step);
    const face = new Mesh(new BoxGeometry(3,.49,.04),new MeshBasicMaterial({
      map:labelTexture('SPARK','WORKS',color,'#253043')
    }));
    face.position.set(side,.56,2.31);
    stage.add(face);
    platforms.push({ step,face });
  }
  function pose(racers,leaders,time) {
    stage.visible = true;
    platforms.forEach(({step,face},i) => step.visible = face.visible = i < leaders.length);
    for (const racer of racers) racer.look.root.visible = false;
    leaders.forEach((racer,index) => {
      const celebrate = index === 0 && racer.finishedAt !== null && !racer.assisted;
      racer.look.root.visible = true;
      const [side,height] = levels[index];
      racer.look.root.position.copy(stage.localToWorld(focus.set(side,.29+height,0)));
      racer.look.root.rotation.set(0,stage.rotation.y + [.13,.33,-.22][index] + Math.sin(time*1.8)*.075,0);
      racer.look.body.rotation.set(0,0,Math.sin(time*3+index)*.035);
      const { torso,head,ears,arms } = racer.look.driver;
      const hop = Math.max(0,Math.sin(time*5-index*.9)) ** 2 * (celebrate ? .17 : .05);
      torso.position.y = .87+hop;
      torso.rotation.set(-hop*.8,0,Math.sin(time*3+index)*.11);
      head.rotation.set(Math.sin(time*5-index*.9)*.10,Math.sin(time*2)*.16,0);
      ears.forEach((ear,i) => ear.rotation.x = Math.sin(time*5-index*.9-i*.6)*.2);
      arms[0].rotation.x = celebrate ? -1.15 + Math.sin(time*7)*.36 : -hop;
      arms[1].rotation.x = -hop;
      racer.look.jet.visible = racer.look.glow.visible = racer.look.guard.visible = false;
    });
    camera.position.copy(stage.localToWorld(focus.set(Math.sin(time*.37)*3.7,6.2,19)));
    camera.lookAt(stage.localToWorld(focus.set(0,1.9,0)));
  }
  return { stage, camera, pose };
}
