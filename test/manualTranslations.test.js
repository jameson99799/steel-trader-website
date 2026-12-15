import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import Database from 'better-sqlite3'
import {
  buildTranslationCatalog,
  listManualTranslationItems,
  normalizeManualTranslationPayload,
  resolveTranslationScope,
  saveManualTranslationItems
} from '../server/services/manualTranslations.js'

function createTestDb() {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE languages (
      code TEXT PRIMARY KEY,
      name TEXT,
      status INTEGER DEFAULT 1
    );
    CREATE TABLE translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language_code TEXT NOT NULL,
      content_type TEXT NOT NULL,
      content_id INTEGER,
      content_field TEXT NOT NULL,
      original_text TEXT,
      translated_text TEXT,
      is_manual INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX idx_translations_unique
      ON translations(language_code, content_type, COALESCE(content_id,-1), content_field);
    CREATE TABLE language_seo_copy (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language_code TEXT NOT NULL,
      page_key TEXT NOT NULL,
      title TEXT DEFAULT '',
      description TEXT DEFAULT '',
      is_manual INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(language_code, page_key)
    );
    CREATE TABLE news_categories (
      id INTEGER PRIMARY KEY,
      name TEXT
    );
  `)
  db.prepare('INSERT INTO languages (code, name, status) VALUES (?, ?, 1)').run('es', 'Spanish')
  db.prepare('INSERT INTO languages (code, name, status) VALUES (?, ?, 1)').run('fr', 'French')
  db.prepare('INSERT INTO news_categories (id, name) VALUES (?, ?)').run(2, 'Industry News')
  return db
}

function depsFor(db) {
  return {
    getAll: (sql, params = []) => db.prepare(sql).all(...params),
    getOne: (sql, params = []) => db.prepare(sql).get(...params),
    run: (sql, params = []) => {
      const info = db.prepare(sql).run(...params)
      return { lastInsertRowid: info.lastInsertRowid, changes: info.changes }
    }
  }
}

function fakePages() {
  return {
    news: () => [{
      type: 'news',
      id: 114,
      field: 'seo_combined',
      text: JSON.stringify({
        seo_title: 'Global Metal Roofing Market Trends 2025 | SunSea Steel',
        seo_description: '2025 outlook for the global metal roofing market.'
      }),
      combined: true,
      itemName: 'News 114'
    }],
    ui_texts_static: () => [{
      type: 'ui_text',
      id: 'static',
      field: 'ui_chunk_0',
      text: JSON.stringify({ close: 'Close', productLoadError: 'Failed to load product' }),
      combined: true,
      itemName: 'UI Text batch 1'
    }],
    language_seo_copy: () => [
      { type: 'language_seo_copy', id: 'home', field: 'title', text: 'Home | Company', itemName: 'SEO Title - home' },
      { type: 'language_seo_copy', id: 'home', field: 'description', text: 'Home description', itemName: 'SEO Description - home' }
    ],
    news_categories: () => [{
      type: 'news_category',
      id: 2,
      field: 'name_NC_2',
      text: 'Industry News',
      itemName: 'News Group: Industry News'
    }]
  }
}

test('manual translation payload normalization supports translations, grouped items and single form', () => {
  const fromTranslations = normalizeManualTranslationPayload({
    lang: 'es',
    translations: [
      { type: 'news', id: 114, field: 'seo_title', translatedText: 'Titulo' },
      { lang: 'fr', type: 'news', id: 114, field: 'seo_title', translated_text: 'Titre' }
    ]
  })
  assert.equal(fromTranslations.length, 2)
  assert.equal(fromTranslations[0].lang, 'es')
  assert.equal(fromTranslations[1].lang, 'fr')

  const grouped = normalizeManualTranslationPayload({
    lang: 'es',
    items: [{ type: 'news', id: 114, fields: { seo_title: 'Titulo', seo_description: 'Descripcion' } }]
  })
  assert.equal(grouped.length, 2)
  assert.deepEqual(grouped.map(item => item.field), ['seo_title', 'seo_description'])

  const single = normalizeManualTranslationPayload({
    lang: 'es', type: 'news', id: 114, field: 'seo_title', translatedText: 'Titulo'
  })
  assert.equal(single.length, 1)
  assert.equal(single[0].translatedText, 'Titulo')
})

test('translation scope resolver accepts scopes and content types', () => {
  assert.equal(resolveTranslationScope('news').pageKey, 'news')
  assert.equal(resolveTranslationScope('ui_texts_static').contentType, 'ui_text')
  assert.equal(resolveTranslationScope('product').pageKey, 'products')
  assert.equal(resolveTranslationScope('ral_color').pageKey, 'ral_colors')
  assert.equal(resolveTranslationScope('roofing_profile').pageKey, 'roofing_profiles')
  assert.equal(resolveTranslationScope('language_seo_copy').contentType, 'language_seo_copy')
  assert.equal(resolveTranslationScope('not-a-real-scope'), null)
})

test('catalog expansion flattens combined fields and normalizes name_NC fields', () => {
  const pages = fakePages()
  const news = buildTranslationCatalog(pages, 'news')
  assert.equal(news.items.length, 1)
  assert.equal(news.items[0].fields.get('seo_title'), 'Global Metal Roofing Market Trends 2025 | SunSea Steel')
  assert.equal(news.items[0].fields.get('seo_description'), '2025 outlook for the global metal roofing market.')

  const ui = buildTranslationCatalog(pages, 'ui_texts_static')
  assert.equal(ui.items[0].fields.get('close'), 'Close')
  assert.equal(ui.items[0].fields.get('productLoadError'), 'Failed to load product')

  const categories = buildTranslationCatalog(pages, 'news_categories')
  assert.equal(categories.items[0].fields.get('name'), 'Industry News')
})

test('saveManualTranslationItems writes manual rows and updates existing AI rows', () => {
  const db = createTestDb()
  const deps = depsFor(db)
  const pages = fakePages()
  db.prepare(`
    INSERT INTO translations
      (language_code, content_type, content_id, content_field, original_text, translated_text, is_manual)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run('es', 'news', 114, 'seo_title', 'old source', 'AI old title')

  const result = saveManualTranslationItems({
    body: {
      lang: 'es',
      items: [{
        type: 'news',
        id: 114,
        fields: {
          seo_title: 'Tendencias del mercado de techos metálicos 2025 | SunSea Steel',
          seo_description: 'Perspectivas 2025 del mercado global de techos metálicos.'
        }
      }]
    },
    pages,
    ...deps
  })

  assert.equal(result.success, true)
  assert.equal(result.saved, 2)
  const rows = deps.getAll(
    'SELECT content_field, original_text, translated_text, is_manual FROM translations WHERE language_code = ? ORDER BY content_field',
    ['es']
  )
  assert.equal(rows.length, 2)
  const title = rows.find(row => row.content_field === 'seo_title')
  assert.equal(title.translated_text, 'Tendencias del mercado de techos metálicos 2025 | SunSea Steel')
  assert.equal(title.original_text, 'Global Metal Roofing Market Trends 2025 | SunSea Steel')
  assert.equal(title.is_manual, 1)
  assert.equal(rows.find(row => row.content_field === 'seo_description').is_manual, 1)
})

