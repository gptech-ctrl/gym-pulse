export type Gradient = 'violet' | 'peach' | 'sky' | 'pink' | 'lime' | 'ink';
const GRADIENTS: Gradient[] = ['violet', 'peach', 'sky', 'pink', 'lime', 'ink'];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

/** Stable gradient per name, so a person's avatar colour never changes. */
export function gradientFor(name: string): Gradient {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length]!;
}

/** stroke-dasharray lengths and offsets for an SVG donut with the given circumference. */
export function donutSegments(values: number[], circumference: number): { length: number; offset: number }[] {
  const total = values.reduce((a, b) => a + b, 0);
  let acc = 0;
  return values.map((v) => {
    const length = total ? (v / total) * circumference : 0;
    const seg = { length, offset: acc === 0 ? 0 : -acc };
    acc += length;
    return seg;
  });
}
