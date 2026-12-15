import { createRouter, createWebHistory } from 'vue-router'
import { useLang } from '../composables/useLang'
import { finalizeTitle } from '../../shared/seoTitle.js'

import Home from '../views/Home.vue'
import Layout from '../views/Layout.vue'
import Products from '../views/Products.vue'
import ProductDetail from '../views/ProductDetail.vue'
import News from '../views/News.vue'
import NewsDetail from '../views/NewsDetail.vue'
import About from '../views/About.vue'
import Contact from '../views/Contact.vue'
import Factory from '../views/Factory.vue'

const publicRoutes = [
  { path: '', name: 'Home', component: Home },
  { path: 'products', name: 'Products', component: Products },
  { path: 'products/category/:catSlug', name: 'ProductsCategory', component: Products },
  { path: 'products/:slug', name: 'ProductDetail', component: ProductDetail },
  { path: 'news', name: 'News', component: News },
  { path: 'news/category/:catSlug', name: 'NewsCategory', component: News },
  { path: 'news/ral-colors', name: 'NewsRalColors', component: News },
  { path: 'news/roofing-profiles', name: 'NewsRoofingProfiles', component: News },
  { path: 'news/futures-price', name: 'NewsFuturesPrice', component: News },
  { path: 'news/daily-price', name: 'NewsDailyPrice', component: News },
  { path: 'news/:slug', name: 'NewsDetail', component: NewsDetail },
  { path: 'about', name: 'About', component: About },
  { path: 'contact', name: 'Contact', component: Contact },
  { path: 'factory', name: 'Factory', component: Factory },
  { path: 'ral-colors', name: 'RalColors', redirect: to => `/${to.params.lang || 'en'}/news/ral-colors` },
  { path: 'roofing-profiles', name: 'RoofingProfiles', redirect: to => `/${to.params.lang || 'en'}/news/roofing-profiles` },
  { path: ':pathMatch(.*)*', name: 'NotFound', component: () => import('../views/NotFound.vue') }
]

