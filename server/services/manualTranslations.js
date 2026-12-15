import { cleanTranslationText } from '../utils/cleanTranslationText.js'
import { syncProductReviewTranslation } from './productReviewTranslation.js'

// Scope aliases accepted by the external manual-translation API.
// contentType=null means the scope can contain more than one content_type;
// the catalog lookup then requires an unambiguous item id.
const TRANSLATION_SCOPES = Object.freeze({
  ui_texts_static: { pageKey: 'ui_texts_static', contentType: 'ui_text' },
  ui_texts: { pageKey: 'ui_texts_static', contentType: 'ui_text' },
  ui_text: { pageKey: 'ui_texts_static', contentType: 'ui_text' },

  products: { pageKey: 'products', contentType: 'product' },
  product: { pageKey: 'products', contentType: 'product' },

  reviews: { pageKey: 'reviews', contentType: 'product_review' },
  product_review: { pageKey: 'reviews', contentType: 'product_review' },

  news: { pageKey: 'news', contentType: 'news' },
  company: { pageKey: 'company', contentType: 'company' },

  page_texts: { pageKey: 'page_texts', contentType: 'page_text' },
  page_text: { pageKey: 'page_texts', contentType: 'page_text' },

  home_seo: { pageKey: 'home_seo', contentType: 'home_seo' },
  home_faq: { pageKey: 'home_faq', contentType: 'home_faq' },
  home_faqs: { pageKey: 'home_faq', contentType: 'home_faq' },

  categories: { pageKey: 'categories', contentType: 'category' },
  category: { pageKey: 'categories', contentType: 'category' },

  news_categories: { pageKey: 'news_categories', contentType: 'news_category' },
  news_category: { pageKey: 'news_categories', contentType: 'news_category' },

  hero: { pageKey: 'hero', contentType: 'hero' },

  ral_colors: { pageKey: 'ral_colors', contentType: 'ral_color' },
  ral_color: { pageKey: 'ral_colors', contentType: 'ral_color' },

  roofing_categories: { pageKey: 'roofing_categories', contentType: null },
  roofing_category: { pageKey: 'roofing_categories', contentType: 'roofing_category' },
  roofing_profiles: { pageKey: 'roofing_profiles', contentType: 'roofing_profile' },
  roofing_profile: { pageKey: 'roofing_profiles', contentType: 'roofing_profile' },

  factory: { pageKey: 'factory', contentType: null },
  factory_group: { pageKey: 'factory', contentType: 'factory_group' },
  factory_media: { pageKey: 'factory', contentType: 'factory_media' },

  futures: { pageKey: 'futures', contentType: null },
  futures_watchlist: { pageKey: 'futures', contentType: 'futures_watchlist' },

  daily_price: { pageKey: 'daily_price', contentType: 'daily_price' },
  language_seo_copy: { pageKey: 'language_seo_copy', contentType: 'language_seo_copy' },

  chat: { pageKey: 'chat', contentType: null },
  chat_welcome_preset: { pageKey: 'chat', contentType: 'chat_welcome_preset' },
  chat_auto_reply: { pageKey: 'chat', contentType: 'chat_auto_reply' },
  chat_ui_text: { pageKey: 'chat', contentType: 'chat_ui_text' }
})

function apiError(message, code, statusCode = 400, details = null) {
  const error = new Error(message)
  error.code = code
  error.statusCode = statusCode
  if (details) error.details = details
  return error
}

function normalizeFieldName(field) {
  const value = String(field || '')
  if (value.startsWith('name_NC_') || value.startsWith('name_RC_')) return 'name'
  return value
}

export function resolveTranslationScope(type) {
  const key = String(type || '').trim()
  if (!key) return null
  return TRANSLATION_SCOPES[key] || TRANSLATION_SCOPES[key.toLowerCase()] || null
}

export function listTranslationScopes() {
  return Object.keys(TRANSLATION_SCOPES)
}

