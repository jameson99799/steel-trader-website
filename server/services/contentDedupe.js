// Duplicate-content helpers shared by the news/product APIs, the SSR router and
// the AI SEO optimizer.
//
// Duplicate suffixes look like `-2`, `-3` (counter appended by uniqueSlug) or a
// 13-digit timestamp appended by the auto-post worker. Years (`-2025`) are part
// of the topic and must never be stripped.

export const REDIRECT_TYPES = Object.freeze(['news', 'product', 'category'])

export function slugBase(slug) {
  let value = String(slug ?? '').toLowerCase().trim()
  value = value.replace(/-\d{13}$/, '')
  value = value.replace(/-\d{1,2}$/, '')
  return value
}

export function isDuplicateSuffixedSlug(slug) {
  const value = String(slug ?? '').toLowerCase().trim()
  return /-\d{13}$/.test(value) || /-\d{1,2}$/.test(value)
}

// Returns the first row whose slug shares the same base (ignoring -2/-3/timestamp
// suffixes), or null. `getAll` is injected so this can be unit-tested with an
// in-memory SQLite handle.
export function findDuplicateBySlugBase(getAll, table, slug, excludeId = null) {
  if (!['news', 'products'].includes(table)) return null
  const base = slugBase(slug)
  if (!base) return null
  const titleCols = table === 'news' ? 'title_en, title' : 'name_en, name'
  const sql = `SELECT id, slug, status, ${titleCols} FROM ${table} WHERE (slug = ? OR slug LIKE ?)${excludeId ? ' AND id != ?' : ''} ORDER BY id ASC`
  const params = excludeId ? [base, `${base}-%`, excludeId] : [base, `${base}-%`]
  const rows = getAll(sql, params) || []
  return rows.find(row => slugBase(row.slug) === base) || null
}

export function getSlugRedirect(getOne, type, oldSlug) {
  if (!REDIRECT_TYPES.includes(type) || !oldSlug) return null
  try {
    const row = getOne('SELECT new_slug FROM content_redirects WHERE content_type = ? AND old_slug = ?', [type, oldSlug])
    return row?.new_slug || null
  } catch {
    return null
  }
}

export function saveSlugRedirect(run, type, oldSlug, newSlug, reason = 'duplicate') {
  if (!REDIRECT_TYPES.includes(type)) return false
  if (!oldSlug || !newSlug || oldSlug === newSlug) return false
  run(
    `INSERT INTO content_redirects (content_type, old_slug, new_slug, reason)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(content_type, old_slug) DO UPDATE SET new_slug = excluded.new_slug, reason = excluded.reason`,
    [type, oldSlug, newSlug, reason]
  )
  // `newSlug` is active content again — drop any redirect that used it as an
  // old URL, otherwise renaming back and forth creates a redirect loop.
  run('DELETE FROM content_redirects WHERE content_type = ? AND old_slug = ?', [type, newSlug])
  // Point earlier redirects straight at the new target (no redirect chains).
  run('UPDATE content_redirects SET new_slug = ? WHERE content_type = ? AND new_slug = ? AND old_slug != ?', [newSlug, type, oldSlug, oldSlug])
  return true
}
