import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  DEFAULT_PREVIEW_DAYS,
  MIN_PREVIEW_DAYS,
  MAX_PREVIEW_DAYS,
  normalizePreviewDays
} from '../shared/futuresPreview.js'

test('futures preview defaults to 30 days', () => {
  assert.equal(DEFAULT_PREVIEW_DAYS, 30)
  assert.equal(normalizePreviewDays(undefined), 30)
  assert.equal(normalizePreviewDays(null), 30)
  assert.equal(normalizePreviewDays(''), 30)
  assert.equal(normalizePreviewDays('abc'), 30)
})

test('futures preview accepts valid day counts and clamps to range', () => {
  assert.equal(normalizePreviewDays(30), 30)
  assert.equal(normalizePreviewDays('60'), 60)
  assert.equal(normalizePreviewDays(100), 100)
  assert.equal(normalizePreviewDays(500), MAX_PREVIEW_DAYS)
  assert.equal(normalizePreviewDays(1), DEFAULT_PREVIEW_DAYS)
  assert.equal(normalizePreviewDays(MIN_PREVIEW_DAYS - 1), DEFAULT_PREVIEW_DAYS)
})

test('futures settings endpoints + public page use the 30-day default', () => {
  const route = fs.readFileSync(new URL('../server/routes/futures.js', import.meta.url), 'utf8')
  const db = fs.readFileSync(new URL('../server/db.js', import.meta.url), 'utf8')
  const view = fs.readFileSync(new URL('../src/views/FuturesPrice.vue', import.meta.url), 'utf8')
  assert.match(route, /normalizePreviewDays\(settings\.preview_days\)/)
  assert.match(route, /normalizePreviewDays\(preview_days\)/)
  assert.match(db, /preview_days INTEGER DEFAULT 30/)
  assert.match(db, /UPDATE futures_settings SET preview_days = 30 WHERE id = 1 AND preview_days IN \(10, 15\)/)
  assert.match(view, /normalizePreviewDays\(settings\.preview_days\)/)
  assert.match(view, /const previewDays = ref\(DEFAULT_PREVIEW_DAYS\)/)
})