const routes = [
  // All public routes require language prefix: /en/products, /es/about, /zh/news, etc.
  {
    path: '/:lang([a-z]{2})',
    component: Layout,
    children: publicRoutes
  },
  // Root redirects to /en/ (default language)
  {
    path: '/',
    redirect: () => {
      const saved = localStorage.getItem('lang')
      return `/${saved && /^[a-z]{2}$/.test(saved) ? saved : 'en'}`
    }
  },
  // Legacy paths without lang prefix → redirect to /en/path
  { path: '/products/category/:catSlug', redirect: to => `/en/products/category/${to.params.catSlug}` },
  { path: '/products/:slug?', redirect: to => `/en/products${to.params.slug ? '/' + to.params.slug : ''}` },
  { path: '/news/category/:catSlug', redirect: to => `/en/news/category/${to.params.catSlug}` },
  { path: '/news/:slug?', redirect: to => `/en/news${to.params.slug ? '/' + to.params.slug : ''}` },
  { path: '/about', redirect: '/en/about' },
  { path: '/contact', redirect: '/en/contact' },
  { path: '/factory', redirect: '/en/factory' },
  { path: '/ral-colors', redirect: '/en/news/ral-colors' },
  { path: '/roofing-profiles', redirect: '/en/news/roofing-profiles' },
  { path: '/:pathMatch(.*)*', component: () => import('../views/NotFound.vue') },
  {
    path: '/admin/login',
    name: 'AdminLogin',
    component: () => import('../views/admin/Login.vue')
  },
  {
    path: '/admin/mobile-chat',
    name: 'AdminMobileChat',
    component: () => import('../views/admin/MobileChat.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/admin',
    component: () => import('../views/admin/Layout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/admin/dashboard' },
      { path: 'dashboard', name: 'Dashboard', component: () => import('../views/admin/Dashboard.vue') },
      { path: 'hero', name: 'AdminHero', component: () => import('../views/admin/Hero.vue') },
      { path: 'categories', name: 'AdminCategories', component: () => import('../views/admin/Categories.vue') },
      { path: 'products', name: 'AdminProducts', component: () => import('../views/admin/Products.vue') },
      { path: 'reviews', name: 'AdminReviews', component: () => import('../views/admin/Reviews.vue') },
      { path: 'inquiries', name: 'AdminInquiries', component: () => import('../views/admin/Inquiries.vue') },
      { path: 'company', name: 'AdminCompany', component: () => import('../views/admin/Company.vue') },
      { path: 'factory', name: 'AdminFactory', component: () => import('../views/admin/Factory.vue') },
      { path: 'pagetexts', name: 'AdminPageTexts', component: () => import('../views/admin/PageTexts.vue') },
      { path: 'roofing-profiles', name: 'AdminRoofingProfiles', component: () => import('../views/admin/RoofingProfiles.vue') },
      { path: 'news', name: 'AdminNews', component: () => import('../views/admin/News.vue') },
      { path: 'seo', name: 'AdminSeo', component: () => import('../views/admin/Seo.vue') },
      { path: 'languages', name: 'AdminLanguages', component: () => import('../views/admin/Languages.vue') },
      { path: 'translations', name: 'AdminTranslations', component: () => import('../views/admin/Translations.vue') },
      { path: 'email', name: 'AdminEmail', component: () => import('../views/admin/Email.vue') },
      { path: 'google-index', name: 'AdminGoogleIndex', component: () => import('../views/admin/GoogleIndex.vue') },
      { path: 'settings', name: 'AdminSettings', component: () => import('../views/admin/Settings.vue') },
      { path: 'products/ai/:id', name: 'ProductAI', component: () => import('../views/admin/ProductAI.vue') },
      { path: 'mailer', name: 'AdminMailer', component: () => import('../views/admin/Mailer.vue') },
      { path: 'chat', name: 'AdminChat', component: () => import('../views/admin/ChatSettings.vue') },
      { path: 'media', name: 'AdminMedia', component: () => import('../views/admin/MediaLibrary.vue') },
      { path: 'daily-price', name: 'AdminDailyPrice', component: () => import('../views/admin/DailyPrice.vue') },
      { path: 'futures', name: 'AdminFutures', component: () => import('../views/admin/Futures.vue') }
    ]
  },
  // ─── CRM Routes (Admin) ────────────────────────────────────────────────────
  {
    path: '/crm/login',
    name: 'CrmLogin',
    component: () => import('../views/crm/Login.vue')
  },
  {
    path: '/crm',
    component: () => import('../views/crm/Layout.vue'),
    meta: { requiresCrmAuth: true },
    children: [
      { path: '', name: 'CrmDashboard', component: () => import('../views/crm/Dashboard.vue') },
      { path: 'customers', name: 'CrmCustomers', component: () => import('../views/crm/Customers.vue') },
      { path: 'customer/:id', name: 'CrmCustomerDetail', component: () => import('../views/crm/CustomerDetail.vue') },
      { path: 'sea-pool', name: 'CrmSeaPool', component: () => import('../views/crm/SeaPool.vue') },
      { path: 'mailer', name: 'CrmMailer', component: () => import('../views/crm/Mailer.vue') },
      { path: 'users', name: 'CrmUsers', component: () => import('../views/crm/Users.vue') }
    ]
  },
  // ─── CRM Routes (Sub-account) ─────────────────────────────────────────────
  {
    path: '/crm/sub/login',
    name: 'CrmSubLogin',
    component: () => import('../views/crm/Login.vue')
  },
  {
    path: '/crm/sub',
    component: () => import('../views/crm/Layout.vue'),
    meta: { requiresCrmAuth: true },
    children: [
      { path: '', name: 'CrmSubDashboard', component: () => import('../views/crm/Dashboard.vue') },
      { path: 'customers', name: 'CrmSubCustomers', component: () => import('../views/crm/Customers.vue') },
      { path: 'customer/:id', name: 'CrmSubCustomerDetail', component: () => import('../views/crm/CustomerDetail.vue') },
      { path: 'sea-pool', name: 'CrmSubSeaPool', component: () => import('../views/crm/SeaPool.vue') },
      { path: 'mailer', name: 'CrmSubMailer', component: () => import('../views/crm/Mailer.vue') },
      { path: 'users', name: 'CrmSubUsers', component: () => import('../views/crm/Users.vue') }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    }
    if (to.hash) {
      return new Promise((resolve) => {
        setTimeout(() => {
          const id = to.hash.slice(1);
          const el = document.getElementById(id) || document.getElementById(decodeURIComponent(id));
          if (el) {
            resolve({
              el: to.hash,
              top: 90,
              behavior: 'smooth'
            })
          } else {
            resolve({ top: 0 })
          }
        }, 50)
      })
    }
    return new Promise((resolve) => {
      // Delay scrolling until after browser paints to prevent Forced Synchronous Layout
      setTimeout(() => {
        resolve({ top: 0 })
      }, 10) // 10ms is enough to let the rendering pipeline flush
    })
  }
})

