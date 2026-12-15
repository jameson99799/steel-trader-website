import { ref } from 'vue'
import api from '../api'

// Shared, module-level cache so every RAL picker on the page reuses a single
// GET /api/ral-colors request (and the same color list as the RAL chart page).
let cachedColors = null
let inflight = null
let cachedLang = null

export function resetRalColorsCache() {
  cachedColors = null
  inflight = null
  cachedLang = null
}

export async function loadRalColors({ lang = '', force = false } = {}) {
  if (!force && cachedColors && cachedLang === lang) return cachedColors
  if (!force && inflight && cachedLang === lang) return inflight

  cachedLang = lang
  inflight = api.getRalColors()
    .then(list => {
      cachedColors = Array.isArray(list) ? list : []
      return cachedColors
    })
    .catch(err => {
      inflight = null
      throw err
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

export function useRalColors() {
  const colors = ref(cachedColors || [])
  const loading = ref(!cachedColors)

  const load = async (options = {}) => {
    loading.value = true
    try {
      colors.value = await loadRalColors(options)
    } catch (err) {
      console.error('Failed to load RAL colors', err)
    } finally {
      loading.value = false
    }
    return colors.value
  }

  return { colors, loading, load }
}
