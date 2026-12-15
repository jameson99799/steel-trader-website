// Pure helpers for the shared RAL color UI (picker + lightbox + RAL chart page).
// Data always comes from GET /api/ral-colors — no hardcoded color list.

export const RAL_FALLBACK_HEX = '#1e40af'

export function isHexColor(value) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value ?? '').trim())
}

/**
 * Turn user input ("RAL 9016", "ral-9016", "9016") into a bare RAL code ("9016").
 * Hex colors are returned uppercase; anything else is stripped to A-Z0-9.
 */
export function normalizeRalCode(input) {
  const raw = String(input ?? '').trim()
  if (!raw) return ''
  if (isHexColor(raw)) return raw.toUpperCase()
  return raw
    .toUpperCase()
    .replace(/^RAL[\s-]*/, '')
    .replace(/[^A-Z0-9]/g, '')
}

/**
 * Display form for the lightbox: "9016" -> "RAL 9016", "RAL 9016" -> "RAL 9016",
 * hex values and custom labels ("Custom", "Standard Color") stay untouched.
 */
export function formatRalCode(code) {
  const raw = String(code ?? '').trim()
  if (!raw) return ''
  if (isHexColor(raw)) return raw.toUpperCase()
  if (/^RAL\b/i.test(raw)) {
    const rest = raw.replace(/^RAL[\s-]*/i, '').trim()
    return rest ? `RAL ${rest}` : 'RAL'
  }
  if (/^\d/.test(raw)) return `RAL ${raw}`
  return raw
}

/**
 * Find a RAL color from the API list by code, hex, or (fallback) color name.
 */
export function findRalColor(colors, input) {
  const list = Array.isArray(colors) ? colors : []
  const raw = String(input ?? '').trim()
  if (!raw) return null

  const code = normalizeRalCode(raw)
  if (code) {
    const byCode = list.find(c => normalizeRalCode(c?.code) === code)
    if (byCode) return byCode
  }

  if (isHexColor(raw)) {
    const lower = raw.toLowerCase()
    const byHex = list.find(c => String(c?.hex || '').toLowerCase() === lower)
    if (byHex) return byHex
  }

  return null
}

/**
 * Resolve what the picker should show for a given input.
 * Returns { hasInput, matched, code, label, name, hex }.
 */
export function resolveRalDisplay(colors, input, options = {}) {
  const raw = String(input ?? '').trim()
  const fallbackHex = options.fallbackHex || RAL_FALLBACK_HEX
  const customName = options.customName || ''
  if (!raw) {
    return { hasInput: false, matched: false, code: '', label: '', name: '', hex: '' }
  }

  const match = findRalColor(colors, raw)
  if (match) {
    const code = String(match.code || normalizeRalCode(raw)).trim()
    return {
      hasInput: true,
      matched: true,
      code,
      label: formatRalCode(code),
      name: match.name || match.name_en || '',
      hex: match.hex || fallbackHex
    }
  }

  if (isHexColor(raw)) {
    return {
      hasInput: true,
      matched: false,
      code: raw.toUpperCase(),
      label: raw.toUpperCase(),
      name: customName,
      hex: raw
    }
  }

  return {
    hasInput: true,
    matched: false,
    code: raw,
    label: formatRalCode(raw),
    name: customName,
    hex: fallbackHex
  }
}

/** Pick black or white text for a swatch background. */
export function isLightColor(hex) {
  const value = String(hex ?? '').trim()
  if (!isHexColor(value)) return false
  let r, g, b
  if (value.length === 4) {
    r = parseInt(value[1] + value[1], 16)
    g = parseInt(value[2] + value[2], 16)
    b = parseInt(value[3] + value[3], 16)
  } else {
    r = parseInt(value.slice(1, 3), 16)
    g = parseInt(value.slice(3, 5), 16)
    b = parseInt(value.slice(5, 7), 16)
  }
  const yiq = (r * 299 + g * 587 + b * 114) / 1000
  return yiq >= 150
}
