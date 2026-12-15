<template>
  <!-- Failed load: never leave the main body blank (audit P0: multilingual
       product pages rendered only header/footer when a data request failed) -->
  <div class="product-detail product-unavailable" v-if="loadFailed">
    <div class="container">
      <h1>{{ t('productDetails') }}</h1>
      <p>{{ t('productLoadError') }}</p>
      <router-link :to="langPath('/products')" class="btn btn-primary">{{ t('viewAllProducts') }}</router-link>
    </div>
  </div>
  <div class="product-detail" v-else-if="product">
    <!-- Breadcrumb -->
    <div class="breadcrumb-section">
      <div class="container">
        <nav class="breadcrumb">
          <router-link :to="langPath('/')" class="breadcrumb-link">{{ t('home') }}</router-link>
          <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
          </svg>
          <router-link :to="langPath('/products')" class="breadcrumb-link">{{ t('products') }}</router-link>
          <svg class="breadcrumb-separator" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
          </svg>
          <span class="breadcrumb-current">{{ localizedValue(product, 'name') }}</span>
        </nav>
      </div>
    </div>

    <!-- Product Content -->
    <div class="product-content">
      <div class="container">
        <div class="product-layout">
          <!-- Images -->
          <div class="product-images">
            <div class="main-image-container">
              <div class="main-image">
                <LazyVideo v-if="currentImage && (currentImage.toLowerCase().endsWith('.mp4') || currentImage.toLowerCase().endsWith('.webm'))" :src="currentImage" autoplay eager />
                <img v-else :src="imageUrl(currentImage, 1000)" :alt="localizedValue(product, 'name')" />
                <div class="image-zoom-hint">
                  <svg viewBox="0 0 20 20" fill="currentColor">
                    <path d="M9 9a2 2 0 114 0 2 2 0 01-4 0z" />
                    <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a4 4 0 00-3.446 6.032l-2.261 2.26a1 1 0 101.414 1.415l2.261-2.261A4 4 0 1011 5z" clip-rule="evenodd" />
                  </svg>
                  <span>{{ t('clickToZoom') }}</span>
                </div>
              </div>
              <!-- Image nav arrows — positioned on the stable container, not inside .main-image -->
              <button v-if="images.length > 1" class="img-nav img-nav-prev" @click.stop="prevImage" aria-label="Previous image">
                <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
              </button>
              <button v-if="images.length > 1" class="img-nav img-nav-next" @click.stop="nextImage" aria-label="Next image">
                <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              </button>
              <div class="product-badges">
                <span v-if="product.is_featured" class="badge badge-featured">{{ t('featured') }}</span>
                <span class="badge badge-category">{{ localizedValue(product, 'category_name') }}</span>
              </div>
            </div>
            <div class="thumbnails" ref="thumbnailContainer" v-if="images.length > 1">
              <button v-for="(img, index) in images" :key="index"
                  :ref="el => setThumbnailButton(el, index)"
                  :class="['thumbnail-btn', { active: currentImage === img }]"
                  :aria-current="currentImage === img ? 'true' : undefined"
                  :aria-label="`${localizedValue(product, 'name')} - ${index + 1}`"
                  @click="currentImage = img">
                  <LazyVideo v-if="img && (img.toLowerCase().endsWith('.mp4') || img.toLowerCase().endsWith('.webm'))" :src="img" style="object-fit:cover;" />
                  <img v-else :src="imageUrl(img, 180)" :alt="`Product image ${index + 1}`" />
                </button>
            </div>
          </div>

          <!-- Info -->
          <div class="product-info">
            <div class="product-header">
              <h1 class="product-title">{{ localizedValue(product, 'name') }}</h1>
              <router-link :to="langPath('/news/daily-price')" class="product-price-link">
                <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clip-rule="evenodd"/></svg>
                <span>{{ t('viewDailyPrices') || "View Today's FOB Prices" }}</span>
                <svg class="link-arrow" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
              </router-link>
              <div class="product-meta">
                <span class="product-id">ID: {{ product.id }}</span>
              </div>
              <!-- PPGI / PPGL only: shared RAL color picker (data + lightbox reuse the RAL chart) -->
              <div class="product-ral" v-if="isPaintedProduct">
                <label class="product-ral-label">{{ t('ralColorControl') }}</label>
                <RalColorPicker
                  v-model="ralInput"
                  placeholder="RAL 9016"
                  :aria-label="localizedValue(product, 'name') + ' ' + t('ralColorControl')"
                />
                <router-link :to="langPath('/news/ral-colors')" class="product-ral-link">
                  {{ t('ralColorChart') }}
                  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/></svg>
                </router-link>
              </div>
            </div>
            
            <div class="product-sections">
              <div class="section description-section" v-if="localizedValue(product, 'description')">
                <div class="section-header">
                  <svg class="section-icon" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z" clip-rule="evenodd" />
                  </svg>
                  <h3>{{ t('description') }}</h3>
                </div>
                <div class="section-content">
                  <p class="description-text">{{ localizedValue(product, 'description') }}</p>
                </div>
              </div>

              <div class="section specs-section" v-if="specs.length">
                <div class="section-header">
                  <svg class="section-icon" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clip-rule="evenodd" />
                  </svg>
                  <h3>{{ t('specifications') }}</h3>
                </div>
                <div class="section-content">
                  <div class="specs-table">
                    <div v-for="(spec, index) in specs" :key="index" class="spec-row">
                      <div class="spec-label">{{ spec.name }}</div>
                      <div class="spec-value">{{ spec.value }}</div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- FAQ — visible counterpart of the FAQPage JSON-LD (skipped when
                   the detail HTML already contains its own FAQ section). -->
              <div class="section faq-section" v-if="faqs.length && !detailHasFaq">
                <div class="section-header">
                  <svg class="section-icon" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-3a1 1 0 00-.867.5 1 1 0 11-1.731-1A3 3 0 0113 8a3.001 3.001 0 01-2 2.83V11a1 1 0 11-2 0v-1a1 1 0 011-1 1 1 0 100-2zm0 8a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd" />
                  </svg>
                  <h3>{{ t('homeFaq') }}</h3>
                </div>
                <div class="section-content">
                  <div class="faq-list">
                    <details v-for="(faq, index) in faqs" :key="index" class="faq-item">
                      <summary class="faq-question">{{ faq.question }}</summary>
                      <p class="faq-answer">{{ faq.answer }}</p>
                    </details>
                  </div>
                </div>
              </div>

              <div class="section action-section">
                <div class="action-buttons">
                  <button class="btn btn-primary btn-lg inquiry-btn" @click="showInquiry = true">
                    <svg class="btn-icon" viewBox="0 0 20 20" fill="currentColor" style="width:18px;height:18px;">
                      <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                      <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                    </svg>
                    {{ t('sendInquiry') }}
                  </button>
                  <button class="btn btn-outline email-btn" @click="sendEmail">
                    <svg class="btn-icon" viewBox="0 0 20 20" fill="currentColor" style="width:18px;height:18px;">
                      <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                      <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                    </svg>
                    {{ t('sendEmail') }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Sticky Contact Panel (right column) -->
          <div class="contact-panel" v-if="pageTexts?.show_contact_panel">
            <div class="contact-panel-inner">
              <h3 class="panel-title">{{ pageTexts?.inquiry_panel_title || t('contactOurTeam') }}</h3>
              <p class="panel-subtitle">{{ t('needMoreInfo') }}</p>

              <!-- WhatsApp QR -->
              <div class="qr-block" v-if="company?.whatsapp_qr || company?.whatsapp">
                <div class="qr-header">
                  <svg class="qr-icon wa-icon" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488"/>
                  </svg>
                  <span>WhatsApp</span>
                </div>
                <div class="qr-image-wrap" v-if="company?.whatsapp_qr" @click="openLightbox(company.whatsapp_qr)">
                  <img :src="company.whatsapp_qr" alt="WhatsApp QR Code" class="qr-img" />
                  <div class="qr-hint">{{ t('clickToEnlarge') }}</div>
                </div>
                <a v-if="company?.whatsapp" :href="`https://api.whatsapp.com/send?phone=${company.whatsapp.replace(/[^0-9]/g, '')}`" class="qr-link wa-link" target="_blank" rel="noopener">
                  WhatsApp: {{ company.whatsapp }}
                </a>
              </div>

              <!-- Divider -->
              <div class="qr-divider" v-if="(company?.whatsapp_qr || company?.whatsapp) && (company?.wechat_qr || company?.wechat)"></div>

              <!-- WeChat QR -->
              <div class="qr-block" v-if="company?.wechat_qr || company?.wechat">
                <div class="qr-header">
                  <svg class="qr-icon wc-icon" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 01.213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.295.295a.328.328 0 00.168-.054l1.903-1.114a.864.864 0 01.717-.098 10.16 10.16 0 002.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.603-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 01-1.162 1.178A1.17 1.17 0 014.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 01-1.162 1.178 1.17 1.17 0 01-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.83 6.22.836 2.498 3.499 4.148 6.386 4.148.801 0 1.536-.107 2.24-.313a.647.647 0 01.527.082l1.396.82a.25.25 0 00.377-.296l-.286-1.094a.44.44 0 01.16-.497c1.348-1.194 2.203-2.976 2.203-4.876-.001-3.543-2.718-5.98-5.893-5.98zm-2.904 3.137c.472 0 .857.385.857.857s-.385.857-.857.857a.857.857 0 010-1.714zm5.654 0c.472 0 .857.385.857.857s-.385.857-.857.857a.857.857 0 010-1.714z"/>
                  </svg>
                  <span>WeChat</span>
                </div>
                <div class="qr-image-wrap" v-if="company?.wechat_qr" @click="openLightbox(company.wechat_qr)">
                  <img :src="company.wechat_qr" alt="WeChat QR Code" class="qr-img" />
                  <div class="qr-hint">Click to enlarge</div>
                </div>
                <div class="qr-num-box" v-if="company?.wechat || company?.wechat_qr">
                  <span v-if="company?.wechat" class="qr-link wc-link" @click="copyToClipboard(company.wechat)" style="cursor:pointer;" title="Click to copy">
                    WeChat: {{ company.wechat }}
                  </span>
                  <span v-else class="qr-scan-hint">{{ t('scanQRWeChat') }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="detail-content-section" v-if="product.detail_content">
          <div class="detail-header">
            <svg class="detail-icon" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z" clip-rule="evenodd" />
            </svg>
            <h2>{{ t('productDetails') }}</h2>
          </div>
          <div class="detail-content product-detail-html" @click="handleAnchorClick" v-html="sanitizedDetailContent"></div>
        </div>

        <ProductReviews
          :product-id="product.id"
          :lang="lang"
          :review-context="reviewPageContext"
          :reviews="publicReviews.reviews"
          :summary="publicReviews.summary"
          :pagination="publicReviews.pagination"
          @reviews-updated="handleReviewsUpdated"
        />

        <!-- Related Products Section (SEO internal linking) -->
        <div class="related-products-section" v-if="relatedProducts.length">
          <div class="container">
            <div class="section-hdr">
              <h2>{{ t('relatedProducts') || 'Related Products' }}</h2>
              <p>{{ t('relatedProductsDesc') || 'You may also be interested in these products' }}</p>
            </div>
            <div class="related-products-grid">
              <router-link
                v-for="rp in relatedProducts"
                :key="rp.id"
                :to="langPath(`/products/${rp.slug || rp.id}`)"
                class="related-product-card"
              >
                <div class="rp-image">
                  <LazyVideo v-if="rp.images && (rp.images.split(',')[0].toLowerCase().endsWith('.mp4') || rp.images.split(',')[0].toLowerCase().endsWith('.webm'))" :src="rp.images.split(',')[0]" autoplay style="object-fit:cover;" />
                    <img v-else-if="rp.images" :src="imageUrl(rp.images.split(',')[0], 400)" :alt="localizedValue(rp, 'name') || 'Related product image'" loading="lazy" />
                  <div class="rp-placeholder" v-else>
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
                  </div>
                </div>
                <div class="rp-info">
                  <h3>{{ localizedValue(rp, 'name') }}</h3>
                  <p v-if="localizedValue(rp, 'description')">{{ (localizedValue(rp, 'description') || '').substring(0, 80) }}...</p>
                </div>
              </router-link>
            </div>
          </div>
        </div>

        <!-- Product Categories Section -->
        <div class="categories-section" v-if="allCategories.length">
          <div class="section-hdr">
            <h2>{{ t('productCategories') }}</h2>
            <p>{{ localizedValue(pageTexts, 'categories_subtitle') || t('productCategories') }}</p>
          </div>
          <div class="categories-grid">
            <router-link
              v-for="cat in allCategories"
              :key="cat.id"
              :to="langPath(`/products/category/${cat.slug || cat.id}`)"
              class="cat-card"
            >
              <div class="cat-image" v-if="cat.image">
                <img :src="imageUrl(cat.image, 200)" :alt="localizedValue(cat, 'name') || 'Category image'" loading="lazy" />
              </div>
              <div class="cat-image cat-image-placeholder" v-else>
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/></svg>
              </div>
              <div class="cat-info">
                <h3>{{ localizedValue(cat, 'name') }}</h3>
                <span v-if="cat.product_count" class="cat-count">{{ cat.product_count }} {{ t('productsCount') }}</span>
              </div>
            </router-link>
          </div>
        </div>
      </div>
    </div>

    <InquiryModal 
      v-if="showInquiry" 
      :product-id="product.id"
      :product-name="localizedValue(product, 'name')"
      @close="showInquiry = false"
    />

    <!-- QR Lightbox -->
    <div class="lightbox" v-if="lightboxImg" @click="lightboxImg = null">
      <div class="lightbox-inner" @click.stop>
        <img :src="lightboxImg" alt="QR Code" />
        <button class="lightbox-close" @click="lightboxImg = null">&times;</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useLang } from '../composables/useLang'
import api from '../api'
import { imageUrl } from '../utils/imageUrl'
import { finalizeTitle } from '../../shared/seoTitle.js'
import { sizeContentImages } from '../utils/sizeContentImages.js'
import { getCenteredThumbnailScrollLeft } from '../utils/thumbnailScroll.js'
import { sanitizeRichHtml } from '../utils/sanitizeHtml.js'
import InquiryModal from '../components/InquiryModal.vue'
import ProductReviews from '../components/ProductReviews.vue'
import LazyVideo from '../components/LazyVideo.vue'
import RalColorPicker from '../components/RalColorPicker.vue'
import {
  buildReviewSchemaParts,
  isMatchingProductReviewContext
} from '../../shared/productReviewSeo.js'

const route = useRoute()
const { lang, t, localizedValue, localizedHtml, langPath } = useLang()

const product = ref(null)
const currentImage = ref('')
const showInquiry = ref(false)
const ralInput = ref('')
const company = ref(typeof window !== 'undefined' ? window.__INITIAL_STATE__?.company || null : null)
const pageTexts = ref(typeof window !== 'undefined' ? window.__INITIAL_STATE__?.pageTexts || null : null)
const lightboxImg = ref(null)
const allCategories = ref([])
const relatedProducts = ref([])
const thumbnailContainer = ref(null)
const thumbnailButtons = ref([])
const emptyPublicReviews = () => ({
  reviews: [],
  summary: { ratingValue: 0, reviewCount: 0 },
  pagination: { page: 1, limit: 10, total: 0 }
})
const publicReviews = ref(emptyPublicReviews())
const reviewPageContext = ref({ generation: 0, slug: '', lang: '', productId: null })
const loadFailed = ref(false)
let reviewRequestToken = 0
let pageRequestToken = 0

// Handle generic anchor hashes inside v-html
const handleAnchorClick = (e) => {
  const target = e.target.closest('a')
  if (target) {
    const href = target.getAttribute('href')
    if (href && href.startsWith('#')) {
      e.preventDefault()
      const id = href.slice(1)
      if (!id) return;
      
      // Exact match first, then case-insensitive match
      let el = document.getElementById(id) || document.getElementById(decodeURIComponent(id))
      if (!el) {
        el = document.querySelector(`[id="${id}" i]`) || document.querySelector(`[id="${decodeURIComponent(id)}" i]`)
      }
      
      if (el) {
        // Native smooth scroll, CSS handles scroll-margin if needed
        const top = el.getBoundingClientRect().top + window.scrollY - 100 // 100px fixed header offset
        window.scrollTo({ top, behavior: 'smooth' })
        
        // Update URL without triggering router reload
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, null, href)
        }
      }
    }
  }
}

