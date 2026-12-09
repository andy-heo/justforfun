export function viewLayout(phase, playerCount) {
  const shared = phase === 'podium';
  if (!playerCount) return { shared, boxes: [] };
  if (shared || playerCount === 1) return { shared, boxes: [[0,0,1,1]] };
  if (playerCount === 2) return { shared, boxes: [[0,0,.5,1],[.5,0,.5,1]] };
  const quadrants = [[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]];
  return { shared, boxes: quadrants.slice(0,playerCount) };
}

export function viewportRect([x,y,w,h], width, height) {
  const left = Math.round(x * width);
  const right = Math.round((x + w) * width);
  const top = Math.round(y * height);
  const bottom = Math.round((y + h) * height);
  return [left,height - bottom,right - left,bottom - top];
}
