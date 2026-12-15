// AI-assisted SEO optimization + duplicate-content remediation.
//
// All DB / HTTP dependencies are injected so the service can be unit-tested
// with an in-memory database and a mocked AI response.

import { getAll as dbGetAll, getOne as dbGetOne, run as dbRun } from '../db.js'
import { callAiJson, resolveAiChannel, defaultHttpRequest } from './aiClient.js'
import { findDuplicateBySlugBase, saveSlugRedirect } from './contentDedupe.js'
import {
    auditRecord,
    buildFallbackSeo,
    buildDuplicateGroups,
    sanitizeSeoPatch,
    stripHtml,
    truncateAtWord
} from './seoAuditCore.js'

const TABLE_BY_TYPE = { news: 'news', product: 'products' }

function depsWithDefaults(deps = {}) {
    return {
        getAll: deps.getAll || dbGetAll,
        getOne: deps.getOne || dbGetOne,
        run: deps.run || dbRun,
        httpRequest: deps.httpRequest || defaultHttpRequest
    }
}

export function getCompanyName({ getOne }) {
    try {
        const c = getOne('SELECT name_en, name FROM company WHERE id = 1') || {}
        return c.name_en || c.name || 'SUNSEA STEEL'
    } catch {
        return 'SUNSEA STEEL'
    }
}

export function loadSeoRecords({ getAll }, { types = ['news', 'product'], onlyPublished = false } = {}) {
    const out = []
    const wanted = new Set(types)
    if (wanted.has('news')) {
        const rows = getAll(
            `SELECT id, slug, title, title_en, summary, summary_en,
                    substr(COALESCE(content, ''), 1, 3000) AS content,
                    substr(COALESCE(content_zh, ''), 1, 3000) AS content_zh,
                    seo_title, seo_description, seo_keywords, status, category_id, created_at, updated_at
             FROM news ${onlyPublished ? 'WHERE status = 1' : ''} ORDER BY id ASC`
        ) || []
        for (const r of rows) out.push({ ...r, type: 'news' })
    }
    if (wanted.has('product')) {
        const rows = getAll(
            `SELECT id, slug, name, name_en,
                    substr(COALESCE(description, ''), 1, 3000) AS description,
                    substr(COALESCE(description_en, ''), 1, 3000) AS description_en,
                    seo_title, seo_description, seo_keywords, status, category_id, created_at, updated_at
             FROM products ${onlyPublished ? 'WHERE status = 1' : ''} ORDER BY id ASC`
        ) || []
        for (const r of rows) out.push({ ...r, type: 'product' })
    }
    return out
}

export function auditSeoContent(rawDeps, { types = ['news', 'product'], includeOk = false } = {}) {
    const deps = depsWithDefaults(rawDeps)
    const companyName = getCompanyName(deps)
    const records = loadSeoRecords(deps, { types })
    const allItems = records.map(r => auditRecord(r, { companyName }))
    const items = includeOk ? allItems : allItems.filter(i => i.needsOptimization)
    const duplicateGroups = buildDuplicateGroups(records)

    const summarize = (type) => {
        const list = allItems.filter(i => i.type === type)
        return {
            total: list.length,
            title_ok: list.filter(i => i.issues.title.length === 0).length,
            description_ok: list.filter(i => i.issues.description.length === 0).length,
            slug_ok: list.filter(i => i.issues.slug.length === 0).length,
            keywords_ok: list.filter(i => i.issues.keywords.length === 0).length,
            needs_optimization: list.filter(i => i.needsOptimization).length
        }
    }

    return {
        generated_at: new Date().toISOString(),
        summary: {
            news: summarize('news'),
            product: summarize('product'),
            duplicate_groups: duplicateGroups.length,
            duplicate_items: duplicateGroups.reduce((n, g) => n + g.items.length, 0)
        },
        items,
        duplicateGroups
    }
}

