import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import Database from 'better-sqlite3'
import {
  auditTitle,
  auditDescription,
  auditSlug,
  sanitizeSeoPatch,
  buildFallbackSeo,
  buildDuplicateGroups,
  slugifySeo,
  normalizeKeywords,
  stripHtml
} from '../server/services/seoAuditCore.js'
import { extractJson, resolveAiChannel, channelModel } from '../server/services/aiClient.js'
import {
  auditSeoContent,
  optimizeSeoWithAi,
  dedupeSeoWithAi,
  loadSeoRecords
} from '../server/services/aiSeoService.js'

function makeDb() {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE company (id INTEGER PRIMARY KEY, name TEXT, name_en TEXT);
    CREATE TABLE news (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, title_en TEXT, slug TEXT UNIQUE,
      summary TEXT, summary_en TEXT, content TEXT, content_zh TEXT,
      seo_title TEXT, seo_description TEXT, seo_keywords TEXT,
      status INTEGER DEFAULT 1, category_id INTEGER, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, name_en TEXT, slug TEXT UNIQUE,
      description TEXT, description_en TEXT,
      seo_title TEXT, seo_description TEXT, seo_keywords TEXT,
      status INTEGER DEFAULT 1, category_id INTEGER, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE content_redirects (
      id INTEGER PRIMARY KEY AUTOINCREMENT, content_type TEXT NOT NULL, old_slug TEXT NOT NULL,
      new_slug TEXT NOT NULL, reason TEXT DEFAULT 'duplicate', created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(content_type, old_slug)
    );
    CREATE TABLE ai_channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, api_url TEXT, api_key TEXT,
      models TEXT, is_default INTEGER DEFAULT 0, default_model TEXT
    );
  `)
  db.prepare('INSERT INTO company (id, name, name_en) VALUES (1, ?, ?)').run('山东日海钢铁', 'SUNSEA STEEL CO., LIMITED')
  db.prepare('INSERT INTO ai_channels (name, api_url, api_key, models, is_default, default_model) VALUES (?,?,?,?,1,?)')
    .run('test', 'https://ai.example.com/v1', 'sk-test', '["gpt-test"]', 'gpt-test')
  return db
}

function depsFromDb(db, httpRequest) {
  return {
    getAll: (sql, params = []) => db.prepare(sql).all(...params),
    getOne: (sql, params = []) => db.prepare(sql).get(...params),
    run: (sql, params = []) => db.prepare(sql).run(...params),
    httpRequest
  }
}

function mockAi(payload) {
  const calls = []
  const fn = async (url, options, body) => {
    calls.push({ url, options, body })
    return {
      status: 200,
      body: { choices: [{ message: { content: typeof payload === 'string' ? payload : JSON.stringify(payload) } }] }
    }
  }
  fn.calls = calls
  return fn
}

// ── Pure audit helpers ───────────────────────────────────────────────────────

test('auditTitle flags long titles, full legal name and duplicates brand', () => {
  const long = 'Galvanized Steel Coil Supplier in China - Sunsea Steel Co., Limited'
  const res = auditTitle(long, { companyName: 'SUNSEA STEEL CO., LIMITED', truncate: true })
  assert.ok(res.length <= 60)
  assert.ok(res.issues.includes('title_too_long'))
  assert.ok(res.issues.includes('title_full_legal_name'))
  const short = auditTitle('PPGI Steel Coil | SUNSEA STEEL', { companyName: 'SUNSEA STEEL' })
  assert.equal(short.ok, true)
  assert.equal(short.value, 'PPGI Steel Coil | SUNSEA STEEL')
})

test('auditDescription enforces 120-160 chars', () => {
  assert.deepEqual(auditDescription('').issues, ['description_empty'])
  assert.ok(auditDescription('Too short description').issues.includes('description_too_short'))
  const ok = 'x'.repeat(140)
  assert.equal(auditDescription(ok).ok, true)
  assert.ok(auditDescription('y'.repeat(170)).issues.includes('description_too_long'))
})

test('auditSlug detects uppercase, invalid chars and duplicate suffixes', () => {
  assert.deepEqual(auditSlug('galvanized-steel-coil').issues, [])
  assert.ok(auditSlug('Galvanized-Steel').issues.includes('slug_uppercase'))
  assert.ok(auditSlug('galvanized_steel_coil').issues.includes('slug_invalid_chars'))
  assert.ok(auditSlug('galvanized-steel-coil-2025-2').issues.includes('slug_duplicate_suffix'))
  // a year alone is part of the topic and must not be treated as duplicate
  assert.deepEqual(auditSlug('galvanized-steel-coil-2025').issues, [])
  assert.ok(auditSlug('').issues.includes('slug_empty'))
})

test('slugifySeo and normalizeKeywords produce clean values', () => {
  assert.equal(slugifySeo('Galvanized Steel Coil — PPGI & PPGL (2025)!'), 'galvanized-steel-coil-ppgi-ppgl-2025')
  assert.equal(slugifySeo('  '), '')
  assert.equal(normalizeKeywords('Steel, steel , PPGI,  PPGI , GI'), 'Steel, PPGI, GI')
  assert.equal(stripHtml('<p>Hello <b>world</b></p><script>x</script>'), 'Hello world')
})

test('sanitizeSeoPatch clamps AI output to title/description/slug rules', () => {
  const fallback = buildFallbackSeo({
    title_en: 'Galvanized Steel Coil GI Coil Manufacturer',
    summary_en: 'Hot dipped galvanized steel coil with zinc coating 30-275 g/m2 for roofing and construction.'
  }, { companyName: 'SUNSEA STEEL' })
  const patch = sanitizeSeoPatch({
    seo_title: 'Super Long AI Title About Galvanized Steel Coil Products For Construction Projects | SUNSEA STEEL CO., LIMITED',
    seo_description: 'Short desc',
    seo_keywords: 'gi coil, gi coil, galvanized coil',
    slug: 'Galvanized Steel Coil-2'
  }, fallback, { companyName: 'SUNSEA STEEL' })
  assert.ok(patch.seo_title.length <= 60)
  assert.ok(!/Co\.,?\s*Limited/i.test(patch.seo_title))
  assert.ok(patch.seo_description.length <= 160)
  assert.ok(patch.seo_description.length >= 100)
  assert.equal(patch.seo_keywords, 'gi coil, galvanized coil')
  // duplicate-suffix slug must be rejected
  assert.equal(patch.slug, undefined)

  const good = sanitizeSeoPatch({
    seo_title: 'Galvanized Steel Coil - GI Coil Supplier',
    seo_description: 'Hot-dipped galvanized steel coil (GI) with zinc coating 30-275 g/m2, thickness 0.12-6mm, used for roofing, purlins and construction. Factory direct export from China.',
    seo_keywords: 'gi coil, galvanized steel coil',
    slug: 'galvanized-steel-coil-supplier'
  }, fallback, { companyName: 'SUNSEA STEEL' })
  assert.equal(good.seo_title, 'Galvanized Steel Coil - GI Coil Supplier | SUNSEA STEEL')
  assert.equal(good.slug, 'galvanized-steel-coil-supplier')
  assert.ok(good.seo_description.length >= 120 && good.seo_description.length <= 160)
})

test('extractJson handles fenced and raw JSON; channel resolution works', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(extractJson('Here you go: {"a":2} thanks'), { a: 2 })
  assert.equal(extractJson('not json'), null)
  const db = makeDb()
  const channel = resolveAiChannel((sql, p) => db.prepare(sql).get(...(p || [])), null)
  assert.equal(channel.name, 'test')
  assert.equal(channelModel(channel), 'gpt-test')
  assert.equal(channelModel(channel, 'custom-model'), 'custom-model')
})

// ── Duplicate grouping ──────────────────────────────────────────────────────

test('buildDuplicateGroups groups by slug base and normalized title, keeps year slugs apart', () => {
  const records = [
    { type: 'news', id: 1, slug: 'galvanized-steel-coil-mexico-2025', title_en: 'Galvanized Steel Coil in Mexico', status: 1 },
    { type: 'news', id: 2, slug: 'galvanized-steel-coil-mexico-2025-2', title_en: 'Galvanized Steel Coil in Mexico', status: 1 },
    { type: 'news', id: 3, slug: 'galvanized-steel-coil-mexico-2025-3', title_en: 'Galvanized Steel Coil in Mexico', status: 1 },
    { type: 'news', id: 4, slug: 'galvanized-steel-coil-mexico-2024', title_en: 'Galvanized Steel Coil in Mexico 2024', status: 1 },
    { type: 'news', id: 5, slug: 'unique-topic', title_en: 'Something Else Entirely', status: 1 }
  ]
  const groups = buildDuplicateGroups(records)
  assert.ok(groups.length >= 1)
  const slugGroup = groups.find(g => g.reason === 'slug-base' && g.key === 'galvanized-steel-coil-mexico-2025')
  assert.ok(slugGroup)
  assert.equal(slugGroup.items.length, 3)
  // earliest clean slug is the suggested keeper
  assert.equal(slugGroup.suggestedKeeperId, 1)
  // id 4 (different year) and id 5 are not part of the group
  assert.ok(!slugGroup.items.some(i => i.id === 4 || i.id === 5))
})

// ── Service: audit ──────────────────────────────────────────────────────────

function seedNews(db) {
  const ins = db.prepare(`INSERT INTO news (title, title_en, slug, summary, summary_en, content, seo_title, seo_description, seo_keywords, status, category_id, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  ins.run('镀锌卷墨西哥', 'Galvanized Steel Coil in Mexico', 'galvanized-steel-coil-mexico-2025',
    'summary', 'Galvanized steel coil guide for Mexico buyers.', '<p>Body text about galvanized steel coil.</p>',
    'Galvanized Steel Coil Mexico - Sunsea Steel Co., Limited', 'Too short', '', 1, 1, '2025-01-10 08:00:00', '2025-01-10 08:00:00')
  ins.run('镀锌卷墨西哥2', 'Galvanized Steel Coil in Mexico', 'galvanized-steel-coil-mexico-2025-2',
    'summary', 'Duplicate copy of the Mexico guide.', '<p>Body text about galvanized steel coil.</p>',
    '', '', '', 1, 1, '2025-02-11 08:00:00', '2025-02-11 08:00:00')
  ins.run('彩涂卷', 'PPGI Steel Coil Guide', 'PPGI_Steel_Coil',
    'summary', 'PPGI is pre-painted galvanized iron used for roofing and wall panels worldwide.',
    '<p>PPGI content.</p>', '', '', '', 1, 1, '2025-03-01 08:00:00', '2025-03-01 08:00:00')
}

test('auditSeoContent reports title/description/slug/keyword issues and duplicate groups', () => {
  const db = makeDb()
  seedNews(db)
  const report = auditSeoContent(depsFromDb(db), { types: ['news'] })
  assert.equal(report.summary.news.total, 3)
  assert.equal(report.summary.news.needs_optimization, 3)
  const first = report.items.find(i => i.id === 1)
  assert.ok(first.issues.title.includes('title_full_legal_name'))
  assert.ok(first.issues.description.includes('description_too_short'))
  assert.ok(first.issues.keywords.includes('keywords_empty'))
  const third = report.items.find(i => i.id === 3)
  assert.ok(third.issues.slug.includes('slug_uppercase'))
  assert.ok(report.summary.duplicate_groups >= 1)
  assert.ok(report.duplicateGroups.some(g => g.items.length === 2))
})

// ── Service: AI optimize ────────────────────────────────────────────────────

test('optimizeSeoWithAi dry-run returns validated proposals without touching DB', async () => {
  const db = makeDb()
  seedNews(db)
  const httpRequest = mockAi({
    seo_title: 'Galvanized Steel Coil Mexico | SUNSEA STEEL CO., LIMITED',
    seo_description: 'Buy hot-dipped galvanized steel coil (GI) in Mexico: zinc 30-275 g/m2, thickness 0.12-6mm, roofing and construction grades. Factory direct export.',
    seo_keywords: 'galvanized steel coil, gi coil, steel coil mexico',
    slug: 'galvanized-steel-coil-mexico-guide'
  })
  const result = await optimizeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: false, types: ['news'], limit: 10
  })
  assert.equal(result.dry_run, true)
  assert.equal(result.applied, false)
  assert.ok(result.results.length >= 1)
  const r = result.results.find(x => x.id === 1)
  assert.equal(r.ai_used, true)
  assert.ok(r.after.seo_title.length <= 60)
  assert.ok(!/Co\.,?\s*Limited/i.test(r.after.seo_title))
  assert.ok(r.after.seo_description.length >= 120 && r.after.seo_description.length <= 160)
  assert.ok(r.changed_fields.includes('seo_title'))
  assert.equal(r.applied, false)
  // database untouched
  const row = db.prepare('SELECT * FROM news WHERE id = 1').get()
  assert.equal(row.seo_title, 'Galvanized Steel Coil Mexico - Sunsea Steel Co., Limited')
  assert.equal(httpRequest.calls.length, result.processed)
  assert.equal(httpRequest.calls[0].body.model, 'gpt-test')
})

