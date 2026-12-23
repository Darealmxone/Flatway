// Elevations are linear between terrain samples. A moving window's rise
// is linear until either end of the window crosses a sample. Visiting both
// kinds of breakpoint finds the peak even when it ends inside a street.
export const WINDOW = 60;
export type Segment = { len: number; rise: number };
export type Grade = { m: number; g: number };

export function scanGrades(
  edges: Segment[],
  visit: (center: number, grade: number) => void,
) {
  const x = [0],
    h = [0];
  let length = 0,
    ascent = 0;
  for (const e of edges) {
    x.push((length += e.len));
    h.push((ascent += e.rise));
  }
  if (!length) return;
  if (length <= WINDOW) {
    visit(length / 2, (100 * ascent) / length);
    return;
  }
  let left = 0,
    right = 0,
    start = 0;
  function height(i: number, m: number) {
    return h[i] + ((m - x[i]) * edges[i].rise) / edges[i].len;
  }
  for (;;) {
    const end = start + WINDOW;
    while (right + 1 < edges.length && x[right + 1] <= end + 1e-8) right++;
    while (left + 1 < edges.length && x[left + 1] <= start + 1e-8) left++;
    visit(
      start + WINDOW / 2,
      (100 * (height(right, end) - height(left, start))) / WINDOW,
    );
    if (end >= length - 1e-8) break;
    start = Math.min(x[left + 1], x[right + 1] - WINDOW);
  }
}

// Extend the first and last full window to the endpoints. All reported
// distances, heat colors, hill alerts and route comparisons use this curve.
export function profile(edges: Segment[], len: number) {
  const grades: Grade[] = [];
  let peak = 0,
    peakAt = 0;
  scanGrades(edges, (m, g) => {
    if (!grades.length) grades.push({ m: 0, g });
    grades.push({ m, g });
    if (g > peak) {
      peak = g;
      peakAt = m;
    }
  });
  grades.push({ m: len, g: grades.at(-1)?.g ?? 0 });
  return { peak, peakAt, grades };
}

// Exact linear threshold crossing, including partial windows at either end.
export function above(
  grades: Grade[],
  target: number,
  from = 0,
  to = Infinity,
) {
  let meters = 0;
  for (let i = 1; i < grades.length; i++) {
    const a = grades[i - 1],
      b = grades[i];
    if (a.m >= to) break;
    if (b.m <= from || (a.g <= target && b.g <= target)) continue;
    let l = a.m,
      r = b.m;
    if (a.g <= target || b.g <= target) {
      const at = a.m + ((target - a.g) * (b.m - a.m)) / (b.g - a.g);
      if (a.g <= target) l = at;
      else r = at;
    }
    meters += Math.max(0, Math.min(r, to) - Math.max(l, from));
  }
  return meters;
}

export function bands(grades: Grade[], target: number) {
  const runs: { start: number; level: number }[] = [];
  const thresholds = [target, target + 2];
  function add(start: number, level: number) {
    if (runs.at(-1)?.level !== level) runs.push({ start, level });
  }
  for (let i = 1; i < grades.length; i++) {
    const a = grades[i - 1],
      b = grades[i];
    let level = Number(a.g > target) + Number(a.g > target + 2);
    add(a.m, level);
    const sign = b.g > a.g ? 1 : -1;
    for (const t of sign > 0 ? thresholds : [target + 2, target]) {
      if (a.g > t === b.g > t) continue;
      add(a.m + ((t - a.g) * (b.m - a.m)) / (b.g - a.g), (level += sign));
    }
  }
  return runs;
}
