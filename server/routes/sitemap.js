import { Router } from 'express'
import { getAll, getOne } from '../db.js'
import { getVisibleCategoryIds, visibleProductWhere } from '../services/catalogVisibility.js'
import {
    CATEGORY_INDEX_LASTMOD_QUERY,
    PRODUCT_CATEGORY_SITEMAP_QUERY,
    NEWS_CATEGORY_SITEMAP_QUERY
} from '../services/sitemapCategoryQueries.js'
import { PRIMARY_CONTENT_LANGS, getLocalizedCoverage, getRouteIndexableLangs, indexableLangs, isNewsLocalized, isProductLocalized, localizedLangsForItem } from '../services/indexingPolicy.js'
import { loadTranslationsForLang, translateNews } from '../helpers/translate.js'

const router = Router()

const BASE_URL = 'https://www.sunseasteel.com'

function visibleCategories() {
    const categories = getAll('SELECT id, parent_id, is_enabled FROM categories')
    return getVisibleCategoryIds(categories)
}

function escapeXml(str) {
    if (!str) return ''
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
}

function getActiveLangs() {
    try {
        const langs = getAll(`SELECT code, seo_index_ready FROM languages WHERE status = 1 ORDER BY code`)
        if (langs && langs.length) return langs
    } catch {}
    return [{ code: 'en', seo_index_ready: 1 }]
}

function readyLangCodes(activeLangs) {
    return activeLangs
        .filter(l => l.seo_index_ready || PRIMARY_CONTENT_LANGS.includes(l.code))
        .map(l => l.code)
}

function getSeoSettings() {
    try { return getOne('SELECT * FROM seo_settings WHERE id = 1') || {} } catch(e){return {}}
}

function hreflangLinks(path, activeLangs, seoSettings = {}) {
    const enPath = `/en${path === '/' ? '' : path}`
    return activeLangs.map(l => {
        const code = (l.code || '').trim()
        let actualHreflang = code
        if (code === 'en' && seoSettings.hreflang_en) actualHreflang = seoSettings.hreflang_en
        if (code === 'zh' && seoSettings.hreflang_zh) actualHreflang = seoSettings.hreflang_zh
        const langPath = `/${code}${path === '/' ? '' : path}`
        return `    <xhtml:link rel="alternate" hreflang="${escapeXml(actualHreflang)}" href="${escapeXml(BASE_URL + langPath)}" />`
    }).concat([
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(BASE_URL + enPath)}" />`
    ]).join('\n')
}

function buildUrlset(urls, { withNews = false } = {}) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"${withNews ? '\n        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"' : ''}>
${urls.join('\n')}
</urlset>`
}

function emptyUrlset() {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
</urlset>`
}

function urlEntry({ loc, lastmod, changefreq, priority, hreflang, imagesHTML = '', extraXML = '' }) {
    const lastmodTag = lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''
    return `  <url>
    <loc>${escapeXml(loc)}</loc>
${lastmodTag}    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
${hreflang}
${imagesHTML}${extraXML ? extraXML + '\n' : ''}  </url>`
}

// Parse date from either "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DDTHH:..." ISO format
function toDateStr(val, fallback) {
    if (!val) return fallback
    return String(val).split(/[T ]/)[0] || fallback
}

function latestDate(sql, fallback = '2024-03-01') {
    try {
        const row = getOne(sql)
        return toDateStr(row?.d, fallback)
    } catch {
        return fallback
    }
}

function maxDate(...dates) {
    return dates.filter(Boolean).sort().pop() || '2024-03-01'
}