// Grid: 3 cols with contact panel, 2 cols without
const layoutColumns = computed(() =>
  pageTexts.value?.show_contact_panel ? '1fr 1fr 280px' : '1fr 1fr'
)

const images = computed(() => {
  if (!product.value?.images) return []
  return product.value.images.split(',').filter(Boolean)
})

// Pre-painted (PPGI / PPGL) products can be ordered in any RAL color.
const isPaintedProduct = computed(() => {
  const p = product.value
  if (!p) return false
  const hay = [
    p.slug,
    p.name,
    p.name_en,
    p.category_name,
    p.category_name_en,
    p.category_slug,
    p.category
  ].filter(Boolean).join(' ').toLowerCase()
  if (!hay) return false
  return /ppgi|ppgl|prepainted|pre-painted|color[\s-]?coated|colour[\s-]?coated|\bral\b/.test(hay) || /彩涂/.test(hay)
})

const specs = computed(() => {
  if (!product.value) return []
  // Try localized specs first (specs_zh, specs_ja, etc.), fallback to raw specs
  const raw = localizedValue(product.value, 'specs') || product.value?.specs
  if (!raw) return []
  try {
    return JSON.parse(raw)
  } catch {
    return []
  }
})

// Localized FAQ pairs — the visible counterpart of the FAQPage JSON-LD.
const faqs = computed(() => {
  if (!product.value) return []
  const raw = localizedValue(product.value, 'faq_items') || product.value?.faq_items
  if (!raw) return []
  try {
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list.filter(f => f?.question && f?.answer) : []
  } catch {
    return []
  }
})

