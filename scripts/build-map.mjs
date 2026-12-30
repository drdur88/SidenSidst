// Generate the 640 × 660 SVG layer offline. See docs/map.md for provenance.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const source = new URL('../data/dk-2026.geojson', import.meta.url)
const target = new URL('../public/dk.json', import.meta.url)
const gridTarget = new URL('../web/geography.json', import.meta.url)
const { features } = JSON.parse(readFileSync(source, 'utf8'))
const bornholm = '0400'

// Spherical Lambert azimuthal equal-area, centred on Denmark.
// The inset uses the same scale, with a north-up central meridian of its own.
function project([lon, lat], inset) {
  assert(lon > 8 && lon < 16 && lat > 54 && lat < 58, 'Outside Denmark')
  const rad = Math.PI / 180
  const phi0 = (inset ? 55.15 : 56) * rad
  const phi = lat * rad
  const delta = (lon - (inset ? 14.92 : 10.4)) * rad
  const u = Math.cos(phi) * Math.cos(delta)
  const k = Math.sqrt(2 / (1 + Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * u))
  return [
    k * Math.cos(phi) * Math.sin(delta),
    k * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * u),
  ]
}

function bounds(points) {
  const x = points.map(p => p[0])
  const y = points.map(p => p[1])
  const width = Math.max(...x) - Math.min(...x)
  const height = Math.max(...y) - Math.min(...y)
  return { width, height, x: Math.min(...x) + width / 2, y: Math.min(...y) + height / 2 }
}

function inside([x, y], ring) {
  let matches = false
  for (let i = 1; i < ring.length; i++) {
    const [xa, ya] = ring[i - 1]
    const [xb, yb] = ring[i]
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) {
      matches = !matches
    }
  }
  return matches
}

const shapes = features.map(({ properties, geometry }) => {
  const { id, name, anchor, towns } = properties
  assert.match(id, /^0[0-9]{3}$/)
  assert(name && name.trim() === name && !name.includes('Kommune'))
  assert(towns.length && towns.every(t => t.trim() === t && t))
  assert.equal(new Set(towns).size, towns.length)
  assert(['Polygon', 'MultiPolygon'].includes(geometry.type))
  const inset = id === bornholm
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const rings = polygons.flat().map(ring => ring.map(point => project(point, inset)))
  return { id, name, towns, rings, inset, point: project(anchor, inset) }
})
assert.equal(shapes.length, 98)
assert.equal(new Set(shapes.map(s => s.id)).size, 98)
assert.equal(new Set(shapes.map(s => s.name)).size, 98)
const main = bounds(shapes.filter(s => !s.inset).flatMap(s => s.rings.flat()))
const island = bounds(shapes.find(s => s.inset).rings.flat())
const scale = Math.min(536 / main.width, 636 / main.height)
const round = value => Math.round(value * 100) / 100

// Use common line segments, never a shared corner or mere proximity. The
// import simplifies adjacent municipalities together, keeping vertices equal.
const edges = new Map()
const adjacent = new Map(shapes.map(s => [s.id, new Set()]))
for (const { id, rings } of shapes) {
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const key = [ring[i - 1].join(','), ring[i].join(',')].sort().join('|')
      const other = edges.get(key)
      if (other && other !== id) {
        adjacent.get(other).add(id)
        adjacent.get(id).add(other)
      }
      edges.set(key, id)
    }
  }
}
assert.deepEqual([...adjacent.get('0147')], ['0101'], 'Frederiksberg enclave')
assert(adjacent.get('0185').has('0155'), 'Tårnby and Dragør')
assert.equal(adjacent.get('0400').size, 0)
const grid = {
  scale,
  main: [280 - scale * main.x, 330 + scale * main.y],
  island: [583 - scale * island.x, 583 + scale * island.y],
  borders: Object.fromEntries([...adjacent].map(([id, ids]) => [id, [...ids].sort()])),
}

const layer = shapes.map(({ id, name, towns, rings, inset, point }) => {
  const origin = inset ? island : main
  function screen([east, north]) {
    const x = round((inset ? 583 : 280) + scale * (east - origin.x))
    const y = round((inset ? 583 : 330) - scale * (north - origin.y))
    assert(x > 0 && x < 640 && y > 0 && y < 660)
    assert.equal(x >= 536 && y >= 542, inset, 'Inset overlaps map')
    return [x, y]
  }
  const screenRings = rings.map(ring => ring.map(screen))
  const marker = screen(point)
  assert.equal(screenRings.filter(r => inside(marker, r)).length % 2, 1, 'Label outside ' + id)
  const d = screenRings.map(ring => {
    assert.deepEqual(ring[0], ring.at(-1))
    assert(new Set(ring.map(p => p.join(','))).size >= 3)
    return 'M' + ring.slice(0, -1).map(p => p.join(',')).join('L') + 'Z'
  }).join('')
  return { id, name, d, x: marker[0], y: marker[1], towns }
})

for (const [id, name, examples] of [
  ['0185', 'Tårnby', ['Kastrup', '2770']],
  ['0167', 'Hvidovre', ['2650', 'Avedøre']],
  ['0400', 'Bornholm', ['Rønne', '3700']],
  ['0751', 'Aarhus', ['Århus', '8000']],
  ['0825', 'Læsø', ['9940']],
  ['0563', 'Fanø', ['6720']],
  ['0741', 'Samsø', ['8305']],
  ['0492', 'Ærø', ['Marstal']],
]) {
  const municipality = layer.find(area => area.id === id)
  assert.equal(municipality.name, name)
  assert(examples.every(alias => municipality.towns.includes(alias)), name)
}
for (const [file, value] of [[target, layer], [gridTarget, grid]]) {
  const encoded = JSON.stringify(value) + '\n'
  if (process.argv.includes('--check')) {
    assert.equal(readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === encoded, true, 'Run node scripts/build-map.mjs')
  } else {
    writeFileSync(file, encoded)
  }
}
const { locate, neighbors } = await import('../web/geography.ts')
for (const { properties: { id, anchor: [lon, lat] } } of features) {
  assert.equal(locate(layer, lat, lon)?.id, id, 'Invalid reverse lookup for ' + id)
  assert.deepEqual(neighbors(id), grid.borders[id])
}
for (const [lat, lon, id] of [
  [55.6761, 12.5683, '0101'], // København
  [55.6794, 12.5315, '0147'], // Frederiksberg
  [55.635, 12.646, '0185'], // Kastrup
  [55.1, 14.705, '0400'], // Rønne
  [55.379, 10.434, '0461'], // Odense
  [56.14, 11.6, undefined], // open water
  [55.32, 15.186, undefined], // Christiansø
  [0, 0, undefined],
]) assert.equal(locate(layer, lat, lon)?.id, id, 'Check position ' + [lat, lon])
console.log('Verified ' + layer.length + ' municipality paths, codes, anchors and example searches.')
