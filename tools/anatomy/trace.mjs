import { readFileSync, writeFileSync } from "node:fs";
import { contours } from "d3-contour";
const here = new URL(".", import.meta.url);
const { ids, views } = JSON.parse(readFileSync(new URL("out/idpass.json", here), "utf8"));
const W = 500, H = 1000;
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]]; let dmax = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i]; const dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1e-9; const d = Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / L; if (d > dmax) { dmax = d; idx = i; } }
  return dmax > eps ? [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)] : [a, b];
}
const out = {};
for (const [view, labRaw] of Object.entries(views)) {
  const lab = Uint16Array.from(labRaw); const box = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const l = lab[y * W + x]; if (!l) continue; const b = box.get(l) ?? { x0: x, x1: x, y0: y, y1: y, a: 0, sx: 0, sy: 0 }; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); b.a++; b.sx += x; b.sy += y; box.set(l, b); }
  const regions = [];
  for (const [l, b] of box) {
    if (b.a < 12) continue; if (process.env.DBG) console.log(l, b);
    const ox = b.x0 - 2, oy = b.y0 - 2, w = b.x1 - b.x0 + 5, h = b.y1 - b.y0 + 5; const grid = new Float64Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + ox, Y = y + oy; grid[y * w + x] = X >= 0 && Y >= 0 && X < W && Y < H && lab[Y * W + X] === l ? 1 : 0; }
    const [poly] = contours().size([w, h]).thresholds([0.5])(grid);
    const ringSimplify = (ring) => { const pts = ring.map(([x, y]) => [+(x + ox).toFixed(1), +(y + oy).toFixed(1)]); let far = 0, fd = 0; for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } } return [...rdp(pts.slice(0, far + 1), 0.7).slice(0, -1), ...rdp(pts.slice(far), 0.7)]; };
    const rings = poly.coordinates.flat().map(ringSimplify).filter((r) => r.length > 3);
    if (!rings.length) continue;
    const d = rings.map((r) => "M" + r.slice(0, -1).map(([x, y]) => `${x} ${y}`).join("L") + "Z").join("");
    const meta = ids[l - 1];
    regions.push({ id: meta.id, side: meta.side, kind: meta.kind, area: b.a, cx: Math.round(b.sx / b.a), cy: Math.round(b.sy / b.a), d });
  }
  regions.sort((a, b) => (b.kind === "bone") - (a.kind === "bone") || b.area - a.area);
  out[view] = regions;
}
const json = JSON.stringify({ width: W, height: H, views: out });
writeFileSync(new URL("out/atlas-2d.json", here), json); console.log("front", out.front.length, "back", out.back.length, "bytes", json.length);