// The detail HTML often embeds its own FAQ section (SSR skips appending the
// separate one in that case) — mirror that here to avoid a duplicate block.
const detailHasFaq = computed(() => /frequently asked|<h[23][^>]*>\s*faq/i.test(sanitizedDetailContent.value || ''))

// Build iframe srcdoc — isolates all product HTML styles from main page
const sanitizedDetailContent = computed(() => {
  const raw = localizedHtml(product.value, 'detail_content') || ''
  if (!raw) return ''

  // Template variable substitution
  const co = company.value || {}
  const email       = co.email || ''
  const phone       = co.phone || ''
  const whatsapp    = co.whatsapp || ''
  const whatsappRaw = whatsapp.replace(/[^0-9+]/g, '')
  const whatsappLink = whatsappRaw ? `https://api.whatsapp.com/send?phone=${whatsappRaw.replace(/^\+/, '')}` : '#'
  const companyName = co.name_en || co.name || ''

  let html = raw
    .replace(/\{\{email\}\}/g,          email)
    .replace(/\{\{phone\}\}/g,          phone)
    .replace(/\{\{whatsapp\}\}/g,       whatsapp)
    .replace(/\{\{whatsapp_raw\}\}/g,   whatsappRaw)
    .replace(/\{\{whatsapp_link\}\}/g,  whatsappLink)
    .replace(/\{\{company_name\}\}/g,   companyName)

  // Format mailto links to include product title and url as subject and body
  const productName = localizedValue(product.value, 'name') || ''
  const productUrl = window.location.origin + route.fullPath
  const subject = `Product Inquiry: ${productName}`
  const mailBody = `Hi,\n\nI am interested in your product: "${productName}"\nSource Link: ${productUrl}\n\nPlease provide more information.`
  const query = `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody)}`
  
  html = html.replace(/href=(['"])([^'"]+)\1/gi, (match, quote, href) => {
    let mailtoEmail = ''
    if (href.startsWith('mailto:')) {
      const emailPart = href.slice(7).split('?')[0].trim()
      mailtoEmail = (emailPart && emailPart !== '{{email}}') ? emailPart : (email || 'jameson@sunseasteel.com')
    } else if (href.includes('@') && !href.includes('/') && !href.toLowerCase().startsWith('http')) {
      mailtoEmail = href.trim()
    } else {
      return match
    }
    return `href=${quote}mailto:${mailtoEmail}${query}${quote}`
  })

  // Strip <script> tags for security
  html = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')

  // Strip placeholder comments
  html = html.replace(/<span\s+class=["'](?:hero-tip|replace-tip)["'][^>]*>.*?<\/span>/gi, '')
  
  // Extract <style> tags and scope them to .product-detail-html
  html = html.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (match, css) => {
    // Prefix all CSS rules with .product-detail-html
    const scoped = css.replace(/([^{}]+)\{/g, (m, selector) => {
      const trimmed = selector.trim()
      if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('from') || trimmed.startsWith('to') || /^\d+%/.test(trimmed)) return m
      const scopedSelectors = trimmed.split(',').map(s => {
        s = s.trim()
        if (s.startsWith('.product-detail-html') || s === 'body' || s === 'html' || s === '*') return s
        return '.product-detail-html ' + s
      }).join(', ')
      return scopedSelectors + ' {'
    })
    return '<style>' + scoped + '</style>'
  })
  
  // Strip <html>, <head>, <body> wrappers — we just want the content
  html = html.replace(/<!DOCTYPE[^>]*>/gi, '')
  html = html.replace(/<html[^>]*>/gi, '').replace(/<\/html>/gi, '')
  html = html.replace(/<head[^>]*>[\s\S]*?<\/head>/gi, (match) => {
    // Keep <style> tags from head
    const styles = match.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []
    return styles.join('')
  })
  html = html.replace(/<body[^>]*>/gi, '').replace(/<\/body>/gi, '')
  html = html.replace(/<meta[^>]*>/gi, '')

  // Same 1200px rewrite the SSR block uses — identical image URLs mean the
  // browser reuses the cached SSR copies instead of downloading every detail
  // image a second time (and visitors get the optimized WebP, not the raw
  // multi-MB original).
  return sizeContentImages(sanitizeRichHtml(html), 1200)
})




const currentImageIndex = computed(() => {
  return images.value.indexOf(currentImage.value)
})

const setThumbnailButton = (el, index) => {
  if (el) {
    thumbnailButtons.value[index] = el
  } else {
    delete thumbnailButtons.value[index]
  }
}

const centerActiveThumbnail = async () => {
  await nextTick()

  const container = thumbnailContainer.value
  const button = thumbnailButtons.value[currentImageIndex.value]
  if (!container || !button) return

  const containerRect = container.getBoundingClientRect()
  const buttonRect = button.getBoundingClientRect()
  const isOutsideHorizontalView = buttonRect.left < containerRect.left || buttonRect.right > containerRect.right

  if (isOutsideHorizontalView) {
    const left = getCenteredThumbnailScrollLeft({
      scrollLeft: container.scrollLeft,
      clientWidth: container.clientWidth,
      scrollWidth: container.scrollWidth,
      itemLeft: buttonRect.left - containerRect.left,
      itemWidth: buttonRect.width
    })

    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ left, behavior: 'smooth' })
    } else {
      container.scrollLeft = left
    }
  }
}

