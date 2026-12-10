import { CIRCUITS } from './circuits.js';
export { CIRCUITS } from './circuits.js';

export const TEAMS = [
  { id: 'quest', name: 'Quest', color: '#1823b4', accent: '#94f5ff', livery: '파란 차체에 하늘색 윙을 달아요.' },
  { id: 'ember', name: '엠버 리프트', color: '#d1342b', accent: '#ffd383', livery: '붉은 차체에 금빛 윙을 달아요.' },
  { id: 'tidal', name: '타이달 벡터', color: '#087768', accent: '#a5ffd0', livery: '청록색 차체에 민트색 윙을 달아요.' },
  { id: 'iris', name: '아이리스 웍스', color: '#7435b1', accent: '#f9aaf3', livery: '보라색 차체에 분홍색 윙을 달아요.' },
  { id: 'solar', name: '솔라 핀치', color: '#e9a325', accent: '#152031', livery: '노란 차체에 남색 윙을 달아요.' },
  { id: 'polar', name: '폴라 포지', color: '#d0e4ed', accent: '#246581', livery: '흰색 차체에 바다색 윙을 달아요.' }
];

export const MACHINES = [
  { id: 'arrow', name: '애로 A7', note: '직선에서 빠르게 뻗어요', speed: 81, engine: 19.5, grip: 13.5, aero: .0062, profile: '직선형' },
  { id: 'wing', name: '윙 W4', note: '빠른 코너에서도 잘 버텨요', speed: 62, engine: 20, grip: 17, aero: .008, profile: '코너형' },
  { id: 'spark', name: '스파크 S2', note: '느린 코너에서 빠르게 치고 나가요', speed: 66, engine: 27, grip: 14, aero: .0058, profile: '가속형' }
];

export const TUNE = {
  gravity: 9.81,
  step: 1 / 120, wheelbase: 3.25, bodyWidth: 1.39, bodyLength: 2.60, maxLock: .48, steerRate: 5.8,
  brake: 37, brakeAero: .0025, reverseSpeed: 8, reverseDelay: .45,
  rolling: .35, sideResponse: 13, gripOverdrive: 1.18, gripFade: .27,
  kerbGrip: .88, grassGrip: .44, grassDrag: .38, runoffGrip: .76, runoffDrag: .115,
  roadHalf: 7.6, kerbWidth: 1, runoffWidth: 2.8, wallOffset: 14.4,
  resetHold: 1, countdown: 4.3, garageTime: 18, finishWindow: 30, podiumTime: 13,
  assistDelay: 2, assistCornerSpeed: 12, assistStraightSpeed: 18, trackLimitSeconds: 1,
  impactFreeze: .15, impactFlashSeconds: .08, impactFlashOpacity: .38, ghostSeconds: 2,
  staleCoast: 2, maxSecondsPerLap: 100,
  tiltDead: .042, tiltMin: .42, tiltMax: .79, tiltDefault: .61
};

export const machineFor = (id) => MACHINES.find((machine) => machine.id === id) ?? MACHINES[1];
export const circuitFor = (id) => CIRCUITS.find((circuit) => circuit.id === id) ?? CIRCUITS[0];
export const teamFor = (id) => TEAMS.find((team) => team.id === id) ?? TEAMS[0];
