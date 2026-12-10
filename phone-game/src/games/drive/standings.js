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
      assisted:!!racer.assisted, beatCourier:!!racer.beatCourier,
      gap:racer.finishedAt === null || winnerTime === null ? null : racer.finishedAt-winnerTime
    }))
  };
}

export function resultGroups(rows) {
  const humans = rows.filter(row => !row.ai && !row.assisted);
  const context = rows.filter(row => row.ai || row.assisted);
  const lead = humans[0] ?? context.find(row => !row.ai) ?? context[0];
  return { humans,context,lead };
}

export function roomHeadline(row,laps,solo = false) {
  if (!row) return '경주 결과';
  if (solo) return resultLine(row,laps)+(row.assisted ? ' · AI 주행 포함' : '');
  return `${row.name} · ${row.place}위${row.assisted ? ' · AI 주행 포함' : row.time === null ? ' · 미완주' : ''}`;
}

export function podiumRacers(ordered) {
  const humans = ordered.filter(racer => !racer.bot);
  const eligible = humans.filter(racer => !racer.assisted);
  if (!humans.length) return ordered.slice(0,3);
  const finished = eligible.filter(racer => racer.finishedAt !== null);
  return finished.length ? finished.slice(0,3) : [eligible[0] ?? humans[0]];
}

export function resultLine(row,laps) {
  return row.time === null ? `${row.place}위 · 미완주 (${row.lap}/${laps}바퀴)` : `${row.place}위 · ${timeText(row.time)}`;
}

export function resultNotes(row) {
  return [
    row.gap > 0 ? `+${row.gap.toFixed(2)}초` : '',
    row.bestLap != null ? `최고 랩 ${timeText(row.bestLap)}` : '',
    row.record ? '신기록!' : '',
    row.beatCourier ? '배달차 추월!' : '',
    row.assisted ? 'AI 주행 포함' : ''
  ].filter(Boolean).join(' · ');
}