watch(currentImage, centerActiveThumbnail)

const prevImage = () => {
  const idx = currentImageIndex.value
  currentImage.value = images.value[(idx - 1 + images.value.length) % images.value.length]
}

const nextImage = () => {
  const idx = currentImageIndex.value
  currentImage.value = images.value[(idx + 1) % images.value.length]
}

const openLightbox = (src) => {
  lightboxImg.value = src
}

const sendEmail = () => {
  const email = company.value?.email
  if (!email) {
    alert('Email not available yet, please try again.')
    return
  }
  const productName = localizedValue(product.value, 'name') || ''
  window.location.href = `mailto:${email}?subject=${encodeURIComponent('Product Inquiry: ' + productName)}&body=${encodeURIComponent('Hi, I am interested in your product: ' + productName + '\n\nPlease provide more information.')}`
}

const copyToClipboard = (text) => {
  if (!text) return
  const done = () => alert('Number copied to clipboard: ' + text)
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(done).catch(() => {
      const el = document.createElement('textarea')
      el.value = text
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      done()
    })
  } else {
    const el = document.createElement('textarea')
    el.value = text
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
    done()
  }
}

function consumeInitialPublicReviews(productId, language) {
  const ssr = window.__INITIAL_STATE__
  if (!ssr?.ssrProductReviews ||
      String(ssr.ssrProductReviewsProductId) !== String(productId) ||
      ssr.ssrProductReviewsLang !== language) {
    return null
  }

  const initialReviews = ssr.ssrProductReviews
  ssr.ssrProductReviews = null
  return initialReviews
}

async function loadPublicReviews(productId, language) {
  const requestToken = ++reviewRequestToken
  publicReviews.value = emptyPublicReviews()

  const initialReviews = consumeInitialPublicReviews(productId, language)
  if (initialReviews) {
    if (requestToken === reviewRequestToken) publicReviews.value = initialReviews
    return
  }

  try {
    const result = await api.getPublicProductReviews(productId, { lang: language, page: 1, limit: 10 })
    if (requestToken !== reviewRequestToken ||
        String(product.value?.id) !== String(productId) ||
        lang.value !== language) return
    publicReviews.value = result
  } catch (error) {
    if (requestToken === reviewRequestToken) {
      console.warn('Failed to load public product reviews:', error)
    }
  }
}

function handleReviewsUpdated(nextPublicReviews, incomingContext = {}) {
  const currentContext = {
    generation: reviewPageContext.value.generation,
    slug: String(route.params.slug || ''),
    lang: lang.value,
    productId: product.value?.id
  }
  if (!isMatchingProductReviewContext(incomingContext, currentContext)) return
  publicReviews.value = nextPublicReviews
  updateProductSeo(company.value)
}

function updateProductSeo(comp) {
  if (!product.value) return

  const p = product.value
  const siteUrl = window.location.origin
  const productUrl = new URL(window.location.pathname, siteUrl).href
  const productName = localizedValue(p, 'name') || ''
  const productDesc = localizedValue(p, 'seo_description') || p.seo_description || localizedValue(p, 'description') || ''
  const productImages = (p.images || '').split(',').filter(Boolean).map(img => img.startsWith('http') ? img : siteUrl + img)
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: productName,
    description: productDesc,
    url: productUrl,
    ...(productImages.length && { image: productImages }),
    ...((comp?.name_en || comp?.name) && {
      brand: { '@type': 'Brand', name: comp.name_en || comp.name },
      manufacturer: { '@type': 'Organization', name: comp.name_en || comp.name }
    })
  }
  // Match the SSR behavior: the price lives on the daily price board (the
  // product page links to it), so no offers are emitted — Google requires
  // offers.price to match visible page content.

  const specsJson = localizedValue(p, 'specs') || p.specs
  if (specsJson) {
    try {
      const specsList = JSON.parse(specsJson)
      if (specsList.length) {
        productSchema.additionalProperty = specsList.map(spec => ({
          '@type': 'PropertyValue',
          name: spec.name,
          value: spec.value
        }))
      }
    } catch (error) {}
  }

  // Same public reviews as the SSR page/schema: review + aggregateRating.
  Object.assign(productSchema, buildReviewSchemaParts(publicReviews.value))

  let script = document.getElementById('product-jsonld')
  if (!script) {
    script = document.createElement('script')
    script.id = 'product-jsonld'
    script.type = 'application/ld+json'
    document.head.appendChild(script)
  }
  script.textContent = JSON.stringify(productSchema, null, 2)

  const faqJson = localizedValue(p, 'faq_items') || p.faq_items
  // Skip FAQPage markup when the detail body already renders its own FAQ —
  // schema must only describe FAQ content that is actually visible on the page.
  if (faqJson && !detailHasFaq.value) {
    try {
      const faqs = JSON.parse(faqJson)
      if (faqs.length) {
        const faqSchema = {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map(faq => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: { '@type': 'Answer', text: faq.answer }
          }))
        }
        let faqScript = document.getElementById('faq-jsonld')
        if (!faqScript) {
          faqScript = document.createElement('script')
          faqScript.id = 'faq-jsonld'
          faqScript.type = 'application/ld+json'
          document.head.appendChild(faqScript)
        }
        faqScript.textContent = JSON.stringify(faqSchema, null, 2)
      }
    } catch (error) {}
  }

  // Localized SEO title first (matches SSR: translations inject seo_title_<lang>),
  // then the raw English seo_title, then the visible product name. Append the
  // company name like SSR does, so hydrated title == server-rendered title.
  const seoTitle = localizedValue(p, 'seo_title') || p.seo_title || productName
  const companyName = comp?.name_en || comp?.name || 'SunSea Steel'
  document.title = finalizeTitle(seoTitle, { companyName, truncate: true })
  const setMeta = (prop, content) => {
    if (!content) return
    let element = document.querySelector(`meta[property="${prop}"]`) || document.querySelector(`meta[name="${prop}"]`)
    if (!element) {
      element = document.createElement('meta')
      if (prop.startsWith('og:')) element.setAttribute('property', prop)
      else element.setAttribute('name', prop)
      document.head.appendChild(element)
    }
    element.setAttribute('content', content)
  }
  setMeta('og:type', 'product')
  setMeta('og:title', document.title)
  setMeta('og:description', productDesc.substring(0, 200))
  setMeta('og:url', productUrl)
  if (productImages.length) setMeta('og:image', productImages[0])
  setMeta('og:site_name', comp?.name_en || comp?.name)
  setMeta('twitter:card', 'summary_large_image')
  setMeta('twitter:title', document.title)
  setMeta('twitter:description', productDesc.substring(0, 200))
  if (productImages.length) setMeta('twitter:image', productImages[0])
}

