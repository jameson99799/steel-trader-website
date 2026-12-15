// Category slug helpers.
//
// Legacy product categories were created with `slugify(name, id)` which
// appended the numeric row id (e.g. `galvanized-steel-coil-1`). New categories
// use a clean semantic slug; renaming an existing slug writes a 301 redirect
// through `content_redirects` so old URLs keep working.

export function slugifyCategory(text) {
    const base = String(text ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s_-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 60)
        .replace(/-+$/g, '')
    return base || 'category'
}

export function nextUniqueCategorySlug(getOne, base, excludeId = null) {
    let candidate = base
    let n = 2
    for (let guard = 0; guard < 1000; guard++) {
        const row = excludeId
            ? getOne('SELECT id FROM categories WHERE slug = ? AND id != ?', [candidate, excludeId])
            : getOne('SELECT id FROM categories WHERE slug = ?', [candidate])
        if (!row) return candidate
        candidate = `${base}-${n++}`
    }
    return `${base}-${Date.now()}`
}

// Returns the clean base for a legacy numeric-suffixed slug, or null when the
// slug is already clean (or the suffix is part of the name, e.g. no base left).
export function stripLegacyCategorySuffix(slug) {
    const raw = String(slug ?? '').trim()
    // Only 1-2 digit suffixes (the old category id). Years such as -2025 are
    // part of the topic name and must be preserved.
    if (!/-\d{1,2}$/.test(raw)) return null
    const base = raw.replace(/-\d{1,2}$/, '')
    return base || null
}