test('saveManualTranslationItems rejects invalid language, type, field and empty text', () => {
  const db = createTestDb()
  const deps = depsFor(db)
  const pages = fakePages()

  assert.throws(() => saveManualTranslationItems({
    body: {
      translations: [
        { lang: 'en', type: 'news', id: 114, field: 'seo_title', translatedText: 'Title' },
        { lang: 'de', type: 'news', id: 114, field: 'seo_title', translatedText: 'Titel' },
        { lang: 'es', type: 'unknown_scope', id: 114, field: 'seo_title', translatedText: 'Titulo' },
        { lang: 'es', type: 'news', id: 114, field: 'not_a_field', translatedText: 'Texto' },
        { lang: 'es', type: 'news', id: 114, field: 'seo_title', translatedText: '   ' }
      ]
    },
    pages,
    ...deps
  }), error => {
    assert.equal(error.statusCode, 400)
    assert.equal(error.code, 'validation_failed')
    assert.deepEqual(error.details.map(item => item.code), [
      'source_language',
      'language_not_found',
      'unsupported_type',
      'field_not_found',
      'empty_translation'
    ])
    return true
  })

  assert.equal(deps.getAll('SELECT * FROM translations').length, 0)
})

test('language_seo_copy writes preserve the other column and mark the row manual', () => {
  const db = createTestDb()
  const deps = depsFor(db)
  const pages = fakePages()
  const getSeoCopyRows = lang => {
    const rows = deps.getAll(
      'SELECT page_key, title, description FROM language_seo_copy WHERE language_code = ?',
      [lang]
    )
    if (rows.length) return rows
    return [{ page_key: 'home', title: 'Home | Company', description: 'Home description' }]
  }

  saveManualTranslationItems({
    body: { lang: 'es', type: 'language_seo_copy', id: 'home', field: 'title', translatedText: 'Inicio | Empresa' },
    pages,
    ...deps,
    getSeoCopyRows
  })

  let row = deps.getOne('SELECT * FROM language_seo_copy WHERE language_code = ? AND page_key = ?', ['es', 'home'])
  assert.equal(row.title, 'Inicio | Empresa')
  assert.equal(row.description, 'Home description')
  assert.equal(row.is_manual, 1)

  saveManualTranslationItems({
    body: { lang: 'es', type: 'language_seo_copy', id: 'home', field: 'description', translatedText: 'Descripcion de inicio' },
    pages,
    ...deps,
    getSeoCopyRows
  })

  row = deps.getOne('SELECT * FROM language_seo_copy WHERE language_code = ? AND page_key = ?', ['es', 'home'])
  assert.equal(row.title, 'Inicio | Empresa')
  assert.equal(row.description, 'Descripcion de inicio')
  assert.equal(row.is_manual, 1)
})

