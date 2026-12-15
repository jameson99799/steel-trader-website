import { getAll } from '../db.js'

// Locales authored natively in the CMS (English + Chinese content always exist).
export const PRIMARY_CONTENT_LANGS = Object.freeze(['en', 'zh'])

// CJK Unified Ideographs — used to verify that a "zh" variant really contains
// Chinese text instead of falling back to the English source article.
const CJK_RE = /[\u3400-\u9fff]/

export function hasCjkText(value) {
  return CJK_RE.test(String(value ?? ''))
}

// News is natively authored in Chinese when the main `title`/`content` columns
// carry CJK text, or when a real zh translation was injected into `_zh` fields.
export function isNewsLocalized(record, lang) {
  if (!record) return false
  if (lang === 'en') return true
  if (lang === 'zh') {
    const zhTitle = record.title_zh || ''
    const zhContent = record.content_zh || ''
    if (hasCjkText(zhTitle) && hasCjkText(zhContent)) return true
    return hasCjkText(record.title) && hasCjkText(record.content)
  }
  return !!(record[`title_${lang}`] && record[`content_${lang}`])
}

// Products follow the same convention: `name`/`description` are the main
// (Chinese) columns, `name_en`/`description_en` the English source.
export function isProductLocalized(record, lang) {
  if (!record) return false
  if (lang === 'en') return true
  if (lang === 'zh') {
    const zhName = record.name_zh || record.name || ''
    const zhDesc = record.description_zh || record.description || ''
    return hasCjkText(zhName) && hasCjkText(zhDesc)
  }
  return !!(record[`name_${lang}`] && record[`description_${lang}`])
}

// Languages that are safe to expose in hreflang / sitemap for a single item:
// English always, Chinese only when the item really has Chinese content, and
// secondary locales only when a full translation exists.
export function localizedLangsForItem(readyLangCodes, localizedSet, zhLocalized) {
  const result = new Set(['en'])
  if (zhLocalized) result.add('zh')
  for (const code of localizedSet || []) {
    if (code !== 'zh') result.add(code)
  }
  const ready = readyLangCodes == null ? null : new Set(readyLangCodes.map(c => (typeof c === 'string' ? c : c?.code)).filter(Boolean))
  if (ready) {
    for (const code of [...result]) {
      if (!ready.has(code)) result.delete(code)
    }
  }
  return result
}

// Fields that must carry a real translation for a variant to be treated as
// fully localized. Mirrors the SSR forceNoindex checks in server/index.js
// (product detail: name + description; news detail: title + content).
const REQUIRED_FIELDS = Object.freeze({
  product: ['name', 'description'],
  news: ['title', 'content']
})

function fullyLocalizedLangs(byLang, type) {
  const required = REQUIRED_FIELDS[type]
  const langs = new Set()
  if (!required) return langs
  for (const [lang, fields] of byLang) {
    if (required.every(f => fields.has(f))) langs.add(lang)
  }
  return langs
}

// Cheap per-item lookup used by the SSR renderer for hreflang/noindex decisions.
export function getLocalizedLangsFor(type, id) {
  const byLang = new Map()
  try {
    const rows = getAll(
      `SELECT content_field, language_code FROM translations
        WHERE content_type=? AND content_id=?
          AND translated_text IS NOT NULL AND length(translated_text) > 0`,
      [type, id]
    )
    for (const row of rows) {
      if (!byLang.has(row.language_code)) byLang.set(row.language_code, new Set())
      byLang.get(row.language_code).add(row.content_field)
    }
  } catch {}
  return fullyLocalizedLangs(byLang, type)
}

// Full-scan coverage map used by the (low-traffic) sitemap routes.
export function getLocalizedCoverage() {
  const byContent = new Map() // `type:id` -> lang -> Set(field)
  try {
    const rows = getAll(
      `SELECT content_type AS t, content_id AS id, content_field AS f, language_code AS l
        FROM translations
        WHERE translated_text IS NOT NULL AND length(translated_text) > 0`
    )
    for (const row of rows) {
      if (!REQUIRED_FIELDS[row.t]) continue
      const key = `${row.t}:${row.id}`
      if (!byContent.has(key)) byContent.set(key, new Map())
      const byLang = byContent.get(key)
      if (!byLang.has(row.l)) byLang.set(row.l, new Set())
      byLang.get(row.l).add(row.f)
    }
  } catch {}

  const coverage = new Map()
  for (const [key, byLang] of byContent) {
    const type = key.slice(0, key.indexOf(':'))
    const langs = fullyLocalizedLangs(byLang, type)
    if (langs.size) coverage.set(key, langs)
  }
  return coverage
}

// Filter an active-language list to the variants safe to index/emit for a page:
// primary locales (en/zh) always + fully-localized secondary locales.
export function indexableLangs(activeLangs, extraLangs = null) {
  const result = []
  for (const l of activeLangs) {
    const code = (l && typeof l === 'string' ? l : l.code) || ''
    if (PRIMARY_CONTENT_LANGS.includes(code) || (extraLangs && extraLangs.has(code))) result.push(l)
  }
  return result
}

// Fallback allowlist for callers that do not pass the database-backed
// seo_index_ready list. Runtime callers should pass ready language codes so
// newly added languages become indexable through the admin switch.
export const SECONDARY_INDEX_LANGS = Object.freeze([
  'ru',
  'fr',
  'es',
  'ar',
  'hi',
  'th',
  'tr',
  'pt'
])

const LISTING_ROUTE_TYPES = new Set([
  'home', 'productsList', 'newsList', 'productCategory', 'newsCategory'
])

const STATIC_ROUTE_TYPES = new Set([
  'about', 'contact', 'factory', 'staticNews'
])

export function getRouteIndexableLangs(routeType, readyLangCodes = null) {
  const langs = new Set(PRIMARY_CONTENT_LANGS)
  if (readyLangCodes != null) {
    for (const entry of readyLangCodes) {
      const code = typeof entry === 'string' ? entry : entry?.code
      if (code) langs.add(code)
    }
    return langs
  }
  if (LISTING_ROUTE_TYPES.has(routeType) || STATIC_ROUTE_TYPES.has(routeType)) {
    for (const code of SECONDARY_INDEX_LANGS) langs.add(code)
  }
  return langs
}