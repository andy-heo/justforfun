const option=(id,name,items,initial=items[0][0])=>({id,name,default:initial,choices:items.map(([id,name])=>({id,name}))})
export default {
  id:'golf', title:'솔바람 골프', blurb:'클럽을 잡고 내 차례에 한 타씩 쳐요.',
  players:[1,4], pose:'upright', roles:null, tags:['스포츠','턴제'], duration:480,
  controlHint:'폰 끝을 아래로 향해 스윙하거나, 화면을 당겼다 놓아요.',
  options:[
    option('course','코스',[['pine','솔바람 만'],['coast','물결 해안'],['dune','황금 모래']]),
    option('holes','홀 수',[['3','3홀'],['6','6홀'],['9','9홀']]),
    option('mode','경기',[['stroke','스트로크'],['match','매치'],['skins','스킨스'],['pin','핀에 붙이기'],['drive','장타']]),
    option('clock','20초 샷 시계',[['off','꺼요'],['on','켜요']]),
    option('wind','바람',[['on','켜요'],['off','꺼요'],['daily','오늘의 바람']])
  ],
  calibration:[],
  score:{label:'파 대비 / 챌린지 격차',unit:'strokes',better:'lower'},
  variant:options=>(options.course==='coast'?'wave-coast':options.course==='dune'?'gold-dunes':'pine-bay')+
    '-'+(options.holes??'3')+(options.mode&&options.mode!=='stroke'?'-'+options.mode:'')+
    (options.wind==='daily'?'-daily':'')
}
