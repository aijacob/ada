import { resample, Tint, type FigureGeometry, type Line, type Vec2 } from "./genome";

/**
 * Custom silhouettes: any SVG path data becomes lines of light. Paths are
 * sampled in the browser, fitted into figure space (top of the drawing at the
 * crown, centred), and the upper quarter follows head turns.
 */
export function linesFromSvg(paths: string[]): FigureGeometry {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.style.cssText = "position:absolute;width:0;height:0;visibility:hidden";
  document.body.appendChild(svg);
  const raw: Vec2[][] = [];
  try {
    for (const d of paths) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
      const len = p.getTotalLength();
      if (!len) continue;
      const n = Math.min(600, Math.max(8, Math.round(len / 2)));
      const pts: Vec2[] = [];
      for (let i = 0; i <= n; i++) {
        const q = p.getPointAtLength((i / n) * len);
        pts.push([q.x, -q.y]);
      }
      raw.push(pts);
    }
  } finally {
    svg.remove();
  }
  const all = raw.flat();
  if (!all.length) throw new Error("no drawable paths");
  const minX = Math.min(...all.map((p) => p[0])),
    maxX = Math.max(...all.map((p) => p[0])),
    minY = Math.min(...all.map((p) => p[1])),
    maxY = Math.max(...all.map((p) => p[1]));
  const scale = 2.2 / Math.max(maxY - minY, (maxX - minX) * 0.8);
  const cx = (minX + maxX) / 2;
  const fit = (p: Vec2): Vec2 => [(p[0] - cx) * scale, 0.95 - (maxY - p[1]) * scale];
  const top = 0.95,
    height = (maxY - minY) * scale;
  const chinY = top - height * 0.27,
    neckY = top - height * 0.33;
  const heart: Vec2 = [0, top - height * 0.52];
  const hw = (y: number) => Math.max(0, Math.min(1, (y - neckY) / (chinY - neckY)));
  const lines: Line[] = raw.map((pts, i) => {
    const rs = resample(pts.map(fit));
    const d0 = Math.min(...rs.map((p) => Math.hypot(p[0] - heart[0], p[1] - heart[1])));
    return { pts: rs, width: 1, tint: i % 5 === 0 ? Tint.Accent : Tint.Core, group: "outline", sway: 0, head: rs.map((p) => hw(p[1])), delay: 0.5 + d0 * 1.6, brightness: 1 };
  });
  // Silhouette for the dark fill: convex-ish hull of all points, coarse.
  const pts = lines.flatMap((l) => l.pts);
  const silhouette = hull(pts);
  return { lines, silhouette, heart, headCenter: [0, top - height * 0.14], headRadius: height * 0.13, neckY, chinY };
}

function hull(points: Vec2[]): Vec2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [],
    upper: Vec2[] = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  for (const pt of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
