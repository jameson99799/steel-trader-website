// Deterministic SEO auditing helpers used by the AI SEO endpoints.
// Pure functions only (no DB access) so they can be unit-tested directly and
// reused as the validation layer after an LLM returns suggested metadata.

import { finalizeTitle, TITLE_MAX_LENGTH, SHORT_BRAND } from '../../shared/seoTitle.js'
import { slugBase, isDuplicateSuffixedSlug } from './contentDedupe.js'

export const DESCRIPTION_MIN = 120
export const DESCRIPTION_MAX = 160
export const SLUG_MAX = 75
export const KEYWORDS_MAX = 10

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'will',
    'your', 'you', 'our', 'their', 'have', 'has', 'into', 'about', 'what', 'when',
    'how', 'why', 'which', 'can', 'more', 'than', 'not', 'but', 'its', 'it', 'is',
    'of', 'to', 'in', 'on', 'at', 'by', 'an', 'a', 'or', 'as', 'be', 'we', 'all'
])

export function stripHtml(html) {
    return String(html ?? '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim()
}

export function truncateAtWord(text, max, ellipsis = '') {
    const str = String(text ?? '').replace(/\s+/g, ' ').trim()
    if (str.length <= max) return str
    const budget = Math.max(1, max - ellipsis.length)
    const slice = str.slice(0, budget + 1)
    const lastSpace = slice.lastIndexOf(' ')
    let cut = lastSpace > Math.floor(budget * 0.55) ? slice.slice(0, lastSpace) : str.slice(0, budget)
    cut = cut.replace(/[\s,;:–—-]+$/, '')
    return cut + ellipsis
}

export function slugifySeo(text, max = 70) {
    let value = String(text ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-{2,}/g, '-')
    if (value.length > max) {
        value = value.slice(0, max)
        const lastDash = value.lastIndexOf('-')
        if (lastDash > Math.floor(max * 0.6)) value = value.slice(0, lastDash)
        value = value.replace(/-+$/g, '')
    }
    return value
}

export function normalizeKeywords(input, max = KEYWORDS_MAX) {
    let list = []
    if (Array.isArray(input)) list = input
    else list = String(input ?? '').split(/[,，;；\n]+/)
    const seen = new Set()
    const out = []
    for (const raw of list) {
        const kw = String(raw ?? '').trim().replace(/\s+/g, ' ')
        if (!kw) continue
        const key = kw.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(kw.length > 60 ? kw.slice(0, 60).trim() : kw)
        if (out.length >= max) break
    }
    return out.join(', ')
}

export function auditTitle(rawTitle, { companyName = '', truncate = true } = {}) {
    const original = String(rawTitle ?? '').trim()
    const normalized = finalizeTitle(original, { companyName, truncate })
    const issues = []
    if (!original) issues.push('title_empty')
    if (original.length > TITLE_MAX_LENGTH) issues.push('title_too_long')
    if (original && original.length < 15) issues.push('title_too_short')
    if (normalized.length > TITLE_MAX_LENGTH) issues.push('title_still_too_long')
    if (/sunsea\s*steel.*sunsea\s*steel/i.test(original)) issues.push('title_brand_duplicated')
    if (/co\.,?\s*limited/i.test(original)) issues.push('title_full_legal_name')
    return { original, value: normalized, length: normalized.length, ok: issues.length === 0, issues }
}

export function auditDescription(rawDesc) {
    const original = String(rawDesc ?? '').replace(/\s+/g, ' ').trim()
    const issues = []
    if (!original) issues.push('description_empty')
    else if (original.length < DESCRIPTION_MIN) issues.push('description_too_short')
    else if (original.length > DESCRIPTION_MAX) issues.push('description_too_long')
    return { original, value: original, length: original.length, ok: issues.length === 0, issues }
}

export function auditSlug(slug) {
    const value = String(slug ?? '').trim()
    const issues = []
    if (!value) issues.push('slug_empty')
    if (/[A-Z]/.test(value)) issues.push('slug_uppercase')
    if (value && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) issues.push('slug_invalid_chars')
    if (isDuplicateSuffixedSlug(value)) issues.push('slug_duplicate_suffix')
    if (value.length > SLUG_MAX) issues.push('slug_too_long')
    if (value && value.length < 3) issues.push('slug_too_short')
    return { original: value, value, length: value.length, ok: issues.length === 0, issues }
}

export function deriveKeywords(record) {
    const text = [record.title_en, record.title, record.name_en, record.name, record.category_name]
        .filter(Boolean).join(' ')
    const words = text.toLowerCase().match(/[a-z0-9][a-z0-9-]*/g) || []
    const seen = new Set()
    const kws = []
    for (const w of words) {
        if (w.length < 3 || STOP_WORDS.has(w) || seen.has(w)) continue
        seen.add(w)
        kws.push(w)
        if (kws.length >= 5) break
    }
    return kws.join(', ')
}

function ensureDescriptionLength(text) {
    let d = truncateAtWord(text, DESCRIPTION_MAX)
    if (d.length < DESCRIPTION_MIN) {
        const suffix = d.toLowerCase().includes('sunsea steel')
            ? ' Factory-direct export worldwide.'
            : ` Manufactured by ${SHORT_BRAND}, factory-direct steel coil supplier in China.`
        const combined = `${d}${suffix}`.replace(/\s+/g, ' ').trim()
        d = combined.length <= DESCRIPTION_MAX ? combined : truncateAtWord(combined, DESCRIPTION_MAX)
    }
    return d
}

export function buildFallbackSeo(record, { companyName = '' } = {}) {
    const baseTitle = record.seo_title || record.title_en || record.title || record.name_en || record.name || ''
    const title = finalizeTitle(baseTitle, { companyName, truncate: true })
    const descSource = record.seo_description || record.summary_en || record.summary || stripHtml(record.content) || record.description_en || record.description || baseTitle
    const description = ensureDescriptionLength(descSource)
    const keywords = normalizeKeywords(record.seo_keywords) || deriveKeywords(record)
    return { seo_title: title, seo_description: description, seo_keywords: keywords }
}

/**
 * Validate and clamp a candidate SEO patch (usually returned by the LLM) before
 * it can be written to the database. Always returns usable values: invalid
 * fields fall back to the deterministic fallback.
 */
export function sanitizeSeoPatch(patch, fallback, { companyName = '', truncate = true } = {}) {
    const p = patch && typeof patch === 'object' ? patch : {}
    let title = ''
    if (typeof p.seo_title === 'string' && p.seo_title.trim()) {
        title = finalizeTitle(p.seo_title.trim(), { companyName, truncate: true })
    }
    if (!title || title.length > TITLE_MAX_LENGTH) {
        title = finalizeTitle(fallback.seo_title || SHORT_BRAND, { companyName, truncate })
    }
    if (title.length > TITLE_MAX_LENGTH) title = truncateAtWord(title, TITLE_MAX_LENGTH)

    let description = typeof p.seo_description === 'string' ? p.seo_description.replace(/\s+/g, ' ').trim() : ''
    if (description.length > DESCRIPTION_MAX) description = truncateAtWord(description, DESCRIPTION_MAX)
    if (!description || description.length < DESCRIPTION_MIN) {
        // Prefer the AI text if it is at least meaningful, padded from fallback
        if (description && description.length >= 70) {
            const combined = `${description} ${fallback.seo_description || ''}`.replace(/\s+/g, ' ').trim()
            description = truncateAtWord(combined, DESCRIPTION_MAX)
        } else {
            description = truncateAtWord(fallback.seo_description || description || title, DESCRIPTION_MAX)
        }
        description = ensureDescriptionLength(description)
    }
    if (description.length > DESCRIPTION_MAX) description = truncateAtWord(description, DESCRIPTION_MAX)

    const keywords = normalizeKeywords(p.seo_keywords) || normalizeKeywords(fallback.seo_keywords)

    let slug = ''
    if (typeof p.slug === 'string' && p.slug.trim()) {
        const candidate = slugifySeo(p.slug)
        if (candidate && candidate.length >= 3 && candidate.length <= SLUG_MAX && !isDuplicateSuffixedSlug(candidate)) {
            slug = candidate
        }
    }

    return { seo_title: title, seo_description: description, seo_keywords: keywords, ...(slug ? { slug } : {}) }
}

export function normalizeTitleForDuplicate(title) {
    return String(title ?? '')
        .toLowerCase()
        .replace(/\(\d+\)\s*$/, '')
        .replace(/[-_]\s*(copy|\d+)\s*$/i, '')
        .replace(/[^a-z0-9\u3400-\u9fff]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

export function auditRecord(record, { companyName = '' } = {}) {
    const title = auditTitle(record.seo_title || record.title_en || record.title || record.name_en || record.name || '', {
        companyName,
        truncate: record.type === 'news'
    })
    const description = auditDescription(record.seo_description || '')
    const slug = auditSlug(record.slug || '')
    const keywords = normalizeKeywords(record.seo_keywords || '')
    const issues = {
        title: title.issues,
        description: description.issues,
        slug: slug.issues,
        keywords: keywords ? [] : ['keywords_empty']
    }
    // Missing custom fields are problems too (fallback titles are used otherwise)
    if (!record.seo_title && !issues.title.includes('title_empty')) issues.title.unshift('seo_title_missing')
    if (!record.seo_description && !issues.description.includes('description_empty')) issues.description.unshift('seo_description_missing')
    const totalIssues = issues.title.length + issues.description.length + issues.slug.length + issues.keywords.length
    return {
        type: record.type,
        id: record.id,
        slug: record.slug || '',
        title: record.title_en || record.title || record.name_en || record.name || '',
        current: {
            seo_title: record.seo_title || '',
            seo_description: record.seo_description || '',
            seo_keywords: record.seo_keywords || '',
            slug: record.slug || ''
        },
        checks: {
            title: { length: title.length, issues: title.issues },
            description: { length: description.length, issues: description.issues },
            slug: { length: slug.length, issues: slug.issues },
            keywords: { count: keywords ? keywords.split(',').length : 0, issues: issues.keywords }
        },
        suggested: buildFallbackSeo(record, { companyName }),
        issues,
        totalIssues,
        needsOptimization: totalIssues > 0
    }
}

/**
 * Group records that look like duplicates: same slug base (ignoring -2/-3 and
 * timestamp suffixes) or identical normalized titles.
 */
export function buildDuplicateGroups(records) {
    const bySlugBase = new Map()
    const byTitle = new Map()
    for (const rec of records) {
        const base = slugBase(rec.slug || '')
        if (base) {
            if (!bySlugBase.has(base)) bySlugBase.set(base, [])
            bySlugBase.get(base).push(rec)
        }
        const normTitle = normalizeTitleForDuplicate(rec.title_en || rec.title || rec.name_en || rec.name || '')
        if (normTitle) {
            if (!byTitle.has(normTitle)) byTitle.set(normTitle, [])
            byTitle.get(normTitle).push(rec)
        }
    }
    const groups = []
    const seenSets = new Set()
    const pushGroup = (reason, key, items) => {
        if (items.length < 2) return
        const ids = items.map(i => `${i.type}:${i.id}`).sort().join(',')
        const dedupeKey = `${reason}:${key}`
        if (seenSets.has(dedupeKey)) return
        seenSets.add(dedupeKey)
        groups.push({
            id: `${reason}:${key}`,
            reason,
            key,
            items: items.map(i => ({
                type: i.type,
                id: i.id,
                slug: i.slug || '',
                title: i.title_en || i.title || i.name_en || i.name || '',
                status: i.status,
                created_at: i.created_at || null,
                updated_at: i.updated_at || null,
                seo_title: i.seo_title || '',
                seo_description: i.seo_description || ''
            })),
            suggestedKeeperId: pickSuggestedKeeper(items)
        })
    }
    for (const [base, items] of bySlugBase) pushGroup('slug-base', base, items)
    for (const [norm, items] of byTitle) pushGroup('title', norm, items)
    return groups
}

export function pickSuggestedKeeper(items) {
    // Prefer the earliest published article that already has a clean slug and
    // the most complete SEO metadata.
    const scored = items.map(item => {
        let score = 0
        if (!isDuplicateSuffixedSlug(item.slug || '')) score += 3
        if (item.status === 1 || item.status === '1' || item.status === true) score += 1
        if (item.seo_title) score += 1
        if (item.seo_description) score += 1
        return { item, score }
    })
    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score
        return (Number(a.item.id) || 0) - (Number(b.item.id) || 0)
    })
    return scored[0]?.item?.id ?? null
}