const OPTIMIZE_SYSTEM_PROMPT = `You are a senior SEO editor for SUNSEA STEEL, a Chinese steel coil manufacturer exporting worldwide (GI, GL, PPGI, PPGL, CRC, HRC, roofing sheets).
Optimize the SEO metadata for ONE page. Reply with ONLY a JSON object, no markdown:
{"seo_title":"...","seo_description":"...","seo_keywords":"...","slug":"..."}

Hard rules:
- seo_title: English, 30-60 characters INCLUDING " | SUNSEA STEEL" when a brand suffix is used. Front-load the primary keyword. No clickbait, no ALL CAPS, no duplicate brand names.
- seo_description: English, 120-160 characters, one or two natural sentences, includes the primary keyword and a concrete benefit or spec (thickness, coating, standard, MOQ, application). No quotes around the whole text.
- seo_keywords: 5-8 comma-separated English search phrases, lowercase, no duplicates.
- slug: lowercase ASCII words separated by hyphens, <= 60 chars, no stop words if possible, no year unless it matters, never ends with -2/-3 or a timestamp. Keep the existing slug if it is already clean.
- Never invent certifications, prices or numbers that are not present in the supplied page data.
- If the page is Chinese (title/content in Chinese), still write seo_title/seo_description in English unless the current metadata is Chinese; keywords may include English.`

function buildOptimizeUserPrompt(record, audit) {
    const title = record.title_en || record.title || record.name_en || record.name || ''
    const summary = record.summary_en || record.summary || record.description_en || record.description || ''
    const body = stripHtml(record.content || record.content_zh || record.description_en || record.description || '')
    return [
        `Page type: ${record.type === 'news' ? 'news article' : 'product page'}`,
        `Page title: ${title}`,
        `Current slug: ${record.slug || '(none)'}`,
        `Current seo_title: ${record.seo_title || '(empty)'}`,
        `Current seo_description: ${record.seo_description || '(empty)'}`,
        `Current seo_keywords: ${record.seo_keywords || '(empty)'}`,
        `Summary: ${truncateAtWord(summary, 500) || '(none)'}`,
        `Content excerpt: ${truncateAtWord(body, 1200) || '(none)'}`,
        `Detected issues: ${JSON.stringify(audit.issues)}`,
        'Return the optimized JSON now.'
    ].join('\n')
}

