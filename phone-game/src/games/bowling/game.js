const toggle = (id, name, initial) => ({ id, name, default: initial, choices: [
  { id: 'off', name: '꺼요' }, { id: 'on', name: '켜요' }
] });
export default {
  id: 'bowling', title: '미드나이트 볼링',
  blurb: '엄지를 떼는 순간, 스윙이 공의 속도와 방향을 정해요.',
  tags: ['스포츠','파티'], duration: 200, controlHint:'폰을 쥔 채 휘두르고 엄지만 떼요. 센서 없이 터치로도 굴려요.',
  players: [1, 4], pose: 'upright', roles: null,
  options: [
    { id:'mode',name:'경기',default:'classic',choices:[{id:'classic',name:'정규 볼링'},{id:'trick',name:'트릭 샷 · 3라운드'}] },
    { id:'guide',name:'투구 경로',default:'standard',choices:[{id:'standard',name:'일반'},{id:'easy',name:'쉬움 · 예상 경로'}] },
    { id: 'frames', name: '프레임', default: '10', choices: [{ id: '10', name: '10 프레임' }, { id: '5', name: '5 프레임' }] },
    toggle('bumpers', '범퍼', 'off'), toggle('nudge', '굴러가는 공 보정 · 살짝 기울여요', 'on'),
    { id: 'lighting', name: '레인 조명', default: 'classic', choices: [{ id: 'classic', name: '미드나이트' }, { id: 'neon', name: '네온 모드' }] }
  ],
  calibration: [{ kind: 'hold', seconds: 1 }],
  score: { label: '총점', unit: 'pts', better: 'higher' },
  variant: (o = {}) => o.mode==='trick' ? 'trick-'+(o.bumpers==='on'?'on':'off') : `${o.frames === '5' ? 5 : 10}-${o.bumpers === 'on' ? 'on' : 'off'}`
};
