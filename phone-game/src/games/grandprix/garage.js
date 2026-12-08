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
    slot: player.slot, name: player.name, color: player.color, team: team.id,
    machine: machine.id, ready, connected: player.connected !== false
  })).sort((a, b) => a.slot - b.slot);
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

export function silhouette(team) {
  return `<svg viewBox="0 0 90 128" aria-hidden="true">
    <path fill="#111723" d="M7 19h19v24H7zm57 0h19v24H64zM5 88h22v29H5zm58 0h22v29H63z"/>
    <path fill="#344355" d="M21 29h48v5H21zm-1 16 22-12 28 12v3L42 38 20 48zm3 51h44v8H23z"/>
    <path fill="${team.color}" stroke="${team.accent}" stroke-width="1.5" d="M42 9h6l7 34 12 14v24l-9 10-6 25H38l-6-25-9-10V57l12-14zM8 9l37 4 37-4v9l-37 2-37-2zm13 104h48v8H21z"/>
    <path fill="${team.accent}" d="M43 14h4v29h-4zm-15 45 9-8v25l-9 4zm25-8 9 8v21l-9-4z"/>
    <path fill="#151e2a" stroke="${team.accent}" stroke-width="2" d="M45 46c10 0 10 11 8 20l-2 12H39l-2-12c-2-9-2-20 8-20z"/>
    <circle cx="45" cy="65" r="5" fill="${team.accent}"/>
  </svg>`;
}
