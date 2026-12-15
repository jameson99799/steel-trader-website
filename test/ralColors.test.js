import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  normalizeRalCode,
  formatRalCode,
  findRalColor,
  resolveRalDisplay,
  isLightColor,
  RAL_FALLBACK_HEX
} from '../src/utils/ralColors.js'

const COLORS = [
  { code: '1000', hex: '#CCC58F', name: 'Green Beige', name_en: 'Green Beige', name_zh: '绿米色' },
  { code: '9016', hex: '#F1F0EA', name: 'Traffic White', name_en: 'Traffic White', name_zh: '交通白' },
  { code: '5010', hex: '#0E294B', name: 'Gentian Blue', name_en: 'Gentian Blue', name_zh: '龙胆蓝' }
]

test('normalizeRalCode accepts "RAL 9016", "ral-9016" and bare digits', () => {
  assert.equal(normalizeRalCode('RAL 9016'), '9016')
  assert.equal(normalizeRalCode('ral-9016'), '9016')
  assert.equal(normalizeRalCode(' 9016 '), '9016')
  assert.equal(normalizeRalCode('#f1f0ea'), '#F1F0EA')
  assert.equal(normalizeRalCode(''), '')
})

test('formatRalCode keeps a single RAL prefix and leaves custom labels alone', () => {
  assert.equal(formatRalCode('9016'), 'RAL 9016')
  assert.equal(formatRalCode('RAL 9016'), 'RAL 9016')
  assert.equal(formatRalCode('ral 9016'), 'RAL 9016')
  assert.equal(formatRalCode('#F1F0EA'), '#F1F0EA')
  assert.equal(formatRalCode('Custom'), 'Custom')
  assert.equal(formatRalCode(''), '')
})

test('findRalColor resolves by code and by hex', () => {
  assert.equal(findRalColor(COLORS, '9016')?.hex, '#F1F0EA')
  assert.equal(findRalColor(COLORS, 'RAL 5010')?.name, 'Gentian Blue')
  assert.equal(findRalColor(COLORS, '#f1f0ea')?.code, '9016')
  assert.equal(findRalColor(COLORS, '9999'), null)
  assert.equal(findRalColor(COLORS, ''), null)
})

test('resolveRalDisplay returns the RAL chart color for a matched code', () => {
  const res = resolveRalDisplay(COLORS, 'RAL 9016', { customName: 'Custom Color' })
  assert.equal(res.hasInput, true)
  assert.equal(res.matched, true)
  assert.equal(res.code, '9016')
  assert.equal(res.label, 'RAL 9016')
  assert.equal(res.hex, '#F1F0EA')
  assert.equal(res.name, 'Traffic White')
})

test('resolveRalDisplay falls back for unknown codes, hex input and empty input', () => {
  const unknown = resolveRalDisplay(COLORS, 'RAL 9999', { customName: 'Custom Color' })
  assert.equal(unknown.matched, false)
  assert.equal(unknown.label, 'RAL 9999')
  assert.equal(unknown.hex, RAL_FALLBACK_HEX)
  assert.equal(unknown.name, 'Custom Color')

  const hex = resolveRalDisplay(COLORS, '#123456', { customName: 'Custom Color' })
  assert.equal(hex.matched, false)
  assert.equal(hex.hex, '#123456')

  const empty = resolveRalDisplay(COLORS, '')
  assert.equal(empty.hasInput, false)
  assert.equal(empty.hex, '')
})

test('isLightColor picks readable text on light swatches', () => {
  assert.equal(isLightColor('#F1F0EA'), true)
  assert.equal(isLightColor('#0E294B'), false)
  assert.equal(isLightColor(''), false)
})

test('RAL picker, lightbox and chart page share one implementation', () => {
  const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const chart = read('../src/views/RalColors.vue')
  const roofing = read('../src/views/RoofingProfiles.vue')
  const picker = read('../src/components/RalColorPicker.vue')
  const lightbox = read('../src/components/RalColorLightbox.vue')
  const daily = read('../src/views/DailyPrice.vue')
  const detail = read('../src/views/ProductDetail.vue')

  // All three consumers reuse the same lightbox component
  for (const src of [chart, roofing, picker]) {
    assert.match(src, /RalColorLightbox/)
  }
  // Picker loads colors from the shared API cache, not hardcoded data
  assert.match(picker, /useRalColors/)
  assert.match(lightbox, /formatRalCode/)
  // PPGI/PPGL panels + products expose the picker
  assert.match(daily, /isPaintedPanel/)
  assert.match(daily, /RalColorPicker/)
  assert.match(detail, /isPaintedProduct/)
  assert.match(detail, /RalColorPicker/)
})
