import type { Place } from './edition'
import grid from './geography.json' with { type: 'json' }

// Generated alongside the SVG paths. Only actual shared land edges qualify.
const borders: Record<string, string[]> = grid.borders
export function neighbors(id: string): string[] {
  return Object.hasOwn(borders, id) ? borders[id].slice() : []
}

// Match the spherical Lambert projection used in scripts/build-map.mjs.
// The island panel occupies an unrelated part of the drawing, so neither
// a point in the Baltic nor the Bornholm inset can select a mainland area.
export function locate(places: Place[], lat: number, lon: number): Place | undefined {
  if (!(lat > 54 && lat < 58 && lon > 8 && lon < 16)) return
  const island = lon > 14
  const origin = island ? grid.island : grid.main
  const rad = Math.PI / 180
  const phi0 = (island ? 55.15 : 56) * rad
  const phi = lat * rad
  const delta = (lon - (island ? 14.92 : 10.4)) * rad
  const u = Math.cos(phi) * Math.cos(delta)
  const k = grid.scale * Math.sqrt(2 / (1 + Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * u))
  const x = origin[0] + k * Math.cos(phi) * Math.sin(delta)
  const y = origin[1] - k * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * u)
  return places.find((p) => (p.id === '0400') === island && contains(p.d, x, y))
}

// The generated paths contain only absolute M, L and Z commands. Count
// crossings across all rings so holes (such as Frederiksberg) stay empty.
function contains(path: string, x: number, y: number) {
  let inside = false
  for (const ring of path.split('Z')) {
    if (!ring) continue
    const points = ring.slice(1).split('L').map((p) => p.split(',').map(Number))
    let [xa, ya] = points[points.length - 1]
    for (const [xb, yb] of points) {
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) {
        inside = !inside
      }
      xa = xb
      ya = yb
    }
  }
  return inside
}