function isCurrentPage(requestId, slug, language) {
  return requestId === pageRequestToken && route.params.slug === slug && lang.value === language
}

async function loadProductPage({ hydrate = false } = {}) {
  const requestId = ++pageRequestToken
  const slug = route.params.slug
  const language = lang.value
  loadFailed.value = false
  reviewPageContext.value = {
    generation: requestId,
    slug: String(slug || ''),
    lang: language,
    productId: null
  }
  if (!slug) return

  reviewRequestToken += 1
  publicReviews.value = emptyPublicReviews()
  relatedProducts.value = []
  ralInput.value = ''
  document.getElementById('product-jsonld')?.remove()

  try {
    const ssr = window.__INITIAL_STATE__
    const isHydrating = hydrate && ssr?.ssrProduct && (
      ssr.ssrProduct.slug === slug ||
      String(ssr.ssrProduct.id) === (slug.match(/-(\d+)$/)?.[1] || slug)
    )
    const hydratedProduct = isHydrating ? ssr.ssrProduct : null
    const hydratedReviews = isHydrating
      ? consumeInitialPublicReviews(hydratedProduct.id, language)
      : null
    if (isHydrating) {
      reviewPageContext.value = { ...reviewPageContext.value, productId: hydratedProduct.id }
      product.value = ssr.ssrProduct
      company.value = ssr.company
      pageTexts.value = ssr.pageTexts
      if (hydratedReviews) publicReviews.value = hydratedReviews
      currentImage.value = images.value[0] || ''
      ssr.ssrProduct = null
    }

    const [nextProduct, comp, texts, cats] = await Promise.all([
      isHydrating ? Promise.resolve(hydratedProduct) : api.getProduct(slug),
      isHydrating ? Promise.resolve(ssr.company) : api.getCompany(),
      isHydrating ? Promise.resolve(ssr.pageTexts) : api.getPageTexts(),
      api.getCategories()
    ])
    if (!isCurrentPage(requestId, slug, language)) return

    reviewPageContext.value = {
      generation: requestId,
      slug: String(slug),
      lang: language,
      productId: nextProduct.id
    }
    product.value = nextProduct
    company.value = comp
    pageTexts.value = texts
    allCategories.value = cats || []
    currentImage.value = images.value[0] || ''

    const reviewsPromise = hydratedReviews
      ? Promise.resolve()
      : loadPublicReviews(nextProduct.id, language)
    let relatedPromise = Promise.resolve([])
    if (nextProduct.category_id) {
      relatedPromise = api.getProducts({ category_id: nextProduct.category_id, status: 1 })
        .then(result => (result.data || result || []).filter(item => item.id !== nextProduct.id).slice(0, 6))
        .catch(error => {
          console.warn('Failed to load related products:', error)
          return []
        })
    }

    const [, nextRelated] = await Promise.all([reviewsPromise, relatedPromise])
    if (!isCurrentPage(requestId, slug, language)) return
    relatedProducts.value = nextRelated
    updateProductSeo(comp)
  } catch (error) {
    if (isCurrentPage(requestId, slug, language)) {
      // No hydration and no fetched product → surface an error state instead
      // of an empty main body (soft-404 style blank page).
      if (!product.value) loadFailed.value = true
      console.error(error)
    }
  }
}

onMounted(() => loadProductPage({ hydrate: true }))

watch([() => route.params.slug, lang], () => loadProductPage())
</script>

<style scoped>

.product-detail {
  min-height: 100vh;
  background: var(--gray-50);
}

.product-unavailable {
  padding: var(--spacing-2xl) 0;
  text-align: center;
}

.product-unavailable h1 {
  margin-bottom: var(--spacing);
}

.product-unavailable .btn {
  display: inline-block;
  margin-top: var(--spacing-lg);
}

.breadcrumb-section {
  background: var(--white);
  border-bottom: 1px solid var(--border);
  padding: var(--spacing) 0;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  font-size: var(--text-sm);
}

.breadcrumb-link {
  color: var(--text-secondary);
  transition: var(--transition);
}

.breadcrumb-link:hover {
  color: var(--primary);
}

.breadcrumb-separator {
  width: 16px;
  height: 16px;
  color: var(--text-muted);
}

.breadcrumb-current {
  color: var(--text-primary);
  font-weight: 600;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-content {
  padding: var(--spacing-xl) 0;
}

.product-layout {
  display: grid;
  grid-template-columns: v-bind(layoutColumns);
  gap: 8px;
  align-items: start;
}

/* ======= IMAGES COLUMN ======= */
.product-images {
  position: sticky;
  top: calc(var(--spacing-xl) + 80px);
  min-width: 0;
}

.main-image-container {
  position: relative;
  margin-bottom: var(--spacing-md);
}

.main-image {
  position: relative;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--white);
  box-shadow: var(--shadow-lg);
  cursor: zoom-in;
  transition: box-shadow 0.3s;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Fixed aspect ratio — prevents height jumping between images */
  aspect-ratio: 4 / 3;
  min-height: 320px;
}

.main-image:hover {
  box-shadow: var(--shadow-xl);
}

.main-image img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  transition: var(--transition-slow);
}

.main-image:hover img {
  transform: scale(1.05);
}

.image-zoom-hint {
  position: absolute;
  bottom: var(--spacing);
  right: var(--spacing);
  background: rgba(0, 0, 0, 0.7);
  color: var(--white);
  padding: var(--spacing-sm) var(--spacing);
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  font-size: var(--text-xs);
  opacity: 0;
  transition: var(--transition);
  pointer-events: none;
}