export function buildTranslationCatalog(pages, pageKey) {
  const collector = pages?.[pageKey]
  if (typeof collector !== 'function') {
    throw apiError(`unsupported translation scope: ${pageKey}`, 'unsupported_type')
  }

  const catalog = new Map()
  for (const item of collector() || []) {
    const contentType = item.type || pageKey
    const idKey = item.id === undefined || item.id === null ? '' : String(item.id)
    const key = `${contentType}|${idKey}`
    let entry = catalog.get(key)
    if (!entry) {
      entry = {
        type: contentType,
        id: item.id,
        itemName: item.itemName || `${contentType}_${item.id}`,
        fields: new Map()
      }
      catalog.set(key, entry)
    }

    if (item.combined) {
      try {
        const subObject = JSON.parse(item.text)
        for (const [field, value] of Object.entries(subObject || {})) {
          if (value !== null && value !== undefined && String(value).trim() !== '') {
            entry.fields.set(field, String(value))
          }
        }
      } catch (error) {
        // Ignore malformed combined payloads; the source collector is authoritative.
      }
    } else if (item.field) {
      const field = normalizeFieldName(item.field)
      if (item.text !== null && item.text !== undefined && String(item.text).trim() !== '') {
        entry.fields.set(field, String(item.text))
      }
    }
  }

  return { pageKey, items: [...catalog.values()] }
}

export function normalizeManualTranslationPayload(body) {
  const payload = body && typeof body === 'object' ? body : {}
  const defaultLang = payload.lang ?? payload.targetLang ?? payload.language_code ?? payload.languageCode
  const entries = []

  const push = (raw, fallbackLang) => {
    const index = entries.length
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      entries.push({ index, invalid: true })
      return
    }
    entries.push({
      index,
      lang: raw.lang ?? raw.targetLang ?? raw.language_code ?? raw.languageCode ?? fallbackLang,
      type: raw.type ?? raw.contentType ?? raw.content_type ?? raw.scope,
      id: raw.id ?? raw.contentId ?? raw.content_id,
      field: raw.field ?? raw.contentField ?? raw.content_field,
      translatedText: raw.translatedText ?? raw.translated_text ?? raw.text,
      originalText: raw.originalText ?? raw.original_text
    })
  }

  if (Array.isArray(payload.translations)) {
    for (const raw of payload.translations) push(raw, defaultLang)
  } else if (Array.isArray(payload.items)) {
    for (const raw of payload.items) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        push(raw, defaultLang)
        continue
      }
      if (raw.fields && typeof raw.fields === 'object' && !Array.isArray(raw.fields)) {
        for (const [field, translatedText] of Object.entries(raw.fields)) {
          push({ ...raw, field, translatedText }, defaultLang)
        }
      } else {
        push(raw, defaultLang)
      }
    }
  } else if (
    payload.field !== undefined ||
    payload.translatedText !== undefined ||
    payload.translated_text !== undefined ||
    payload.items !== undefined
  ) {
    push(payload, defaultLang)
  }

  return entries
}

function resolveEntries({ entries, pages, getOne }) {
  if (!entries.length) {
    throw apiError('translations or items is required', 'empty_payload')
  }
  if (entries.length > 500) {
    throw apiError('too many translation items; max 500 per request', 'batch_too_large')
  }

  const catalogs = new Map()
  const languageCache = new Map()
  const resolved = []
  const errors = []

  for (const entry of entries) {
    if (entry.invalid) {
      errors.push({ index: entry.index, code: 'invalid_item', message: 'translation item must be an object' })
      continue
    }

    const lang = String(entry.lang || '').trim().toLowerCase()
    if (!lang) {
      errors.push({ index: entry.index, code: 'missing_lang', message: 'lang is required' })
      continue
    }
    if (lang === 'en') {
      errors.push({ index: entry.index, code: 'source_language', message: 'en is the source language and cannot be written as a translation' })
      continue
    }

    if (!languageCache.has(lang)) {
      languageCache.set(lang, getOne('SELECT code, name, status FROM languages WHERE code = ?', [lang]))
    }
    if (!languageCache.get(lang)) {
      errors.push({ index: entry.index, code: 'language_not_found', message: `language ${lang} not found` })
      continue
    }

    const scope = resolveTranslationScope(entry.type)
    if (!scope) {
      errors.push({ index: entry.index, code: 'unsupported_type', message: `unsupported type or scope: ${entry.type}` })
      continue
    }

    let catalog = catalogs.get(scope.pageKey)
    if (!catalog) {
      try {
        catalog = buildTranslationCatalog(pages, scope.pageKey)
      } catch (error) {
        errors.push({ index: entry.index, code: 'unsupported_type', message: error.message })
        continue
      }
      catalogs.set(scope.pageKey, catalog)
    }

    if (entry.id === undefined || entry.id === null || String(entry.id).trim() === '') {
      errors.push({ index: entry.index, code: 'missing_id', message: 'id is required' })
      continue
    }

    const matches = catalog.items.filter(item => (
      String(item.id) === String(entry.id) &&
      (!scope.contentType || item.type === scope.contentType)
    ))
    if (!matches.length) {
      errors.push({ index: entry.index, code: 'item_not_found', message: `item ${entry.type}/${entry.id} not found` })
      continue
    }
    if (matches.length > 1) {
      errors.push({
        index: entry.index,
        code: 'ambiguous_type',
        message: `type ${entry.type} matches multiple content types for id ${entry.id}; use one of: ${matches.map(item => item.type).join(', ')}`
      })
      continue
    }

    const item = matches[0]
    const field = String(entry.field || '').trim()
    if (!field) {
      errors.push({ index: entry.index, code: 'missing_field', message: 'field is required' })
      continue
    }
    if (!item.fields.has(field)) {
      errors.push({ index: entry.index, code: 'field_not_found', message: `field ${field} not found on ${item.type}/${item.id}` })
      continue
    }
    if (typeof entry.translatedText !== 'string' || !entry.translatedText.trim()) {
      errors.push({ index: entry.index, code: 'empty_translation', message: 'translatedText must be a non-empty string' })
      continue
    }

    const translatedText = cleanTranslationText(entry.translatedText.replace(/\uFFFD/g, '').trim())
    if (!translatedText) {
      errors.push({ index: entry.index, code: 'empty_translation', message: 'translatedText must be a non-empty string' })
      continue
    }

    resolved.push({
      index: entry.index,
      lang,
      type: item.type,
      id: item.id,
      field,
      originalText: item.fields.get(field),
      translatedText,
      itemName: item.itemName
    })
  }

  if (errors.length) {
    throw apiError('Some translations are invalid', 'validation_failed', 400, errors)
  }
  return resolved
}

