const marks = ['\u0304', '\u0301', '\u030c', '\u0300'];
export const contours = ['→', '↗', '↘↗', '↘'];
export function toneNumber(vowel) {
  return marks.findIndex((mark) => vowel.normalize('NFD').includes(mark)) + 1;
}

// Coordinates are relative to the practice pad, independent of orientation and pixel density.
export function swipedTone(points) {
  const first = points[0], last = points.at(-1);
  if (last.x - first.x < 0.28) return 0;
  const bottom = Math.max(...points.map((p) => p.y));
  if (bottom - first.y > 0.18 && bottom - last.y > 0.18) return 3;
  const delta = last.y - first.y;
  if (Math.abs(delta) < 0.15) return 1;
  return delta < 0 ? 2 : 4;
}
