export function tiltedCameraPosition(
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  amount: number,
): [number, number, number] {
  const [x, y, z] = position;
  if (amount <= 0) return [x, y, z];
  const dx = x - target[0], dy = y - target[1], dz = z - target[2];
  const horizontal = Math.hypot(dx, dz);
  const distance = Math.hypot(horizontal, dy);
  if (!distance || !horizontal) return [x, y, z];
  const initialAngle = Math.atan2(dy, horizontal);
  const lowerAngle = Math.min(initialAngle, Math.PI / 10);
  const angle = initialAngle + (lowerAngle - initialAngle) * Math.max(0, Math.min(1, amount));
  const scale = distance * Math.cos(angle) / horizontal;
  return [target[0] + dx * scale, target[1] + distance * Math.sin(angle), target[2] + dz * scale];
}
