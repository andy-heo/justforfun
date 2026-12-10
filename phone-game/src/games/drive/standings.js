import { standings } from './race.js';

export const timeText = seconds => {
  const total = Math.round(seconds * 100);
  const minutes = Math.floor(total / 6000);
  return `${minutes}:${(total % 6000 / 100).toFixed(2).padStart(5, '0')}`;
};

export function raceResults(race) {
  const ordered = standings(race.racers);
  const winnerTime = ordered[0]?.finishedAt ?? null;
  return {
    laps: race.laps,
    rows: ordered.map((racer,index) => ({
      id:racer.id, place:index+1, name:racer.name, avatar:racer.avatar, color:racer.color, ai:racer.bot,
      lap:Math.min(racer.laps+1,race.laps), time:racer.finishedAt, bestLap:racer.bestLap, record:!!racer.record,
      assisted:!!racer.assisted, gap:racer.finishedAt === null || winnerTime === null ? null : racer.finishedAt-winnerTime
    }))
  };
}

export function resultLine(row,laps) {
  return row.time === null ? `${row.place}위 · 미완주 (${row.lap}/${laps}바퀴)` : `${row.place}위 · ${timeText(row.time)}`;
}

export function resultNotes(row) {
  return [
    row.gap > 0 ? `+${row.gap.toFixed(2)}초` : '',
    row.bestLap != null ? `최고 랩 ${timeText(row.bestLap)}` : '',
    row.record ? '신기록!' : '',
    row.assisted ? 'AI 주행 포함' : ''
  ].filter(Boolean).join(' · ');
}
