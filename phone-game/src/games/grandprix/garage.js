import { MACHINES, machineFor } from './tuning.js';

export function updateMachineChoice(entry, event) {
  if (entry.ready || !['machine-preview', 'machine'].includes(event?.type)) return false;
  const machine = MACHINES.find(({ id }) => id === event.id);
  if (!machine || event.type === 'machine-preview' && entry.machine === machine) return false;
  entry.machine = machine;
  entry.ready = event.type === 'machine';
  return true;
}

export function garageRoster(humans) {
  return humans.map(({ player, team, machine, ready }) => ({
    slot: player.slot, name: player.name, avatar: player.avatar, color: player.color, team: team.id,
    machine: machine.id, ready, connected: player.connected !== false
  })).sort((a, b) => a.slot - b.slot);
}

export function recommendation(kind) {
  if (kind === 'dunes' || kind === 'canyon') return { id: 'arrow', hint: '직선이 길어요. 최고 속도가 높은 애로 A7이 유리해요.' };
  if (kind === 'street' || kind === 'port') return { id: 'spark', hint: '느린 코너가 이어져요. 가속이 빠른 스파크 S2가 유리해요.' };
  return { id: 'wing', hint: '굽은 구간이 많아요. 코너에서 안정적인 윙 W4를 타 보세요.' };
}

export function garageView(roster, slot, selected) {
  const own = roster.find((driver) => driver.slot === slot);
  const others = roster.filter((driver) => driver.slot !== slot);
  const shared = others.filter((driver) => driver.machine === selected && driver.connected);
  const waiting = others.filter((driver) => !driver.ready);
  return {
    groups: MACHINES.map(({ id }) => others.filter((driver) => driver.machine === id).map((driver) => ({
      ...driver, teammate: driver.team === own?.team
    }))),
    duplicate: shared.length === 1 ? `${shared[0].name} 님과 같은 머신이에요` :
      shared.length ? `${shared[0].name} 외 ${shared.length - 1}명과 같은 머신이에요` : '',
    waiting: waiting.map(({ name }) => name).join(', '),
    machineName: machineFor(selected).name
  };
}