.main-image:hover .image-zoom-hint {
  opacity: 1;
}

.image-zoom-hint svg {
  width: 16px;
  height: 16px;
}

/* Image Nav Arrows — positioned on .main-image-container (stable height) */
.img-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 44px;
  height: 44px;
  background: rgba(255, 255, 255, 0.85);
  border: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 5;
  transition: background 0.2s, opacity 0.2s, transform 0.2s;
  opacity: 0;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 8px rgba(0,0,0,0.2);
}

.main-image-container:hover .img-nav {
  opacity: 1;
}

.img-nav:hover {
  background: rgba(255,255,255,0.98);
  transform: translateY(-50%) scale(1.1);
}

.img-nav svg {
  width: 22px;
  height: 22px;
  color: var(--gray-800);
}

.img-nav-prev { left: 12px; }
.img-nav-next { right: 12px; }

@media (max-width: 768px) {
  .main-image {
    aspect-ratio: 4 / 3;
    min-height: 220px;
  }
  .img-nav {
    width: 36px;
    height: 36px;
    opacity: 0.7;
  }
  .img-nav svg {
    width: 18px;
    height: 18px;
  }
  .img-nav-prev { left: 6px; }
  .img-nav-next { right: 6px; }
}

.product-badges {
  position: absolute;
  top: var(--spacing);
  left: var(--spacing);
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm);
}

.badge-featured {
  background: var(--accent);
  color: var(--white);
}

.badge-category {
  background: var(--primary);
  color: var(--white);
}

.thumbnails {
  display: flex;
  gap: var(--spacing);
  overflow-x: auto;
  padding: var(--spacing-sm) 0;
  max-width: 440px;
  scrollbar-width: thin;
}

.thumbnails::-webkit-scrollbar {
  height: 4px;
}

.thumbnails::-webkit-scrollbar-thumb {
  background: var(--gray-300);
  border-radius: 2px;
}

.thumbnail-btn {
  flex-shrink: 0;
  width: 80px;
  height: 80px;
  border: 2px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--white);
  cursor: pointer;
  transition: var(--transition);
  padding: 0;
}

.thumbnail-btn:hover {
  border-color: var(--primary-light);
  box-shadow: var(--shadow);
}

.thumbnail-btn.active {
  border-color: var(--primary);
  box-shadow: var(--shadow-md);
}

.thumbnail-btn img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ======= INFO COLUMN ======= */
.product-info {
  background: var(--white);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.product-header {
  padding: var(--spacing-xl) var(--spacing-xl) var(--spacing-md);
  border-bottom: 1px solid var(--border);
}

.product-title {
  font-size: var(--text-4xl);
  font-weight: 800;
  color: var(--text-primary);
  margin-bottom: var(--spacing-sm);
  line-height: var(--leading-tight);
}

/* Click-through to the daily price board (replaces the static price display) */
.product-price-link {
  display: inline-flex; align-items: center; gap: 8px;
  margin-bottom: var(--spacing-sm); padding: 10px 16px;
  border: 1px solid #bfdbfe; border-radius: 10px;
  background: #eff6ff; color: var(--primary, #2563eb);
  font-weight: 700; font-size: var(--text-base, 15px);
  text-decoration: none; transition: var(--transition, .15s ease);
}
.product-price-link:hover { background: #dbeafe; }
.product-price-link svg { width: 18px; height: 18px; }
.product-price-link .link-arrow { width: 14px; height: 14px; }

.product-meta {
  display: flex;
  align-items: center;
  gap: var(--spacing);
}

.product-id {
  color: var(--text-muted);
  font-size: var(--text-sm);
  font-weight: 600;
  background: var(--gray-100);
  padding: 4px 12px;
  border-radius: var(--radius);
}

.product-ral {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: var(--spacing-sm, 10px);
  padding: 10px 12px;
  border: 1px solid var(--border, #e5e7eb);
  border-radius: 10px;
  background: #f8fafc;
}
.product-ral-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-secondary, #475569);
  white-space: nowrap;
}
.product-ral-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 600;
  color: var(--primary, #2563eb);
  text-decoration: none;
  white-space: nowrap;
}
.product-ral-link:hover { text-decoration: underline; }
.product-ral-link svg { width: 14px; height: 14px; }

.product-sections {
  padding: var(--spacing-md);
}

.section {
  margin-bottom: var(--spacing-xl);
}

.section:last-child {
  margin-bottom: 0;
}

.section-header {
  display: flex;
  align-items: center;
  gap: var(--spacing);
  margin-bottom: var(--spacing-md);
  padding-bottom: var(--spacing);
  border-bottom: 1px solid var(--border);
}

.section-icon {
  width: 24px;
  height: 24px;
  color: var(--primary);
}

.section-header h3 {
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--text-primary);
  margin: 0;
}

.section-content {
  padding-left: 40px;
}

.description-text {
  color: var(--text-secondary);
  line-height: var(--leading-relaxed);
  font-size: var(--text-lg);
  white-space: pre-wrap;
}

.specs-table {
  display: table;
  width: 100%;
  background: var(--gray-50);
  border-radius: var(--radius);
  overflow: hidden;
  table-layout: fixed;
  border-collapse: collapse;
  border: 1px solid var(--border);
}

/* FAQ — visible counterpart of the FAQPage structured data */
.faq-list {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm, 8px);
}

.faq-item {
  background: var(--white, #fff);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--spacing-sm, 10px) var(--spacing, 12px);
}

.faq-question {
  font-weight: 700;
  color: var(--text-primary);
  cursor: pointer;
}

.faq-answer {
  margin-top: var(--spacing-sm, 8px);
  color: var(--text-secondary);
  line-height: var(--leading-relaxed, 1.7);
  white-space: pre-wrap;
}

.spec-row {
  display: table-row;
  border-bottom: 1px solid var(--border);
}

.spec-row:last-child {
  border-bottom: none;
}

.spec-label {
  display: table-cell;
  width: 38%;
  padding: var(--spacing) var(--spacing-md);
  background: var(--white);
  font-weight: 600;
  color: var(--text-primary);
  border-right: 1px solid var(--border);
  vertical-align: middle;
}

.spec-value {
  display: table-cell;
  width: 62%;
  padding: var(--spacing) var(--spacing-md);
  color: var(--text-secondary);
  vertical-align: middle;
}

.action-section .section-content {
  padding-left: 0;
}

.action-buttons {
  display: flex;
  gap: var(--spacing);
  flex-wrap: wrap;
}

.action-buttons .btn {
  flex: 1;
  min-width: 120px;
  justify-content: center;
}

.inquiry-btn, .email-btn {
  flex: 1;
  min-width: 120px;
}



.btn-icon {
  width: 20px;
  height: 20px;
}

/* ======= CONTACT PANEL (RIGHT STICKY COLUMN) ======= */
.contact-panel {
  position: sticky;
  top: calc(var(--spacing-xl) + 80px);
  align-self: start;
}

.contact-panel-inner {
  background: var(--white);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  padding: var(--spacing-lg);
  border: 1px solid var(--border);
}

.panel-title {
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--text-primary);
  margin: 0 0 var(--spacing-sm) 0;
  text-align: center;
}

