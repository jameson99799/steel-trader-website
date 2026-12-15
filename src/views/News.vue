<template>
  <div class="news-page">
    <div class="page-header">
      <div class="container">
        <div class="header-content">
          <nav class="breadcrumb">
            <router-link :to="langPath('/')" class="breadcrumb-link">{{ t('home') }}</router-link>
            <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
            <router-link :to="langPath('/news')" class="breadcrumb-link">{{ t('news') }}</router-link>
            <template v-if="activeCategory">
              <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              <span class="breadcrumb-current">{{ localizedValue(activeCategory, 'name') }}</span>
            </template>
            <template v-else-if="route.name === 'NewsRalColors'">
              <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              <span class="breadcrumb-current">{{ t('ralColorChart') }}</span>
            </template>
            <template v-else-if="route.name === 'NewsRoofingProfiles'">
              <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              <span class="breadcrumb-current">{{ t('roofingTitle') }}</span>
            </template>
            <template v-else-if="route.name === 'NewsFuturesPrice'">
              <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              <span class="breadcrumb-current">{{ t('futuresPriceBtn') }}</span>
            </template>
            <template v-else-if="route.name === 'NewsDailyPrice'">
              <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              <span class="breadcrumb-current">{{ t('dailyPriceBtn') }}</span>
            </template>
          </nav>
          <h1 class="page-title">
            <template v-if="route.name === 'NewsRalColors'">🎨 {{ t('ralColorChart') }}</template>
            <template v-else-if="route.name === 'NewsRoofingProfiles'">📐 {{ t('roofingTitle') }}</template>
            <template v-else-if="route.name === 'NewsFuturesPrice'">📈 {{ t('futuresTitle') }}</template>
            <template v-else-if="route.name === 'NewsDailyPrice'">💰 {{ t('dailyPriceTitle') }}</template>
            <template v-else>{{ activeCategory ? localizedValue(activeCategory, 'name') : t('newsUpdates') }}</template>
          </h1>
          <p class="page-subtitle">
            <template v-if="route.name === 'NewsRalColors'">{{ t('ralDesc') }}</template>
            <template v-else-if="route.name === 'NewsRoofingProfiles'">{{ t('roofingProfilesDesc') }}</template>
            <template v-else-if="route.name === 'NewsFuturesPrice'">{{ t('futuresDesc') }}</template>
            <template v-else-if="route.name === 'NewsDailyPrice'">{{ t('dailyPriceDesc') }}</template>
            <template v-else>{{ activeCategory ? t('browseArticlesIn') + ' ' + localizedValue(activeCategory, 'name') : t('newsSubtitle') }}</template>
          </p>

          <!-- Category buttons + RAL Color button -->
          <div class="cat-buttons" v-if="!loadingCats">
            <router-link
              v-for="c in categories"
              :key="c.id"
              :to="langPath(`/news/category/${c.slug}`)"
              :class="['cat-btn', activeCatSlug === c.slug ? 'active' : '']"
            >{{ localizedValue(c, 'name') }}</router-link>
            <router-link 
              :to="langPath('/news/ral-colors')" 
              :class="['cat-btn', 'ral-btn', route.name === 'NewsRalColors' ? 'active' : '']"
            >
              <span class="ral-icon">🎨</span> {{ t('ralColorBtn') }}
            </router-link>
            <router-link 
              :to="langPath('/news/roofing-profiles')" 
              :class="['cat-btn', 'profile-btn', route.name === 'NewsRoofingProfiles' ? 'active' : '']"
            >
              <span class="ral-icon">📐</span> {{ t('roofingProfilesBtn') }}
            </router-link>
            <router-link
              :to="langPath('/news/futures-price')"
              :class="['cat-btn', 'futures-btn', route.name === 'NewsFuturesPrice' ? 'active' : '']"
            >
              <span class="ral-icon">📈</span> {{ t('futuresPriceBtn') }}
            </router-link>
            <router-link
              :to="langPath('/news/daily-price')"
              :class="['cat-btn', 'daily-price-btn', route.name === 'NewsDailyPrice' ? 'active' : '']"
            >
              <span class="ral-icon">💰</span> {{ t('dailyPriceBtn') }}
            </router-link>
          </div>
        </div>
      </div>
    </div>

    <div class="page-content">
      <div class="container">
        <template v-if="route.name === 'NewsRalColors'">
          <RalColors hideHeader />
        </template>
        <template v-else-if="route.name === 'NewsRoofingProfiles'">
          <RoofingProfiles hideHeader />
        </template>
        <template v-else-if="route.name === 'NewsFuturesPrice'">
          <FuturesPrice />
        </template>
        <template v-else-if="route.name === 'NewsDailyPrice'">
          <DailyPrice />
        </template>
        <template v-else>
          <div v-if="loading" class="loading-state">
            <div class="spinner"></div>
            <p>{{ t('loadingNews') }}</p>
          </div>
          <div v-else-if="news.length === 0" class="empty-state">
            <p>{{ t('noNewsYet') }}</p>
          </div>
          <div v-else class="news-grid">
            <article v-for="item in news" :key="item.id" class="news-card" @click="goToArticle(item)">
              <div class="card-image" v-if="item.cover_image">
                <img :src="imageUrl(item.cover_image, 600)" :alt="localizedValue(item, 'title')" loading="lazy" />
              </div>
              <div class="card-image card-image-placeholder" v-else>
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-8.5 3.5c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm7 13H6.5v-.75c0-2.33 4.67-3.5 7-3.5s7 1.17 7 3.5V19.5z"/></svg>
              </div>
              <div class="card-body">
                <h2 class="card-title">{{ localizedValue(item, 'title') }}</h2>
                <p class="card-summary" v-if="localizedValue(item, 'summary')">{{ localizedValue(item, 'summary') }}</p>
                <div class="card-meta">
                  <span class="card-date">{{ formatDate(item.created_at) }}</span>
                  <span class="read-more">{{ t('readMore') }}</span>
                </div>
              </div>
            </article>
          </div>

          <!-- Pagination -->
          <div class="pagination" v-if="total > limit">
            <button class="page-btn" :disabled="page <= 1" @click="changePage(page - 1)">{{ t('prevPage') }}</button>
            <span class="page-info">{{ t('pageOf') }} {{ page }} / {{ Math.ceil(total / limit) }}</span>
            <button class="page-btn" :disabled="page >= Math.ceil(total / limit)" @click="changePage(page + 1)">{{ t('nextPage') }}</button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, defineAsyncComponent } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useLang } from '../composables/useLang'
