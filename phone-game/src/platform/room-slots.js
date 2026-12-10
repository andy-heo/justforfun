const slots = [1, 2, 3, 4];

export function isPadTab(tab) {
  return typeof tab === 'string' && /^[a-f0-9-]{32,36}$/i.test(tab);
}

// Live seats and the roster of an in-progress round can overlap after a controller leaves.
export function planLiveSeat(player, connected, racers, assign) {
  const live = connected.filter((other) => other !== player);
  const occupied = new Set(live.map(({ slot }) => slot));
  const holder = live.find(({ slot }) => slot === player.slot);
  if (racers.includes(player)) {
    if (!holder) return { slot: player.slot };
    if (!racers.includes(holder)) {
      const moveTo = assign(holder.tab, holder.slot, occupied);
      if (moveTo && !occupied.has(moveTo)) return { slot: player.slot, holder, moveTo };
    }
  }
  const slot = assign(player.tab, player.slot, occupied);
  return slot && !occupied.has(slot) ? { slot } : null;
}

// 같은 컴퓨터 탭에서 아케이드와 센서 시험을 오갈 때 폰의 자리와 색을 기억해요.
export function roomSlots(room) {
  const key = 'quest-slots:' + room;
  let saved = new Map();
  try {
    const entries = JSON.parse(sessionStorage.getItem(key)) ?? [];
    saved = new Map(entries.filter(([tab, slot]) => isPadTab(tab) && slots.includes(slot)));
  } catch {}
  return {
    assign(tab, preferred, occupied) {
      const known = saved.get(tab);
      if (known && !occupied.has(known)) return known;
      const available = [preferred, ...slots].filter((slot) => !occupied.has(slot));
      const reserved = new Set(saved.values());
      return available.find((slot) => !reserved.has(slot)) ?? available[0] ?? preferred;
    },
    remember(tab, slot) {
      for (const [other, position] of saved) if (position === slot && other !== tab) saved.delete(other);
      saved.set(tab, slot);
      try { sessionStorage.setItem(key, JSON.stringify([...saved])); } catch {}
    }
  };
}