function slugIsFree({ getAll, getOne }, table, slug, excludeId) {
    if (!slug) return false
    const exact = getOne(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`, [slug, excludeId])
    if (exact) return false
    const baseDup = findDuplicateBySlugBase(getAll, table, slug, excludeId)
    if (baseDup) return false
    return true
}

/**
 * Optimize titles / descriptions / keywords / slugs with the configured AI
 * channel. `apply: false` (default) is a dry run that returns proposals only.
 */
export async function optimizeSeoWithAi(rawDeps, opts = {}) {
    const deps = depsWithDefaults(rawDeps)
    const {
        apply = false,
        types = ['news', 'product'],
        limit = 20,
        offset = 0,
        ids = null,
        channelId = null,
        model = null,
        force = false
    } = opts
    const companyName = getCompanyName(deps)
    const records = loadSeoRecords(deps, { types })
    const idFilter = ids && ids.length ? new Set(ids.map(Number)) : null

    const candidates = []
    for (const record of records) {
        if (idFilter && !idFilter.has(Number(record.id))) continue
        const audit = auditRecord(record, { companyName })
        if (!audit.needsOptimization && !force) continue
        candidates.push({ record, audit })
    }

    const sliced = candidates.slice(Math.max(0, offset), Math.max(0, offset) + Math.max(1, limit))
    const result = {
        applied: !!apply,
        dry_run: !apply,
        total_candidates: candidates.length,
        processed: 0,
        changed: 0,
        results: [],
        errors: []
    }
    if (!sliced.length) return result

    const channel = resolveAiChannel(deps.getOne, channelId)
    if (!channel) {
        const err = new Error('未配置 AI 渠道，请先在 AI 设置中添加')
        err.statusCode = 400
        throw err
    }

    for (const { record, audit } of sliced) {
        const table = TABLE_BY_TYPE[record.type]
        const fallback = buildFallbackSeo(record, { companyName })
        const entry = {
            type: record.type,
            id: record.id,
            slug: record.slug || '',
            title: record.title_en || record.title || record.name_en || record.name || '',
            issues_before: audit.issues,
            before: {
                seo_title: record.seo_title || '',
                seo_description: record.seo_description || '',
                seo_keywords: record.seo_keywords || '',
                slug: record.slug || ''
            },
            after: null,
            changed_fields: [],
            applied: false,
            ai_used: false
        }
        try {
            const { json } = await callAiJson({
                channel,
                model,
                system: OPTIMIZE_SYSTEM_PROMPT,
                user: buildOptimizeUserPrompt(record, audit),
                httpRequest: deps.httpRequest,
                temperature: 0.2,
                maxTokens: 800
            })
            const patch = sanitizeSeoPatch(json, fallback, { companyName, truncate: record.type === 'news' })
            if (json) entry.ai_used = true

            // Slug changes are only allowed when the new slug is free
            let nextSlug = record.slug || ''
            if (patch.slug && patch.slug !== record.slug) {
                if (slugIsFree(deps, table, patch.slug, record.id)) {
                    nextSlug = patch.slug
                } else {
                    entry.slug_conflict = patch.slug
                    delete patch.slug
                }
            }

            const after = {
                seo_title: patch.seo_title,
                seo_description: patch.seo_description,
                seo_keywords: patch.seo_keywords,
                slug: nextSlug
            }
            entry.after = after
            const changedFields = ['seo_title', 'seo_description', 'seo_keywords'].filter(k => (record[k] || '') !== after[k])
            if (nextSlug !== (record.slug || '')) changedFields.push('slug')
            entry.changed_fields = changedFields

            if (apply && changedFields.length) {
                const sets = []
                const params = []
                for (const f of ['seo_title', 'seo_description', 'seo_keywords']) {
                    if (changedFields.includes(f)) { sets.push(`${f} = ?`); params.push(after[f]) }
                }
                if (changedFields.includes('slug')) {
                    sets.push('slug = ?')
                    params.push(nextSlug)
                    saveSlugRedirect(deps.run, record.type, record.slug, nextSlug, 'ai-slug-optimized')
                }
                sets.push('updated_at = CURRENT_TIMESTAMP')
                params.push(record.id)
                deps.run(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, params)
                entry.applied = true
                result.changed++
            }
            result.processed++
        } catch (e) {
            entry.error = e.message
            entry.after = fallback
            result.errors.push({ type: record.type, id: record.id, error: e.message })
        }
        result.results.push(entry)
    }

    return result
}

const DEDUPE_SYSTEM_PROMPT = `You are an SEO editor detecting duplicate pages on SUNSEA STEEL's website.
You receive a group of pages that share the same slug base or the same title.
Decide whether they are true duplicates covering the same topic (not different products/variants).
Choose the single best canonical page to keep: prefer the earliest, cleanest slug (no -2/-3/timestamp suffix), the most complete SEO fields and the published page.
Reply with ONLY a JSON object:
{"is_duplicate": true, "keeper_id": 123, "reason": "short reason"}
keeper_id must be one of the supplied ids. If the pages are genuinely different topics, set is_duplicate to false.`

/**
 * Detect duplicate news/products and (when apply=true) redirect/unpublish/delete
 * the copies in favour of the chosen canonical page.
 */
export async function dedupeSeoWithAi(rawDeps, opts = {}) {
    const deps = depsWithDefaults(rawDeps)
    const {
        apply = false,
        useAi = true,
        action = 'unpublish', // 'unpublish' | 'redirect' | 'delete'
        channelId = null,
        model = null,
        types = ['news', 'product']
    } = opts
    const records = loadSeoRecords(deps, { types })
    const byKey = new Map(records.map(r => [`${r.type}:${r.id}`, r]))
    const groups = buildDuplicateGroups(records)

    const summary = { groups: groups.length, duplicates: 0, redirected: 0, unpublished: 0, deleted: 0 }
    const outGroups = []
    let channel = null
    if (useAi && groups.length) {
        channel = resolveAiChannel(deps.getOne, channelId)
    }

    for (const group of groups) {
        const items = group.items
        let keeperId = group.suggestedKeeperId
        let isDuplicate = true
        let reason = group.reason === 'slug-base' ? '相同的 slug 基础名（仅 -2/-3 或时间戳后缀不同）' : '规范化后的标题完全相同'
        let aiUsed = false

        if (useAi && channel) {
            try {
                const payload = items.map(it => {
                    const rec = byKey.get(`${it.type}:${it.id}`) || it
                    const body = stripHtml(rec.summary_en || rec.summary || rec.description_en || rec.description || rec.content || '')
                    return {
                        id: it.id,
                        type: it.type,
                        slug: it.slug,
                        title: it.title,
                        status: it.status,
                        created_at: it.created_at,
                        seo_title: it.seo_title,
                        seo_description: it.seo_description,
                        excerpt: truncateAtWord(body, 300)
                    }
                })
                const { json } = await callAiJson({
                    channel,
                    model,
                    system: DEDUPE_SYSTEM_PROMPT,
                    user: `Group (${group.reason}): ${group.key}\nPages:\n${JSON.stringify(payload, null, 2)}\nReply with the JSON object.`,
                    httpRequest: deps.httpRequest,
                    temperature: 0,
                    maxTokens: 400
                })
                if (json) {
                    aiUsed = true
                    if (typeof json.is_duplicate === 'boolean') isDuplicate = json.is_duplicate
                    if (json.reason) reason = String(json.reason).slice(0, 300)
                    const candidateId = Number(json.keeper_id)
                    const valid = items.find(it => Number(it.id) === candidateId)
                    if (valid) keeperId = valid.id
                }
            } catch (e) {
                // AI failure must not block deterministic duplicate handling
                reason += `（AI 检测失败，使用规则判断：${e.message}）`
            }
        }

        const keeper = items.find(it => Number(it.id) === Number(keeperId)) || items[0]
        const duplicates = items.filter(it => !(Number(it.id) === Number(keeper.id) && it.type === keeper.type))
        summary.duplicates += duplicates.length

        const planned = []
        for (const dup of duplicates) {
            const table = TABLE_BY_TYPE[dup.type]
            const plan = {
                type: dup.type,
                id: dup.id,
                slug: dup.slug,
                title: dup.title,
                canonical_id: keeper.id,
                canonical_slug: keeper.slug,
                action: isDuplicate ? action : 'none',
                applied: false
            }
            if (apply && isDuplicate && dup.slug && keeper.slug && dup.slug !== keeper.slug) {
                if (action === 'delete') {
                    deps.run(`DELETE FROM ${table} WHERE id = ?`, [dup.id])
                    plan.applied = true
                    summary.deleted++
                } else {
                    saveSlugRedirect(deps.run, dup.type, dup.slug, keeper.slug, 'ai-duplicate')
                    plan.applied = true
                    summary.redirected++
                    if (action === 'unpublish') {
                        deps.run(`UPDATE ${table} SET status = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [dup.id])
                        summary.unpublished++
                    }
                }
            }
            planned.push(plan)
        }

        outGroups.push({
            id: group.id,
            reason: group.reason,
            key: group.key,
            is_duplicate: isDuplicate,
            keeper: { type: keeper.type, id: keeper.id, slug: keeper.slug, title: keeper.title },
            ai_used: aiUsed,
            explanation: reason,
            items: items.map(it => ({ ...it, is_keeper: Number(it.id) === Number(keeper.id) && it.type === keeper.type })),
            duplicates: planned
        })
    }

    return {
        applied: !!apply,
        dry_run: !apply,
        use_ai: !!(useAi && channel),
        action,
        summary,
        groups: outGroups
    }
}
