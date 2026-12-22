// One-off fix for src/data/countries.json: rings that cross the 180th meridian jump from +180 to -180 in one step, so the
// map draws a land-coloured band or a straight line across the whole world. This unwraps each such ring, clips it at +-180
// and shifts the overflow back, so every piece stays inside [-180, 180]. Rings that wind around a pole (Antarctica) get
// pole vertices. Safe to run again (rings that no longer jump are left untouched).
// Run: node scripts/split-antimeridian.mjs
import fs from 'node:fs'
const FILE = new URL('../src/data/countries.json', import.meta.url)
const gj = JSON.parse(fs.readFileSync(FILE, 'utf8'))

function clip(poly, keep, cut) {
  // Sutherland-Hodgman against one vertical line. keep(p) says whether a point is on the kept side; cut(a,b) intersects an edge with the line.
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const ka = keep(a), kb = keep(b)
    if (ka) out.push(a)
    if (ka !== kb) out.push(cut(a, b))
  }
  return out
}
const at = (x) => (a, b) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]

function fixRing(ring) {
  const pts = ring.slice(0, -1) // drop the closing duplicate
  let jumps = 0
  for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i][0] - pts[(i + 1) % pts.length][0]) > 180) jumps++
  if (!jumps) return [ring]
  // unwrap to a continuous longitude
  const u = [pts[0].slice()]
  for (let i = 1; i < pts.length; i++) {
    let d = pts[i][0] - pts[i - 1][0]
    d -= 360 * Math.round(d / 360)
    u.push([u[i - 1][0] + d, pts[i][1]])
  }
  let closing = pts[0][0] - pts[pts.length - 1][0]
  closing -= 360 * Math.round(closing / 360)
  const gap = u[0][0] - (u[u.length - 1][0] + closing) // 0 for an ordinary ring, +-360 when the ring winds around a pole
  if (Math.abs(gap) > 1) {
    // the ring goes all the way round a pole: close it through the pole
    const pole = u[0][1] < 0 ? -90 : 90
    u.push([u[u.length - 1][0] + closing, u[u.length - 1][1]])
    u.push([u[u.length - 1][0], pole], [u[0][0], pole])
  }
  const lo = Math.min(...u.map((p) => p[0])), hi = Math.max(...u.map((p) => p[0]))
  const pieces = []
  const inside = clip(clip(u, (p) => p[0] >= -180, at(-180)), (p) => p[0] <= 180, at(180))
  if (inside.length >= 3) pieces.push(inside)
  if (hi > 180) {
    const east = clip(u, (p) => p[0] >= 180, at(180))
    if (east.length >= 3) pieces.push(east.map((p) => [p[0] - 360, p[1]]))
  }
  if (lo < -180) {
    const west = clip(u, (p) => p[0] <= -180, at(-180))
    if (west.length >= 3) pieces.push(west.map((p) => [p[0] + 360, p[1]]))
  }
  const r4 = (v) => Math.round(v * 1e4) / 1e4
  return pieces.map((p) => [...p, p[0]].map(([x, y]) => [r4(x), r4(y)]))
}

let changed = 0
for (const f of gj.features) {
  const g = f.geometry
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  const out = []
  for (const poly of polys) {
    const [outer, ...holes] = poly
    const fixed = fixRing(outer)
    if (fixed.length !== 1 || fixed[0] !== outer) {
      changed++
      if (holes.length) throw new Error('hole in a polygon that crosses the antimeridian: handle it by hand')
      for (const r of fixed) out.push([r])
    } else out.push(poly)
  }
  g.type = out.length === 1 ? 'Polygon' : 'MultiPolygon'
  g.coordinates = out.length === 1 ? out[0] : out
}
fs.writeFileSync(FILE, JSON.stringify(gj))
console.log('rings fixed:', changed)