test('news_category writes both the direct column and the translations table', () => {
  const db = createTestDb()
  const deps = depsFor(db)
  const pages = fakePages()

  const result = saveManualTranslationItems({
    body: { lang: 'es', type: 'news_category', id: 2, field: 'name', translatedText: 'Noticias del sector' },
    pages,
    ...deps
  })

  assert.equal(result.items[0].storage, 'translations+news_categories')
  const category = deps.getOne('SELECT name, name_es FROM news_categories WHERE id = ?', [2])
  assert.equal(category.name_es, 'Noticias del sector')
  const translation = deps.getOne(
    'SELECT * FROM translations WHERE language_code = ? AND content_type = ? AND content_id = ? AND content_field = ?',
    ['es', 'news_category', 2, 'name']
  )
  assert.equal(translation.translated_text, 'Noticias del sector')
  assert.equal(translation.is_manual, 1)
})

test('listManualTranslationItems returns source fields and filters missing translations', () => {
  const db = createTestDb()
  const deps = depsFor(db)
  const pages = fakePages()

  saveManualTranslationItems({
    body: { lang: 'es', type: 'ui_texts_static', id: 'static', field: 'close', translatedText: 'Cerrar' },
    pages,
    ...deps
  })

  const all = listManualTranslationItems({
    query: { type: 'ui_texts_static', lang: 'es' },
    pages,
    ...deps
  })
  assert.equal(all.total, 1)
  assert.equal(all.items[0].fields.length, 2)
  const close = all.items[0].fields.find(field => field.field === 'close')
  assert.equal(close.translatedText, 'Cerrar')
  assert.equal(close.isManual, true)
  assert.equal(close.translated, true)

  const missing = listManualTranslationItems({
    query: { type: 'ui_texts_static', lang: 'es', missingOnly: '1' },
    pages,
    ...deps
  })
  assert.equal(missing.total, 1)
  assert.deepEqual(missing.items[0].fields.map(field => field.field), ['productLoadError'])
})

test('external API exposes manual translation list and write endpoints without replacing AI job routes', () => {
  const source = fs.readFileSync(
    new URL('../server/routes/external-api.js', import.meta.url),
    'utf8'
  )
  assert.ok(source.includes("router.get('/translations/items'"))
  assert.ok(source.includes("router.put('/translations/items'"))
  assert.ok(source.includes("router.post('/translations/items'"))
  assert.ok(source.includes("router.get('/translations/:id'"))
  assert.ok(source.includes('manual_translations'))
  assert.ok(source.includes('saveManualTranslationItems'))
  assert.ok(source.includes('listManualTranslationItems'))
  assert.ok(source.indexOf("router.get('/translations/items'") < source.indexOf("router.get('/translations/:id'"))
})
