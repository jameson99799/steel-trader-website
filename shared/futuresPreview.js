// Shared helpers for the futures page daily-K preview window.
// The public table renders "Trend (N Days)" using the last N daily candles
// returned by GET /api/futures/list-data.

export const DEFAULT_PREVIEW_DAYS = 30
export const MIN_PREVIEW_DAYS = 5
export const MAX_PREVIEW_DAYS = 100

/**
 * Normalize a stored/user supplied preview_days value.
 * Invalid or out-of-range values fall back to the default (30 days).
 */
export function normalizePreviewDays(value, fallback = DEFAULT_PREVIEW_DAYS) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  const rounded = Math.round(num)
  if (rounded < MIN_PREVIEW_DAYS) return fallback
  return Math.min(MAX_PREVIEW_DAYS, rounded)
}