function writeLanguageSeoCopy({ item, getOne, run, getSeoCopyRows }) {
  const pageKey = String(item.id)
  const effectiveRows = typeof getSeoCopyRows === 'function' ? getSeoCopyRows(item.lang) : []
  const current = effectiveRows.find(row => row.page_key === pageKey)
    || getOne('SELECT page_key, title, description FROM language_seo_copy WHERE language_code = ? AND page_key = ?', [item.lang, pageKey])
    || {}
  const title = item.field === 'title' ? item.translatedText : (current.title || '')
  const description = item.field === 'description' ? item.translatedText : (current.description || '')

  run(`
    INSERT INTO language_seo_copy (language_code, page_key, title, description, is_manual, updated_at)
    VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
    ON CONFLICT(language_code, page_key) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      is_manual = 1,
      updated_at = CURRENT_TIMESTAMP
  `, [item.lang, pageKey, title, description])
}

function writeNewsCategoryColumn({ item, getAll, run }) {
  const column = `name_${item.lang}`
  const tableInfo = getAll('PRAGMA table_info(news_categories)')
  if (!tableInfo.some(entry => entry.name === column)) {
    run(`ALTER TABLE news_categories ADD COLUMN ${column} TEXT`)
  }
  run(`UPDATE news_categories SET ${column} = ? WHERE id = ?`, [item.translatedText, item.id])
}

export function saveManualTranslationItems({
  body,
  pages,
  getAll,
  getOne,
  run,
  getSeoCopyRows = null,
  syncReview = syncProductReviewTranslation,
  logger = console
}) {
  const entries = normalizeManualTranslationPayload(body)
  const resolved = resolveEntries({ entries, pages, getOne })
  const saved = []
  const reviewSyncs = new Map()

  for (const item of resolved) {
    let storage = 'translations'

    if (item.type === 'language_seo_copy') {
      writeLanguageSeoCopy({ item, getOne, run, getSeoCopyRows })
      storage = 'language_seo_copy'
    } else {
      if (item.type === 'news_category' && item.field === 'name') {
        writeNewsCategoryColumn({ item, getAll, run })
        storage = 'translations+news_categories'
      }

      const contentId = item.id === undefined || item.id === null || item.id === '' ? null : item.id
      const updated = run(`
        UPDATE translations
        SET original_text = ?,
            translated_text = ?,
            is_manual = 1,
            updated_at = CURRENT_TIMESTAMP
        WHERE language_code = ?
          AND content_type = ?
          AND content_id IS ?
          AND content_field = ?
      `, [item.originalText, item.translatedText, item.lang, item.type, contentId, item.field])

      if (!updated?.changes) {
        run(`
          INSERT INTO translations
            (language_code, content_type, content_id, content_field, original_text, translated_text, is_manual)
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `, [item.lang, item.type, contentId, item.field, item.originalText, item.translatedText])
      }

      if (item.type === 'product_review') {
        reviewSyncs.set(`${item.lang}|${contentId}`, { lang: item.lang, id: contentId })
      }
    }

    saved.push({
      lang: item.lang,
      type: item.type,
      id: item.id,
      field: item.field,
      originalText: item.originalText,
      translatedText: item.translatedText,
      isManual: true,
      storage
    })
  }

  for (const review of reviewSyncs.values()) {
    try {
      syncReview({
        reviewId: review.id,
        lang: review.lang,
        getOne,
        getAll,
        run
      })
    } catch (error) {
      logger?.warn?.(`[manual-translations] review sync failed for ${review.id}/${review.lang}: ${error?.message || error}`)
    }
  }

  return { success: true, saved: saved.length, items: saved }
}