import api from '../api'
import { imageUrl } from '../utils/imageUrl'
import { finalizeTitle } from '../../shared/seoTitle.js'
import RalColors from './RalColors.vue'
import RoofingProfiles from './RoofingProfiles.vue'
import DailyPrice from './DailyPrice.vue'
const FuturesPrice = defineAsyncComponent(() => import('./FuturesPrice.vue'))

const { lang, t, localizedValue, langPath } = useLang()
const router = useRouter()
const route = useRoute()

const news = ref([])
const loading = ref(true)
const total = ref(0)
const page = ref(1)
const limit = 12
const categories = ref([])
const loadingCats = ref(true)

const activeCatSlug = computed(() => route.params.catSlug || null)
const activeCategory = computed(() =>
  activeCatSlug.value ? categories.value.find(c => c.slug === activeCatSlug.value) : null
)

// Specific page title (matches SSR): news category pages use the newsCategory
// template with the localized category name — never a generic "News | company".
function updatePageTitle() {
  const state = window.__INITIAL_STATE__ || {}
  const companyName = state.company ? (state.company.name_en || state.company.name || '') : ''
  const copy = state.seoPageCopy || {}
  if (route.name !== 'News' && route.name !== 'NewsCategory') return
  if (activeCategory.value) {
    const catName = localizedValue(activeCategory.value, 'name') || activeCategory.value.name_en || activeCategory.value.name || ''
    const tpl = copy.newsCategory?.title || '{category} - Steel Industry Articles | {company}'
    document.title = finalizeTitle(tpl.replace('{category}', catName).replace('{company}', companyName), { companyName, truncate: true })
  } else if (copy.news?.title) {
    document.title = finalizeTitle(copy.news.title.replace('{company}', companyName), { companyName, truncate: true })
  }
}
watch([activeCategory, () => route.name], updatePageTitle)

function formatDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

function goToArticle(item) {
  router.push(langPath(`/news/${item.slug || item.id}`))
}

async function loadCategories() {
  try { 
    categories.value = await api.getNewsCategories() 
  } catch (e) { 
    console.error(e) 
  } finally {
    loadingCats.value = false
  }
}

async function loadNews() {
  if (route.name === 'NewsRalColors' || route.name === 'NewsRoofingProfiles' || route.name === 'NewsFuturesPrice' || route.name === 'NewsDailyPrice') {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const params = { page: page.value, limit }
    if (activeCatSlug.value) params.category_slug = activeCatSlug.value
    const res = await api.getNews(params)
    news.value = res.data
    total.value = res.total
  } catch (e) { console.error(e) }
  finally { loading.value = false }
}

function changePage(p) {
  page.value = p
  loadNews()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

watch(() => route.path, () => { page.value = 1; loadNews() })

watch(lang, () => { loadCategories(); loadNews() })

onMounted(() => { loadCategories(); loadNews() })
</script>

<style scoped>
.news-page { min-height: 100vh; background: var(--gray-50); }

.page-header {
  background: var(--white);
  border-bottom: 1px solid var(--border);
  padding: var(--spacing-xl) 0 var(--spacing-lg);
}

.header-content { text-align: center; }

.breadcrumb {
  display: flex; align-items: center; justify-content: center;
  gap: var(--spacing-sm); margin-bottom: var(--spacing); font-size: var(--text-sm);
}
.breadcrumb-link { color: var(--text-secondary); transition: var(--transition); text-decoration: none; }
.breadcrumb-link:hover { color: var(--primary); }
.breadcrumb-separator { width: 16px; height: 16px; color: var(--text-muted); }
.breadcrumb-current { color: var(--text-primary); font-weight: 600; }

.page-title { font-size: var(--text-5xl); font-weight: 800; color: var(--text-primary); margin-bottom: var(--spacing-sm); }
.page-subtitle { color: var(--text-secondary); font-size: var(--text-lg); margin-bottom: var(--spacing-lg); }

/* ── Category + RAL buttons ── */
.cat-buttons {
  display: flex; align-items: center; justify-content: center;
  gap: 10px; margin-top: var(--spacing); flex-wrap: wrap;
}

.cat-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 24px; border-radius: 6px; font-size: 15px;
  font-weight: 600; text-decoration: none; transition: all 0.25s;
  border: 2px solid var(--primary, #1a56db);
  color: var(--primary, #1a56db); background: var(--white, #fff);
  cursor: pointer; letter-spacing: 0.01em;
}
.cat-btn:hover {
  background: var(--primary, #1a56db); color: #fff;
  transform: translateY(-2px); box-shadow: 0 4px 12px rgba(26,86,219,.3);
}
.cat-btn.active {
  background: var(--primary, #1a56db); color: #fff;
  border-color: var(--primary, #1a56db); box-shadow: 0 4px 14px rgba(26,86,219,.35);
}

/* RAL button — rainbow gradient border */
.ral-btn {
  border: 2px solid transparent;
  background:
    linear-gradient(var(--white, #fff), var(--white, #fff)) padding-box,
    linear-gradient(135deg, #e74c3c, #e67e22, #f1c40f, #2ecc71, #3498db, #9b59b6) border-box;
  color: #555;
}
.ral-btn.active {
  background: var(--primary, #1a56db);
  color: #fff;
  border-color: var(--primary, #1a56db);
}
.ral-btn:hover {
  background:
    linear-gradient(135deg, rgba(231,76,60,.06), rgba(52,152,219,.06)) padding-box,
    linear-gradient(135deg, #e74c3c, #e67e22, #f1c40f, #2ecc71, #3498db, #9b59b6) border-box;
  color: #333; transform: translateY(-2px);
  box-shadow: 0 4px 16px rgba(100,100,200,.2);
}
.ral-icon { font-size: 15px; }

/* Profile button */
.profile-btn {
  border: 2px solid transparent;
  background:
    linear-gradient(var(--white, #fff), var(--white, #fff)) padding-box,
    linear-gradient(135deg, #3498db, #2c3e50) border-box;
  color: #34495e;
}
.profile-btn.active {
  background: var(--primary, #1a56db);
  color: #fff;
  border-color: var(--primary, #1a56db);
}
.profile-btn:hover {
  background:
    linear-gradient(135deg, rgba(52,152,219,.06), rgba(44,62,80,.06)) padding-box,
    linear-gradient(135deg, #3498db, #2c3e50) border-box;
  color: #2c3e50; transform: translateY(-2px);
  box-shadow: 0 4px 16px rgba(52,152,219,.2);
}

/* Futures button */
.futures-btn {
  border: 2px solid transparent;
  background:
    linear-gradient(var(--white, #fff), var(--white, #fff)) padding-box,
    linear-gradient(135deg, #16a34a, #0891b2) border-box;
  color: #15803d;
}
.futures-btn.active {
  background: var(--primary, #1a56db);
  color: #fff;
  border-color: var(--primary, #1a56db);
}
.futures-btn:hover {
  background:
    linear-gradient(135deg, rgba(22,163,74,.06), rgba(8,145,178,.06)) padding-box,
    linear-gradient(135deg, #16a34a, #0891b2) border-box;
  color: #15803d; transform: translateY(-2px);
  box-shadow: 0 4px 16px rgba(22,163,74,.2);
}

/* Daily price button */
.daily-price-btn {
  border: 2px solid transparent;
  background:
    linear-gradient(var(--white, #fff), var(--white, #fff)) padding-box,
    linear-gradient(135deg, #d97706, #dc2626) border-box;
  color: #b45309;
}
.daily-price-btn.active {
  background: var(--primary, #1a56db);
  color: #fff;
  border-color: var(--primary, #1a56db);
}
.daily-price-btn:hover {
  background:
    linear-gradient(135deg, rgba(217,119,6,.06), rgba(220,38,38,.06)) padding-box,
    linear-gradient(135deg, #d97706, #dc2626) border-box;
  color: #b45309; transform: translateY(-2px);
  box-shadow: 0 4px 16px rgba(217,119,6,.2);
}

/* ── News Grid ── */
.page-content { padding: var(--spacing-2xl) 0; }
.news-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: var(--spacing-xl); margin-bottom: var(--spacing-2xl); }
.news-card { background: var(--white); border-radius: var(--radius-lg); box-shadow: var(--shadow); overflow: hidden; cursor: pointer; transition: var(--transition); }
.news-card:hover { transform: translateY(-6px); box-shadow: var(--shadow-xl); }
.card-image { height: 200px; overflow: hidden; }
.card-image img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.4s; }
.news-card:hover .card-image img { transform: scale(1.05); }
.card-image-placeholder { background: var(--gray-100); display: flex; align-items: center; justify-content: center; }
.card-image-placeholder svg { width: 48px; height: 48px; color: var(--text-muted); }
.card-body { padding: var(--spacing-md) var(--spacing-lg) var(--spacing-lg); }
.card-title { font-size: var(--text-xl); font-weight: 700; color: var(--text-primary); margin-bottom: var(--spacing-sm); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card-summary { color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin-bottom: var(--spacing); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.card-meta { display: flex; justify-content: space-between; align-items: center; font-size: var(--text-sm); }
.card-date { color: var(--text-muted); }
.read-more { color: var(--primary); font-weight: 600; transition: var(--transition); }
.news-card:hover .read-more { color: var(--primary-dark); }
.pagination { display: flex; align-items: center; justify-content: center; gap: var(--spacing-md); }
.page-btn { padding: 10px 20px; border: 2px solid var(--border); border-radius: var(--radius); background: var(--white); cursor: pointer; transition: var(--transition); font-weight: 600; }
.page-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.page-info { color: var(--text-secondary); font-size: var(--text-sm); }
.loading-state, .empty-state { text-align: center; padding: var(--spacing-2xl); color: var(--text-secondary); }
.spinner { width: 40px; height: 40px; border: 3px solid var(--border); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 16px; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 1024px) { .news-grid { grid-template-columns: repeat(2,1fr); } }
@media (max-width: 640px) {
  .news-grid { grid-template-columns: 1fr; }
  .page-title { font-size: var(--text-4xl); }
  .cat-btn { padding: 8px 16px; font-size: 13px; }
}
</style>
