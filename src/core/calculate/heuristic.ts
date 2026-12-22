// Shared integer heuristic from calculate/mod.rs.
// All values stay exact in JS numbers for the app's supported settings range.
export function heuristic(
  aposX: number,
  aposY: number,
  bposX: number,
  bposY: number,
  ar: number,
  ag: number,
  ab: number,
  br: number,
  bg: number,
  bb: number,
  colorWeight: number,
  spatialWeight: number,
): number {
  const dx = aposX - bposX;
  const dy = aposY - bposY;
  const spatial = dx * dx + dy * dy;
  const dr = ar - br;
  const dg = ag - bg;
  const db = ab - bb;
  const color = dr * dr + dg * dg + db * db;
  const sp = spatial * spatialWeight;
  return color * colorWeight + sp * sp;
}