.panel-subtitle {
  font-size: var(--text-sm);
  color: var(--text-secondary);
  text-align: center;
  margin: 0 0 var(--spacing-md) 0;
  line-height: 1.5;
}

.qr-block {
  margin-bottom: var(--spacing-md);
}

.qr-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: var(--text-base);
  margin-bottom: var(--spacing-sm);
}

.qr-icon {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
}

.wa-icon { color: #25D366; }
.wc-icon { color: #07C160; }

.qr-image-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius);
  overflow: hidden;
  cursor: pointer;
  border: 1px solid var(--border);
  background: var(--gray-50);
  margin-bottom: 8px;
}

.qr-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  transition: transform 0.2s;
}

.qr-image-wrap:hover .qr-img {
  transform: scale(1.03);
}

.qr-hint {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  background: rgba(0,0,0,0.6);
  color: #fff;
  text-align: center;
  font-size: 12px;
  padding: 5px;
  opacity: 0;
  transition: opacity 0.2s;
}

.qr-image-wrap:hover .qr-hint {
  opacity: 1;
}

.qr-link {
  display: block;
  text-align: center;
  font-weight: 600;
  font-size: var(--text-sm);
  text-decoration: none;
  padding: 6px;
  border-radius: var(--radius);
}

.wa-link {
  color: #25D366;
  background: rgba(37, 211, 102, 0.08);
}

.wa-link:hover { background: rgba(37, 211, 102, 0.16); }

.wc-link {
  color: #07C160;
  background: rgba(7, 193, 96, 0.08);
}

.qr-divider {
  height: 1px;
  background: var(--border);
  margin: var(--spacing-md) 0;
}

/* ======= FULL-WIDTH DETAIL CONTENT ======= */
.detail-content-section {
  margin-top: var(--spacing-2xl);
  background: var(--white);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.detail-header {
  display: flex;
  align-items: center;
  gap: var(--spacing);
  padding: var(--spacing-lg) var(--spacing-xl);
  border-bottom: 1px solid var(--border);
}

.detail-icon {
  width: 28px;
  height: 28px;
  color: var(--primary);
}

.detail-header h2 {
  font-size: var(--text-2xl);
  font-weight: 700;
  color: var(--text-primary);
  margin: 0;
}

.detail-content {
  padding: 0;
}

/* Iframe for isolated product detail HTML rendering */
.detail-iframe {
  width: 100%;
  min-height: 400px;
  border: none;
  display: block;
}

/* Override Quill editor styles for display-only mode */
.detail-content.ql-snow .ql-editor {
  padding: 0;
  font-size: var(--text-base);
  line-height: var(--leading-relaxed);
  color: var(--text-secondary);
}

/* ======= LIGHTBOX ======= */
.lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.85);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  backdrop-filter: blur(4px);
}

.lightbox-inner {
  position: relative;
  max-width: 90vw;
  max-height: 90vh;
  cursor: default;
}

.lightbox-inner img {
  max-width: 80vw;
  max-height: 80vh;
  border-radius: var(--radius-lg);
  object-fit: contain;
  box-shadow: 0 0 60px rgba(0,0,0,0.5);
}

.lightbox-close {
  position: absolute;
  top: -16px;
  right: -16px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--white);
  border: none;
  font-size: 20px;
  font-weight: bold;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-md);
  color: var(--text-primary);
  transition: var(--transition);
}

.lightbox-close:hover {
  background: var(--gray-100);
  transform: scale(1.1);
}

/* ======= RESPONSIVE ======= */
@media (max-width: 1200px) {
  .product-layout {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto auto;
  }
  
  .contact-panel {
    grid-column: 1 / -1;
    position: static;
  }
  
  .contact-panel-inner {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--spacing-xl);
  }
  
  .panel-title, .panel-subtitle {
    grid-column: 1 / -1;
  }
}

@media (max-width: 1024px) {
  .product-layout {
    grid-template-columns: 1fr;
    gap: var(--spacing-xl);
  }
  
  .product-images {
    position: static;
  }
  
  .main-image-container {
    max-width: 600px;
    margin: 0 auto var(--spacing-md);
  }

  .contact-panel {
    position: static;
    grid-column: auto;
  }

  .contact-panel-inner {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--spacing-xl);
    align-items: start;
  }

  .panel-title, .panel-subtitle {
    grid-column: 1 / -1;
  }
}

@media (max-width: 768px) {
  .product-content {
    padding: var(--spacing-md) 0;
  }
  
  .product-title {
    font-size: var(--text-3xl);
  }
  
  .product-header {
    padding: var(--spacing-md);
  }
  
  .section-content {
    padding-left: 0;
  }
  
  .section-header {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--spacing-sm);
  }
  
  .action-buttons {
    flex-direction: column;
  }
  
  .contact-methods {
    flex-direction: column;
    gap: var(--spacing);
  }
  
  .specs-table, .spec-row, .spec-label, .spec-value {
    display: block;
    width: 100%;
  }

  .spec-row {
    border-bottom: 1px solid var(--border);
    padding: var(--spacing-sm) 0;
  }

  .spec-label {
    border-right: none;
    padding-bottom: 0px;
    color: var(--text-muted);
  }

  .spec-value {
    padding-top: 4px;
    font-weight: 500;
  }

  .contact-panel-inner {
    grid-template-columns: 1fr;
  }

  .img-nav {
    opacity: 1;
  }
}

@media (max-width: 640px) {
  .breadcrumb-current {
    max-width: 150px;
  }
  
  .thumbnails {
    justify-content: flex-start;
  }
  
  .thumbnail-btn {
    width: 60px;
    height: 60px;
  }
}
/* ===========================
   Fixed Contact Panel (Product Detail)
=========================== */
.fixed-contact-panel {
  position: fixed;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1000;
}

.fcp-inner {
  background: white;
  border-radius: 12px 0 0 12px;
  box-shadow: -4px 0 24px rgba(0,0,0,0.14);
  padding: 16px 14px;
  min-width: 190px;
  max-width: 210px;
}

.fcp-title {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin-bottom: 12px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 8px;
}

.fcp-block {
  position: relative;
  margin-bottom: 10px;
}

.fcp-block:last-child { margin-bottom: 0; }

.fcp-qr-pop {
  position: absolute;
  right: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
  background: white;
  border-radius: 10px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.18);
  padding: 10px;
  opacity: 0;
  pointer-events: none;
  transition: all 0.25s;
  white-space: nowrap;
}

.fcp-block:hover .fcp-qr-pop {
  opacity: 1;
  pointer-events: all;
}

.fcp-qr-pop img {
  width: 130px;
  height: 130px;
  object-fit: contain;
  display: block;
  cursor: zoom-in;
  border-radius: 6px;
}

.fcp-link {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  text-decoration: none;
  background: var(--gray-50);
  transition: background 0.2s;
  cursor: pointer;
}

