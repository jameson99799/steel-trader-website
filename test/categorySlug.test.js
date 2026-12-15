import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import Database from 'better-sqlite3'
import { slugifyCategory, nextUniqueCategorySlug, stripLegacyCategorySuffix } from '../server/services/categorySlug.js'
import { REDIRECT_TYPES, getSlugRedirect, saveSlugRedirect } from '../server/services/contentDedupe.js'

function makeDb() {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, name_en TEXT, slug TEXT);
    CREATE TABLE content_redirects (
      id INTEGER PRIMARY KEY AUTOINCREMENT, content_type TEXT NOT NULL, old_slug TEXT NOT NULL,
      new_slug TEXT NOT NULL, reason TEXT DEFAULT 'duplicate', created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(content_type, old_slug)
    );
  `)
  return db
}

const getOneFrom = db => (sql, params = []) => db.prepare(sql).get(...params)

test('slugifyCategory produces clean slugs without id suffixes', () => {
  assert.equal(slugifyCategory('Galvanized Steel Coil'), 'galvanized-steel-coil')
  assert.equal(slugifyCategory('  Prepainted Galvalume Steel Coil (PPGL) '), 'prepainted-galvalume-steel-coil-ppgl')
  assert.equal(slugifyCategory('镀锌钢卷 Galvanized'), 'galvanized')
  assert.equal(slugifyCategory(''), 'category')
  const long = slugifyCategory('A'.repeat(80))
  assert.ok(long.length <= 60)
  assert.ok(!/-\d+$/.test(slugifyCategory('Galvanized Steel Coil')))
})

test('nextUniqueCategorySlug only adds a suffix on real collisions', () => {
  const db = makeDb()
  const getOne = getOneFrom(db)
  assert.equal(nextUniqueCategorySlug(getOne, 'galvanized-steel-coil'), 'galvanized-steel-coil')
  db.prepare("INSERT INTO categories (name_en, slug) VALUES ('Galvanized Steel Coil', 'galvanized-steel-coil')").run()
  assert.equal(nextUniqueCategorySlug(getOne, 'galvanized-steel-coil'), 'galvanized-steel-coil-2')
  db.prepare("INSERT INTO categories (name_en, slug) VALUES ('Galvanized Steel Coil 2', 'galvanized-steel-coil-2')").run()
  assert.equal(nextUniqueCategorySlug(getOne, 'galvanized-steel-coil'), 'galvanized-steel-coil-3')
  // excluding the category itself keeps its current slug
  assert.equal(nextUniqueCategorySlug(getOne, 'galvanized-steel-coil', 1), 'galvanized-steel-coil')
})

test('stripLegacyCategorySuffix only strips numeric suffixes', () => {
  assert.equal(stripLegacyCategorySuffix('galvanized-steel-coil-1'), 'galvanized-steel-coil')
  assert.equal(stripLegacyCategorySuffix('galvalume-steel-coil-2'), 'galvalume-steel-coil')
  assert.equal(stripLegacyCategorySuffix('prepainted-galvalume-steel-coil-3'), 'prepainted-galvalume-steel-coil')
  assert.equal(stripLegacyCategorySuffix('galvanized-steel-coil-2025'), null)
  assert.equal(stripLegacyCategorySuffix('galvanized-steel-coil'), null)
  assert.equal(stripLegacyCategorySuffix('-1'), null)
  assert.equal(stripLegacyCategorySuffix(''), null)
})

test('category redirects are stored and resolved via content_redirects', () => {
  assert.ok(REDIRECT_TYPES.includes('category'))
  const db = makeDb()
  const run = (sql, params = []) => db.prepare(sql).run(...params)
  const getOne = getOneFrom(db)
  assert.equal(saveSlugRedirect(run, 'category', 'galvanized-steel-coil-1', 'galvanized-steel-coil', 'category-slug-normalized'), true)
  assert.equal(getSlugRedirect(getOne, 'category', 'galvanized-steel-coil-1'), 'galvanized-steel-coil')
  assert.equal(getSlugRedirect(getOne, 'category', 'unknown-slug'), null)
})

test('renaming a slug back and forth never leaves a redirect loop or chain', () => {
  const db = makeDb()
  const run = (sql, params = []) => db.prepare(sql).run(...params)
  const getOne = getOneFrom(db)
  saveSlugRedirect(run, 'category', 'slug-a', 'slug-b')
  assert.equal(getSlugRedirect(getOne, 'category', 'slug-a'), 'slug-b')
  // rename back: slug-a is active again, so slug-a -> slug-b must be removed
  saveSlugRedirect(run, 'category', 'slug-b', 'slug-a')
  assert.equal(getSlugRedirect(getOne, 'category', 'slug-a'), null)
  assert.equal(getSlugRedirect(getOne, 'category', 'slug-b'), 'slug-a')
  // chain: a -> b then b -> c should collapse a -> c
  saveSlugRedirect(run, 'news', 'a', 'b')
  saveSlugRedirect(run, 'news', 'b', 'c')
  assert.equal(getSlugRedirect(getOne, 'news', 'a'), 'c')
  assert.equal(getSlugRedirect(getOne, 'news', 'b'), 'c')
})

test('categories API creates clean slugs, redirects renames, and exposes normalize-slugs', () => {
  const route = fs.readFileSync(new URL('../server/routes/categories.js', import.meta.url), 'utf8')
  assert.match(route, /nextUniqueCategorySlug\(getOne, slugifyCategory\(name_en \|\| name\)\)/)
  assert.doesNotMatch(route, /slugify\(name_en \|\| name, newId\)/)
  assert.match(route, /saveSlugRedirect\(run, 'category', category\.slug, updatedSlug/)
  assert.match(route, /router\.post\('\/normalize-slugs', authMiddleware/)
  assert.match(route, /saveSlugRedirect\(run, 'category', cat\.slug, base, 'category-slug-normalized'\)/)

  const server = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8')
  assert.match(server, /getSlugRedirect\(getOne, 'category', catSlug\)/)
  assert.match(server, /res\.redirect\(301, `\/\$\{lang\}\/products\/category\/\$\{catRedirect\}\$\{qs\}`\)/)
})
