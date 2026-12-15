import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  finalizeTitle,
  normalizeBrand,
  SHORT_BRAND,
  TITLE_MAX_LENGTH
} from '../shared/seoTitle.js'
import { getSeoCopy } from '../server/services/seoContent.js'

const COMPANY = 'SUNSEA STEEL CO., LIMITED'

test('legal brand suffix is replaced by the short brand when the base fits', () => {
  const out = finalizeTitle('Galvanized Steel Coil - Z40-Z275 | SUNSEA STEEL CO., LIMITED', { companyName: COMPANY })
  assert.equal(out, 'Galvanized Steel Coil - Z40-Z275 | SUNSEA STEEL')
  assert.ok(out.length <= TITLE_MAX_LENGTH)
})

test('long product titles keep their keywords and never get the brand appended', () => {
  const base = 'Galvanized Steel Coil | Hot Dip GI Coil Z40-Z275 Manufacturer'
  const out = finalizeTitle(`${base} | ${COMPANY}`, { companyName: COMPANY })
  assert.equal(out, base)
  assert.equal(out.includes('CO., LIMITED'), false)
  assert.ok(out.length <= 65)
})

test('brand inside a title is normalized without duplicating the suffix', () => {
  const out = finalizeTitle('About SUNSEA STEEL CO., LIMITED | Steel Coil Manufacturer & Exporter', { companyName: COMPANY })
  assert.equal(out, 'About SUNSEA STEEL | Steel Coil Manufacturer & Exporter')
  assert.ok(out.length <= TITLE_MAX_LENGTH)
  const dup = finalizeTitle('Hot Dip Galvanized Steel Coil HDG | SunSea Steel | SUNSEA STEEL CO., LIMITED', { companyName: COMPANY })
  assert.equal(dup, 'Hot Dip Galvanized Steel Coil HDG | SUNSEA STEEL')
})

test('long news headlines are cut at a word boundary and stay within 60 chars', () => {
  const headline = "Choosing PPGI vs PPGL? How Do Paint Systems and Steel Grades Actually Decide Your Project's Lifespan?"
  const out = finalizeTitle(`${headline} | ${COMPANY}`, { companyName: COMPANY, truncate: true })
  assert.ok(out.length <= TITLE_MAX_LENGTH, `title too long: ${out.length} (${out})`)
  assert.equal(out.includes('CO., LIMITED'), false)
  assert.equal(out.endsWith('?'), false, 'should not end on dangling punctuation')
  assert.equal(/\s/.test(out[out.length - 1]), false)
  // Whole words only: the last word must exist in the original headline
  const lastWord = out.split(' ').pop()
  assert.ok(headline.split(' ').includes(lastWord), `cut mid-word: ${lastWord}`)
  assert.match(out, /^Choosing PPGI vs PPGL/)
})

test('truncate=false keeps long curated titles intact', () => {
  const long = 'A very long curated product title that exceeds sixty characters on purpose'
  assert.equal(finalizeTitle(long, { companyName: COMPANY }), long)
})

test('empty input falls back to the short brand', () => {
  assert.equal(finalizeTitle('', { companyName: COMPANY }), SHORT_BRAND)
  assert.equal(normalizeBrand('SunSea Steel Co., Limited'), SHORT_BRAND)
})

test('category template no longer duplicates "Steel Coil" and stays short after finalizeTitle', () => {
  const copy = getSeoCopy('en')
  assert.equal(copy.productCategory.title, '{category} - Manufacturer & Exporter | {company}')
  const filled = copy.productCategory.title
    .replace('{category}', 'Galvanized Steel Coil')
    .replace('{company}', COMPANY)
  const out = finalizeTitle(filled, { companyName: COMPANY })
  assert.equal(out, 'Galvanized Steel Coil - Manufacturer & Exporter')
  assert.ok(out.length <= TITLE_MAX_LENGTH)
  assert.equal(out.includes('Steel Coil Steel Coil'), false)
  assert.equal(out.includes('CO., LIMITED'), false)
})

test('SSR and client both route titles through finalizeTitle', () => {
  const server = fs.readFileSync('server/index.js', 'utf8')
  assert.match(server, /finalizeTitle\(pageTitle, \{ companyName, truncate: true \}\)/)
  const router = fs.readFileSync('src/router/index.js', 'utf8')
  assert.match(router, /finalizeTitle\(title, \{ companyName: baseTitle, truncate: true \}\)/)
  for (const file of ['src/views/Products.vue', 'src/views/News.vue', 'src/views/ProductDetail.vue', 'src/views/NewsDetail.vue']) {
    const src = fs.readFileSync(file, 'utf8')
    assert.match(src, /shared\/seoTitle\.js/, `${file} must import shared/seoTitle.js`)
    assert.match(src, /finalizeTitle\(/, `${file} must call finalizeTitle`)
  }
})