export function listManualTranslationItems({
  query = {},
  pages,
  getAll,
  getOne,
  getSeoCopyRows = null
}) {
  const typeInput = query.type || query.scope
  const scope = resolveTranslationScope(typeInput)
  if (!scope) {
    throw apiError('type or scope is required and must be a supported translation scope', 'unsupported_type')
  }

  const lang = query.lang ? String(query.lang).trim().toLowerCase() : ''
  if (lang) {
    const language = getOne('SELECT code FROM languages WHERE code = ?', [lang])
    if (!language) throw apiError(`language ${lang} not found`, 'language_not_found')
  }

  const catalog = buildTranslationCatalog(pages, scope.pageKey)
  let items = catalog.items
  if (scope.contentType) items = items.filter(item => item.type === scope.contentType)
  if (query.id !== undefined && query.id !== '') {
    items = items.filter(item => String(item.id) === String(query.id))
  }

  const translationMap = new Map()
  if (lang && items.length) {
    const contentTypes = [...new Set(items.map(item => item.type))]
    const placeholders = contentTypes.map(() => '?').join(',')
    const rows = getAll(
      `SELECT content_type, content_id, content_field, translated_text, is_manual
         FROM translations
        WHERE language_code = ? AND content_type IN (${placeholders})`,
      [lang, ...contentTypes]
    )
    for (const row of rows) {
      const idKey = row.content_id === null || row.content_id === undefined ? '' : String(row.content_id)
      translationMap.set(`${row.content_type}|${idKey}|${row.content_field}`, row)
    }
  }

  const seoCopyMap = new Map()
  if (lang && items.some(item => item.type === 'language_seo_copy')) {
    const rows = typeof getSeoCopyRows === 'function'
      ? getSeoCopyRows(lang)
      : getAll('SELECT page_key, title, description, is_manual FROM language_seo_copy WHERE language_code = ?', [lang])
    for (const row of rows) seoCopyMap.set(String(row.page_key), row)
  }

  const search = String(query.search || '').trim().toLowerCase()
  const missingOnly = query.missingOnly === '1' || query.missingOnly === 'true' || query.missingOnly === true
  const filtered = []

  for (const item of items) {
    const haystack = `${item.itemName} ${item.type} ${item.id}`.toLowerCase()
    const sourceHaystack = [...item.fields.values()].join(' ').toLowerCase()
    if (search && !haystack.includes(search) && !sourceHaystack.includes(search)) continue

    const fields = []
    for (const [field, source] of item.fields.entries()) {
      let translatedText = ''
      let translated = false
      let isManual = false

      if (item.type === 'language_seo_copy') {
        const row = seoCopyMap.get(String(item.id))
        if (row) {
          translatedText = field === 'title' ? (row.title || '') : field === 'description' ? (row.description || '') : ''
          isManual = Number(row.is_manual) === 1
          translated = Boolean(translatedText)
        }
      } else if (lang) {
        const idKey = item.id === null || item.id === undefined ? '' : String(item.id)
        const row = translationMap.get(`${item.type}|${idKey}|${field}`)
        if (row) {
          translatedText = row.translated_text || ''
          isManual = Number(row.is_manual) === 1
          translated = Boolean(translatedText)
        }
      }

      if (missingOnly && translated) continue
      fields.push({ field, source, translatedText, translated, isManual })
    }

    if (missingOnly && !fields.length) continue
    filtered.push({ type: item.type, id: item.id, itemName: item.itemName, fields })
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
  const limit = Math.min(200, Math.max(1, Number.parseInt(query.limit, 10) || 50))
  const totalFields = filtered.reduce((sum, item) => sum + item.fields.length, 0)
  const pagedItems = filtered.slice((page - 1) * limit, page * limit)

  return {
    type: typeInput,
    scope: scope.pageKey,
    lang: lang || null,
    total: filtered.length,
    totalFields,
    page,
    limit,
    items: pagedItems
  }
}