// ── Sitemap Index (/sitemap.xml) ─────────────────────────────
router.get('/', (req, res) => {
    let lastProdDate = '2024-03-01'
    let lastNewsDate = '2024-03-01'
    let lastCatDate = '2024-03-01'
    let lastStaticDate = '2024-03-01'
    try {
        const lp = getOne('SELECT COALESCE(updated_at, created_at) as d FROM products WHERE status=1 ORDER BY d DESC LIMIT 1')
        if (lp && lp.d) lastProdDate = toDateStr(lp.d, '2024-03-01')
        
        const ln = getOne('SELECT COALESCE(updated_at, created_at) as d FROM news WHERE status=1 ORDER BY d DESC LIMIT 1')
        if (ln && ln.d) lastNewsDate = toDateStr(ln.d, '2024-03-01')
        
        const lc = getOne(CATEGORY_INDEX_LASTMOD_QUERY)
        if (lc && lc.d) lastCatDate = toDateStr(lc.d, '2024-03-01')
        
        lastStaticDate = new Date().toISOString().split('T')[0] // Static always has futures changing today
    } catch(e) {}
    
    // Explicitly fallback if not set to prevent syntax issues
    const catDate = lastCatDate || '2024-03-01'
    const statDate = lastStaticDate || '2024-03-01'
    
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${BASE_URL}/sitemap-static.xml</loc>
    <lastmod>${statDate}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${BASE_URL}/sitemap-products.xml</loc>
    <lastmod>${lastProdDate}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${BASE_URL}/sitemap-categories.xml</loc>
    <lastmod>${catDate}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${BASE_URL}/sitemap-news.xml</loc>
    <lastmod>${lastNewsDate}</lastmod>
  </sitemap>
</sitemapindex>`
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.send(xml)
})

// ── Static pages sitemap ─────────────────────────────────────
router.get('/static', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    try {
        const activeLangs = getActiveLangs()
        const todayStr = new Date().toISOString().split('T')[0]
        const productDate = latestDate('SELECT COALESCE(updated_at, created_at) AS d FROM products WHERE status=1 ORDER BY d DESC LIMIT 1')
        const newsDate = latestDate('SELECT COALESCE(updated_at, created_at) AS d FROM news WHERE status=1 ORDER BY d DESC LIMIT 1')
        const companyDate = latestDate('SELECT updated_at AS d FROM company WHERE id=1')
        const pageTextsDate = latestDate('SELECT updated_at AS d FROM page_texts WHERE id=1')
        const heroDate = latestDate('SELECT updated_at AS d FROM hero_content WHERE id=1')
        const seoDate = latestDate('SELECT updated_at AS d FROM seo_settings WHERE id=1')
        const factoryDate = maxDate(
            latestDate('SELECT created_at AS d FROM factory_groups ORDER BY d DESC LIMIT 1'),
            latestDate('SELECT created_at AS d FROM factory_media ORDER BY d DESC LIMIT 1')
        )
        const roofingDate = latestDate('SELECT created_at AS d FROM roofing_profiles ORDER BY d DESC LIMIT 1')
        const dailyPriceDate = latestDate('SELECT COALESCE(updated_at, created_at) AS d FROM daily_prices ORDER BY d DESC LIMIT 1')

        // Use the real content timestamp for each static page instead of
        // stamping every URL with today's date on every request.
        const staticPages = [
            { loc: '/', priority: '1.0', changefreq: 'weekly', lastmod: maxDate(productDate, companyDate, pageTextsDate, heroDate, seoDate), routeType: 'home' },
            { loc: '/products', priority: '0.9', changefreq: 'weekly', lastmod: productDate, routeType: 'productsList' },
            { loc: '/news', priority: '0.8', changefreq: 'weekly', lastmod: newsDate, routeType: 'newsList' },
            { loc: '/factory', priority: '0.8', changefreq: 'weekly', lastmod: maxDate(factoryDate, companyDate), routeType: 'factory' },
            { loc: '/about', priority: '0.7', changefreq: 'monthly', lastmod: maxDate(companyDate, pageTextsDate, seoDate), routeType: 'about' },
            { loc: '/contact', priority: '0.7', changefreq: 'monthly', lastmod: maxDate(companyDate, pageTextsDate, seoDate), routeType: 'contact' },
            // RAL colors have no trustworthy timestamp; omit lastmod rather than
            // inventing one.
            { loc: '/news/ral-colors', priority: '0.5', changefreq: 'yearly', lastmod: null, routeType: 'staticNews' },
            { loc: '/news/roofing-profiles', priority: '0.7', changefreq: 'weekly', lastmod: roofingDate, routeType: 'staticNews' },
            { loc: '/news/futures-price', priority: '0.8', changefreq: 'daily', lastmod: todayStr, routeType: 'staticNews' },
            { loc: '/news/daily-price', priority: '0.8', changefreq: 'daily', lastmod: dailyPriceDate, routeType: 'staticNews' },
        ]

        const seoSettings = getSeoSettings()
        const urls = []
        const indexableCodes = readyLangCodes(activeLangs)
        for (const p of staticPages) {
            // Listing and informational pages follow the SSR route policy:
            // primary locales plus every enabled language whose SEO readiness
            // switch is on.
            const pageLangs = p.routeType
                ? indexableLangs(activeLangs, getRouteIndexableLangs(p.routeType, indexableCodes))
                : indexableLangs(activeLangs, new Set(indexableCodes))
            for (const l of pageLangs) {
                const langPath = `/${l.code}${p.loc === '/' ? '' : p.loc}`
                urls.push(urlEntry({
                    loc: BASE_URL + langPath,
                    lastmod: p.lastmod,
                    changefreq: p.changefreq,
                    priority: p.priority,
                    hreflang: hreflangLinks(p.loc, pageLangs, seoSettings)
                }))
            }
        }

        res.send(buildUrlset(urls))
    } catch (e) {
        console.error('Static sitemap error:', e)
        res.status(500).send('Internal Server Error')
    }
})

// ── Categories sitemap ─────────────────────────────────────────
router.get('/categories', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    try {
        const fallbackDate = '2024-03-01'
        const activeLangs = getActiveLangs()
        const seoSettings = getSeoSettings()
        // Category listing pages share the SSR route policy (primary locales
        // plus every enabled language whose SEO readiness switch is on).
        const indexableCodes = readyLangCodes(activeLangs)
        const catLangs = indexableLangs(activeLangs, getRouteIndexableLangs('productCategory', indexableCodes))
        const newsCatLangs = indexableLangs(activeLangs, getRouteIndexableLangs('newsCategory', indexableCodes))
        const urls = []

        // Product categories
        const ids = visibleCategories()
        const categories = getAll(PRODUCT_CATEGORY_SITEMAP_QUERY)
            .filter(category => ids.has(category.id))
        for (const c of categories) {
            const catSlug = c.slug || c.name_en?.toLowerCase().replace(/\s+/g, '-') || c.id
            const locPath = `/products/category/${catSlug}`
            const lastmod = toDateStr(c.lastmod_date, fallbackDate)
            for (const l of catLangs) {
                urls.push(urlEntry({
                    loc: BASE_URL + '/' + l.code + locPath,
                    lastmod,
                    changefreq: 'weekly',
                    priority: '0.9',
                    hreflang: hreflangLinks(locPath, catLangs, seoSettings)
                }))
            }
        }

        // News categories
        const newsCategories = getAll(NEWS_CATEGORY_SITEMAP_QUERY)
        for (const nc of newsCategories) {
            if (!nc.slug) continue
            const locPath = `/news/category/${nc.slug}`
            const lastmod = toDateStr(nc.lastmod_date, fallbackDate)
            for (const l of newsCatLangs) {
                urls.push(urlEntry({
                    loc: BASE_URL + '/' + l.code + locPath,
                    lastmod,
                    changefreq: 'weekly',
                    priority: '0.8',
                    hreflang: hreflangLinks(locPath, newsCatLangs, seoSettings)
                }))
            }
        }

        res.send(buildUrlset(urls))
    } catch (e) {
        console.error('Categories sitemap error:', e)
        res.status(500).send('Internal Server Error')
    }
})

// ── Products sitemap ─────────────────────────────────────────
router.get('/products', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    try {
        const fallbackDate = '2024-03-01'
        const activeLangs = getActiveLangs()
        const readyLangs = activeLangs.filter(l => l.seo_index_ready || PRIMARY_CONTENT_LANGS.includes(l.code))

        const visibility = visibleProductWhere('p', visibleCategories())
        // Primary: status=1 (active). Fallback: all products (handles non-standard status values)
        let products = getAll(`SELECT p.id, p.slug, p.name_en, p.name, p.description, p.images, COALESCE(p.updated_at, p.created_at) as lastmod_date FROM products p WHERE p.status = 1${visibility.clause} ORDER BY p.id DESC`, visibility.params)
        if (!products || products.length === 0) {
            // Fallback for non-standard status values — but NEVER leak offline
            // (status = 0) or hidden products into the sitemap.
            products = getAll(`SELECT p.id, p.slug, p.name_en, p.name, p.description, p.images, COALESCE(p.updated_at, p.created_at) as lastmod_date FROM products p WHERE p.status != 0${visibility.clause} ORDER BY p.id DESC`, visibility.params)
            if (products && products.length > 0) {
                console.log(`[sitemap] WARN: No products with status=1 found; using ${products.length} products with status != 0 as fallback`)
            }
        } else {
            console.log(`[sitemap] Products sitemap: ${products.length} products found`)
        }

        const urls = []
        const seoSettings = getSeoSettings()

        // For non-English/non-Chinese languages only include the variant when a
        // *fully localizing* translation exists (name AND description in the
        // translations table). Mirrors the SSR forceNoindex check in server/index.js.
        const coverage = getLocalizedCoverage()

        for (const p of products || []) {
            const prodSlug = p.slug || p.id
            const prodPath = `/products/${prodSlug}`
            const lastmod = toDateStr(p.lastmod_date, fallbackDate)
            const localized = coverage.get(`product:${p.id}`) || null
            // zh is only emitted when the product really has Chinese content
            // (mirrors the SSR forceNoindex check for English-only products).
            const allowed = localizedLangsForItem(readyLangs, localized, isProductLocalized(p, 'zh'))
            const langs = readyLangs.filter(l => allowed.has(l.code))

            for (const l of langs) {
                let imagesHTML = ''
                if (p.images) {
                    const titleStr = p[`name_${l.code}`] || p.name_en || p.name || 'product'
                    const imgList = String(p.images).split(',').filter(Boolean).slice(0, 5) // Map up to 5 images per product
                    imagesHTML = imgList.map(img => {
                        const imgUrl = img.startsWith('http') ? img : BASE_URL + img
                        return `    <image:image>\n      <image:loc>${escapeXml(imgUrl)}</image:loc>\n      <image:title>${escapeXml(titleStr)}</image:title>\n    </image:image>`
                    }).join('\n')
                }
                
                urls.push(urlEntry({
                    loc: BASE_URL + '/' + l.code + prodPath,
                    lastmod,
                    changefreq: 'weekly',
                    priority: '0.8',
                    hreflang: hreflangLinks(prodPath, langs, seoSettings),
                    imagesHTML
                }))
            }
        }

        res.send(buildUrlset(urls))
    } catch (e) {
        console.error('Products sitemap error:', e.message, e.stack)
        res.status(500).send('Internal Server Error')
    }
})

// ── News sitemap ─────────────────────────────────────────────
router.get('/news', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    try {
        const fallbackDate = '2024-03-01'
        const activeLangs = getActiveLangs()
        const readyLangs = activeLangs.filter(l => l.seo_index_ready || PRIMARY_CONTENT_LANGS.includes(l.code))
        const news = getAll(`SELECT slug, id, title_en, title, content, cover_image, created_at, COALESCE(updated_at, created_at) as lastmod_date FROM news WHERE status = 1 ORDER BY id DESC`)

        // zh translations live in the `translations` table (injected as title_zh /
        // content_zh by translateNews) — the news table has no *_zh columns.
        let zhMap = null
        try {
            zhMap = loadTranslationsForLang('zh')
            if (zhMap) news.forEach(n => translateNews(n, zhMap, 'zh'))
        } catch (e) { zhMap = null }

        // For non-English/non-Chinese languages only include the variant when a
        // *fully localizing* translation exists (title AND content). Mirrors the
        // SSR forceNoindex check in server/index.js.
        const coverage = getLocalizedCoverage()

        const seoSettings = getSeoSettings()
        const urls = []
        const nowMs = Date.now()
        const NEWS_WINDOW_MS = 2 * 24 * 60 * 60 * 1000
        for (const n of news) {
            const slug = n.slug || n.id
            const newsPath = `/news/${slug}`
            const lastmod = toDateStr(n.lastmod_date, fallbackDate)
            // Google News extension is only valid for articles published in the
            // last 48 hours; older entries stay as plain sitemap URLs.
            let newsPubDate = ''
            if (n.created_at) {
                const t = new Date(String(n.created_at).replace(' ', 'T')).getTime()
                if (!Number.isNaN(t) && nowMs - t <= NEWS_WINDOW_MS && t - nowMs < 24 * 60 * 60 * 1000) {
                    newsPubDate = new Date(t).toISOString()
                }
            }
            const localized = coverage.get(`news:${n.id}`) || null
            // zh is only emitted when the article really has Chinese content
            // (English-only articles must not be listed as /zh duplicates).
            const allowed = localizedLangsForItem(readyLangs, localized, isNewsLocalized(n, 'zh'))
            const langs = readyLangs.filter(l => allowed.has(l.code))

            for (const l of langs) {
                let imagesHTML = ''
                const titleStr = n[`title_${l.code}`] || n.title_en || n.title || 'news article'
                if (n.cover_image) {
                    const imgUrl = String(n.cover_image).startsWith('http') ? n.cover_image : BASE_URL + n.cover_image
                    imagesHTML = `    <image:image>\n      <image:loc>${escapeXml(imgUrl)}</image:loc>\n      <image:title>${escapeXml(titleStr)}</image:title>\n    </image:image>\n`
                }
                let extraXML = ''
                if (newsPubDate) {
                    extraXML = `    <news:news>\n      <news:publication>\n        <news:name>${escapeXml(seoSettings.site_name || 'SUNSEA STEEL')}</news:name>\n        <news:language>${escapeXml(l.code)}</news:language>\n      </news:publication>\n      <news:publication_date>${newsPubDate}</news:publication_date>\n      <news:title>${escapeXml(titleStr)}</news:title>\n    </news:news>`
                }

                urls.push(urlEntry({
                    loc: BASE_URL + '/' + l.code + newsPath,
                    lastmod,
                    changefreq: 'monthly',
                    priority: '0.6',
                    hreflang: hreflangLinks(newsPath, langs, seoSettings),
                    imagesHTML,
                    extraXML
                }))
            }
        }

        res.send(buildUrlset(urls, { withNews: true }))
    } catch (e) {
        console.error('News sitemap error:', e)
        res.status(500).send('Internal Server Error')
    }
})

export default router