test('optimizeSeoWithAi apply writes fields and records a 301 redirect when slug changes', async () => {
  const db = makeDb()
  seedNews(db)
  const httpRequest = mockAi({
    seo_title: 'Galvanized Steel Coil Mexico - GI Coil Supplier',
    seo_description: 'Hot-dipped galvanized steel coil for Mexico buyers: zinc coating 30-275 g/m2, thickness 0.12-6mm, roofing and construction grades. Direct factory export.',
    seo_keywords: 'galvanized steel coil mexico, gi coil, galvanized coil',
    slug: 'galvanized-steel-coil-mexico'
  })
  const result = await optimizeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: true, types: ['news'], ids: [1]
  })
  const r = result.results[0]
  assert.equal(r.applied, true)
  const row = db.prepare('SELECT * FROM news WHERE id = 1').get()
  assert.ok(row.seo_title.length <= 60)
  assert.equal(row.seo_title, 'Galvanized Steel Coil Mexico - GI Coil Supplier')
  assert.equal(row.slug, 'galvanized-steel-coil-mexico')
  const redirect = db.prepare("SELECT * FROM content_redirects WHERE content_type='news' AND old_slug='galvanized-steel-coil-mexico-2025'").get()
  assert.equal(redirect.new_slug, 'galvanized-steel-coil-mexico')
  assert.equal(redirect.reason, 'ai-slug-optimized')
})

