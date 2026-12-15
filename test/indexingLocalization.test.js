import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  isNewsLocalized,
  isProductLocalized,
  localizedLangsForItem
} from '../server/services/indexingPolicy.js'
import {
  slugBase,
  isDuplicateSuffixedSlug,
  findDuplicateBySlugBase,
  getSlugRedirect,
  saveSlugRedirect
} from '../server/services/contentDedupe.js'

// ── zh localization detection ────────────────────────────────────────────────
test('English-only news article is NOT treated as localized for zh', () => {
  const article = {
    title: 'Choosing PPGI vs PPGL? How Do Paint Systems Decide Lifespan?',
    content: '<p>Ever wondered why two roofs look different after three years?</p>',
    title_en: 'Choosing PPGI vs PPGL? How Do Paint Systems Decide Lifespan?'
  }
  assert.equal(isNewsLocalized(article, 'en'), true)
  assert.equal(isNewsLocalized(article, 'zh'), false)
  assert.equal(isNewsLocalized(article, 'es'), false)
})

test('natively Chinese news article is localized for zh', () => {
  const article = { title: '如何选择 PPGI 彩涂卷的 RAL 颜色', content: '<p>本文介绍彩涂卷颜色选择方法。</p>' }
  assert.equal(isNewsLocalized(article, 'zh'), true)
})

test('zh translation injected into _zh fields counts as localized', () => {
  const article = {
    title: 'English title',
    content: 'English body',
    title_zh: '中文标题',
    content_zh: '中文正文'
  }
  assert.equal(isNewsLocalized(article, 'zh'), true)
})

test('secondary locale requires both title and content translation', () => {
  assert.equal(isNewsLocalized({ title_es: 'Título', content_es: '<p>Texto</p>' }, 'es'), true)
  assert.equal(isNewsLocalized({ title_es: 'Título' }, 'es'), false)
  assert.equal(isProductLocalized({ name_es: 'Bobina', description_es: 'Desc' }, 'es'), true)
  assert.equal(isProductLocalized({ name_es: 'Bobina' }, 'es'), false)
})

test('English-only product is not localized for zh; Chinese product is', () => {
  assert.equal(isProductLocalized({ name: 'GI Steel Coil', description: 'Hot dip galvanized coil' }, 'zh'), false)
  assert.equal(isProductLocalized({ name: '镀锌钢卷', description: '热镀锌钢卷，用于屋面板' }, 'zh'), true)
  assert.equal(isProductLocalized({ name: 'GI', description: 'x', name_zh: '镀锌钢卷', description_zh: '热镀锌钢卷' }, 'zh'), true)
})

test('localizedLangsForItem drops zh when the item has no Chinese content', () => {
  const ready = ['en', 'zh', 'es', 'fr', 'ar']
  const noZh = localizedLangsForItem(ready, new Set(['es']), false)
  assert.equal(noZh.has('zh'), false)
  assert.equal(noZh.has('es'), true)
  assert.equal(noZh.has('fr'), false)
  assert.equal(noZh.has('en'), true)

  const withZh = localizedLangsForItem(ready, new Set(['zh', 'es']), true)
  assert.equal(withZh.has('zh'), true)
  assert.equal(withZh.has('es'), true)

  // ready-language filter still applies
  const limited = localizedLangsForItem(['en'], new Set(['es']), true)
  assert.deepEqual([...limited], ['en'])
})

// ── slug base / duplicate detection ──────────────────────────────────────────
test('slugBase strips -2/-3 counters and timestamps but keeps years', () => {
  assert.equal(slugBase('galvanized-steel-coil-in-mexico-2025'), 'galvanized-steel-coil-in-mexico-2025')
  assert.equal(slugBase('galvanized-steel-coil-in-mexico-2025-2'), 'galvanized-steel-coil-in-mexico-2025')
  assert.equal(slugBase('galvanized-steel-coil-in-mexico-2025-3'), 'galvanized-steel-coil-in-mexico-2025')
  assert.equal(slugBase('my-post-1779693846334'), 'my-post')
  assert.equal(isDuplicateSuffixedSlug('galvanized-steel-coil-in-mexico-2025-2'), true)
  assert.equal(isDuplicateSuffixedSlug('galvanized-steel-coil-in-mexico-2025'), false)
})

