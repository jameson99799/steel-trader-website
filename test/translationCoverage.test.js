import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
const translationSource = read('../server/routes/translation.js')
const dailyPriceRoute = read('../server/routes/daily-price.js')
const externalApi = read('../server/routes/external-api.js')

const hasKey = (source, key) =>
  new RegExp(`(?:["']${key}["']|\\b${key})\\s*:`).test(source)

test('UI texts used by the RAL picker / lightbox / futures / daily price views are in the AI UI scope', () => {
  const files = [
    '../src/components/RalColorPicker.vue',
    '../src/components/RalColorLightbox.vue',
    '../src/views/RalColors.vue',
    '../src/views/RoofingProfiles.vue',
    '../src/views/DailyPrice.vue',
    '../src/views/FuturesPrice.vue',
    '../src/views/ProductDetail.vue'
  ]
  const keys = new Set()
  for (const file of files) {
    const src = read(file)
    for (const m of src.matchAll(/\bt\('([A-Za-z0-9_]+)'/g)) keys.add(m[1])
  }
  const missing = [...keys].filter(k => !hasKey(translationSource, k))
  assert.deepEqual(missing, [], `keys missing from translation.js UI text dictionaries: ${missing.join(', ')}`)
})

test('daily_price AI scope collects every panel field stored in the panels JSON', () => {
  // Modern entries keep GI / GL / CRC / PPGI / PPGL sheets inside `panels` JSON
  assert.match(translationSource, /SELECT id, publish_date, panels, gi_product_name/)
  assert.match(translationSource, /JSON\.parse\(post\.panels\)/)
  assert.match(translationSource, /\['productName', 'product_name'\]/)
  assert.match(translationSource, /\['spangle', 'spangle'\]/)
  assert.match(translationSource, /\['coating', 'coating'\]/)
  assert.match(translationSource, /\['coilWeight', 'coil_weight'\]/)
  assert.match(translationSource, /push\(`\$\{key\}_\$\{suffix\}`, panel\[prop\]/)
  // legacy gi_/gl_ columns remain supported
  assert.match(translationSource, /push\('gi_product_name', post\.gi_product_name/)
  assert.match(translationSource, /push\('gl_product_name', post\.gl_product_name/)
})

test('public daily-price API applies the collected panel translations', () => {
  assert.match(dailyPriceRoute, /productName: 'product_name'/)
  assert.match(dailyPriceRoute, /spangle: 'spangle'/)
  assert.match(dailyPriceRoute, /coating: 'coating'/)
  assert.match(dailyPriceRoute, /coilWeight: 'coil_weight'/)
  assert.match(dailyPriceRoute, /const translated = t\[`\$\{panel\.key\}_\$\{suffix\}`\]/)
  assert.match(dailyPriceRoute, /panel\[prop\] = translated/)
})

test('daily-price SSR H1/intro use the translated UI labels', () => {
  const serverIndex = read('../server/index.js')
  const uiText = read('../server/services/uiText.js')
  assert.match(serverIndex, /ssr-daily-price"><h1>\$\{esc\(ui\('dailyPriceTitle',/)
  assert.match(serverIndex, /<\/h1><p>\$\{esc\(ui\('dailyPriceDesc',/)
  assert.match(uiText, /translations\?\.daily_price_static\?\.\[key\]/)
})

test('full-site AI translation scopes include the modified areas and the external API can start a job', () => {
  // PAGES keys used by the admin full-site translation + external scopes endpoint
  for (const scope of ['ui_texts_static', 'futures', 'daily_price', 'ral_colors', 'roofing_profiles', 'roofing_categories']) {
    assert.match(translationSource, new RegExp(`\\b${scope}:`), `scope ${scope} must exist in PAGES`)
  }
  // ui-texts endpoint serves ui_text / futures / daily_price static labels to the frontend
  assert.match(translationSource, /content_type IN \('ui_text', 'futures', 'chat_ui_text', 'daily_price'\)/)
  // external API: scopes + create job + job status
  assert.match(externalApi, /router\.get\('\/translations\/scopes'/)
  assert.match(externalApi, /res\.json\(\{ scopes: Object\.keys\(PAGES\) \}\)/)
  assert.match(externalApi, /router\.post\('\/translations'[\s\S]*?createTranslationJob\(req\.body\)/)
  assert.match(externalApi, /router\.get\('\/translations\/:id'/)
})
