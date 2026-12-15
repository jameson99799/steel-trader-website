// Parametric cross-section + material helpers for the live 3D roofing sheet
// viewer (RoofingSheet3D.vue). Pure JS (no three.js import) so it can be unit
// tested with node --test and shared with the 2D dimension drawing logic.
//
// Coordinate system: x in [0, effective_width] mm, y in [0, rib_height] mm
// (y = 0 trough/bottom, y = rib_height crest/top).

export const PROFILE_TYPES = Object.freeze(['corrugated', 'trapezoidal', 'glazed_tile', 'standing_seam', 'wall_panel'])

const SURFACE_STYLES = {
  ppgi: { metalness: 0.25, roughness: 0.36, envMapIntensity: 0.95, fallbackColor: '#1e40af' },
  gi: { metalness: 0.82, roughness: 0.34, envMapIntensity: 1.15, fallbackColor: '#b9c2cb' },
  gl: { metalness: 0.9, roughness: 0.24, envMapIntensity: 1.25, fallbackColor: '#c9d2d8' }
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(max, Math.max(min, n))
}

export function normalizeProfileParams(profile = {}) {
  const type = PROFILE_TYPES.includes(profile.profile_type) ? profile.profile_type : 'trapezoidal'
  const width = clampNumber(profile.effective_width, 200, 2000, 900)
  const height = clampNumber(profile.rib_height, 6, 200, 25)
  const rawPitch = clampNumber(profile.pitch, 20, width, Math.max(60, width / 4))
  // Same rule as the 2D dimension drawing: integer number of pitches across the
  // effective width, at least 2 periods.
  const periods = Math.min(48, Math.max(2, Math.round(width / rawPitch)))
  const pitch = width / periods
  return { type, width, height, pitch, periods }
}

export function buildProfileSection(profile = {}) {
  const params = normalizeProfileParams(profile)
  const { type, width, height, pitch, periods } = params
  const points = []
  const push = (x, y) => {
    const px = Math.round(x * 1000) / 1000
    const py = Math.round(y * 1000) / 1000
    const last = points[points.length - 1]
    if (last && Math.abs(last.x - px) < 0.01 && Math.abs(last.y - py) < 0.01) return
    points.push({ x: px, y: py })
  }

  if (type === 'corrugated') {
    // Smooth sinusoidal wave, starts and ends on a crest (matches 2D drawing)
    const segments = periods * 16
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const x = t * width
      const y = height / 2 + (height / 2) * Math.cos(t * periods * 2 * Math.PI)
      push(x, y)
    }
  } else if (type === 'standing_seam') {
    const seamW = pitch * 0.08
    const flatW = pitch - seamW
    let x = 0
    push(x, 0)
    for (let i = 0; i < periods; i++) {
      x += flatW
      push(x, 0)
      push(x, height)
      x += seamW
      push(x, height)
      push(x, 0)
    }
  } else if (type === 'glazed_tile') {
    // Tile-like: raised half-sine bump over 65% of the pitch, flat pan 35%
    const stepW = pitch * 0.65
    const dropW = pitch - stepW
    const bumpH = height * 0.4
    let x = 0
    push(x, 0)
    for (let i = 0; i < periods; i++) {
      const startX = x
      for (let j = 1; j <= 8; j++) {
        const t = j / 8
        push(startX + t * stepW, Math.sin(t * Math.PI) * bumpH)
      }
      x += stepW
      push(x, 0)
      x += dropW
      push(x, 0)
    }
  } else {
    // trapezoidal / wall_panel: flat trough, sloped rib sides, flat crest
    const crestW = pitch * 0.30
    const slopeW = pitch * 0.10
    const troughW = pitch - crestW - 2 * slopeW
    let x = 0
    push(x, 0)
    for (let i = 0; i < periods; i++) {
      x += troughW / 2
      push(x, 0)
      x += slopeW
      push(x, height)
      x += crestW
      push(x, height)
      x += slopeW
      push(x, 0)
      x += troughW / 2
      push(x, 0)
    }
  }

  // Guarantee the section spans the full effective width
  if (!points.length) {
    push(0, 0)
    push(width, 0)
  } else {
    if (points[0].x > 0.01) points.unshift({ x: 0, y: points[0].y })
    if (points[points.length - 1].x < width - 0.01) points.push({ x: width, y: 0 })
  }

  return { ...params, points }
}

export function getSurfaceAppearance(surface, color) {
  const key = Object.prototype.hasOwnProperty.call(SURFACE_STYLES, surface) ? surface : 'ppgi'
  const style = SURFACE_STYLES[key]
  const isHex = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())
  // GI / GL are bare metallic coatings: always render silver metallic, ignoring
  // the RAL color (the page only applies colors to pre-painted PPGI).
  const resolvedColor = key === 'ppgi' && isHex ? color.trim() : style.fallbackColor
  return {
    surface: key,
    color: resolvedColor,
    metalness: style.metalness,
    roughness: style.roughness,
    envMapIntensity: style.envMapIntensity
  }
}

export function getSheetDimensions(profile = {}) {
  const params = normalizeProfileParams(profile)
  const thickness = Math.max(1.2, Math.min(3, params.height * 0.06))
  const length = Math.max(900, Math.min(1900, params.width * 1.45))
  return { ...params, thickness, length }
}