test('findDuplicateBySlugBase finds the original article for a -2/-3 slug', () => {
  const rows = [
    { id: 1, slug: 'galvanized-steel-coil-in-mexico-2025', status: 1, title_en: 'Mexico GI' },
    { id: 2, slug: 'galvanized-steel-coil-in-mexico-2025-2', status: 1, title_en: 'Mexico GI copy' },
    { id: 3, slug: 'galvalume-steel-coil-in-mexico-2025', status: 1, title_en: 'Mexico GL' }
  ]
  const fakeGetAll = (sql, params) => {
    const [exact, like] = params
    const prefix = like.replace(/%$/, '')
    return rows.filter(r => r.slug === exact || r.slug.startsWith(prefix))
  }
  const dup = findDuplicateBySlugBase(fakeGetAll, 'news', 'galvanized-steel-coil-in-mexico-2025-3')
  assert.equal(dup.id, 1)
  // Different topic with a similar prefix must not match the GI article
  assert.equal(findDuplicateBySlugBase(fakeGetAll, 'news', 'galvalume-steel-coil-in-mexico-2025').id, 3)
  // Unknown table is rejected
  assert.equal(findDuplicateBySlugBase(fakeGetAll, 'users', 'admin'), null)
})

// ── redirect store ───────────────────────────────────────────────────────────
test('slug redirects can be saved and read back', () => {
  const store = new Map()
  const fakeRun = (sql, params) => {
    const [type, oldSlug, newSlug, reason] = params
    store.set(`${type}:${oldSlug}`, { new_slug: newSlug, reason })
  }
  const fakeGetOne = (sql, params) => store.get(`${params[0]}:${params[1]}`) || undefined
  assert.equal(saveSlugRedirect(fakeRun, 'news', 'old-dup', 'canonical', 'duplicate'), true)
  assert.equal(getSlugRedirect(fakeGetOne, 'news', 'old-dup'), 'canonical')
  assert.equal(getSlugRedirect(fakeGetOne, 'news', 'unknown'), null)
  // Same slug is not a redirect
  assert.equal(saveSlugRedirect(fakeRun, 'news', 'same', 'same'), false)
})

// ── wiring checks ────────────────────────────────────────────────────────────
test('SSR router honours content_redirects and localizes zh per item', () => {
  const server = fs.readFileSync('server/index.js', 'utf8')
  assert.match(server, /getSlugRedirect\(getOne, 'news', slug\)/)
  assert.match(server, /getSlugRedirect\(getOne, 'product', slug\)/)
  assert.match(server, /if \(lang !== 'en' && !isNewsLocalized\(article, lang\)\) forceNoindex = true/)
  assert.match(server, /if \(lang !== 'en' && !isProductLocalized\(product, lang\)\) forceNoindex = true/)
  assert.doesNotMatch(server, /const hasRealTranslation = !!article/)
})

test('sitemap drops zh for items without Chinese content', () => {
  const sitemap = fs.readFileSync('server/routes/sitemap.js', 'utf8')
  assert.match(sitemap, /localizedLangsForItem\(readyLangs, localized, isNewsLocalized\(n, 'zh'\)\)/)
  assert.match(sitemap, /localizedLangsForItem\(readyLangs, localized, isProductLocalized\(p, 'zh'\)\)/)
  const db = fs.readFileSync('server/db.js', 'utf8')
  assert.match(db, /CREATE TABLE IF NOT EXISTS content_redirects/)
})

test('news creation APIs reject same-topic duplicates unless allow_duplicate is set', () => {
  const news = fs.readFileSync('server/routes/news.js', 'utf8')
  assert.match(news, /findDuplicateBySlugBase\(getAll, 'news', cleanSlug\)/)
  assert.match(news, /allow_duplicate/)
  assert.match(news, /res\.status\(409\)/)
  const external = fs.readFileSync('server/routes/external-api.js', 'utf8')
  assert.match(external, /findDuplicateBySlugBase\(getAll, 'news', finalSlug\)/)
  const autoPost = fs.readFileSync('server/routes/ai-auto-post.js', 'utf8')
  assert.match(autoPost, /findDuplicateBySlugBase\(getAll, 'news', topicSlug\)/)
})