test('optimizeSeoWithAi rejects an AI slug that collides with another record', async () => {
  const db = makeDb()
  seedNews(db)
  db.prepare(`INSERT INTO news (title, title_en, slug, summary, summary_en, content, status) VALUES (?,?,?,?,?,?,1)`)
    .run('other', 'Other Article', 'galvanized-steel-coil', 's', 's', '<p>x</p>')
  const httpRequest = mockAi({
    seo_title: 'Galvanized Steel Coil Mexico - GI Coil Supplier',
    seo_description: 'Hot-dipped galvanized steel coil for Mexico buyers: zinc coating 30-275 g/m2, thickness 0.12-6mm, roofing and construction grades. Direct factory export.',
    seo_keywords: 'galvanized steel coil mexico, gi coil',
    slug: 'galvanized-steel-coil'
  })
  const result = await optimizeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: true, types: ['news'], ids: [1]
  })
  const r = result.results[0]
  assert.equal(r.slug_conflict, 'galvanized-steel-coil')
  assert.equal(r.after.slug, 'galvanized-steel-coil-mexico-2025')
  const row = db.prepare('SELECT slug FROM news WHERE id = 1').get()
  assert.equal(row.slug, 'galvanized-steel-coil-mexico-2025')
})

test('optimizeSeoWithAi falls back to deterministic values when AI fails', async () => {
  const db = makeDb()
  seedNews(db)
  const httpRequest = async () => ({ status: 500, body: { error: { message: 'boom' } } })
  const result = await optimizeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: false, types: ['news'], ids: [3]
  })
  const r = result.results[0]
  assert.equal(r.ai_used, false)
  assert.ok(r.error)
  assert.ok(r.after.seo_title.length <= 60)
  assert.ok(r.after.seo_description.length > 0)
  assert.equal(result.errors.length, 1)
})