.fcp-link:hover { background: var(--gray-100); }
.fcp-wa { background: #f0fdf4; }
.fcp-wa:hover { background: #dcfce7; }
.fcp-wc { background: #f0fdf4; }
.fcp-wc:hover { background: #dcfce7; }

.fcp-icon {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  color: #25D366;
}

.fcp-num {
  display: flex;
  flex-direction: column;
}

.fcp-num span {
  font-size: 10px;
  color: var(--text-muted);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  line-height: 1;
}

.fcp-num strong {
  font-size: 12px;
  color: var(--text-primary);
  font-weight: 700;
  line-height: 1.4;
}

/* ===========================
   Categories Section (Product Detail Bottom)
=========================== */
.categories-section {
  margin-top: var(--spacing-2xl);
  padding-top: var(--spacing-2xl);
  border-top: 2px solid var(--border);
}

.section-hdr {
  text-align: center;
  margin-bottom: var(--spacing-xl);
}

.section-hdr h2 {
  font-size: var(--text-4xl);
  font-weight: 800;
  color: var(--text-primary);
  margin-bottom: var(--spacing-sm);
}

.section-hdr p {
  color: var(--text-secondary);
  font-size: var(--text-lg);
}

.categories-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--spacing-xl);
}

.cat-card {
  background: var(--white);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  overflow: hidden;
  text-decoration: none;
  transition: var(--transition);
  display: flex;
  flex-direction: column;
}

.cat-card:hover {
  transform: translateY(-6px);
  box-shadow: var(--shadow-xl);
}

.cat-image {
  height: 140px;
  overflow: hidden;
}

.cat-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s;
}

.cat-card:hover .cat-image img { transform: scale(1.08); }

.cat-image-placeholder {
  background: var(--gray-100);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cat-image-placeholder svg {
  width: 36px;
  height: 36px;
  color: var(--text-muted);
}

.cat-info {
  padding: var(--spacing) var(--spacing-md);
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.cat-info h3 {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.3;
}

.cat-count {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

@media (max-width: 1024px) {
  .categories-grid { grid-template-columns: repeat(3, 1fr); }
  .fixed-contact-panel { display: none; }
}

@media (max-width: 768px) {
  .categories-grid { grid-template-columns: repeat(2, 1fr); }

  /* Horizontal scroll for specs table on mobile */
  .section-content { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .specs-table { table-layout: auto; min-width: 480px; }

  /* Also handle any HTML tables in rich content */
  .section-content table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; white-space: nowrap; }
}

@media (max-width: 480px) {
  .categories-grid { grid-template-columns: 1fr; }
}

</style>

<!-- Non-scoped: overrides for v-html product detail content -->
<style>
/* ─── Product detail content: uniform parallel images ─── */
/* These rules MUST be non-scoped to reach v-html injected content */

/* Banner/Hero section in detail content */
.product-detail-html .hero {
  height: 450px !important;
  margin-bottom: 40px !important;
  border-radius: 12px !important;
  overflow: hidden !important;
  background: #111 !important;
}

.product-detail-html .hero img {
  object-fit: cover !important;
  opacity: 0.7 !important;
  width: 100% !important;
  height: 100% !important;
  border-radius: 0 !important;
}

/* Semi-dark overlay for better text contrast */
.product-detail-html .hero::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, rgba(0,0,0,0.3), rgba(0,0,0,0.6));
  z-index: 2;
}

.product-detail-html .hero-content {
  z-index: 3 !important;
}

.product-detail-html .hero h1 {
  font-size: 42px !important;
  text-shadow: 0 2px 10px rgba(0,0,0,0.5) !important;
}

@media (max-width: 768px) {
  .product-detail-html .hero {
    height: 320px !important;
    margin-bottom: 30px !important;
  }
  .product-detail-html .hero h1 {
    font-size: 28px !important;
  }
  
  .product-detail-html .grid-2 .image-box,
  .product-detail-html .grid-3 .image-box {
    min-height: 380px !important;
  }
  
  .product-detail-html .grid-2 .image-box img,
  .product-detail-html .grid-3 .image-box img {
    height: 280px !important;
  }
  
  .product-detail-html .compare-image-grid .fixed-image-frame,
  .product-detail-html .qc-image-grid .fixed-image-frame,
  .product-detail-html .shipping-image-grid .fixed-image-frame {
    height: 280px !important;
  }
}


/* Grid images in compare/QC/shipping/applications — ALL fixed 360px */
.product-detail-html .grid-2 .image-box,
.product-detail-html .grid-3 .image-box {
  min-height: 420px; /* Reserve space for image + text to prevent CLS */
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
}

.product-detail-html .grid-2 .image-box img,
.product-detail-html .grid-3 .image-box img {
  width: 100% !important;
  height: 360px !important; /* Fixed height is key to 0 CLS */
  object-fit: contain !important;
  background: #fff !important;
  border-radius: 6px;
  border: 1px solid #d8dee6;
  display: block;
  margin: 0 auto;
  outline: none !important;
}

.product-detail-html .image-box {
  min-height: 300px;
  content-visibility: auto; /* Performance optimization */
}

.product-detail-html .compare-image-grid .fixed-image-frame,
.product-detail-html .qc-image-grid .fixed-image-frame,
.product-detail-html .shipping-image-grid .fixed-image-frame {
  height: 360px !important;
  background: #fff;
  border-radius: 8px;
  overflow: hidden;
}

.product-detail-html .compare-image-grid .fixed-image-frame img,
.product-detail-html .qc-image-grid .fixed-image-frame img,
.product-detail-html .shipping-image-grid .fixed-image-frame img {
  width: 100% !important;
  height: 100% !important;
  object-fit: contain !important;
  background: #fff !important;
}

/* Fixed frame containers — enforce same height */
.product-detail-html .fixed-image-frame {
  height: 360px !important;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid #d8dee6;
  border-radius: 8px;
}

/* Image-box inside grids — clean border */
.product-detail-html .grid-2 .image-box,
.product-detail-html .grid-3 .image-box {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
  border-radius: 8px;
}

/* Tables in detail content — uniform images */
.product-detail-html table td img,
.product-detail-html table th img {
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 3;
  object-fit: contain;
  background: #fff;
  border-radius: 6px;
  display: block;
}

.product-detail-html table td,
.product-detail-html table th {
  vertical-align: middle;
}

/* ── Related Products ── */
.related-products-section {
  background: var(--white);
  padding: var(--spacing-2xl) 0;
  border-top: 1px solid var(--border);
  margin-top: var(--spacing-xl);
}

.related-products-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--spacing-lg);
}

.related-product-card {
  background: var(--gray-50);
  border-radius: var(--radius-lg);
  overflow: hidden;
  text-decoration: none;
  transition: var(--transition);
  border: 1px solid var(--border);
}

.related-product-card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-lg);
  border-color: var(--primary);
}

.rp-image {
  height: 160px;
  overflow: hidden;
  background: linear-gradient(135deg, #f0f4ff, #e8f0fe);
  display: flex;
  align-items: center;
  justify-content: center;
}

.rp-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s;
}

.related-product-card:hover .rp-image img {
  transform: scale(1.05);
}

.rp-placeholder svg {
  width: 48px;
  height: 48px;
  color: var(--text-muted);
}

.rp-info {
  padding: var(--spacing) var(--spacing-md);
}

.rp-info h3 {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 4px;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rp-info p {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
  margin: 0;
}
</style>

