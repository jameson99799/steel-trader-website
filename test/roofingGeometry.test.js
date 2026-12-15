import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  PROFILE_TYPES,
  normalizeProfileParams,
  buildProfileSection,
  getSurfaceAppearance,
  getSheetDimensions
} from '../src/utils/roofingProfileGeometry.js'

const yRange = (pts) => pts.reduce((acc, p) => ({ min: Math.min(acc.min, p.y), max: Math.max(acc.max, p.y) }), { min: Infinity, max: -Infinity })

test('normalizeProfileParams derives integer periods and clamps bad input', () => {
  const trap = normalizeProfileParams({ profile_type: 'trapezoidal', effective_width: 840, rib_height: 25, pitch: 210 })
  assert.equal(trap.type, 'trapezoidal')
  assert.equal(trap.periods, 4)
  assert.equal(trap.pitch, 210)

  const corr = normalizeProfileParams({ profile_type: 'corrugated', effective_width: 800, rib_height: 10, pitch: 32 })
  assert.equal(corr.periods, 25)

  const seam = normalizeProfileParams({ profile_type: 'standing_seam', effective_width: 400, rib_height: 65, pitch: 400 })
  assert.equal(seam.periods, 2)
  assert.equal(seam.pitch, 200)

  const fallback = normalizeProfileParams({})
  assert.equal(fallback.type, 'trapezoidal')
  assert.equal(fallback.width, 900)
  assert.equal(fallback.height, 25)
  assert.ok(fallback.periods >= 2)
  assert.equal(PROFILE_TYPES.length, 5)
})

test('trapezoidal / wall_panel section spans full width with flat crest and trough', () => {
  for (const profile_type of ['trapezoidal', 'wall_panel']) {
    const sec = buildProfileSection({ profile_type, effective_width: 840, rib_height: 25, pitch: 210 })
    const { points, width, height } = sec
    assert.equal(points[0].x, 0)
    assert.equal(points[points.length - 1].x, width)
    const { min, max } = yRange(points)
    assert.equal(min, 0)
    assert.equal(max, height)
    // flat crest points exist (two consecutive points at full height)
    const crestCount = points.filter(p => p.y === height).length
    assert.ok(crestCount >= sec.periods * 2)
    // no NaN coordinates
    assert.ok(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))
  }
})

test('corrugated section is a smooth wave starting and ending on a crest', () => {
  const sec = buildProfileSection({ profile_type: 'corrugated', effective_width: 800, rib_height: 10, pitch: 32 })
  const { points, width, height, periods } = sec
  assert.equal(points.length, periods * 16 + 1)
  assert.equal(points[0].y, height)
  assert.equal(points[points.length - 1].y, height)
  assert.equal(points[points.length - 1].x, width)
  const { min, max } = yRange(points)
  assert.equal(min, 0)
  assert.equal(max, height)
})

test('standing_seam section has full-height vertical seams', () => {
  const sec = buildProfileSection({ profile_type: 'standing_seam', effective_width: 400, rib_height: 65, pitch: 400 })
  const { points, width, height } = sec
  assert.equal(points[0].x, 0)
  assert.equal(points[points.length - 1].x, width)
  const { min, max } = yRange(points)
  assert.equal(min, 0)
  assert.equal(max, height)
  const seamTops = points.filter(p => p.y === height)
  assert.ok(seamTops.length >= sec.periods * 2)
})

test('glazed_tile section uses a 40% rib bump and ends at the full width', () => {
  const sec = buildProfileSection({ profile_type: 'glazed_tile', effective_width: 800, rib_height: 25, pitch: 200 })
  const { points, width, height, periods } = sec
  assert.equal(points[points.length - 1].x, width)
  assert.equal(points[points.length - 1].y, 0)
  const { min, max } = yRange(points)
  assert.equal(min, 0)
  assert.ok(Math.abs(max - height * 0.4) < 1e-6)
  assert.ok(periods >= 2)
})

test('getSurfaceAppearance maps GI/GL to metallic silver and keeps PPGI RAL color', () => {
  const ppgi = getSurfaceAppearance('ppgi', '#883232')
  assert.equal(ppgi.color, '#883232')
  assert.ok(ppgi.metalness < 0.4)

  const gi = getSurfaceAppearance('gi', '#883232')
  assert.equal(gi.color, '#b9c2cb')
  assert.ok(gi.metalness > 0.7)

  const gl = getSurfaceAppearance('gl', '')
  assert.equal(gl.color, '#c9d2d8')
  assert.ok(gl.metalness >= gi.metalness)

  const invalidSurface = getSurfaceAppearance('unknown', '#000000')
  assert.equal(invalidSurface.surface, 'ppgi')
  assert.equal(invalidSurface.color, '#000000')

  const invalidColor = getSurfaceAppearance('ppgi', 'RAL 5015')
  assert.equal(invalidColor.color, '#1e40af')
})

test('getSheetDimensions returns a thin sheet with bounded length', () => {
  const d1 = getSheetDimensions({ effective_width: 800, rib_height: 25 })
  assert.ok(d1.thickness >= 1.2 && d1.thickness <= 3)
  assert.ok(d1.length >= 900 && d1.length <= 1900)
  const d2 = getSheetDimensions({ effective_width: 400, rib_height: 65 })
  assert.ok(d2.thickness > d1.thickness)
  assert.ok(d2.length >= 900)
})

test('RoofingSheet3D is wired into the roofing profiles page with lazy three.js import', () => {
  const page = fs.readFileSync(new URL('../src/views/RoofingProfiles.vue', import.meta.url), 'utf8')
  assert.match(page, /import RoofingSheet3D from '\.\.\/components\/RoofingSheet3D\.vue'/)
  assert.match(page, /<RoofingSheet3D[\s\S]*?:profile="profile"/)
  // custom uploaded image still takes priority
  assert.match(page, /v-if="profile\.image_url"[\s\S]*?<RoofingSheet3D/)

  const comp = fs.readFileSync(new URL('../src/components/RoofingSheet3D.vue', import.meta.url), 'utf8')
  assert.match(comp, /import\('three'\)/)
  assert.match(comp, /OrbitControls/)
  assert.match(comp, /IntersectionObserver/)
  assert.match(comp, /renderer\.dispose\(\)/)
  assert.match(comp, /buildProfileSection\(props\.profile\)/)
  assert.match(comp, /getSurfaceAppearance\(/)

  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.ok(pkg.dependencies.three, 'three must be a runtime dependency')
})