// ── Service: AI duplicate remediation ───────────────────────────────────────

test('dedupeSeoWithAi dry-run uses AI keeper choice and does not modify data', async () => {
  const db = makeDb()
  seedNews(db)
  const httpRequest = mockAi({ is_duplicate: true, keeper_id: 1, reason: 'same Mexico guide' })
  const result = await dedupeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: false, useAi: true, types: ['news']
  })
  assert.equal(result.dry_run, true)
  assert.ok(result.groups.length >= 1)
  const g = result.groups.find(x => x.items.some(i => i.id === 1) && x.items.some(i => i.id === 2))
  assert.equal(g.keeper.id, 1)
  assert.equal(g.ai_used, true)
  assert.equal(g.duplicates.length, 1)
  assert.equal(g.duplicates[0].action, 'unpublish')
  assert.equal(g.duplicates[0].applied, false)
  assert.equal(db.prepare('SELECT status FROM news WHERE id = 2').get().status, 1)
  assert.equal(db.prepare('SELECT COUNT(*) c FROM content_redirects').get().c, 0)
})

test('dedupeSeoWithAi apply redirects and unpublishes duplicates; fallback works when AI fails', async () => {
  const db = makeDb()
  seedNews(db)
  // AI fails -> deterministic keeper (earliest clean slug = id 1)
  const failing = async () => ({ status: 500, body: 'error' })
  const result = await dedupeSeoWithAi(depsFromDb(db, failing), {
    apply: true, useAi: true, action: 'unpublish', types: ['news']
  })
  const g = result.groups.find(x => x.items.some(i => i.id === 1) && x.items.some(i => i.id === 2))
  assert.equal(g.keeper.id, 1)
  assert.equal(g.ai_used, false)
  assert.ok(g.explanation.includes('AI 检测失败'))
  const dup = db.prepare('SELECT status FROM news WHERE id = 2').get()
  assert.equal(dup.status, 0)
  const redirect = db.prepare("SELECT * FROM content_redirects WHERE content_type='news' AND old_slug='galvanized-steel-coil-mexico-2025-2'").get()
  assert.equal(redirect.new_slug, 'galvanized-steel-coil-mexico-2025')
  assert.equal(redirect.reason, 'ai-duplicate')
  assert.ok(result.summary.unpublished >= 1)
  assert.ok(result.summary.redirected >= 1)
})

