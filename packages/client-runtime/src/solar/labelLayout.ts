interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Place the highest-priority contacts first. A crowded label can yield without hiding its ship. */
export function placeOrbitLabel(
  anchorX: number,
  anchorY: number,
  radius: number,
  width: number,
  height: number,
  viewport: { width: number; height: number },
  occupied: readonly Rect[],
) {
  const gap = radius + 7;
  const offsets = [
    [-width / 2, gap],
    [-width / 2, -height - gap],
    [gap, -height / 2],
    [-width - gap, -height / 2],
    [gap, gap],
    [-width - gap, -height - gap],
  ] as const;
  for (const [dx, dy] of offsets) {
    const x = Math.max(5, Math.min(viewport.width - width - 5, anchorX + dx));
    const y = Math.max(5, Math.min(viewport.height - height - 5, anchorY + dy));
    const nearX = Math.max(x, Math.min(x + width, anchorX));
    const nearY = Math.max(y, Math.min(y + height, anchorY));
    if (Math.hypot(anchorX - nearX, anchorY - nearY) < radius + 2) continue;
    if (
      occupied.some(
        (r) =>
          x < r.x + r.width + 4 &&
          x + width + 4 > r.x &&
          y < r.y + r.height + 4 &&
          y + height + 4 > r.y,
      )
    )
      continue;
    return { x, y, width, height, nearX, nearY };
  }
  return null;
}
