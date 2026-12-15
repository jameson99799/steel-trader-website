import express from 'express'
import 'express-async-errors'
import cors from 'cors'
import compression from 'compression'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { readFileSync, existsSync, unlinkSync } from 'fs'
import { sanitizeRichHtml } from '../src/utils/sanitizeHtml.js'
import { sizeContentImages } from '../src/utils/sizeContentImages.js'
import sharp from 'sharp'

import { initDb, getAll, getOne, run, findFuzzyBySlug } from './db.js'
import {
  loadTranslationsForLang,
  translateProduct,
  translateNews,
  translateCategory,
  translateCompany,
  translatePageTexts,
  translateRoofingProfile,
  translateFactoryGroup,
  translateFactoryMedia
} from './helpers/translate.js'
import { getSeoCopy, getStaticPageCopy, getHomeLabels, fillTemplate } from './services/seoContent.js'
import { resolveUiText } from './services/uiText.js'
import { getVisibleCategoryIds, visibleProductWhere } from './services/catalogVisibility.js'
import {
  getSeoResponsePolicy,
  renderSeoDocument,
  renderSeoErrorPage
} from './services/seoDocument.js'
import { renderUrl } from './services/puppeteerRenderer.js'
import { getPublicTranslationSettings } from './services/publicInitialState.js'
import { buildHomeInitialState } from './services/homeInitialState.js'
import { resolveHomeFaqs } from './services/homeFaq.js'
import { createDailyPriceStore } from './services/dailyPrice.js'
import { computePanelRowPrice } from '../shared/dailyPriceCalc.js'
import { finalizeTitle } from '../shared/seoTitle.js'
import { createFaviconHandler } from './services/favicon.js'
import authRoutes from './routes/auth.js'
import securityRoutes from './routes/security.js'
import categoriesRoutes from './routes/categories.js'
import productsRoutes from './routes/products.js'
import companyRoutes from './routes/company.js'
import heroRoutes from './routes/hero.js'
import inquiriesRoutes from './routes/inquiries.js'
import uploadRoutes from './routes/upload.js'
import pageTextsRoutes from './routes/pagetexts.js'
import newsRoutes from './routes/news.js'
import newsCategoriesRoutes from './routes/news-categories.js'
import newsEnhanceRoutes from './routes/news-enhance.js'
import seoRoutes from './routes/seo.js'
import sitemapRoutes from './routes/sitemap.js'
import languagesRoutes from './routes/languages.js'
import translationRoutes, { processTranslationQueue } from './routes/translation.js'
import translationJobsRoutes, { resetStaleJobs } from './routes/translation-jobs.js'
import sslRoutes from './routes/ssl.js'
import emailRoutes from './routes/email.js'
import { checkAndSendSslWarning } from './emailService.js'
import { stripSeoSecrets } from './services/seoSanitizer.js'
import { normalizeRobotsTxt } from './utils/robots.js'
import { finalizeMetaDescription } from './services/metaDescription.js'
import { sanitizeOrganizationType } from './services/seoSettingsSchema.js'
import { PRIMARY_CONTENT_LANGS, getLocalizedLangsFor, getRouteIndexableLangs, isProductLocalized, isNewsLocalized, localizedLangsForItem } from './services/indexingPolicy.js'
import { getSlugRedirect } from './services/contentDedupe.js'
import indexingRoutes, { startIndexingScheduler } from './routes/indexing.js'
import aiRoutes from './routes/ai.js'
import aiAutoPostRoutes from './routes/ai-auto-post.js'
import mailerRoutes from './routes/mailer.js'
import externalApiRoutes from './routes/external-api.js'
import productReviewRoutes from './routes/product-reviews.js'
import { productReviewStore } from './routes/product-reviews.js'
import {
  buildProductReviewUiLabels,
  buildReviewSchemaParts,
  formatProductReviewUiText
} from '../shared/productReviewSeo.js'
import backupRoutes from './routes/backup.js'
import mediaRoutes from './routes/media.js'
import crmAuthRoutes from './routes/crm-auth.js'
import crmUsersRoutes from './routes/crm-users.js'
import crmCustomersRoutes from './routes/crm-customers.js'
import crmMailerRoutes from './routes/crm-mailer.js'
import unsubscribeRoutes from './routes/unsubscribe.js'
import ralColorsRoutes from './routes/ral-colors.js'
import roofingProfilesRoutes from './routes/roofing-profiles.js'
import factoryRoutes from './routes/factory.js'
import futuresRoutes from './routes/futures.js'
import dailyPriceRoutes from './routes/daily-price.js'
import chatRoutes from './routes/chat.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
app.set('trust proxy', 1) // Trust reverse proxy to correctly report HTTP/HTTPS proto
const PORT = process.env.PORT || 3001
const NODE_ENV = process.env.NODE_ENV || 'development'

function publicCategoryIds() {
  return getVisibleCategoryIds(getAll('SELECT id, parent_id, is_enabled FROM categories'))
}

function publicProductVisibility(alias) {
  return visibleProductWhere(alias, publicCategoryIds())
}

