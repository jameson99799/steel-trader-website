// Shared SEO title normalizer (used by SSR in server/index.js and by the Vue
// client so hydrated titles match the server-rendered ones).
//
// Rules:
//   1. Any Sunsea brand variant is normalized to the short brand "SUNSEA STEEL"
//      (the full legal name "SUNSEA STEEL CO., LIMITED" eats 28 characters of
//      the ~60 character SERP title budget).
//   2. A trailing brand suffix is stripped, then re-appended only when the
//      remaining base fits comfortably (<= 45 chars, total <= 60).
//   3. Long curated titles (products, static pages) are kept intact; long
//      editorial headlines (news) are cut at a word boundary to <= 60 chars.

export const SHORT_BRAND = 'SUNSEA STEEL'
export const TITLE_MAX_LENGTH = 60
export const TITLE_BRAND_APPEND_MAX = 45

const BRAND_TOKEN = 'sunsea\\s*steel(?:\\s*co\\.?,?\\s*limited)?'
const BRAND_RE = new RegExp(BRAND_TOKEN, 'gi')
const TRAILING_BRAND_RE = new RegExp(`\\s*[|\\-–—]\\s*${BRAND_TOKEN}\\s*$`, 'i')

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function normalizeBrand(text) {
  return String(text ?? '').replace(BRAND_RE, SHORT_BRAND)
}

function cutAtWord(text, max) {
  if (text.length <= max) return text
  const slice = text.slice(0, max + 1)
  const lastSpace = slice.lastIndexOf(' ')
  let cut = lastSpace > Math.floor(max * 0.5) ? slice.slice(0, lastSpace) : text.slice(0, max)
  cut = cut
    .replace(/[\s|,;:–—\-&+/]+$/, '')
    .replace(/\s+\b(?:and|or|for|with|the|of|to|in|on|at|by|a|an|vs)$/i, '')
    .trim()
  return cut.replace(/[\s|,;:–—\-&+/]+$/, '')
}

export function finalizeTitle(rawTitle, { companyName = '', maxLength = TITLE_MAX_LENGTH, truncate = false } = {}) {
  let title = normalizeBrand(String(rawTitle ?? '').replace(/\s+/g, ' ').trim())

  if (companyName) {
    const normalizedCompany = normalizeBrand(String(companyName).trim())
    if (normalizedCompany) {
      title = title
        .replace(new RegExp(`\\s*[|\\-–—]\\s*${escapeRegExp(normalizedCompany)}\\s*$`, 'i'), '')
        .trim()
    }
  }
  title = title.replace(TRAILING_BRAND_RE, '').trim()
  if (!title) return SHORT_BRAND

  if (title.length <= TITLE_BRAND_APPEND_MAX) return `${title} | ${SHORT_BRAND}`
  if (title.length <= maxLength) return title
  if (!truncate) return title

  const cut = cutAtWord(title, maxLength)
  if (!cut) return title
  return cut.length <= TITLE_BRAND_APPEND_MAX ? `${cut} | ${SHORT_BRAND}` : cut
}
