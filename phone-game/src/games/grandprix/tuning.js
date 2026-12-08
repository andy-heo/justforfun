export const TEAMS = [
  { id: 'quest', name: 'Quest', color: '#1823b4', accent: '#94f5ff' },
  { id: 'ember', name: '엠버 리프트', color: '#d1342b', accent: '#ffd383' },
  { id: 'tidal', name: '타이달 벡터', color: '#087768', accent: '#a5ffd0' },
  { id: 'iris', name: '아이리스 웍스', color: '#7435b1', accent: '#f9aaf3' },
  { id: 'solar', name: '솔라 핀치', color: '#e9a325', accent: '#152031' },
  { id: 'polar', name: '폴라 포지', color: '#d0e4ed', accent: '#246581' }
];

export const MACHINES = [
  { id: 'arrow', name: '애로 A7', note: '직선에서 빠르게 뻗어요', speed: 81, engine: 19.5, grip: 13.5, aero: .0062, profile: '직선형' },
  { id: 'wing', name: '윙 W4', note: '빠른 코너에서도 잘 버텨요', speed: 62, engine: 20, grip: 17, aero: .008, profile: '코너형' },
  { id: 'spark', name: '스파크 S2', note: '느린 코너에서 빠르게 치고 나가요', speed: 66, engine: 27, grip: 14, aero: .0058, profile: '가속형' }
];

export const CIRCUITS = [
  {
    id: 'switchyard', name: '스위치야드', profile: '테크니컬', seed: 27,
    sky: '#a3c6d3', ground: '#558461', foliage: '#306854', runoff: '#477782', wall: '#204762', hills: '#64899e',
    points: [[0,0],[98,0],[158,3],[187,27],[177,62],[127,72],[105,101],[130,132],[178,148],[176,186],[131,208],[52,200],[7,162],[-18,119],[-72,108],[-100,71],[-91,23],[-53,0]]
  },
  {
    id: 'sunreach', name: '선리치', profile: '고속', seed: 93,
    sky: '#f1d7b0', ground: '#a78050', foliage: '#62613c', runoff: '#a25343', wall: '#89433c', hills: '#b17c71',
    points: [[0,0],[234,0],[455,17],[543,76],[541,143],[455,181],[314,171],[153,183],[13,238],[-136,242],[-227,199],[-265,128],[-243,63],[-128,0]]
  },
  {
    id: 'moonharbor', name: '문하버', profile: '복합', seed: 54,
    sky: '#b4bde4', ground: '#627882', foliage: '#414d69', runoff: '#4264a4', wall: '#494580', hills: '#646793',
    points: [[0,0],[137,0],[230,18],[269,64],[249,104],[189,122],[166,160],[198,211],[182,266],[116,281],[31,252],[-52,244],[-120,209],[-137,143],[-101,106],[-91,61],[-104,32],[-59,0]]
  }
];

export const TUNE = {
  step: 1 / 120, wheelbase: 3.25, bodyWidth: 1.19, bodyLength: 2.34, maxLock: .48, steerRate: 5.8,
  brake: 37, brakeAero: .0025, reverseSpeed: 8, reverseDelay: .45,
  rolling: .35, sideResponse: 13, gripOverdrive: 1.18, gripFade: .27,
  kerbGrip: .88, grassGrip: .31, grassDrag: .72, runoffGrip: .71, runoffDrag: .16,
  roadHalf: 7.6, kerbWidth: 1, runoffWidth: 2.8, wallOffset: 14.4,
  resetHold: 1, countdown: 4.3, garageTime: 28, finishWindow: 30, podiumTime: 9,
  staleCoast: 2, maxSecondsPerLap: 100,
  tiltDead: .042, tiltMin: .42, tiltMax: .79, tiltDefault: .61
};

export const machineFor = (id) => MACHINES.find((machine) => machine.id === id) ?? MACHINES[1];
export const circuitFor = (id) => CIRCUITS.find((circuit) => circuit.id === id) ?? CIRCUITS[0];
export const teamFor = (id) => TEAMS.find((team) => team.id === id) ?? TEAMS[0];