async function startServer() {
  try {
    // 初始化数据库
    await initDb()
    console.log('✓ Database initialized')
    resetStaleJobs() // Reset any translation jobs stuck in 'running' from previous crash
    // Daily price board: seed today's entry with the spec defaults (GI/GL fields,
    // empty price rows) so the admin editor opens ready to fill prices.
    try {
      const dailyPriceStore = createDailyPriceStore({ getAll, getOne, run })
      if (dailyPriceStore.seedDefaultsIfEmpty()) console.log('✓ Daily price board seeded with defaults')
    } catch (e) {
      console.warn('Daily price seed skipped:', e.message)
    }
    try {
      processTranslationQueue()
      console.log('✓ Background translation queue worker started')
    } catch (e) {
      console.error('Failed to start translation worker:', e)
    }

    // Start Google Indexing background scheduler (survives pm2 restarts)
    if (NODE_ENV === 'production') {
      startIndexingScheduler()
    }

    // Auto sea pool timer: check every 6 hours
    function autoSeaPoolCheck() {
      try {
        const s = getOne('SELECT sea_pool_days FROM crm_settings WHERE id=1')
        const days = s?.sea_pool_days || 30
        const cutoff = new Date(Date.now() - days * 86400000).toISOString()
        const inactive = getAll(
          `SELECT id, owner_id FROM crm_customers WHERE status NOT IN ('公海池','已成交') AND last_activity_at < ?`, [cutoff]
        )
        const now = new Date().toISOString()
        for (const c of inactive) {
          run(`UPDATE crm_customers SET status='公海池', sea_pool_count = sea_pool_count + 1 WHERE id=?`, [c.id])
          run(`INSERT INTO crm_customer_history (customer_id,from_user_id,to_user_id,action,created_at) VALUES (?,?,NULL,'auto_pool',?)`,
            [c.id, c.owner_id, now])
        }
        if (inactive.length) console.log(`✓ Auto sea pool: moved ${inactive.length} inactive customers`)
      } catch (e) { /* crm tables may not exist */ }
    }
    setTimeout(autoSeaPoolCheck, 3000)
    setInterval(autoSeaPoolCheck, 6 * 60 * 60 * 1000)

    // ── Auto content-freshness scheduler (SEO date refresh) ────────────
    function autoFreshnessRefresh() {
      try {
        const settings = getOne('SELECT article_refresh_days, product_refresh_days FROM seo_settings WHERE id = 1')
        const articleDays = parseInt(settings?.article_refresh_days) || 0
        const productDays = parseInt(settings?.product_refresh_days) || 0
        if (articleDays > 0) {
          const r = run(
            `UPDATE news SET updated_at = CURRENT_TIMESTAMP WHERE status = 1
             AND (julianday('now') - julianday(COALESCE(updated_at, created_at))) >= ?`,
            [articleDays]
          )
          if ((r.changes || 0) > 0) console.log(`✓ Freshness refresh: updated ${r.changes} articles (>${articleDays}d old)`)
        }
        if (productDays > 0) {
          const r = run(
            `UPDATE products SET updated_at = CURRENT_TIMESTAMP WHERE status = 1
             AND (julianday('now') - julianday(COALESCE(updated_at, created_at))) >= ?`,
            [productDays]
          )
          if ((r.changes || 0) > 0) console.log(`✓ Freshness refresh: updated ${r.changes} products (>${productDays}d old)`)
        }
      } catch (e) { console.warn('Freshness refresh error:', e.message) }
    }
    setTimeout(autoFreshnessRefresh, 10000) // Run 10s after startup
    setInterval(autoFreshnessRefresh, 6 * 60 * 60 * 1000) // Then every 6 hours

    // ── SSL Expiry Email Warning Scheduler ──────────────────────────
    function autoSslWarningCheck() {
      checkAndSendSslWarning().catch(e => console.warn('SSL warning check error:', e.message))
    }
    setTimeout(autoSslWarningCheck, 15000) // Run 15s after startup
    setInterval(autoSslWarningCheck, 12 * 60 * 60 * 1000) // Then check every 12 hours

    // ── One-time cleanup of corrupt files on server start ──────────────
    try {
      const corruptFiles = ['1772267763272-657208953.jpg', '1774495865285-160388171.jpg']
      for (const file of corruptFiles) {
        const filePath = join(__dirname, '..', 'uploads', file)
        if (existsSync(filePath)) {
          unlinkSync(filePath)
          console.log(`[Cleanup] Deleted corrupted image file: ${file}`)
        }
      }
    } catch (e) {
      console.warn('Cleanup error:', e.message)
    }

    try {
      run(`UPDATE news SET slug = 'galvanized-steel-coil-guide' WHERE slug LIKE '%choose-the-r'`)
      run(`UPDATE news SET slug = 'color-coated-steel-coils-differences' WHERE slug LIKE '%pvdf-an'`)
    } catch (e) {}


    const corsOptions = {
      origin: NODE_ENV === 'production'
        ? process.env.ALLOWED_ORIGINS?.split(',') || '*'
        : '*',
      credentials: true
    }
    app.use(cors(corsOptions))

    // HTTPS redirect removed to prevent proxy loops

    // ── Security Firewalls ──────────────────────────────────────────────────
    app.use(helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
    }))

    app.use((req, res, next) => {
      const blocked = getOne("SELECT * FROM blocked_ips WHERE ip = ? AND blocked_until > datetime('now')", [req.ip])
      if (blocked) return res.status(403).json({ error: 'Your IP has been blocked.', reason: blocked.reason, blocked_until: blocked.blocked_until })
      next()
    })

    const loginLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: (req, res) => {
        const settings = getOne('SELECT login_max_attempts FROM security_settings WHERE id = 1')
        return settings ? settings.login_max_attempts : 5
      },
      handler: (req, res) => {
        const settings = getOne('SELECT login_block_minutes FROM security_settings WHERE id = 1') || { login_block_minutes: 15 }
        run("INSERT OR REPLACE INTO blocked_ips (ip, reason, blocked_until) VALUES (?, ?, datetime('now', '+' || ? || ' minutes'))", [req.ip, 'Too many failed login attempts', settings.login_block_minutes])
        res.status(429).json({ error: 'Too many login attempts. Your IP has been temporarily blocked.' })
      }
    })
    
    app.use('/api/auth/login', loginLimiter)
    app.use('/api/crm/auth/login', loginLimiter)

    const inquiryLimiter = rateLimit({
      windowMs: 60 * 60 * 1000,
      max: (req, res) => {
        const settings = getOne('SELECT inquiry_max_per_hour FROM security_settings WHERE id = 1')
        return settings ? settings.inquiry_max_per_hour : 10
      },
      handler: (req, res) => res.status(429).json({ error: 'Too many inquiries per hour.' })
    })

    const externalApiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      handler: (req, res) => res.status(429).json({ error: 'External API rate limit exceeded.' })
    })

    app.use('/api/inquiries', (req, res, next) => {
      if (req.method === 'POST') {
        return inquiryLimiter(req, res, next)
      }
      next()
    })
    // ────────────────────────────────────────────────────────────────────────


    // Gzip compression — reduces JS/CSS/HTML by ~70%, boosts PageSpeed
    app.use(compression({
      level: 6, // Balance between speed and compression ratio
      threshold: 1024, // Only compress responses > 1KB
      filter: (req, res) => {
        if (req.headers['x-no-compression']) return false
        return compression.filter(req, res)
      }
    }))

    // 请求体解析
    app.use(express.json({ limit: '200mb' }))
    app.use(express.urlencoded({ extended: true, limit: '200mb' }))
    // Allow large raw body for ZIP imports
    app.use('/api/crm/customers/import/zip', express.raw({ type: 'application/octet-stream', limit: '200mb' }))

    // ── HTTPS + www 强制重定向 (301) ─────────────────────────────────
    // Fixes "page redirects" in Google Search Console for http:// and non-www URLs
    if (NODE_ENV === 'production') {
      app.use((req, res, next) => {
        const host = req.headers.host || ''
        
        // Skip redirects for API requests, health checks, IP address hosts, and localhost
        const isApiOrHealth = req.path.startsWith('/api/') || req.path === '/health'
        const isIpOrLocal = /^(localhost|127\.0\.0\.1|::1|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(host)
        
        if (isApiOrHealth || isIpOrLocal) {
          return next()
        }

        const proto = req.headers['x-forwarded-proto'] || req.protocol
        const isHttps = proto === 'https'
        const isWww = host.startsWith('www.')
        if (!isHttps || !isWww) {
          const wwwHost = isWww ? host : `www.${host}`
          return res.redirect(301, `https://${wwwHost}${req.originalUrl}`)
        }
        next()
      })
    }

    // 安全头部
    app.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('X-XSS-Protection', '1; mode=block')
      next()
    })

    // Dynamic company icon first; packaged brand assets provide a deterministic fallback.
    app.get(
      '/:file(favicon\\.ico|favicon-32\\.png|favicon-16\\.png|favicon-192\\.png|apple-touch-icon\\.png)',
      createFaviconHandler({
        getCompany: () => getOne('SELECT favicon, logo FROM company WHERE id = 1'),
        projectRoot: join(__dirname, '..'),
        exists: existsSync,
        imageFactory: sharp
      })
    )

    // ── Next-Gen Image Auto-Conversion (WebP) ──
    app.use('/uploads', async (req, res, next) => {
      if (req.method !== 'GET') return next()
      const extMatch = req.path.match(/\.(jpg|jpeg|png|webp)$/i)
      if (!extMatch) return next()

      let originalPath = join(__dirname, '..', 'uploads', req.path)
      if (!existsSync(originalPath)) return next()

      const targetWidth = parseInt(req.query.w, 10)
      
      try {
        // Handle explicit width resizing (like ?w=500)
        if (targetWidth && targetWidth > 0 && targetWidth <= 2500) {
          const cachedResizedPath = originalPath + `_w${targetWidth}.webp`
          if (!existsSync(cachedResizedPath)) {
            let s = sharp(originalPath)
            // Fix transparency loss/black backgrounds for PNG/GIF -> WebP conversions
            if (!req.path.match(/\.webp$/i)) s = s.ensureAlpha()
            await s.resize(targetWidth).webp({ quality: 75, effort: 4 }).toFile(cachedResizedPath)
          }
          res.setHeader('Content-Type', 'image/webp')
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          return res.sendFile(cachedResizedPath)
        }

        // Standard next-gen auto conversion if browser simply requested jpg/png natively
        if (!req.path.match(/\.webp$/i) && (req.headers.accept || '').includes('image/webp')) {
          const webpPath = originalPath + '.webp'
          if (!existsSync(webpPath)) {
            await sharp(originalPath).ensureAlpha().webp({ quality: 80, effort: 4 }).toFile(webpPath)
          }
          res.setHeader('Content-Type', 'image/webp')
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          return res.sendFile(webpPath)
        }
      } catch (e) {
        console.error('Image processing failed for', req.path, e)
      }
      next()
    })

    // ── Dynamic SEO & AI Files ──────────────────────────────────────────────
    // Served before static to ensure DB overrides dist files
    app.get('/robots.txt', (req, res) => {
      try {
        const seo = getOne('SELECT robots_txt FROM seo_settings WHERE id = 1')
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=3600')
        let robotsTxt = normalizeRobotsTxt(
          (seo && seo.robots_txt) ? seo.robots_txt : 'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /crm/\nDisallow: /api/\n'
        )
        if (!robotsTxt.toLowerCase().includes('sitemap:')) {
          robotsTxt += '\nSitemap: https://www.sunseasteel.com/sitemap.xml\n'
        }
        if (!robotsTxt.toLowerCase().includes('llms.txt')) {
          // Referencing llms.txt via 'Link:' / 'llms.txt:' lines is NOT valid
          // robots.txt (RFC 9309) and Google Search Console flags each as an
          // "Unknown directive" error. Keep the references as comments only —
          // parsers ignore comment lines, and LLM crawlers look up /llms.txt
          // by convention anyway.
          robotsTxt += '\n# LLM agent guides:\n# llms.txt: https://www.sunseasteel.com/llms.txt\n# llms-full.txt: https://www.sunseasteel.com/llms-full.txt\n'
        }
        return res.send(robotsTxt.trim() + '\n')
      } catch (e) {}
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.send('User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /crm/\nDisallow: /api/\nSitemap: https://www.sunseasteel.com/sitemap.xml\n\n# LLM agent guides:\n# llms.txt: https://www.sunseasteel.com/llms.txt\n# llms-full.txt: https://www.sunseasteel.com/llms-full.txt\n')
    })

    app.get('/llms.txt', (req, res) => {
      try {
        const seo = getOne('SELECT llms_txt, llms_full_txt FROM seo_settings WHERE id = 1')
        const base = (seo?.llms_txt || '').trim()
        const companyRow = getOne('SELECT name_en, name, email, phone, whatsapp, address_en, address, description_en FROM company WHERE id = 1') || {}
        const cName = companyRow.name_en || companyRow.name || 'Sunsea Steel'
        const contactLines = []
        if (companyRow.email) contactLines.push(`- Email: ${companyRow.email}`)
        if (companyRow.phone) contactLines.push(`- Phone: ${companyRow.phone}`)
        if (companyRow.whatsapp) contactLines.push(`- WhatsApp: https://wa.me/${companyRow.whatsapp.replace(/[^0-9]/g, '')}`)
        if (companyRow.address_en || companyRow.address) contactLines.push(`- Address: ${companyRow.address_en || companyRow.address}`)

        const host = 'https://www.sunseasteel.com'
        const header = base || `# ${cName} — Steel Coil Manufacturer and Exporter`
        const contactSection = contactLines.length ? `\n\n## Contact\n${contactLines.join('\n')}\n- Website: ${host}` : `\n\n## Contact\n- Website: ${host}`
        const guideSection = `\n\n## Key Resources\n- [Products & Steel Coil Catalog](${host}/en/products)\n- [Steel Industry News & Technical Guides](${host}/en/news)\n- [Company Profile & Factory Overview](${host}/en/factory)\n- [Steel Coil Category Index](${host}/en/products)\n- [Full Site Guide (llms-full.txt)](${host}/llms-full.txt)`

        const out = header + contactSection + guideSection
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
        res.send(out)
      } catch (e) {
        res.status(404).send('Not Found')
      }
    })

    app.get('/llms-full.txt', (req, res) => {
      try {
        const seo = getOne('SELECT llms_txt, llms_full_txt FROM seo_settings WHERE id = 1')
        const base = (seo?.llms_full_txt || '').trim()
        const companyRow = getOne('SELECT name_en, name, email, phone, whatsapp, address_en, address, description_en FROM company WHERE id = 1') || {}
        const cName = companyRow.name_en || companyRow.name || 'Sunsea Steel'
        const host = 'https://www.sunseasteel.com'
        const contactLines = []
        if (companyRow.email) contactLines.push(`- Email: ${companyRow.email}`)
        if (companyRow.phone) contactLines.push(`- Phone: ${companyRow.phone}`)
        if (companyRow.whatsapp) contactLines.push(`- WhatsApp: https://wa.me/${companyRow.whatsapp.replace(/[^0-9]/g, '')}`)
        if (companyRow.address_en || companyRow.address) contactLines.push(`- Address: ${companyRow.address_en || companyRow.address}`)

        // Dynamic product catalog — every product with its page URL. Must honor
        // the same category visibility as the sitemap/SSR, otherwise AI crawlers
        // get links to products whose pages 404.
        const catalogVisibility = publicProductVisibility('p')
        const products = getAll(`SELECT p.slug, p.id, p.name_en, p.name, p.description_en FROM products p WHERE p.status = 1${catalogVisibility.clause} ORDER BY p.sort_order, p.id DESC LIMIT 100`, catalogVisibility.params) || []
        const productLines = products.map(p => {
          const pName = p.name_en || p.name
          const pDesc = (p.description_en || p.description || '').replace(/\s+/g, ' ').trim()
          return `- ${pName}${pDesc ? `: ${pDesc.substring(0, 220)}` : ''} — ${host}/en/products/${p.slug || p.id}`
        })
        const catalogSection = productLines.length
          ? `\n## Product Catalog\n${productLines.join('\n')}\n`
          : ''

        const sections = []
        if (base) sections.push(base)
        sections.push(`# ${cName} — Comprehensive Site Guide\n${(companyRow.description_en || '').substring(0, 500)}`)
        sections.push(`## Contact
${contactLines.join('\n')}
- Website: ${host}`)
        sections.push(`## Company & Factory
- [About Us](${host}/en/about)
- [Factory Tour](${host}/en/factory)
- [Contact & Quote Request](${host}/en/contact)`)
        sections.push(`## Products & Catalog
- [All Steel Coils](${host}/en/products)
- [Product Category Index](${host}/en/products)
- [Steel Pipe Category Index](${host}/en/products)`)
        sections.push(`## Technical Knowledge & News
- [Steel Industry News](${host}/en/news)
- [RAL Color Chart for PPGI / PPGL](${host}/en/news/ral-colors)
- [Roofing Sheet Profiles](${host}/en/news/roofing-profiles)
- [Real-time Steel Futures Prices](${host}/en/news/futures-price)`)
        if (catalogSection) sections.push(catalogSection.trim())
        sections.push(`## Machine-readable Sitemap
- [Sitemap Index](${host}/sitemap.xml)
- [Product Sitemap](${host}/sitemap-products.xml)
- [News Sitemap](${host}/sitemap-news.xml)`)

        const out = sections.filter(Boolean).join('\n\n')
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
        res.send(out)
      } catch (e) {
        res.status(404).send('Not Found')
      }
    })
    
    // 静态文件
    app.use('/uploads', express.static(join(__dirname, '..', 'uploads'), {
      maxAge: '1y',
      etag: true,
      setHeaders: (res, path) => {
        // Security: Prevent Stored XSS
        if (!/\.(jpg|jpeg|png|webp|gif|svg|ico)$/i.test(path)) {
          res.setHeader('Content-Disposition', 'attachment')
        }
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
    }))

    // Legacy entry URLs that duplicate the canonical home / language home:
    // /index.html → /en and /zh-cn → /zh (permanent 301, runs before static so
    // /index.html is never served as a duplicate 200 page)
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      const p = req.path
      const qs = req.url.slice(req.path.length)
      const lower = p.toLowerCase()
      if (lower === '/index.html' || lower === '/index.htm') {
        return res.redirect(301, '/en' + qs)
      }
      if (lower === '/zh-cn' || lower.startsWith('/zh-cn/')) {
        let rest = p.slice('/zh-cn'.length)
        if (rest === '/') rest = ''
        else if (rest.length > 1 && rest.endsWith('/')) rest = rest.slice(0, -1)
        return res.redirect(301, '/zh' + rest + qs)
      }
      next()
    })

    // 生产环境静态文件
    if (NODE_ENV === 'production') {
      // Hashed asset files get long cache (JS/CSS/images with hash in filename)
      app.use(express.static(join(__dirname, '..', 'dist'), {
        maxAge: '1y',
        etag: true,
        index: false,
        setHeaders(res, path) {
          if (path.endsWith('.html') || path.endsWith('/')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
          } else if (path.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
        }
      }))
    }

    // API 路由
    app.use('/api', (req, res, next) => {
      // Fast-path caching for public APIs to improve LCP & TTFB scores (60 seconds)
      if (req.method === 'GET') {
        const path = req.path;
        if (!path.startsWith('/admin') && !path.startsWith('/crm') && !path.startsWith('/auth') && !path.startsWith('/translation-jobs') && !path.startsWith('/media') && !path.startsWith('/upload')) {
          res.setHeader('Cache-Control', 'public, max-age=60');
        } else {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
      next();
    })
    app.use('/api/auth', authRoutes)
    app.use('/api/admin/security', securityRoutes)
    app.use('/api/categories', categoriesRoutes)
    app.use('/api/products', productsRoutes)
    app.use('/api/company', companyRoutes)
    app.use('/api/hero', heroRoutes)
    app.use('/api/inquiries', inquiriesRoutes)
    app.use('/api/upload', uploadRoutes)
    app.use('/api/media', mediaRoutes)
    app.use('/api/pagetexts', pageTextsRoutes)
    app.use('/api/news', newsEnhanceRoutes)  // MUST be before newsRoutes to avoid /:slug catchall
    app.use('/api/news', newsRoutes)
    app.use('/api/news-categories', newsCategoriesRoutes)
    app.use('/api/seo', seoRoutes)
    // Sitemap index + sub-sitemaps
    app.use('/sitemap.xml', sitemapRoutes)
    app.use('/sitemap-static.xml', (req, res, next) => { req.url = '/static'; sitemapRoutes(req, res, next) })
    app.use('/sitemap-products.xml', (req, res, next) => { req.url = '/products'; sitemapRoutes(req, res, next) })
    app.use('/sitemap-categories.xml', (req, res, next) => { req.url = '/categories'; sitemapRoutes(req, res, next) })
    app.use('/api/ral-colors', ralColorsRoutes)
    app.use('/api/roofing-profiles', roofingProfilesRoutes)
    app.use('/api/factory', factoryRoutes)
    app.use('/api/futures', futuresRoutes)
    app.use('/api/daily-price', dailyPriceRoutes)
    app.use('/sitemap-news.xml', (req, res, next) => { req.url = '/news'; sitemapRoutes(req, res, next) })
    app.use('/api/languages', languagesRoutes)
    app.use('/api/translation', translationRoutes)
    app.use('/api/translation-jobs', translationJobsRoutes)
    app.use('/api', sslRoutes)
    app.use('/api/email', emailRoutes)
    app.use('/api/indexing', indexingRoutes)
    app.use('/api/ai', aiRoutes)
    app.use('/api/ai-auto-post', aiAutoPostRoutes)
    app.use('/api/mailer', mailerRoutes)
    app.use('/api', unsubscribeRoutes)
    app.use('/api/external', externalApiLimiter, externalApiRoutes)
    app.use('/api/product-reviews', productReviewRoutes)
    app.use('/api/backup', backupRoutes)
    app.use('/api/crm/auth', crmAuthRoutes)
    app.use('/api/crm/users', crmUsersRoutes)
    app.use('/api/crm/customers', crmCustomersRoutes)
    app.use('/api/crm/mailer', mailerRoutes)  // Share same mailer routes
    app.use('/api/crm/email', emailRoutes)    // Share same email/SMTP routes
    app.use('/api/chat', chatRoutes)

    // 健康检查端点
    app.get('/health', (req, res) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() })
    })

    // 生产环境 SPA 路由 — 动态SEO Meta注入
    if (NODE_ENV === 'production') {
      const distIndexPath = join(__dirname, '..', 'dist', 'index.html')
      let indexHtmlTemplate = ''
      try { 
        indexHtmlTemplate = readFileSync(distIndexPath, 'utf8')
        // Removed inline CSS block to prevent 350KB HTML bloat. Let Vite's <link> tags handle it.
      } catch (e) {
        console.error('Failed to read or process dist/index.html:', e)
      }

      // ── Server-side 301 redirects for bare paths (no language prefix) ───────
      // This replaces client-side redirects in Vue Router, making them proper 301s
      // that Google treats as permanent redirects, not "redirect" pages
      const VALID_LANGS = new Set(['en','zh','es','fr','ru','ar','pt','tr','hi','th'])
      const SITE_PAGES = ['products', 'news', 'about', 'contact', 'factory', 'ral-colors', 'roofing-profiles']
      app.use((req, res, next) => {
        const p = req.path
        // Skip non-SPA paths
        if (p.startsWith('/api/') || p.startsWith('/uploads/') || p.startsWith('/admin') ||
            p.startsWith('/crm') || p.endsWith('.xml') || p === '/health' ||
            p.startsWith('/assets/')) return next()

        // ── Strict Trailing Slash Normalization ──
        // Permanent 301 redirect to version without trailing slash
        // Fixes Google Search Console "Duplicate without user-selected canonical"
        if (p.length > 1 && p.endsWith('/')) {
          const qs = req.url.slice(req.path.length)
          return res.redirect(301, p.slice(0, -1) + qs)
        }

        // /  → /en
        if (p === '/') return res.redirect(301, '/en')
        // /products, /products/slug, /news/slug, /about, /contact → /en/...
        const m = p.match(/^\/([^/]+)(\/.*)?$/)
        if (m && !VALID_LANGS.has(m[1]) && SITE_PAGES.some(pg => m[1] === pg || m[1].startsWith(pg + '/'))) {
          const qs = req.url.slice(req.path.length)
          return res.redirect(301, `/en${p}${qs}`)
        }
        next()
      })

      // Helper: escape HTML entities in injected content
      const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

      function renderPublicReviewsHtml(publicReviews, labels) {
        const schemaParts = buildReviewSchemaParts(publicReviews)
        if (!schemaParts.review?.length) return ''

        const visibleReviews = publicReviews.reviews.filter(review =>
          buildReviewSchemaParts({ reviews: [review], summary: publicReviews.summary }).review?.length
        )
        const reviewsHtml = visibleReviews.map(review => {
          const title = review.review_title ? `<h3>${esc(review.review_title)}</h3>` : ''
          const date = review.review_date
            ? `<time datetime="${esc(review.review_date)}">${esc(review.review_date)}</time>`
            : ''
          const verified = review.verified_purchase ? `<span class="review-verified">${esc(labels.reviewsVerifiedPurchase)}</span>` : ''
          const incentive = review.is_incentivized ? `<span class="review-incentivized">${esc(labels.reviewsIncentivized)}</span>` : ''
          const disclosure = review.is_incentivized && review.incentive_disclosure
            ? `<p class="review-disclosure">${esc(review.incentive_disclosure)}</p>`
            : ''
          const ratingAria = formatProductReviewUiText(labels.reviewsRatingAria, { rating: review.rating })
          return `<article class="product-review">${title}<p class="review-author">${esc(review.author_name)}</p>${date}<p class="review-rating" aria-label="${esc(ratingAria)}">${esc(String(review.rating))} / 5</p><p class="review-body">${esc(review.review_text)}</p>${verified}${incentive}${disclosure}</article>`
        }).join('')
        const aggregate = schemaParts.aggregateRating
        const publishedCount = formatProductReviewUiText(labels.reviewsPublishedCount, { count: aggregate.reviewCount })
        return `<section id="ssr-product-reviews" aria-labelledby="ssr-product-reviews-title"><h2 id="ssr-product-reviews-title">${esc(labels.reviewsTitle)}</h2><p class="review-summary">${esc(String(aggregate.ratingValue))} / 5 · ${esc(publishedCount)}</p>${reviewsHtml}</section>`
      }

      // Helper: build JSON-LD script tag
      const jsonLd = (obj, idStr = '') => `<script type="application/ld+json"${idStr ? ` id="${idStr}"` : ''}>${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`

      app.get('*', (req, res) => {
        // Fast-fail for missing static assets to prevent heavy SSR fallback
        if (req.path.match(/\.(js|css|ico|png|jpg|jpeg|gif|svg|woff|woff2|ttf|eot|mp4|webm|pdf)$/)) {
          return res.status(404).send('Not Found')
        }
        
        if (!indexHtmlTemplate) {
          return res
            .status(500)
            .set('Cache-Control', 'no-store')
            .set('Content-Type', 'text/html; charset=utf-8')
            .send(renderSeoErrorPage())
        }
        // Crawler detection is no longer needed for content injection: SSR content
        // ships to every visitor so the initial HTML always contains the real body.

        try {
        const url = req.path
        let html = indexHtmlTemplate

        // Parse URL: /:lang/products/:slug, /:lang/news/:slug, /:lang, etc.
        const langMatch = url.match(/^\/([a-z]{2})(\/.*)?$/)
        const lang = langMatch ? langMatch[1] : 'en'
        const subPath = langMatch ? (langMatch[2] || '') : url

        // ── MUST declare these variables before any early-exit branching ──
        // (Fixes TDZ ReferenceError that caused 500 errors on unknown lang codes)
        let isNotFound = false  // Track soft 404
        let matchedRoute = false
        let forceNoindex = false // Untranslated language variants should not be indexed
        // URL variants that are safe to index/emit for the current page: primary
        // locales (en/zh) always; fully-localized secondary locales get added for
        // product/news detail routes below.
        let routeIndexableLangs = new Set(PRIMARY_CONTENT_LANGS)

        // ── Verify Language Prefix Validity ──
        // To prevent Soft 404s and SEO duplicate content issues, we must ensure
        // that if a two-letter prefix is detected, it actually exists in our supported languages.
        const dbLangs = getAll('SELECT code, seo_index_ready FROM languages WHERE status=1') || []
        const validLangCodes = new Set(dbLangs.map(l => l.code))
        validLangCodes.add('en') // English is always valid as default
        const readyLangCodes = [...new Set([
          ...PRIMARY_CONTENT_LANGS,
          ...dbLangs
            .filter(l => l.seo_index_ready || PRIMARY_CONTENT_LANGS.includes(l.code))
            .map(l => l.code)
        ])]
        const readyLangSet = new Set(readyLangCodes)
        const routeLangs = (routeType) => getRouteIndexableLangs(routeType, readyLangCodes)
        
        // If a 2-letter language prefix was matched but it's NOT in our database, it's a dead link!
        // Immediately trigger 404 to block Google from indexing garbage URLs like /xx/products
        if (langMatch && !validLangCodes.has(lang)) {
          isNotFound = true
          matchedRoute = false
        }

        // 301 Redirect old standalone paths to tabbed /news/ paths
        if (subPath === '/ral-colors' || subPath === '/ral-colors/') {
          return res.redirect(301, `/${lang}/news/ral-colors`)
        }
        if (subPath === '/roofing-profiles' || subPath === '/roofing-profiles/') {
          return res.redirect(301, `/${lang}/news/roofing-profiles`)
        }

        // Default SEO values from seo_settings table
        const seoSettings = getOne('SELECT * FROM seo_settings WHERE id = 1') || {}
        const company = getOne('SELECT * FROM company WHERE id = 1') || {}
        const siteUrl = 'https://www.sunseasteel.com'
        const companyName = company.name_en || company.name || 'Shandong Sunsea Steel Co., Ltd'
        // Structured-data logo must point to a real, crawlable image — use the
        // company's configured logo, never a guessed path like /uploads/logo.png.
        const companyLogoUrl = company.logo
          ? (String(company.logo).startsWith('http') ? company.logo : `${siteUrl}${company.logo}`)
          : ''
        
        // Translation helpers for SSR GEO SEO
        const tMap = lang !== 'en' ? loadTranslationsForLang(lang) : null
        const reviewLabels = buildProductReviewUiLabels({
          lang,
          translations: tMap?.ui_text_static
        })
        if (company && tMap) {
          translateCompany(company, tMap, lang)
        }
        const pageSeoRows = getAll(
          'SELECT page_key, title, description FROM language_seo_copy WHERE language_code = ?',
          [lang]
        )
        const pageSeo = Object.fromEntries(
          pageSeoRows.map(row => [row.page_key, { title: row.title, desc: row.description }])
        )
        const seoCopy = getSeoCopy(lang, pageSeo)
        const staticCopy = getStaticPageCopy(lang, pageSeo)
        const pageTexts = getOne('SELECT * FROM page_texts WHERE id = 1') || {}
        if (tMap) translatePageTexts(pageTexts, tMap, lang)

        // Static-page labels come from the same UI translation table the Vue
        // pages use, so crawler HTML and visible content stay in sync.
        const ui = (key, fallback = '') => resolveUiText(tMap, key, fallback)
        
        function formatSsrMailtoLinks(html, defaultEmail) {
          if (!html) return html
          return html.replace(/href=(['"])([^'"]+)\1/gi, (match, quote, href) => {
            let email = ''
            if (href.startsWith('mailto:')) {
              return match
            } else if (href.includes('@') && !href.includes('/') && !href.toLowerCase().startsWith('http')) {
              email = href.trim()
            } else {
              return match
            }
            return `href=${quote}mailto:${email}${quote}`
          })
        }
        
        function getSeoTrans(type, id, lang) {
          if (lang === 'en') return {}
          try {
            const rowTitle = getOne('SELECT translated_text FROM translations WHERE content_type=? AND content_id=? AND content_field=? AND language_code=?', [type, id, 'seo_title', lang])
            const rowDesc = getOne('SELECT translated_text FROM translations WHERE content_type=? AND content_id=? AND content_field=? AND language_code=?', [type, id, 'seo_description', lang])
            const rowKeywords = getOne('SELECT translated_text FROM translations WHERE content_type=? AND content_id=? AND content_field=? AND language_code=?', [type, id, 'seo_keywords', lang])
            return {
              seo_title: rowTitle ? rowTitle.translated_text : null,
              seo_description: rowDesc ? rowDesc.translated_text : null,
              seo_keywords: rowKeywords ? rowKeywords.translated_text : null
            }
          } catch(e) {}
          return {}
        }
        function pickLocalized(obj, field) {
          if (!obj) return ''
          const localized = obj[`${field}_${lang}`]
          if (localized) return localized
          if (lang === 'en') return obj[`${field}_en`] || obj[field] || ''
          if (lang === 'zh') return obj[field] || obj[`${field}_en`] || ''
          return obj[`${field}_en`] || obj[field] || ''
        }
        const companyNameTranslated = company.name || companyName
        const companyDescTranslated = company[`description_${lang}`] || company.description_en || company.description || ''

        let pageTitle = seoSettings.site_title || 'Shandong Sunsea Steel Co., Ltd'
        let pageDesc = seoSettings.site_description || ''
        let pageKeywords = seoSettings.site_keywords || ''
        let pageCanonical = `${siteUrl}/${lang}${subPath}`
        let pageImage = seoSettings.og_image ? `${siteUrl}${seoSettings.og_image}` : ''
        let ogType = 'website'
        let extraSchemas = ''
        const orgType = sanitizeOrganizationType(seoSettings.local_business_type)
        let ssrContent = ''    // Server-rendered content for SEO/GEO crawlers
        let seoPageType = 'static'
        let seoCategoryName = ''
        let seoCategoryProducts = []

          // ── Product detail page ──
          const productMatch = subPath.match(/^\/products\/(?!category\/)(.+)$/)
          if (productMatch) {
            matchedRoute = true
            const slug = productMatch[1]
            // Merged/renamed products: permanent 301 to the canonical slug
            const productRedirect = getSlugRedirect(getOne, 'product', slug)
            if (productRedirect) {
              const qs = req.url.slice(req.path.length)
              return res.redirect(301, `/${lang}/products/${productRedirect}${qs}`)
            }
            const visibility = publicProductVisibility('p')
            let product = getOne(`SELECT p.*, c.name_en as category_name_en, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.slug=? AND p.status=1${visibility.clause}`, [slug, ...visibility.params])
            if (!product) {
              // Dirty-URL rescue (same ladder as news): decode + slugify retry
              // before the fuzzy fallback; mismatch triggers the canonical 301.
              const normBase = s => String(s).toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '')
              const candidates = new Set()
              try { candidates.add(decodeURIComponent(slug)) } catch { /* malformed encoding */ }
              for (const c of [...candidates]) {
                const b = normBase(c)
                if (b) candidates.add(b)
              }
              candidates.delete(slug)
              for (const c of candidates) {
                product = getOne(`SELECT p.*, c.name_en as category_name_en, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.slug=? AND p.status=1${visibility.clause}`, [c, ...visibility.params])
                if (product) break
              }
            }
            if (!product) {
              const fallbackProduct = findFuzzyBySlug('products', slug)
              if (fallbackProduct) {
                product = getOne(`SELECT p.*, c.name_en as category_name_en, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.id=? AND p.status=1${visibility.clause}`, [fallbackProduct.id, ...visibility.params])
              }
            }
            if (product) {
              seoPageType = 'product'
              // Redirect mismatched slugs (Soft 404 / duplicate fix)
              if (product.slug !== slug) {
                const correctPath = lang === 'en' ? `/products/${product.slug}` : `/${lang}/products/${product.slug}`
                return res.redirect(301, correctPath)
              }

              if (tMap) {
                translateProduct(product, tMap, lang)
              }
              // Untranslated language variant: product exists only in English under this
              // /xx/ URL — don't let Google index it as duplicate thin content.
              // zh is NOT assumed to be native: English-only products must not be
              // indexed under /zh either (see isProductLocalized).
              if (lang !== 'en' && !isProductLocalized(product, lang)) forceNoindex = true
              // hreflang/canonical variants may only point at fully-localized locales.
              routeIndexableLangs = localizedLangsForItem(
                [...readyLangSet],
                getLocalizedLangsFor('product', product.id),
                isProductLocalized(product, 'zh')
              )
              const seoT = getSeoTrans('product', product.id, lang)
              const localizedPName = product[`name_${lang}`]
              const pName = localizedPName
                || (lang === 'en' ? (product.name_en || product.name) : lang === 'zh' ? (product.name || product.name_en) : (product.name_en || product.name)) || ''
              const localizedPDesc = product[`description_${lang}`]
              const pDesc = localizedPDesc
                || (lang === 'en' ? (product.description_en || product.description) : lang === 'zh' ? (product.description || product.description_en) : (product.description_en || product.description)) || ''

              const baseProductTitle = seoT.seo_title || product.seo_title || pName || pageTitle
              pageTitle = baseProductTitle.includes(companyNameTranslated) ? baseProductTitle : `${baseProductTitle} | ${companyNameTranslated}`
              pageDesc = seoT.seo_description || product.seo_description || pDesc || pageDesc
              // Always ensure a meaningful description for product pages
              if (!pageDesc) {
                const catName = product[`category_name_${lang}`] || product.category_name_en || product.category_name || 'steel coil'
                pageDesc = `${pName} — Professional ${catName} manufacturer and exporter. Factory direct supply from Shandong, China. ASTM/JIS/EN certified. Contact ${companyNameTranslated} for competitive pricing.`
              }
              pageKeywords = seoT.seo_keywords || product.seo_keywords || pageKeywords
              ogType = 'product'
              const isVideoFile = path => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(path)
              const images = (product.images || '').split(',').filter(Boolean)
              // og:image must be a crawlable image, never a video file
              const firstRealImage = images.find(img => !isVideoFile(img))
              if (firstRealImage) pageImage = firstRealImage.startsWith('http') ? firstRealImage : `${siteUrl}${firstRealImage}`
              // ── Product Schema (merged: Google Shopping + AI entity recognition) ──
              // schema.org `image` must point at crawlable image files — filter
              // out video covers (mp4/webm) which Google rejects
              const productImages = (product.images || '').split(',').filter(Boolean)
                .filter(img => !isVideoFile(img))
                .map(img => img.startsWith('http') ? img : `${siteUrl}${img}`)
              let publicReviews = {
                reviews: [],
                summary: { ratingValue: 0, reviewCount: 0 },
                pagination: { page: 1, limit: 10, total: 0 }
              }
              try {
                publicReviews = productReviewStore.listPublic({
                  productId: product.id,
                  lang,
                  page: 1,
                  limit: 10
                })
              } catch (error) {
                console.warn('[SSR] Public product reviews unavailable')
              }
              const productSchema = {
                '@context': 'https://schema.org', '@type': 'Product',
                name: pName,
                description: (pageDesc).substring(0, 500),
                url: pageCanonical,
                brand: { '@type': 'Brand', name: companyNameTranslated },
                manufacturer: { '@type': orgType, name: companyNameTranslated, url: siteUrl }
              }
              // The price now lives on the daily price board — the product page
              // links to it instead of showing a static number. Google requires
              // offers.price to match visible page content, so with no visible
              // price we emit no offers.
              if (productImages.length) productSchema.image = productImages
              const specsJson = product[`specs_${lang}`] || product.specs
              if (specsJson) {
                try {
                  const specsList = JSON.parse(specsJson)
                  if (specsList.length) productSchema.additionalProperty = specsList.map(s => ({ '@type': 'PropertyValue', name: s.name, value: s.value }))
                } catch (e) {}
              }
              // Genuine customer reviews: Google requires `review` and
              // `aggregateRating` together (review entries alone are invalid).
              // Both come from the same public review store shown on the page.
              Object.assign(productSchema, buildReviewSchemaParts(publicReviews))
              extraSchemas += jsonLd(productSchema, 'product-jsonld')
              const faqJson = product[`faq_items_${lang}`] || product.faq_items
              if (faqJson) {
                try {
                  const faqs = JSON.parse(faqJson)
                  if (faqs.length) extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) }, 'faq-jsonld')
                } catch (e) {}
              }
              extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${lang}` },
                { '@type': 'ListItem', position: 2, name: 'Products', item: `${siteUrl}/${lang}/products` },
                { '@type': 'ListItem', position: 3, name: pName, item: pageCanonical }
              ] })
              // ── SSR content for product detail (SEO/GEO crawlers) ──
              const escPName = esc(pName)
              const escPDesc = esc(pDesc)
              let specsHtml = ''
              if (specsJson) {
                try {
                  const sl = JSON.parse(specsJson)
                  if (sl.length) specsHtml = '<table>' + sl.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.value)}</td></tr>`).join('') + '</table>'
                } catch (e) {}
              }
              let faqHtml = ''
              if (faqJson) {
                try {
                  const fl = JSON.parse(faqJson)
                  if (fl.length) faqHtml = '<h2>Frequently Asked Questions</h2>' + fl.map(f => `<h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p>`).join('')
                } catch (e) {}
              }
              const waLink = company.whatsapp ? `https://api.whatsapp.com/send?phone=${company.whatsapp.replace(/[^0-9]/g, '')}` : '#'
              const rawDetail = product[`detail_content_${lang}`] || product.detail_content || ''
              let detailHtml = rawDetail
                .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                .replace(/<h1[^>]*>[\s\S]*?<\/h1>/gi, '')
                .replace(/<span[^>]*class=["\']?(hero-tip|replace-tip)["\']?[^>]*>.*?<\/span>/ig, '')
                .replace(/👉\s*替换图提示：.*?(<\/p>|<br>|\n|$)/ig, '$1')
                .replace(/(%7B%7B|\{\{)email(%7D%7D|\}\})/gi, company.email || '')
                .replace(/(%7B%7B|\{\{)phone(%7D%7D|\}\})/gi, company.phone || '')
                .replace(/(%7B%7B|\{\{)whatsapp(%7D%7D|\}\})/gi, company.whatsapp || '')
                .replace(/(%7B%7B|\{\{)whatsapp_link(%7D%7D|\}\})/gi, waLink)
                .replace(/(%7B%7B|\{\{)company_name(%7D%7D|\}\})/gi, companyNameTranslated)
              detailHtml = formatSsrMailtoLinks(detailHtml, company.email || '')
              detailHtml = sizeContentImages(sanitizeRichHtml(detailHtml), 1200)
              // Avoid FAQ duplication: only append faqHtml if detail_content has no FAQ section
              const hasFaqInDetail = /frequently\s+asked|<h[23][^>]*>\s*faq|常见问题|常见问答|常見問題/i.test(detailHtml)
              const ssrFeaturedImage = ''
              // Hidden <img> placeholders removed: with SSR content shipping to
              // every visitor, display:none does NOT stop the browser from
              // downloading them — the raw original file (or an entire .mp4
              // when the first image is a video) was fetched invisibly on
              // every page view and competed with real assets. Images are
              // declared properly via the Product JSON-LD `image` array and
              // og:image instead.
              // Price click-through to the daily price board for GEO crawlers
              // (no static price shown — offers are omitted accordingly).
              const ssrPriceHtml = `<p class="product-price-link-wrap"><a class="product-price-link" href="${siteUrl}/${lang}/news/daily-price">${esc(ui('viewDailyPrices', "View Today's FOB Prices"))} →</a></p>`
              const publicReviewsHtml = renderPublicReviewsHtml(publicReviews, reviewLabels)
              
              // Internal linking for GEO crawler topic clusters
              let relatedHtml = ''
              const relatedVisibility = publicProductVisibility('products')
              const relatedProducts = getAll(`SELECT id, slug, name_en, name FROM products WHERE category_id=? AND id!=? AND status=1${relatedVisibility.clause} LIMIT 5`, [product.category_id, product.id, ...relatedVisibility.params])
              if (relatedProducts.length) {
                relatedHtml = '<h2>Related Products</h2><ul>' + relatedProducts.map(rp => {
                  if (tMap) translateProduct(rp, tMap, lang)
                  const rpName = rp[`name_${lang}`] || rp.name_en || rp.name
                  return `<li><a href="${siteUrl}/${lang}/products/${rp.slug || rp.id}">${esc(rpName)}</a></li>`
                }).join('') + '</ul>'
              }
              
              ssrContent = `<article id="ssr-product">${ssrFeaturedImage}<h1>${escPName}</h1>${ssrPriceHtml}<p>${escPDesc}</p>${specsHtml}${detailHtml}${publicReviewsHtml}${hasFaqInDetail ? '' : faqHtml}${relatedHtml}</article>`
              
              // Expose ssrData for client-side Vue hydration
              req.ssrProduct = product
              req.ssrProductReviews = publicReviews
              req.ssrProductReviewsProductId = product.id
              req.ssrProductReviewsLang = lang
            } else {
              // Product not found — return 404 status to prevent soft 404
              isNotFound = true
              pageTitle = 'Product Not Found | ' + companyName
              pageDesc = 'The requested product could not be found.'
            }
          }

          // ── News detail page (skip /news/category/ and static /news/ URLs) ──
          const newsMatch = subPath.match(/^\/news\/(?!category\/|ral-colors\/?$|roofing-profiles\/?$|futures-price\/?$|daily-price\/?$)(.+)$/)
          if (newsMatch) {
            matchedRoute = true
            const slug = newsMatch[1]
            // Merged/duplicate articles: permanent 301 to the canonical slug
            const newsRedirect = getSlugRedirect(getOne, 'news', slug)
            if (newsRedirect) {
              const qs = req.url.slice(req.path.length)
              return res.redirect(301, `/${lang}/news/${newsRedirect}${qs}`)
            }
            let article = getOne('SELECT * FROM news WHERE slug=? AND status=1', [slug])
            if (!article) {
              // Dirty-URL rescue: legacy indexed URLs may carry raw-title slugs
              // (spaces, "?", uppercase, percent-encoding). Decode + slugify and
              // retry — the slug mismatch then triggers the canonical 301 below.
              const normBase = s => String(s).toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '')
              const candidates = new Set()
              try { candidates.add(decodeURIComponent(slug)) } catch { /* malformed encoding */ }
              for (const c of [...candidates]) {
                const b = normBase(c)
                if (b) {
                  candidates.add(b)
                  candidates.add(b.substring(0, 80).replace(/-+$/, ''))
                }
              }
              candidates.delete(slug)
              for (const c of candidates) {
                article = getOne('SELECT * FROM news WHERE slug=? AND status=1', [c])
                if (article) break
              }
            }
            if (!article) {
              const fallbackArticle = findFuzzyBySlug('news', slug)
              if (fallbackArticle) {
                article = getOne('SELECT * FROM news WHERE id=? AND status=1', [fallbackArticle.id])
              }
            }
            if (article) {
              seoPageType = 'news'
              // Redirect mismatched slugs (Soft 404 / duplicate fix)
              if (article.slug !== slug) {
                const correctPath = lang === 'en' ? `/news/${article.slug}` : `/${lang}/news/${article.slug}`
                return res.redirect(301, correctPath)
              }

              if (tMap) {
                translateNews(article, tMap, lang)
              }
              const seoT = getSeoTrans('news', article.id, lang)
              // Language-aware fallback: zh is the primary (main-column) language,
              // en falls back to title_en; other languages use translations then En
              const localizedTitle = article[`title_${lang}`]
              const aTitle = localizedTitle
                || (lang === 'en' ? (article.title_en || article.title) : lang === 'zh' ? (article.title || article.title_en) : (article.title_en || article.title)) || ''
              const localizedSummary = article[`summary_${lang}`]
              const aSummary = localizedSummary
                || (lang === 'en' ? (article.summary_en || article.summary) : lang === 'zh' ? (article.summary || article.summary_en) : (article.summary_en || article.summary)) || ''

              const baseArticleTitle = seoT.seo_title || article.seo_title || aTitle || pageTitle
              pageTitle = baseArticleTitle.includes(companyNameTranslated) ? baseArticleTitle : `${baseArticleTitle} | ${companyNameTranslated}`
              pageDesc = seoT.seo_description || article.seo_description || aSummary || pageDesc
              // Always ensure a meaningful description for news articles
              if (!pageDesc) {
                pageDesc = `${(aTitle).substring(0, 100)} — Steel industry insights and technical guides from ${companyNameTranslated}.`
              }
              pageKeywords = seoT.seo_keywords || article.seo_keywords || pageKeywords
              ogType = 'article'
              if (article.cover_image) pageImage = article.cover_image.startsWith('http') ? article.cover_image : `${siteUrl}${article.cover_image}`
              const articleAuthor = seoSettings.default_news_author
                ? { '@type': 'Person', name: seoSettings.default_news_author }
                : {
                    '@type': 'Organization',
                    name: companyNameTranslated,
                    url: `${siteUrl}/${lang}/about`
                  }

              const articleSchema = {
                '@context': 'https://schema.org', '@type': 'Article',
                headline: (baseArticleTitle).substring(0, 110),
                description: (pageDesc).substring(0, 300),
                url: pageCanonical,
                datePublished: String(article.created_at || '').replace(' ', 'T'),
                ...(article.updated_at && { dateModified: String(article.updated_at).replace(' ', 'T') }),
                ...(pageImage && { image: pageImage }),
                author: articleAuthor,
                ...(companyLogoUrl && { publisher: { '@type': orgType, name: companyNameTranslated, logo: { '@type': 'ImageObject', url: companyLogoUrl } } }),
                mainEntityOfPage: { '@type': 'WebPage', '@id': pageCanonical }
              }
              extraSchemas += jsonLd(articleSchema, 'article-jsonld')
              extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${lang}` },
                { '@type': 'ListItem', position: 2, name: 'News', item: `${siteUrl}/${lang}/news` },
                { '@type': 'ListItem', position: 3, name: aTitle, item: pageCanonical }
              ] })

              // ── SSR content for article detail (SEO/GEO crawlers) ──
              const escATitle = esc(aTitle)
              const escASummary = esc(aSummary)
              // Replace template placeholders with real company data
              const whatsappLink = company.whatsapp ? `https://wa.me/${company.whatsapp.replace(/[^0-9]/g, '')}` : '#'
              const rawContent = article[`content_${lang}`] || article.content || ''
              // Untranslated language variant: /es/, /fr/, … (and /zh/ when the
              // article has no Chinese text) shows English content under a
              // foreign URL — don't let Google index it as duplicate thin content.
              if (lang !== 'en' && !isNewsLocalized(article, lang)) forceNoindex = true
              // hreflang/canonical variants may only point at fully-localized locales.
              routeIndexableLangs = localizedLangsForItem(
                [...readyLangSet],
                getLocalizedLangsFor('news', article.id),
                isNewsLocalized(article, 'zh')
              )
              let articleBody = rawContent
                .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                .replace(/<h1[^>]*>[\s\S]*?<\/h1>/gi, '')
                .replace(/(%7B%7B|\{\{)email(%7D%7D|\}\})/gi, company.email || '')
                .replace(/(%7B%7B|\{\{)phone(%7D%7D|\}\})/gi, company.phone || company.whatsapp || '')
                .replace(/(%7B%7B|\{\{)whatsapp_link(%7D%7D|\}\})/gi, whatsappLink)
                .replace(/(%7B%7B|\{\{)whatsapp(%7D%7D|\}\})/gi, company.whatsapp || '')
                .replace(/(%7B%7B|\{\{)company_name(%7D%7D|\}\})/gi, companyNameTranslated)
              
              articleBody = formatSsrMailtoLinks(articleBody, company.email || '')
              articleBody = sizeContentImages(sanitizeRichHtml(articleBody), 1000)

              // ── FAQPage schema for news articles (GEO: used by Google SGE, ChatGPT, Perplexity) ──
              // Only when the article body does NOT already contain its own FAQ
              // section — appending a second FAQ block (and marking hidden
              // faq_items with FAQPage schema) is exactly the duplicated-FAQ
              // spam pattern flagged by Google's helpful-content guidance.
              const articleHasFaqSection = /frequently\s+asked|<h[23][^>]*>\s*faq|常见问题|常见问答|常見問題/i.test(articleBody)
              let newsFaqHtml = ''
              const faqJson = article[`faq_items_${lang}`] || article.faq_items
              if (faqJson && !articleHasFaqSection) {
                try {
                  const faqList = JSON.parse(faqJson)
                  if (Array.isArray(faqList) && faqList.length > 0) {
                    extraSchemas += jsonLd({
                      '@context': 'https://schema.org', '@type': 'FAQPage',
                      mainEntity: faqList.map(f => ({
                        '@type': 'Question', name: f.question,
                        acceptedAnswer: { '@type': 'Answer', text: f.answer }
                      }))
                    }, 'faq-jsonld')
                    newsFaqHtml = '<h2>Frequently Asked Questions</h2>' +
                      faqList.map(f => `<h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p>`).join('')
                  }
                } catch (e) {}
              }
              // Hidden <img> placeholder removed (same reason as the product
              // page: display:none still downloads the raw file, and covers
              // can be videos). The Article JSON-LD `image` + og:image cover it.
              const ssrFeaturedImgNews = ''
              // Internal links (SEO/GEO topic clusters): related articles in the
              // same category + a few product pages, so every article SSR carries
              // enough crawlable in-body links (previously many had < 3).
              let relatedNewsHtml = ''
              try {
                const relatedNews = getAll(
                  `SELECT id, slug, title_en, title, summary_en, summary FROM news WHERE status=1 AND id != ?` +
                  (article.category_id ? ' AND category_id = ?' : '') +
                  ' ORDER BY sort_order, id DESC LIMIT 4',
                  article.category_id ? [article.id, article.category_id] : [article.id]
                )
                if (relatedNews.length) {
                  if (tMap) relatedNews.forEach(n => translateNews(n, tMap, lang))
                  relatedNewsHtml = '<h2>Related Articles</h2><ul>' + relatedNews.map(n =>
                    `<li><a href="${siteUrl}/${lang}/news/${n.slug || n.id}">${esc(pickLocalized(n, 'title'))}</a></li>`
                  ).join('') + '</ul>'
                }
              } catch (e) {}
              let relatedProductsNewsHtml = ''
              try {
                const rpVis = publicProductVisibility('products')
                const rpList = getAll(
                  `SELECT id, slug, name_en, name FROM products WHERE status=1${rpVis.clause} ORDER BY id DESC LIMIT 4`,
                  rpVis.params
                )
                if (rpList.length) {
                  relatedProductsNewsHtml = '<h2>Related Products</h2><ul>' + rpList.map(rp => {
                    if (tMap) translateProduct(rp, tMap, lang)
                    const rpName = rp[`name_${lang}`] || rp.name_en || rp.name
                    return `<li><a href="${siteUrl}/${lang}/products/${rp.slug || rp.id}">${esc(rpName)}</a></li>`
                  }).join('') + '</ul>'
                }
              } catch (e) {}
              ssrContent = `<article id="ssr-article"><h1>${escATitle}</h1><p class="summary">${escASummary}</p><div class="content">${articleBody}</div>${newsFaqHtml}${relatedNewsHtml}${relatedProductsNewsHtml}</article>`
              
              // Expose ssrData for client-side Vue hydration
              req.ssrArticle = article
            } else {
              // News article not found — return 404 status
              isNotFound = true
              pageTitle = 'Article Not Found | ' + companyName
              pageDesc = 'The requested article could not be found.'
            }
          }


          // ── News category page (e.g. /news/category/product-introduction) ──
          const catPageMatch = subPath.match(/^\/news\/category\/([^/]+)$/)
          if (catPageMatch) {
            matchedRoute = true
            routeIndexableLangs = routeLangs('newsCategory')
            const catSlug = catPageMatch[1]
            const cat = getOne('SELECT * FROM news_categories WHERE slug = ?', [catSlug])
            if (cat) {
              if (tMap) {
                const catTrans = tMap[`news_category_${cat.id}`]
                if (catTrans?.name) cat[`name_${lang}`] = catTrans.name
              }
              const catName = pickLocalized(cat, 'name')
              seoPageType = 'newsCategory'
              seoCategoryName = catName
              pageTitle = fillTemplate(seoCopy.newsCategory.title, { category: catName, company: companyName })
              pageDesc = fillTemplate(seoCopy.newsCategory.desc, { category: catName, company: companyName })
              // BreadcrumbList schema
              extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
                { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
                { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: `${siteUrl}/${lang}/news` },
                { '@type': 'ListItem', position: 3, name: catName, item: pageCanonical }
              ] })
              // ItemList schema: list of articles in this category
              const catArticles = getAll('SELECT id, title_en, title, slug, summary_en, summary FROM news WHERE category_id = ? AND status = 1 ORDER BY sort_order, id DESC LIMIT 20', [cat.id])
              if (tMap) catArticles.forEach(a => translateNews(a, tMap, lang))
              if (catArticles.length) {
                extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList',
                  name: catName,
                  itemListElement: catArticles.map((a, i) => ({
                    '@type': 'ListItem', position: i + 1,
                    url: `${siteUrl}/${lang}/news/${a.slug || a.id}`,
                    name: pickLocalized(a, 'title')
                  }))
                })
                // SSR content for category listing (GEO readable)
                const articleLinks = catArticles.map(a =>
                  `<li><a href="${siteUrl}/${lang}/news/${a.slug || a.id}">${esc(pickLocalized(a, 'title'))}</a><p>${esc(pickLocalized(a, 'summary'))}</p></li>`
                ).join('')
                ssrContent = `<section id="ssr-category"><h1>${esc(catName)}</h1><ul>${articleLinks}</ul></section>`
              }
            } else {
              isNotFound = true
              pageTitle = 'Category Not Found | ' + companyName
              pageDesc = 'The requested category could not be found.'
            }
          }

          // ── Products category page (e.g. /products/category/galvanized-steel-coil) ──
          const prodCatMatch = subPath.match(/^\/products\/category\/([^/]+)$/)
          if (prodCatMatch) {
            matchedRoute = true
            routeIndexableLangs = routeLangs('productCategory')
            const catSlug = prodCatMatch[1]
            // Renamed / normalized category slugs: permanent 301 to the new slug
            const catRedirect = getSlugRedirect(getOne, 'category', catSlug)
            if (catRedirect) {
              const qs = req.url.slice(req.path.length)
              return res.redirect(301, `/${lang}/products/category/${catRedirect}${qs}`)
            }
            const cat = getOne('SELECT * FROM categories WHERE slug = ?', [catSlug]) ||
                         getOne('SELECT * FROM categories WHERE lower(name_en) = ?', [catSlug.replace(/-/g, ' ')])
            if (cat && publicCategoryIds().has(cat.id)) {
              if (tMap) translateCategory(cat, tMap, lang)
              const catName = pickLocalized(cat, 'name')
              seoPageType = 'productCategory'
              seoCategoryName = catName
              pageTitle = fillTemplate(seoCopy.productCategory.title, { category: catName, company: companyName })
              pageDesc = fillTemplate(seoCopy.productCategory.desc, { category: catName, company: companyName })
              extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
                { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
                { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbProducts, item: `${siteUrl}/${lang}/products` },
                { '@type': 'ListItem', position: 3, name: catName, item: pageCanonical }
              ] })
              const categoryVisibility = publicProductVisibility('products')
              const catProducts = getAll(`SELECT id, slug, name_en, name, description_en, description, specs FROM products WHERE category_id = ? AND status = 1${categoryVisibility.clause} ORDER BY sort_order DESC, id DESC LIMIT 30`, [cat.id, ...categoryVisibility.params])
              seoCategoryProducts = catProducts
              if (tMap) catProducts.forEach(p => translateProduct(p, tMap, lang))
              if (catProducts.length) {
                const catProdItems = catProducts.map(p =>
                  `<li><a href="${siteUrl}/${lang}/products/${p.slug || p.id}">${esc(pickLocalized(p, 'name'))}</a><p>${esc(pickLocalized(p, 'description').substring(0, 150).replace(/\s+\S*$/, '...'))}</p></li>`
                ).join('')
                ssrContent = `<section id="ssr-cat-products"><h1>${esc(catName)}</h1><ul>${catProdItems}</ul></section>`
                extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList',
                  name: catName,
                  itemListElement: catProducts.map((p, i) => ({
                    '@type': 'ListItem', position: i + 1,
                    name: pickLocalized(p, 'name'),
                    url: `${siteUrl}/${lang}/products/${p.slug || p.id}`
                  }))
                })
              }
            } else {
              isNotFound = true
              pageTitle = 'Category Not Found | ' + companyName
              pageDesc = 'The requested category could not be found.'
            }
          }

          // ── Static pages with SSR content injection ──
          if (subPath === '/products' || subPath === '/products/') {
            matchedRoute = true
            routeIndexableLangs = routeLangs('productsList')
            pageTitle = fillTemplate(seoCopy.products.title, { company: companyName })
            pageDesc = fillTemplate(seoCopy.products.desc, { company: companyName })
            // SSR product list for GEO crawlers
            const productListVisibility = publicProductVisibility('products')
            const productList = getAll(`SELECT id, slug, name_en, name, description_en, description FROM products WHERE status=1${productListVisibility.clause} ORDER BY sort_order, id DESC LIMIT 20`, productListVisibility.params)
            if (tMap) productList.forEach(p => translateProduct(p, tMap, lang))
            const prodItems = productList.map(p => `<li><a href="${siteUrl}/${lang}/products/${p.slug || p.id}">${esc(pickLocalized(p, 'name'))}</a><p>${esc(pickLocalized(p, 'description').substring(0, 150).replace(/\s+\S*$/, '...'))}</p></li>`).join('')
            ssrContent = `<section id="ssr-products"><h1>${esc(seoCopy.products.h1)}</h1><ul>${prodItems}</ul></section>`
            // ItemList Schema for product listing
            const allProductsVisibility = publicProductVisibility('products')
            const allProducts = getAll(`SELECT id, slug, name_en, name FROM products WHERE status=1${allProductsVisibility.clause} ORDER BY sort_order, id DESC LIMIT 30`, allProductsVisibility.params)
            if (tMap) allProducts.forEach(p => translateProduct(p, tMap, lang))
            if (allProducts.length) {
              extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList',
                name: seoCopy.products.h1, url: pageCanonical,
                itemListElement: allProducts.map((p, i) => ({ '@type': 'ListItem', position: i+1, name: pickLocalized(p, 'name'), url: `${siteUrl}/${lang}/products/${p.slug || p.id}` }))
              })
            }
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbProducts, item: pageCanonical }
            ] })
          } else if (subPath === '/news' || subPath === '/news/') {
            matchedRoute = true
            routeIndexableLangs = routeLangs('newsList')
            pageTitle = fillTemplate(seoCopy.news.title, { company: companyName })
            pageDesc = fillTemplate(seoCopy.news.desc, { company: companyName })
            // SSR recent article list for GEO crawlers
            const recentArticles = getAll('SELECT id, slug, title_en, title, summary_en, summary FROM news WHERE status=1 ORDER BY sort_order, id DESC LIMIT 12')
            if (tMap) recentArticles.forEach(a => translateNews(a, tMap, lang))
            const artItems = recentArticles.map(a => `<li><a href="${siteUrl}/${lang}/news/${a.slug || a.id}">${esc(pickLocalized(a, 'title'))}</a><p>${esc(pickLocalized(a, 'summary'))}</p></li>`).join('')
            ssrContent = `<section id="ssr-news-list"><h1>${esc(seoCopy.news.h1)}</h1><ul>${artItems}</ul></section>`
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: pageCanonical }
            ] })
          } else if (subPath === '/about' || subPath === '/about/') {
            matchedRoute = true
            const aboutLabel = ui('about', lang === 'zh' ? '关于我们' : 'About Us')
            pageTitle = fillTemplate(staticCopy.about.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.about.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('about')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: aboutLabel, item: pageCanonical }
            ] })
            // LocalBusiness references the single site-wide organization node
            // (same @id) and adds the local fields instead of declaring a
            // second, conflicting company entity.
            extraSchemas += jsonLd({
              '@context': 'https://schema.org', '@type': 'LocalBusiness',
              '@id': `${siteUrl}/#organization`,
              name: companyName, url: siteUrl,
              address: {
                '@type': 'PostalAddress',
                ...(company.address_en || company.address ? { streetAddress: company.address_en || company.address } : {}),
                addressCountry: 'CN', addressRegion: 'Shandong', addressLocality: 'Liaocheng'
              },
              ...(seoSettings.geo_lat && seoSettings.geo_lng ? {
                geo: { '@type': 'GeoCoordinates', latitude: parseFloat(seoSettings.geo_lat), longitude: parseFloat(seoSettings.geo_lng) }
              } : {}),
              ...(company.email && { email: company.email }),
              ...(company.phone && { telephone: company.phone }),
              ...(companyLogoUrl && { image: companyLogoUrl }),
              ...(company.facebook || company.linkedin || company.instagram ? {
                sameAs: [company.facebook, company.linkedin, company.instagram, company.tiktok, company.twitter].filter(Boolean)
              } : {}),
              description: (pickLocalized(company, 'description') || '').substring(0, 300)
            })
            // Fully render About page content for GEO AI crawlers, using the same
            // CMS and UI translations that the Vue page displays.
            const aboutH1 = ui('about', fillTemplate(staticCopy.about.h1, { company: companyNameTranslated }))
            const aboutIntro = pickLocalized(company, 'description') || fillTemplate(staticCopy.about.intro, { company: companyNameTranslated })
            const aboutAdvantages = String(pickLocalized(company, 'advantages') || '')
              .split(/\r?\n/)
              .map(line => line.trim())
              .filter(Boolean)
            const aboutAdvantagesHtml = aboutAdvantages.length
              ? `<h2>${esc(ui('ourAdvantages', staticCopy.about.exportHeading))}</h2><ul>${aboutAdvantages.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`
              : ''
            ssrContent = `<article id="ssr-about"><h1>${esc(aboutH1)}</h1><p>${esc(aboutIntro)}</p>${aboutAdvantagesHtml}<h2>${esc(ui('contactInfo', staticCopy.about.infoHeading))}</h2><ul><li><strong>${esc(ui('companyLabel', staticCopy.about.labelName))}:</strong> ${esc(company.name_en || company.name)}</li><li><strong>${esc(ui('address', staticCopy.about.labelHeadquarters))}:</strong> ${esc(company.address_en || company.address)}</li><li><strong>${esc(ui('email', staticCopy.about.labelEmail))}:</strong> ${esc(company.email)}</li><li><strong>${esc(ui('phone', staticCopy.about.labelPhone))}:</strong> ${esc(company.phone)}</li></ul></article>`
          } else if (subPath === '/contact' || subPath === '/contact/') {
            matchedRoute = true
            const contactLabel = ui('contactUs', staticCopy.contact.h1)
            pageTitle = fillTemplate(staticCopy.contact.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.contact.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('contact')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: contactLabel, item: pageCanonical }
            ] })
            extraSchemas += jsonLd({
              '@context': 'https://schema.org', '@type': 'ContactPage',
              name: `${contactLabel} ${companyName}`,
              url: pageCanonical,
              mainEntity: { '@type': orgType, name: companyName,
                ...(company.email && { email: company.email }),
                ...(company.phone && { telephone: company.phone })
              }
            })
            const contactIntro = pickLocalized(pageTexts, 'contact_page_subtitle')
              || ui('getInTouch', fillTemplate(staticCopy.contact.intro, { company: companyNameTranslated }))
            const contactFormBody = pickLocalized(pageTexts, 'contact_form_desc')
              || ui('formIntro', staticCopy.contact.formBody)
            // Add dense Contact info into SSR Dom, localized from page texts/UI.
            ssrContent = `<article id="ssr-contact"><h1>${esc(contactLabel)}</h1><p>${esc(contactIntro)}</p><h2>${esc(ui('contactInfo', staticCopy.contact.detailsHeading))}</h2><ul><li><strong>${esc(ui('email', staticCopy.contact.labelEmail))}:</strong> <a href="mailto:${esc(company.email)}">${esc(company.email)}</a></li><li><strong>${esc(ui('phone', staticCopy.contact.labelTelephone))}:</strong> <a href="tel:${esc(company.phone)}">${esc(company.phone)}</a></li><li><strong>WhatsApp:</strong> <a href="https://wa.me/${(company.whatsapp || '').replace(/[^0-9]/g, '')}">${esc(company.whatsapp)}</a></li><li><strong>${esc(ui('address', staticCopy.contact.labelAddress))}:</strong> ${esc(company.address_en || company.address)}</li></ul><h2>${esc(ui('sendInquiry', staticCopy.contact.formHeading))}</h2><p>${esc(contactFormBody)}</p><form><input type="text" name="name" aria-label="${esc(ui('name', staticCopy.contact.fieldName))}" /><input type="email" name="email" aria-label="${esc(ui('email', staticCopy.contact.fieldEmail))}" /><input type="tel" name="phone" aria-label="${esc(ui('phone', staticCopy.contact.fieldPhone))}" /><textarea name="message" aria-label="${esc(ui('message', staticCopy.contact.fieldMessage))}"></textarea><button type="submit">${esc(ui('submit', staticCopy.contact.submit))}</button></form></article>`
          } else if (subPath === '/factory' || subPath === '/factory/') {
            matchedRoute = true
            const factoryLabel = ui('factory', staticCopy.factory.h1)
            pageTitle = fillTemplate(staticCopy.factory.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.factory.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('factory')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: factoryLabel, item: pageCanonical }
            ] })
            const factoryIntro = ui('factoryDesc', staticCopy.factory.body)
            const factoryBody = pickLocalized(company, 'description') || staticCopy.factory.body
            ssrContent = `<article id="ssr-factory"><h1>${esc(ui('factoryTour', staticCopy.factory.h1))}</h1><p>${esc(factoryIntro)}</p><p>${esc(factoryBody)}</p></article>`

            // Ship the factory gallery with the HTML so the client does not
            // show a spinner while waiting for /api/factory/public on first load.
            const factoryGroups = getAll('SELECT * FROM factory_groups ORDER BY sort_order DESC, id ASC')
            const factoryMedia = getAll('SELECT * FROM factory_media ORDER BY sort_order DESC, id ASC')
            if (tMap) {
              factoryGroups.forEach(group => translateFactoryGroup(group, tMap, lang))
              factoryMedia.forEach(item => translateFactoryMedia(item, tMap, lang))
            }
            req.ssrFactory = factoryGroups.map(group => ({
              ...group,
              type: 'factory_group',
              items: factoryMedia.filter(item => item.group_id === group.id)
            }))
          } else if (subPath === '/news/ral-colors' || subPath === '/news/ral-colors/') {
            matchedRoute = true
            isNotFound = false
            const ralLabel = ui('ralColors', staticCopy.ralColors.h1)
            pageTitle = fillTemplate(staticCopy.ralColors.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.ralColors.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('staticNews')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: `${siteUrl}/${lang}/news` },
              { '@type': 'ListItem', position: 3, name: ralLabel, item: pageCanonical }
            ] })
            const ralRows = getAll('SELECT id, code, name_en, name_zh FROM ral_colors ORDER BY code ASC LIMIT 40')
            const ralItems = ralRows.map(color => {
              let name = lang === 'zh' ? color.name_zh : color.name_en
              if (lang !== 'en' && lang !== 'zh') {
                const translated = tMap?.[`ral_color_${color.id}`]?.name
                if (translated) name = translated
              }
              return `<li>RAL ${esc(color.code)} — ${esc(name)}</li>`
            }).join('')
            ssrContent = `<article id="ssr-ral-colors"><h1>${esc(ui('ralColorChart', staticCopy.ralColors.h1))}</h1><p>${esc(ui('ralDesc', staticCopy.ralColors.intro))}</p><ul>${ralItems}</ul></article>`
          } else if (subPath === '/news/roofing-profiles' || subPath === '/news/roofing-profiles/') {
            matchedRoute = true
            isNotFound = false
            const roofingLabel = ui('roofingProfiles', staticCopy.roofingProfiles.h1)
            pageTitle = fillTemplate(staticCopy.roofingProfiles.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.roofingProfiles.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('staticNews')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: `${siteUrl}/${lang}/news` },
              { '@type': 'ListItem', position: 3, name: roofingLabel, item: pageCanonical }
            ] })
            const roofingRows = getAll('SELECT * FROM roofing_profiles ORDER BY sort_order DESC, id DESC LIMIT 30')
            if (tMap) roofingRows.forEach(profile => translateRoofingProfile(profile, tMap, lang))
            const roofingItems = roofingRows.map(profile => {
              const model = profile.model || profile.name || ''
              const applications = profile.applications || ''
              return `<li><strong>${esc(model)}</strong>${applications ? ` — ${esc(applications)}` : ''}</li>`
            }).join('')
            ssrContent = `<article id="ssr-roofing-profiles"><h1>${esc(ui('roofingProfiles', staticCopy.roofingProfiles.h1))}</h1><p>${esc(ui('roofingProfilesDesc', staticCopy.roofingProfiles.intro))}</p><ul>${roofingItems}</ul></article>`
          } else if (subPath === '/news/futures-price' || subPath === '/news/futures-price/') {
            matchedRoute = true
            isNotFound = false
            pageTitle = fillTemplate(staticCopy.futuresPrice.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.futuresPrice.desc, { company: companyNameTranslated })
            routeIndexableLangs = routeLangs('staticNews')
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: `${siteUrl}/${lang}/news` },
              { '@type': 'ListItem', position: 3, name: ui('futuresPriceBtn', staticCopy.futuresPrice.h1), item: pageCanonical }
            ] })
            
            // Render basic table for GEO crawlers
            const watchlist = getAll('SELECT id, symbol, name, name_en FROM futures_watchlist ORDER BY sort_order ASC')
            let tableHtml = ''
            if (watchlist && watchlist.length) {
              const tableRows = watchlist.map(w => {
                let name = w.name_en || w.name
                if (lang !== 'en') {
                  const tRow = getOne('SELECT translated_text FROM translations WHERE content_type=? AND content_id=? AND language_code=? AND content_field=?', ['futures_watchlist', w.id, lang, 'name'])
                  if (tRow) name = tRow.translated_text
                }
                return `<tr><td>${esc(name)}</td><td>${esc(w.symbol)}</td></tr>`
              }).join('')
              tableHtml = `<table><thead><tr><th>${esc(ui('futuresName', staticCopy.futuresPrice.productName))}</th><th>${esc(staticCopy.futuresPrice.symbol)}</th></tr></thead><tbody>${tableRows}</tbody></table>`
            }
            ssrContent = `<section id="ssr-futures"><h1>${esc(ui('futuresTitle', staticCopy.futuresPrice.h1))}</h1><p>${esc(ui('futuresDesc', staticCopy.futuresPrice.intro))}</p>${tableHtml}</section>`
          } else if (subPath === '/news/daily-price' || subPath === '/news/daily-price/') {
            // ── Daily price board — dynamic panels (GI/GL/CRC/custom) ──
            matchedRoute = true
            isNotFound = false
            routeIndexableLangs = routeLangs('staticNews')
            const dailyPriceStore = createDailyPriceStore({ getAll, getOne, run })
            let priceEntry = null
            try { priceEntry = dailyPriceStore.getLatest() } catch (e) {}
            if (priceEntry && lang !== 'en') {
              try {
                const t = tMap?.[`daily_price_${priceEntry.id}`]
                if (t) {
                  for (const field of ['trade_terms', 'payment_term', 'price_validity']) {
                    if (t[field]) priceEntry[`${field}_${lang}`] = t[field]
                  }
                  for (const p of priceEntry.panels || []) {
                    const pn = t[`${p.key}_product_name`]
                    if (pn) p.productName = pn
                  }
                }
              } catch (e) {}
            }
            const locPrice = (field) => priceEntry?.[`${field}_${lang}`] || priceEntry?.[field] || ''
            pageTitle = fillTemplate(staticCopy.dailyPrice.title, { company: companyNameTranslated })
            pageDesc = fillTemplate(staticCopy.dailyPrice.desc, { company: companyNameTranslated })
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: seoCopy.breadcrumbHome, item: `${siteUrl}/${lang}` },
              { '@type': 'ListItem', position: 2, name: seoCopy.breadcrumbNews, item: `${siteUrl}/${lang}/news` },
              { '@type': 'ListItem', position: 3, name: ui('dailyPriceBtn', staticCopy.dailyPrice.h1), item: pageCanonical }
            ] })
            const dpLabel = (key, fallback) => tMap?.daily_price_static?.[key] || tMap?.ui_text_static?.[key] || fallback
            const ssrHeader = label => {
              const m = String(label).match(/^([^()]*)\((.*)\)\s*$/)
              return m ? `${esc(m[1].trim())}<br><span class="th-unit">(${esc(m[2])})</span>` : esc(label)
            }
            const visiblePanels = (priceEntry?.panels || []).filter(p => p.visible)
            const panelsHtml = visiblePanels.map(panel => {
              const withAfp = !!panel.has_afp
              const order = panel.field_order || []
              const fieldLabels = { productName: '', grade: dpLabel('priceFieldGrade', 'GRADE'), spangle: dpLabel('priceFieldSpangle', 'SPANGLE'), coating: dpLabel('priceFieldCoating', 'COATING MASS'), coilId: dpLabel('priceFieldCoilId', 'COIL ID'), coilWeight: dpLabel('priceFieldCoilWeight', 'COIL WEIGHT') }
              const fieldCols = { productName: 'productName', grade: 'grade', spangle: 'spangle', coating: 'coating', coilId: 'coilId', coilWeight: 'coilWeight' }
              const infoHtml = order.filter(k => k !== 'productName').map(k => `<li><strong>${esc(fieldLabels[k])}:</strong> ${esc(panel[fieldCols[k]] || '')}</li>`).join('')
              const cols = [ssrHeader(dpLabel('priceColSize', 'SIZE')), ssrHeader(dpLabel('priceColQuantity', 'QUANTITY (MT)')), ssrHeader(dpLabel('priceColFob', 'FOB PRICE (USD/MT)')), ...(withAfp ? [ssrHeader(dpLabel('priceColFobAfp', 'AFP PRICE (USD/MT)'))] : [])].map(h => `<th>${h}</th>`).join('')
              const rows = (panel.items || []).map(item => {
                const fob = computePanelRowPrice(priceEntry, panel, item, false)
                return withAfp
                  ? `<tr><td>${esc(item.spec)}</td><td>${esc(item.quantity)}</td><td>${esc(String(fob))}</td><td>${esc(String(computePanelRowPrice(priceEntry, panel, item, true)))}</td></tr>`
                  : `<tr><td>${esc(item.spec)}</td><td>${esc(item.quantity)}</td><td>${esc(String(fob))}</td></tr>`
              })
              if (!rows.length) { const cols2 = withAfp ? 4 : 3; rows.push(`<tr><td colspan="${cols2}">${esc(dpLabel('priceNoRows', 'Prices for today are being updated — please check back soon.'))}</td></tr>`) }
              return `<article class="daily-price-panel"><h2>${esc(panel.productName)}</h2><ul>${infoHtml}</ul><table><thead><tr>${cols}</tr></thead><tbody>${rows.join('')}</tbody></table></article>`
            }).join('')
            const dateHtml = priceEntry ? `<p class="daily-price-date"><time datetime="${esc(priceEntry.publish_date)}">${esc(priceEntry.publish_date)}</time></p>` : ''
            const termsHtml = priceEntry ? `<ul class="daily-price-terms"><li><strong>${esc(dpLabel('priceTradeTerms', 'TRADE TERMS'))}:</strong> ${esc(locPrice('trade_terms'))}</li><li><strong>${esc(dpLabel('pricePaymentTerm', 'PAYMENT TERM'))}:</strong> ${esc(locPrice('payment_term'))}</li><li><strong>${esc(dpLabel('priceValidity', 'PRICE VALIDITY'))}:</strong> ${esc(locPrice('price_validity'))}</li></ul>` : ''
            ssrContent = `<section id="ssr-daily-price"><h1>${esc(ui('dailyPriceTitle', fillTemplate(staticCopy.dailyPrice.h1, { company: companyNameTranslated })))}</h1><p>${esc(ui('dailyPriceDesc', fillTemplate(staticCopy.dailyPrice.intro, { company: companyNameTranslated })))}</p>${dateHtml}${panelsHtml}${termsHtml}</section>`
          }
          // ── Homepage BreadcrumbList + WebSite schema + SSR content ──
          if (!subPath || subPath === '/') {
            matchedRoute = true
            seoPageType = 'home'
            routeIndexableLangs = routeLangs('home')
            // Homepage SEO text per language, sourced from the translations table when a
            // translation has been generated (content left to the AI translation system).
            const homeSeoT = getSeoTrans('home_seo', 1, lang)
            if (homeSeoT.seo_title) pageTitle = homeSeoT.seo_title
            if (homeSeoT.seo_description) pageDesc = homeSeoT.seo_description
            if (homeSeoT.seo_keywords) pageKeywords = homeSeoT.seo_keywords

            // Keyword-rich homepage title (overrides bare company name from seoSettings)
            const baseTitle = pageTitle || seoSettings.site_title || companyNameTranslated
            
            if (lang === 'zh') {
              pageTitle = `镀锌钢卷、镀铝锌钢卷、彩涂钢卷与冷轧钢卷源头工厂供应商 | ${companyNameTranslated}`
            } else {
              pageTitle = baseTitle.toLowerCase().includes('gi') || baseTitle.toLowerCase().includes('steel coil')
                ? baseTitle
                : `${companyNameTranslated} | GI GL PPGI PPGL CRC Steel Coil Manufacturer & Exporter`
            }
            // Keyword-rich homepage description
            if (!pageDesc) {
              if (lang === 'zh') {
                pageDesc = `山东耀海钢铁有限公司 — 专业镀锌钢卷 (GI)、镀铝锌钢卷 (GL)、彩涂钢卷 (PPGI/PPGL) 和冷轧钢卷 (CRC) 的源头工厂制造商与出口商。工厂直供，全球配送。`
              } else {
                pageDesc = companyDescTranslated || `Shandong Sunsea Steel Co., Ltd — Professional manufacturer and exporter of Galvanized (GI), Galvalume (GL), Prepainted (PPGI/PPGL) and Cold Rolled (CRC) steel coils. ASTM A653 / JIS G3302 / EN 10346 certified. Factory direct pricing, global shipping from Shandong, China.`
              }
            }
            // Database-backed homepage SEO copy wins when the language is managed
            // through the admin SEO readiness editor.
            if (pageSeo.home?.title) {
              pageTitle = fillTemplate(pageSeo.home.title, { company: companyNameTranslated })
            }
            if (pageSeo.home?.desc) {
              pageDesc = fillTemplate(pageSeo.home.desc, { company: companyNameTranslated })
            }
            extraSchemas += jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${lang}` }
            ] })
            extraSchemas += jsonLd({
              '@context': 'https://schema.org', '@type': 'WebSite',
              name: companyNameTranslated, url: `${siteUrl}/${lang}`,
              potentialAction: { '@type': 'SearchAction', target: `${siteUrl}/${lang}/products?search={search_term_string}`, 'query-input': 'required name=search_term_string' }
            })
            // Homepage FAQPage schema (GEO: used by Google SGE / ChatGPT / Perplexity)
            // plus the SAME Q&A rendered visibly below — structured data must
            // match content users can see on the page. Translations come from
            // content_type='home_faq' (faq_q_0..faq_a_4).
            const homeFaqs = resolveHomeFaqs(getOne, lang)
            req.ssrHomeFaqs = homeFaqs
            extraSchemas += jsonLd({
              '@context': 'https://schema.org', '@type': 'FAQPage',
              mainEntity: homeFaqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
            }, 'home-faq-jsonld')
            // SSR home content: company intro + top products
            const homeProductsVisibility = publicProductVisibility('products')
            const homeProducts = getAll(`SELECT id, slug, name_en, name FROM products WHERE status=1${homeProductsVisibility.clause} ORDER BY sort_order, id LIMIT 8`, homeProductsVisibility.params)
            const companyDesc = esc(companyDescTranslated)
            const homeProductList = homeProducts.map(p => {
              if (tMap) translateProduct(p, tMap, lang)
              const trName = p[`name_${lang}`] || p.name_en || p.name
              return `<li><a href="${siteUrl}/${lang}/products/${p.slug || p.id}">${esc(trName)}</a></li>`
            }).join('')
            
            const visibleHomeCategoryIds = publicCategoryIds()
            const allCats = (getAll('SELECT id, slug, name_en, name, parent_id, is_enabled FROM categories ORDER BY sort_order, id') || [])
              .filter(category => visibleHomeCategoryIds.has(category.id))
            const homeCatList = allCats.map(c => {
               const catSlug = c.slug || c.id
               let trName = c.name_en || c.name
               if (lang !== 'en' && tMap && tMap['categories'] && tMap['categories'][c.id] && tMap['categories'][c.id].name) {
                 trName = tMap['categories'][c.id].name
               }
               return `<li><a href="${siteUrl}/${lang}/products/category/${catSlug}">${esc(trName)}</a></li>`
            }).join('')
            
            const homeLabels = getHomeLabels(lang, tMap?.ui_text_static)
            const labCat = esc(homeLabels.categories)
            const labProd = esc(homeLabels.products)
            const labLink = esc(homeLabels.quickLinks)

            const quickLinks = `<li><a href="${siteUrl}/${lang}/products">${esc(homeLabels.allProducts)}</a></li><li><a href="${siteUrl}/${lang}/news">${esc(homeLabels.news)}</a></li><li><a href="${siteUrl}/${lang}/contact">${esc(homeLabels.contact)}</a></li><li><a href="${siteUrl}/${lang}/about">${esc(homeLabels.about)}</a></li>`

            const homeFaqHtml = `<h2>${esc(homeLabels.faq)}</h2>${homeFaqs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}`
            ssrContent = `<section id="ssr-home"><h1>${esc(pageTitle)}</h1><p>${companyDesc}</p><h2>${labCat}</h2><ul>${homeCatList}</ul><h2>${labProd}</h2><ul>${homeProductList}</ul>${homeFaqHtml}<h2>${labLink}</h2><ul>${quickLinks}</ul></section>`
          }

          // ── Catch-all for invalid routes ──
          if (!matchedRoute) {
            if (url.startsWith('/admin') || url.startsWith('/crm')) {
              matchedRoute = true
              pageTitle = (url.startsWith('/admin') ? 'Admin Console' : 'CRM Console') + ' | ' + companyName
              pageDesc = 'Backend Management Console'
            } else {
              isNotFound = true
              pageTitle = 'Page Not Found | ' + companyName
              pageDesc = 'The requested page could not be found.'
            }
          }

        // ── Global Organization schema (on every page) ──
        // Stable @id lets the About page's LocalBusiness (and Product
        // manufacturer/seller references) point at the same entity.
        const orgSchema = {
          '@context': 'https://schema.org', '@type': orgType,
          '@id': `${siteUrl}/#organization`,
          name: companyName,
          url: siteUrl,
          ...(companyLogoUrl && { logo: companyLogoUrl }),
          description: (company.description_en || '').substring(0, 300),
          // Address as a structured PostalAddress improves entity parsing by
          // Google and AI (GEO) engines.
          address: (seoSettings.local_business_address || company.address_en || company.address)
            ? {
                '@type': 'PostalAddress',
                streetAddress: seoSettings.local_business_address || company.address_en || company.address,
                ...((seoSettings.geo_region || '').split('-')[0] ? { addressCountry: seoSettings.geo_region.split('-')[0] } : { addressCountry: 'CN' })
              }
            : undefined,
          areaServed: 'Worldwide',
          contactPoint: []
        }
        if (company.email) orgSchema.contactPoint.push({ '@type': 'ContactPoint', email: company.email, contactType: 'sales' })
        if (company.phone) orgSchema.contactPoint.push({ '@type': 'ContactPoint', telephone: company.phone, contactType: 'customer service' })
        if (company.facebook || company.linkedin || company.instagram) {
          orgSchema.sameAs = [company.facebook, company.linkedin, company.instagram, company.tiktok, company.twitter].filter(Boolean)
        }
        // Coordinates belong to the SAME entity the client used to inject
        // separately — emitting them here removes the duplicate Organization
        // entity and keeps one canonical organization node per page.
        if (seoSettings.geo_lat && seoSettings.geo_lng) {
          orgSchema.geo = {
            '@type': 'GeoCoordinates',
            latitude: parseFloat(seoSettings.geo_lat),
            longitude: parseFloat(seoSettings.geo_lng)
          }
        }
        extraSchemas += jsonLd(orgSchema)

        // ── Build hreflang tags ──
        let hreflangTags = ''
        try {
          const languages = getAll('SELECT code FROM languages WHERE status=1') || []
          const langCodes = languages.map(l => l.code)
          if (!langCodes.includes('en')) langCodes.unshift('en')
          hreflangTags = langCodes.filter(code => routeIndexableLangs.has(code)).map(code => {
            let actualHreflang = code
            if (code === 'en' && seoSettings.hreflang_en) actualHreflang = seoSettings.hreflang_en
            if (code === 'zh' && seoSettings.hreflang_zh) actualHreflang = seoSettings.hreflang_zh
            return `<link rel="alternate" hreflang="${esc(actualHreflang)}" href="${siteUrl}/${code}${subPath}" />`
          }).join('\n  ')
          hreflangTags += `\n  <link rel="alternate" hreflang="x-default" href="${siteUrl}/en${subPath}" />`
        } catch (e) {
          hreflangTags = `<link rel="alternate" hreflang="${esc(seoSettings.hreflang_en || 'en')}" href="${siteUrl}/en${subPath}" />\n  <link rel="alternate" hreflang="x-default" href="${siteUrl}/en${subPath}" />`
        }

        // ── Build OG meta tags ──
        // Use company logo as default og:image when no page-specific image is available
        // Fall back through OG settings only when set, else company favicon (always served).
        let ogImage = pageImage
        if (!ogImage) {
          const ogCfg = seoSettings.og_image
          if (ogCfg) {
            ogImage = ogCfg.startsWith('http') ? ogCfg : `${siteUrl}${ogCfg}`
          } else {
            ogImage = `${siteUrl}/favicon-192.png`
          }
        }
        // Declare og:image:width/height only when the actual source is known, so
        // crawlers never see hardcoded 1200×630 paired with a 192×192 favicon or
        // with an arbitrary product/news image.
        const configuredOgImage = seoSettings.og_image
          ? (seoSettings.og_image.startsWith('http') ? seoSettings.og_image : `${siteUrl}${seoSettings.og_image}`)
          : ''
        const ogImageDims = ogImage === `${siteUrl}/favicon-192.png`
          ? '\n  <meta property="og:image:width" content="192" />\n  <meta property="og:image:height" content="192" />'
          : configuredOgImage && ogImage === configuredOgImage
            ? '\n  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />'
            : ''
        if (!isNotFound && !url.startsWith('/admin') && !url.startsWith('/crm')) {
          pageDesc = finalizeMetaDescription(pageDesc, {
            lang,
            pageType: seoPageType,
            product: req.ssrProduct,
            article: req.ssrArticle,
            categoryName: seoCategoryName,
            categoryProducts: seoCategoryProducts,
            companyName: companyNameTranslated
          })
        }
        // Title tags are normalized to Google's ~60 character SERP budget:
        // the 28-char legal brand suffix is replaced by the short brand and only
        // appended when it fits; long editorial headlines are cut at a word
        // boundary. See shared/seoTitle.js.
        const titleForHead = isNotFound
          ? (pageTitle || '')
          : finalizeTitle(pageTitle, { companyName, truncate: true })
        // og/twitter snippets keep their own shorter limits.
        const ogTitle = (titleForHead || '').substring(0, 110)
        const safeDesc = (pageDesc || '').substring(0, 160)
        const isPrivateRoute = url.startsWith('/admin') || url.startsWith('/crm')
        // Static/listing/category pages only have localized variants in the primary
        // locales; secondary languages picked up here render untranslated content.
        if (matchedRoute && !isNotFound && !routeIndexableLangs.has(lang)) forceNoindex = true
        const responsePolicy = getSeoResponsePolicy({ isPrivateRoute, isNotFound, forceNoindex })
        const ogLocaleMap = {
          en: 'en_US', zh: 'zh_CN', es: 'es_ES', fr: 'fr_FR', ru: 'ru_RU',
          ar: 'ar_SA', pt: 'pt_BR', tr: 'tr_TR', hi: 'hi_IN', th: 'th_TH'
        }
        const ogLocale = ogLocaleMap[lang] || 'en_US'
        const extraMeta = `
  <meta property="og:locale" content="${esc(ogLocale)}" />
  <meta property="og:type" content="${esc(ogType)}" />
  <meta property="og:title" content="${esc(ogTitle)}" />
  <meta property="og:description" content="${esc(safeDesc)}" />
  <meta property="og:url" content="${esc(pageCanonical)}" />
  <meta property="og:site_name" content="${esc(companyName)}" />
  <meta property="og:image" content="${esc(ogImage)}" />${ogImageDims}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(ogTitle)}" />
  <meta name="twitter:description" content="${esc(safeDesc)}" />
  <meta name="twitter:image" content="${esc(ogImage)}" />${seoSettings.google_search_console ? `\n  <meta name="google-site-verification" content="${esc(seoSettings.google_search_console)}" />` : ''}${seoSettings.geo_region ? `\n  <meta name="geo.region" content="${esc(seoSettings.geo_region)}" />` : ''}${seoSettings.geo_placename ? `\n  <meta name="geo.placename" content="${esc(seoSettings.geo_placename)}" />` : ''}${(seoSettings.geo_lat && seoSettings.geo_lng) ? `\n  <meta name="geo.position" content="${esc(seoSettings.geo_lat)};${esc(seoSettings.geo_lng)}" />\n  <meta name="ICBM" content="${esc(seoSettings.geo_lat)}, ${esc(seoSettings.geo_lng)}" />` : ''}
  ${hreflangTags}`

        // ── Inject SSR content and INITIAL_STATE for hydration ──
        // Insert real content inside <body> so non-JS crawlers can read it
        if (url.startsWith('/admin') || url.startsWith('/crm')) {
          const loadingHtml = `<style>body{margin:0;}.ssr-loader{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;background:#f1f5f9;font-family:-apple-system,sans-serif;color:#64748b;}.ssr-spinner{width:40px;height:40px;border:4px solid #e2e8f0;border-top-color:#3b82f6;border-radius:50%;animation:ssr-spin 1s linear infinite;margin-bottom:16px;}@keyframes ssr-spin{to{transform:rotate(360deg);}}</style><div class="ssr-loader"><div class="ssr-spinner"></div><div style="font-weight:600;letter-spacing:1px;">Loading System...</div></div>`
          html = html.replace('<div id="app">', `<div id="app">${loadingHtml}`)
        } else if (ssrContent) {
          // Inject the structural HTML for EVERY visitor, not just crawler user-agents.
          // Previously this was bot-only, so non-JS fetches (audit tools, social scrapers,
          // Google's lazy renderer gaps) received an empty <div id="app"> — the cause of
          // "blank multilingual product pages" in crawl diagnostics and of search snippets
          // being assembled from the repeated header contact template.
          // The identical HTML ships to everyone (no cloaking): JS-capable browsers hide
          // this block at first paint via the html.has-js class (inline head script) and
          // get the full styled app once Vue mounts; JS-less crawlers still read it.
          html = html.replace('<div id="app">', `<div id="app">\n<div id="ssr-content">\n${ssrContent}\n</div>`)
        }
        
        // Inject state for instant LCP rendering
        // Define a lightweight company object without heavy rich-text fields for SSR hydration
        const lightweightCompany = { ...company };
        delete lightweightCompany.about_content;
        delete lightweightCompany.about_content_en;
        delete lightweightCompany.advantages_content;
        delete lightweightCompany.advantages_content_en;
        delete lightweightCompany.history_content;
        delete lightweightCompany.history_content_en;

        const homeInitialState = buildHomeInitialState({
          readOne: getOne,
          readAll: getAll,
          lang,
          translationMap: tMap
        })

        // First-screen hero skeleton for the homepage: paints the hero text
        // straight from HTML so JS-capable visitors don't stare at a blank
        // #app while the bundle loads. Vue's mount('#app') clears it; no-JS
        // visitors never see it (noscript rule in index.html) and keep the
        // full #ssr-content article instead. Uses a <p>, not an <h1>, so the
        // document keeps exactly one H1.
        if (!isNotFound && matchedRoute && (subPath === '' || subPath === '/')) {
          const heroForSkeleton = homeInitialState.hero || {}
          const skTag = heroForSkeleton[`tag_${lang}`] || heroForSkeleton.tag_en || heroForSkeleton.tag || ''
          const skTitle = heroForSkeleton[`title_${lang}`] || heroForSkeleton.title_en || heroForSkeleton.title || ''
          const skSub = heroForSkeleton[`subtitle_${lang}`] || heroForSkeleton.subtitle_en || heroForSkeleton.subtitle || ''
          if (skTitle) {
            const skeleton = `<div id="ssr-hero" aria-hidden="true"><div class="ssr-hero-inner"><span class="ssr-hero-tag">${esc(skTag)}</span><p class="ssr-hero-title">${esc(skTitle)}</p><p class="ssr-hero-sub">${esc(skSub)}</p></div></div>`
            html = html.replace('<div id="ssr-content">', `${skeleton}\n<div id="ssr-content">`)
          }
        }

        const initialState = {
          lang,
          hero: homeInitialState.hero,
          company: lightweightCompany,
          pageTexts: homeInitialState.pageTexts,
          ssrArticle: req.ssrArticle || null,
          ssrProduct: req.ssrProduct || null,
          ssrProductReviews: req.ssrProductReviews || null,
          ssrProductReviewsProductId: req.ssrProductReviewsProductId || null,
          ssrProductReviewsLang: req.ssrProductReviewsLang || null,
          ssrFactory: req.ssrFactory || null,
          seoSettings: stripSeoSecrets(seoSettings),
          languages: getAll('SELECT * FROM languages WHERE status=1 ORDER BY sort_order, code') || [],
          translationSettings: getPublicTranslationSettings(getOne),
          featuredProducts: homeInitialState.featuredProducts,
          categories: homeInitialState.categories,
          homeFaqs: req.ssrHomeFaqs || null,
          // SEO copy per page (with admin overrides) lets the client rebuild
          // the exact same specific titles the SSR renders after in-site
          // navigation — no generic "Products | company" fallbacks.
          seoPageCopy: { ...seoCopy, ...staticCopy }
        }
        const stateTag = `<script>window.__INITIAL_STATE__ = ${JSON.stringify(initialState).replace(/</g, '\\u003c')}</script>`
        html = renderSeoDocument({
          html,
          lang: lang === 'zh' ? (seoSettings.hreflang_zh || 'zh-CN') : lang,
          title: titleForHead,
          description: pageDesc || '',
          keywords: pageKeywords,
          canonical: isNotFound ? '' : pageCanonical,
          robots: responsePolicy.robots,
          metaHtml: extraMeta,
          schemaHtml: extraSchemas,
          stateHtml: stateTag
        })

        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Cache-Control', responsePolicy.cacheControl)
        res.setHeader('X-Robots-Tag', responsePolicy.robots)
        // Return 404 status for non-existent detail pages (fixes soft 404)
        if (isNotFound) {
          res.status(404).send(html)
        } else {
          res.send(html)
        }

        } catch (e) {
          console.error('SEO meta injection fatal error:', e)
          res
            .status(500)
            .set('Cache-Control', 'no-store')
            .set('Content-Type', 'text/html; charset=utf-8')
            .send(renderSeoErrorPage())
        }
      })
    }

    // 错误处理中间件
    app.use((err, req, res, next) => {
      console.error('Error:', err)
      res.status(err.status || 500).json({
        error: NODE_ENV === 'production' ? '服务器错误' : err.message
      })
    })

    // 404 处理
    app.use((req, res) => {
      res.status(404).json({ error: '接口不存在' })
    })

    app.listen(PORT, () => {
      console.log(`✓ Server running on http://localhost:${PORT}`)
      console.log(`✓ Environment: ${NODE_ENV}`)
      if (NODE_ENV === 'production') {
        console.log('✓ Production mode enabled')
      }
    })
  } catch (error) {
    console.error('Failed to start server:', error)
    process.exit(1)
  }
}

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...')
  process.exit(0)
})

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...')
  process.exit(0)
})

startServer().catch(error => {
  console.error('Fatal error:', error)
  process.exit(1)
})
