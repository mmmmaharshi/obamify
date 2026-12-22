// Exact linear assignment (Hungarian / Jonker-Volgenant shortest augmenting
// path) on Float64 costs, O(n^2 m). Replaces the bigint Kuhn-Munkres port:
// same optimal assignment, orders of magnitude faster.
//
// C is row-major, n x m with n <= m: C[row * m + col].
// Returns a[row] = col, and reports partial matchings through onProgress.

export interface LapProgress {
  /** Rows already matched. */
  done: number;
  total: number;
  /** Partial assignment: a[row] = col for matched rows, -1 otherwise. */
  partial: Int32Array;
}

export function solveLAP(
  C: Float64Array,
  n: number,
  m: number,
  onProgress?: (p: LapProgress) => void,
): number[] {
  const INF = Infinity;
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1);
  const way = new Int32Array(m + 1);
  const minv = new Float64Array(m + 1);
  const used = new Uint8Array(m + 1);
  const partial = new Int32Array(n).fill(-1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(INF);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      const rowBase = (i0 - 1) * m;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = C[rowBase + (j - 1)] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);

    if (onProgress && i % 100 === 0) {
      partial.fill(-1);
      for (let j = 1; j <= m; j++) {
        if (p[j] !== 0) partial[p[j] - 1] = j - 1;
      }
      onProgress({ done: i, total: n, partial });
    }
  }

  const a = new Array<number>(n);
  for (let j = 1; j <= m; j++) {
    if (p[j] !== 0) a[p[j] - 1] = j - 1;
  }
  return a;
}