test('dedupeSeoWithAi respects AI is_duplicate=false (no changes)', async () => {
  const db = makeDb()
  seedNews(db)
  const httpRequest = mockAi({ is_duplicate: false, keeper_id: 1, reason: 'different topics' })
  const result = await dedupeSeoWithAi(depsFromDb(db, httpRequest), {
    apply: true, useAi: true, action: 'unpublish', types: ['news']
  })
  const g = result.groups.find(x => x.items.some(i => i.id === 1) && x.items.some(i => i.id === 2))
  assert.equal(g.is_duplicate, false)
  assert.equal(g.duplicates[0].action, 'none')
  assert.equal(db.prepare('SELECT status FROM news WHERE id = 2').get().status, 1)
  assert.equal(db.prepare('SELECT COUNT(*) c FROM content_redirects').get().c, 0)
})

// ── Wiring checks (routes registered) ───────────────────────────────────────

test('seo routes register AI audit/optimize/duplicates endpoints behind auth', () => {
  const src = fs.readFileSync(new URL('../server/routes/seo.js', import.meta.url), 'utf8')
  assert.match(src, /router\.post\('\/ai\/audit', authMiddleware/)
  assert.match(src, /router\.post\('\/ai\/optimize', authMiddleware/)
  assert.match(src, /router\.post\('\/ai\/duplicates', authMiddleware/)
})