router.beforeEach(async (to, from, next) => {
  // Handle language from URL prefix
  const langParam = to.params.lang
  if (langParam && /^[a-z]{2}$/.test(langParam)) {
    const { setLang } = useLang()
    setLang(langParam, true)  // true = fromRouter, don't trigger URL change
  }

  // Auth check for admin routes
  if (to.matched.some(record => record.meta.requiresAuth)) {
    // Auto-login link from a WeCom notification: exchange the signed `k`
    // token for an admin session, then continue to the SAME page (no second
    // navigation — a redirect can drop the visitor_id and leave the page idle).
    // The page strips `k` from the URL after it mounts.
    if (to.query.k) {
      try {
        const res = await fetch('/api/chat/quick-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: to.query.k })
        })
        if (res.ok) {
          const data = await res.json()
          localStorage.setItem('token', data.token)
          // Drop `k` from the address bar without a navigation, so the
          // credential link isn't left in history or copied by mistake.
          try {
            const clean = new URL(window.location.href)
            clean.searchParams.delete('k')
            window.history.replaceState(window.history.state, '', clean.pathname + clean.search + clean.hash)
          } catch (e) { /* non-browser env */ }
        }
      } catch (e) { /* exchange failed → normal login flow below */ }
    }
    const token = localStorage.getItem('token')
    if (!token) {
      if (to.fullPath && to.fullPath !== '/admin' && to.fullPath !== '/admin/' && to.fullPath !== '/admin/dashboard') {
        next({ path: '/admin/login', query: { redirect: to.fullPath } })
      } else {
        next('/admin/login')
      }
    } else {
      next()
    }
  } else if (to.matched.some(record => record.meta.requiresCrmAuth)) {
    // Path-aware CRM token check
    const isSub = to.path.startsWith('/crm/sub')
    const tokenKey = isSub ? 'crm_sub_token' : 'crm_admin_token'
    const crmToken = localStorage.getItem(tokenKey)
    if (!crmToken) {
      next(isSub ? '/crm/sub/login' : '/crm/login')
    } else {
      next()
    }
  } else {
    next()
  }
})

router.afterEach((to) => {
  const { t, localizedValue } = useLang()
  const state = window.__INITIAL_STATE__ || {}
  const company = state.company
  const baseTitle = company ? (localizedValue(company, 'name') || 'SunSea Steel') : 'SunSea Steel'

  // On the very first (hydration) navigation the SSR-rendered title is
  // authoritative and specific — never overwrite it with a generic one.
  if (!window.__APP_MOUNTED__) return

  // After in-site navigation, rebuild the same specific titles the SSR
  // renders, using the same SEO copy (including admin overrides) the server
  // embedded in __INITIAL_STATE__. Category pages set their own titles in
  // their components (they need the loaded category name).
  const seoCopy = state.seoPageCopy || {}
  const fill = (tpl, values) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (values[k] == null ? '' : values[k]))
  const setSpecific = (tpl) => {
    if (!tpl) return
    const title = fill(tpl, { company: baseTitle })
    document.title = finalizeTitle(title, { companyName: baseTitle, truncate: true })
  }

  const titleMap = {
    'Products': () => setSpecific(seoCopy.products?.title),
    'News': () => setSpecific(seoCopy.news?.title),
    // ProductsCategory / NewsCategory: handled in Products.vue / News.vue
    'NewsRalColors': () => setSpecific(seoCopy.ralColors?.title),
    'NewsRoofingProfiles': () => setSpecific(seoCopy.roofingProfiles?.title),
    'NewsFuturesPrice': () => setSpecific(seoCopy.futuresPrice?.title),
    'NewsDailyPrice': () => setSpecific(seoCopy.dailyPrice?.title),
    'About': () => setSpecific(seoCopy.about?.title),
    'Contact': () => setSpecific(seoCopy.contact?.title),
    'Factory': () => setSpecific(seoCopy.factory?.title),
    'RalColors': () => setSpecific(seoCopy.ralColors?.title),
    'RoofingProfiles': () => setSpecific(seoCopy.roofingProfiles?.title)
  }
  const setter = titleMap[to.name]
  if (typeof setter === 'function') setter()
  else if (to.name === 'Home') {
    document.title = seoCopy.home?.title
      ? finalizeTitle(fill(seoCopy.home.title, { company: baseTitle }), { companyName: baseTitle, truncate: true })
      : finalizeTitle(baseTitle, { companyName: baseTitle, truncate: true })
  }
})

export default router

