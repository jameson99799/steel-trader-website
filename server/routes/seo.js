import { Router } from 'express'
import { getAll, getOne, run } from '../db.js'
import { isMetaDescriptionWithinRange } from '../services/metaDescription.js'
import { authMiddleware } from '../middleware/auth.js'
import { upload, compressUploads } from '../middleware/upload.js'
import { writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { stripSeoSecrets } from '../services/seoSanitizer.js'
import { sanitizeOrganizationType } from '../services/seoSettingsSchema.js'
import { auditMultilingualSeo } from '../services/multilingualSeoAudit.js'
import { auditLiveHtml } from '../services/liveSeoAudit.js'
import { auditSeoContent, optimizeSeoWithAi, dedupeSeoWithAi } from '../services/aiSeoService.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const router = Router()

router.get('/', (req, res) => {
    const settings = getOne('SELECT * FROM seo_settings WHERE id = 1')
    res.json(stripSeoSecrets(settings || {}))
})

router.put('/', authMiddleware, upload.single('og_image'), compressUploads, (req, res) => {
    const existing = getOne('SELECT * FROM seo_settings WHERE id = 1') || {}
    const {
        site_title = existing.site_title,
        site_description = existing.site_description,
        site_keywords = existing.site_keywords,
        google_analytics = existing.google_analytics,
        google_search_console = existing.google_search_console,
        robots_txt = existing.robots_txt,
        geo_region = existing.geo_region,
        geo_placename = existing.geo_placename,
        geo_lat = existing.geo_lat,
        geo_lng = existing.geo_lng,
        hreflang_en = existing.hreflang_en,
        hreflang_zh = existing.hreflang_zh,
        local_business_type = existing.local_business_type,
        local_business_address = existing.local_business_address,
        default_news_author = existing.default_news_author,
        article_refresh_days = existing.article_refresh_days,
        product_refresh_days = existing.product_refresh_days,
        llms_txt = existing.llms_txt,
        llms_full_txt = existing.llms_full_txt,
        shipping_rate_usd = existing.shipping_rate_usd,
        shipping_countries = existing.shipping_countries,
        shipping_handling_min = existing.shipping_handling_min,
        shipping_handling_max = existing.shipping_handling_max,
        shipping_transit_min = existing.shipping_transit_min,
        shipping_transit_max = existing.shipping_transit_max,
        return_policy_category = existing.return_policy_category,
        return_policy_days = existing.return_policy_days,
        return_policy_fees = existing.return_policy_fees,
        return_policy_countries = existing.return_policy_countries
    } = req.body
    const og_image = req.file ? `/uploads/${req.file.filename}` : (req.body.og_image !== undefined ? req.body.og_image : existing?.og_image)
    const safeBusinessType = sanitizeOrganizationType(local_business_type)

    if (existing && existing.id) {
        run(
            `UPDATE seo_settings SET site_title=?, site_description=?, site_keywords=?, og_image=?,
            google_analytics=?, google_search_console=?, robots_txt=?,
            geo_region=?, geo_placename=?, geo_lat=?, geo_lng=?,
            hreflang_en=?, hreflang_zh=?, local_business_type=?, local_business_address=?,
            default_news_author=?,
            article_refresh_days=?, product_refresh_days=?,
            llms_txt=?, llms_full_txt=?,
            shipping_rate_usd=?, shipping_countries=?,
            shipping_handling_min=?, shipping_handling_max=?,
            shipping_transit_min=?, shipping_transit_max=?,
            return_policy_category=?, return_policy_days=?, return_policy_fees=?, return_policy_countries=?,
            updated_at=CURRENT_TIMESTAMP WHERE id=1`,
            [site_title, site_description, site_keywords, og_image,
                google_analytics, google_search_console, robots_txt,
                geo_region, geo_placename, geo_lat, geo_lng,
                hreflang_en, hreflang_zh, safeBusinessType, local_business_address,
                default_news_author,
                parseInt(article_refresh_days) || 0, parseInt(product_refresh_days) || 0,
                llms_txt, llms_full_txt,
                shipping_rate_usd, shipping_countries,
                parseInt(shipping_handling_min) || 1, parseInt(shipping_handling_max) || 3,
                parseInt(shipping_transit_min) || 15, parseInt(shipping_transit_max) || 35,
                return_policy_category, parseInt(return_policy_days) || 30, return_policy_fees, return_policy_countries]
        )
    } else {
        run(
            `INSERT INTO seo_settings
            (id, site_title, site_description, site_keywords, og_image, google_analytics, google_search_console, robots_txt,
             geo_region, geo_placename, geo_lat, geo_lng, hreflang_en, hreflang_zh, local_business_type, local_business_address,
             default_news_author,
             article_refresh_days, product_refresh_days, llms_txt, llms_full_txt,
             shipping_rate_usd, shipping_countries,
             shipping_handling_min, shipping_handling_max,
             shipping_transit_min, shipping_transit_max,
             return_policy_category, return_policy_days, return_policy_fees, return_policy_countries)
            VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [site_title, site_description, site_keywords, og_image,
                google_analytics, google_search_console, robots_txt,
                geo_region, geo_placename, geo_lat, geo_lng,
                hreflang_en, hreflang_zh, safeBusinessType, local_business_address,
                default_news_author,
                parseInt(article_refresh_days) || 0, parseInt(product_refresh_days) || 0,
                llms_txt, llms_full_txt,
                shipping_rate_usd, shipping_countries,
                parseInt(shipping_handling_min) || 1, parseInt(shipping_handling_max) || 3,
                parseInt(shipping_transit_min) || 15, parseInt(shipping_transit_max) || 35,
                return_policy_category, parseInt(return_policy_days) || 30, return_policy_fees, return_policy_countries]
        )
    }
    // Sync robots.txt to static file so it takes effect immediately
    if (robots_txt) {
        try {
            const distPath = join(__dirname, '../../dist/robots.txt')
            writeFileSync(distPath, robots_txt, 'utf-8')
        } catch (e) {
            console.warn('Failed to write dist/robots.txt:', e.message)
        }
    }
    res.json({ message: '保存成功' })
})

// ── Immediate content-freshness refresh ─────────────────────
router.post('/refresh', authMiddleware, (req, res) => {
    const settings = getOne('SELECT * FROM seo_settings WHERE id = 1') || {}
    const articleDays = parseInt(req.body.article_refresh_days ?? settings.article_refresh_days) || 0
    const productDays = parseInt(req.body.product_refresh_days ?? settings.product_refresh_days) || 0
    let articlesUpdated = 0
    let productsUpdated = 0
    try {
        if (articleDays > 0) {
            const info = run(
                `UPDATE news SET updated_at = CURRENT_TIMESTAMP WHERE status = 1
                 AND (julianday('now') - julianday(COALESCE(updated_at, created_at))) >= ?`,
                [articleDays]
            )
            articlesUpdated = info.changes || 0
        }
        if (productDays > 0) {
            const info = run(
                `UPDATE products SET updated_at = CURRENT_TIMESTAMP WHERE status = 1
                 AND (julianday('now') - julianday(COALESCE(updated_at, created_at))) >= ?`,
                [productDays]
            )
            productsUpdated = info.changes || 0
        }
        res.json({ message: '刷新完成', articlesUpdated, productsUpdated })
    } catch (e) {
        res.status(500).json({ error: e.message })
    }
})


// ── Live HTML SEO Audit ─────────────────────────────────────
router.get('/audit/live', authMiddleware, async (req, res) => {
    try {
        const result = await auditLiveHtml({
            lang: req.query.lang || null,
            type: req.query.type || null,
            offset: req.query.offset,
            limit: req.query.limit,
            concurrency: req.query.concurrency,
            compareEnglish: req.query.compare_english === '1' || req.query.compare_english === 'true'
        })
        res.json(result)
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message })
    }
})

// ── Multilingual SEO Audit ──────────────────────────────────
router.get('/audit/multilingual', authMiddleware, (req, res) => {
    try {
        const lang = req.query.lang || null
        res.json(auditMultilingualSeo({ lang }))
    } catch (e) {
        res.status(500).json({ error: e.message })
    }
})

// ── SEO Audit Endpoint ───────────────────────────────────────
router.get('/audit', authMiddleware, (req, res) => {
    const results = []
    let score = 0
    let maxScore = 0

    function check(category, name, pass, suggestion, weight = 1) {
        const status = pass ? 'pass' : 'fail'
        results.push({ category, name, status, suggestion: pass ? '' : suggestion })
        maxScore += weight
        if (pass) score += weight
    }

    function warn(category, name, suggestion) {
        results.push({ category, name, status: 'warn', suggestion })
        maxScore += 1
        score += 0.5
    }

    // ── 1. 基础 SEO 设置 ─────────────────────────────────────
    const seo = getOne('SELECT * FROM seo_settings WHERE id = 1') || {}

    const titleLen = (seo.site_title || '').length
    check('基础SEO', '网站标题（Title）', titleLen >= 10 && titleLen <= 70,
        titleLen === 0 ? '❌ 未设置网站标题，这是最重要的SEO因素！' :
            titleLen < 10 ? '⚠️ 标题太短（' + titleLen + '字符），建议10-70字符，包含核心关键词' :
                '⚠️ 标题太长（' + titleLen + '字符），超过70字符会被Google截断', 2)

    const descLen = (seo.site_description || '').length
    check('基础SEO', 'Meta描述（Description）', descLen >= 50 && descLen <= 160,
        descLen === 0 ? '❌ 未设置Meta描述，搜索结果中将显示随机抓取的文字' :
            descLen < 50 ? '⚠️ 描述太短（' + descLen + '字符），建议50-160字符' :
                '⚠️ 描述太长（' + descLen + '字符），超过160字符会被截断', 2)

    const kwLen = (seo.site_keywords || '').length
    check('基础SEO', '关键词（Keywords）', kwLen > 0,
        '❌ 未设置关键词，添加5-10个核心关键词（英文逗号分隔）')

    check('基础SEO', 'OG分享图片', !!seo.og_image,
        '⚠️ 未设置OG图片，社交媒体分享时不会显示封面图（建议1200×630px）')

    // ── 2. Google 工具 ───────────────────────────────────────
    check('Google工具', 'Google Analytics', !!(seo.google_analytics),
        '❌ 未配置Google Analytics，无法统计网站流量！请到 analytics.google.com 创建', 2)

    check('Google工具', 'Google Search Console', !!(seo.google_search_console),
        '❌ 未配置Search Console验证码，Google无法识别你为网站所有者！请到 search.google.com/search-console 配置', 2)

    const robotsTxt = seo.robots_txt || ''
    const hasSitemapInRobots = robotsTxt.toLowerCase().includes('sitemap')
    check('Google工具', 'Robots.txt 包含 Sitemap', hasSitemapInRobots,
        '⚠️ robots.txt中未声明sitemap地址，建议添加: Sitemap: https://www.sunseasteel.com/sitemap.xml')

    const blocksApi = robotsTxt.toLowerCase().includes('disallow: /api/')
    check('Google工具', 'Robots.txt 允许 API 访问', !blocksApi,
        '🔴 致命！robots.txt 禁止了 /api/ 路径，Google 无法渲染 SPA 页面！请立即删除 Disallow: /api/', 3)

    // ── 2.5 AI Agent 优化 ────────────────────────────────────
    const llmsTxt = seo.llms_txt || ''
    const hasH1 = llmsTxt.trim().startsWith('# ')
    const hasLinks = llmsTxt.includes('[') && llmsTxt.includes(']') && llmsTxt.includes('(') && llmsTxt.includes(')')
    check('AI Agent 优化', 'llms.txt (AI 访问页)', !!llmsTxt,
        '⚠️ 未配置 llms.txt，AI 爬虫（如 GPT-4）可能无法快速理解并引用您的网站内容。', 1)
    if (llmsTxt) {
        check('AI Agent 优化', 'llms.txt 格式规范 (H1)', hasH1,
            '❌ llms.txt 缺少必需的 H1 标题（例如 "# 标题"），这会影响 AI 对内容的权重判断。', 1)
        check('AI Agent 优化', 'llms.txt 包含链接', hasLinks,
            '❌ llms.txt 似乎不包含任何 Markdown 链接，AI 代理将无法浏览您的产品页面。', 1)
    }

    // ── 3. 公司信息 ──────────────────────────────────────────
    const company = getOne('SELECT * FROM company WHERE id = 1') || {}

    check('公司信息', '公司名称', !!(company.name && company.name_en),
        '❌ 公司名称（中英文）未填写完整')
    check('公司信息', '公司简介', !!(company.description && company.description_en),
        '❌ 公司简介（中英文）未填写完整，影响About页面SEO')
    check('公司信息', '联系方式', !!(company.phone && company.email),
        '⚠️ 联系电话或邮箱未填写，影响Google商家信任度')
    check('公司信息', '公司Logo', !!company.logo,
        '❌ 未上传Logo，网站看起来不专业')

    // ── 4. 产品 SEO ──────────────────────────────────────────
    const products = getAll('SELECT * FROM products WHERE status = 1')
    const totalProducts = products.length

    check('产品SEO', '已发布产品数量', totalProducts >= 5,
        totalProducts === 0 ? '❌ 没有任何已发布产品！Google需要有内容才能收录' :
            '⚠️ 仅有' + totalProducts + '个产品，建议至少5个以丰富网站内容', 2)

    if (totalProducts > 0) {
        const noTitle = products.filter(p => !p.seo_title)
        const noDesc = products.filter(p => !isMetaDescriptionWithinRange(p.seo_description))
        const noImages = products.filter(p => !p.images).length
        const noNameEn = products.filter(p => !p.name_en).length

        if (noTitle.length > 0) {
            const examples = noTitle.slice(0, 3).map(p => `《${p.name_en || p.name}》`).join(', ')
            const more = noTitle.length > 3 ? ' 等' : ''
            check('产品SEO', '自定义 SEO 标题', false,
                `❌ ${noTitle.length}/${totalProducts} 个产品未设置专属的 SEO 标题（目前只能使用普通产品名称作为网页标题）。<br><b>定位排查:</b> 请检查 ${examples}${more}，前往 <a href="#/admin/products" style="color:#3b82f6;text-decoration:underline;">产品管理</a> 补充优化。`, 2)
        } else {
            check('产品SEO', '自定义 SEO 标题', true, '', 2)
        }

        if (noDesc.length > 0) {
            const examples = noDesc.slice(0, 3).map(p => `《${p.name_en || p.name}》`).join(', ')
            const more = noDesc.length > 3 ? ' 等' : ''
            check('产品SEO', '自定义 SEO 描述', false,
                `⚠️ ${noDesc.length}/${totalProducts} 个产品 SEO 描述缺失或不在 120-160 字符范围内（Google 可能抓取随机正文）。<br><b>定位排查:</b> 请检查 ${examples}${more}。`)
        } else {
            check('产品SEO', '自定义 SEO 描述', true, '')
        }

        if (noImages > 0) {
            check('产品SEO', '产品图片', false,
                `❌ ${noImages}/${totalProducts} 个产品没有图片，产品无图片严重影响排名和转化`)
        } else {
            check('产品SEO', '产品图片', true, '')
        }

        if (noNameEn > 0) {
            warn('产品SEO', '产品英文名称',
                `⚠️ ${noNameEn}/${totalProducts} 个产品缺少英文名称，影响海外客户搜索`)
        }
    }

    // ── 5. 新闻 / 文章 SEO ───────────────────────────────────
    const news = getAll('SELECT * FROM news WHERE status = 1')
    const totalNews = news.length

    if (totalNews === 0) {
        warn('内容营销', '新闻/文章数量',
            '⚠️ 没有发布任何文章，定期发布行业文章是提升Google排名的最重要手段之一！建议每周1-2篇')
    } else {
        check('内容营销', '新闻/文章数量', totalNews >= 3,
            `当前${totalNews}篇文章，建议至少3篇以上，且定期更新`)

        const noSeoTitle = news.filter(n => !n.seo_title)
        if (noSeoTitle.length > 0) {
            const examples = noSeoTitle.slice(0, 3).map(n => `《${n.title_en || n.title}》`).join(', ')
            const more = noSeoTitle.length > 3 ? ' 等' : ''
            check('内容营销', '自定义 SEO 标题', false,
                `⚠️ ${noSeoTitle.length}/${totalNews} 篇文章未设置专属的 SEO 标题（目前只能使用普通文章标题）。<br><b>定位排查:</b> 请检查 ${examples}${more}，前往 <a href="#/admin/news" style="color:#3b82f6;text-decoration:underline;">文章管理</a> 补充优化。`)
        } else {
            check('内容营销', '自定义 SEO 标题', true, '')
        }

        const weakNewsDesc = news.filter(n => !isMetaDescriptionWithinRange(n.seo_description))
        if (weakNewsDesc.length > 0) {
            const examples = weakNewsDesc.slice(0, 3).map(n => `《${n.title_en || n.title}》`).join(', ')
            const more = weakNewsDesc.length > 3 ? ' 等' : ''
            check('内容营销', '自定义 SEO 描述', false,
                `⚠️ ${weakNewsDesc.length}/${totalNews} 篇文章 SEO 描述缺失或不在 120-160 字符范围内。请检查 ${examples}${more}。`)
        } else {
            check('内容营销', '自定义 SEO 描述', true, '')
        }

        const noSlug = news.filter(n => !n.slug).length
        if (noSlug > 0) {
            warn('内容营销', 'URL Slug',
                `⚠️ ${noSlug}/${totalNews} 篇文章没有自定义URL slug，英文slug对SEO更友好`)
        }
    }

    // ── 6. 页面文本 ──────────────────────────────────────────
    const pageTexts = getOne('SELECT * FROM page_texts WHERE id = 1') || {}
    const ptFields = ['featured_subtitle_en', 'categories_subtitle_en', 'cta_title_en', 'contact_page_title_en']
    const ptEmpty = ptFields.filter(f => !pageTexts[f]).length
    if (ptEmpty > 0) {
        warn('页面内容', '前台页面文案', `⚠️ ${ptEmpty} 处前台英文文案未填写，影响各页面搜索排名`)
    }

    // ── 7. Hero 首页 ─────────────────────────────────────────
    const hero = getOne('SELECT * FROM hero_content WHERE id = 1') || {}
    check('首页', 'Hero标题', !!(hero.title_en),
        '❌ 首页Hero英文标题未设置，首页是权重最高的页面')
    check('首页', 'Hero副标题', !!(hero.subtitle_en),
        '⚠️ 首页Hero英文副标题未设置')

    // ── Calculate final score ────────────────────────────────
    const finalScore = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0

    // Group results by category
    const categories = {}
    results.forEach(r => {
        if (!categories[r.category]) categories[r.category] = []
        categories[r.category].push(r)
    })

    res.json({
        score: finalScore,
        totalChecks: results.length,
        passed: results.filter(r => r.status === 'pass').length,
        warnings: results.filter(r => r.status === 'warn').length,
        failed: results.filter(r => r.status === 'fail').length,
        categories,
        topTips: [
            '📝 每个产品和文章都单独设置SEO标题 + 描述',
            '📰 每周发布1-2篇高质量的行业文章（英文），Google最看重持续更新',
            '🔑 标题中包含目标关键词，如：Steel Pipe, Steel Coil, Steel Plate',
            '🖼️ 每个产品至少3张高清图片，图片文件名使用英文描述',
            '🔗 在Google Search Console提交sitemap: /sitemap.xml',
            '📊 通过Google Analytics观察哪些页面流量高，持续优化'
        ]
    })
})

// ── AI SEO: deterministic audit of titles / descriptions / slugs / duplicates ──
// POST /api/seo/ai/audit  { types?: ['news','product'], include_ok?: boolean }
router.post('/ai/audit', authMiddleware, (req, res) => {
    try {
        const types = Array.isArray(req.body?.types) && req.body.types.length ? req.body.types : ['news', 'product']
        const includeOk = req.body?.include_ok === true || req.body?.include_ok === 'true'
        res.json(auditSeoContent({}, { types, includeOk }))
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message })
    }
})

// POST /api/seo/ai/optimize
// { apply?: boolean, types?, limit?=20, offset?=0, ids?, force?, channel_id?, model? }
// Dry-run by default: returns AI proposals without writing to the database.
router.post('/ai/optimize', authMiddleware, async (req, res) => {
    try {
        const b = req.body || {}
        const result = await optimizeSeoWithAi({}, {
            apply: b.apply === true || b.apply === 'true',
            types: Array.isArray(b.types) && b.types.length ? b.types : ['news', 'product'],
            limit: b.limit ? parseInt(b.limit, 10) : 20,
            offset: b.offset ? parseInt(b.offset, 10) : 0,
            ids: Array.isArray(b.ids) ? b.ids : null,
            force: b.force === true || b.force === 'true',
            channelId: b.channel_id || null,
            model: b.model || null
        })
        res.json(result)
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message })
    }
})

// POST /api/seo/ai/duplicates
// { apply?: boolean, use_ai?: boolean, action?: 'unpublish'|'redirect'|'delete', types?, channel_id?, model? }
router.post('/ai/duplicates', authMiddleware, async (req, res) => {
    try {
        const b = req.body || {}
        const action = ['unpublish', 'redirect', 'delete'].includes(b.action) ? b.action : 'unpublish'
        const result = await dedupeSeoWithAi({}, {
            apply: b.apply === true || b.apply === 'true',
            useAi: b.use_ai !== false && b.use_ai !== 'false',
            action,
            types: Array.isArray(b.types) && b.types.length ? b.types : ['news', 'product'],
            channelId: b.channel_id || null,
            model: b.model || null
        })
        res.json(result)
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message })
    }
})

export default router

