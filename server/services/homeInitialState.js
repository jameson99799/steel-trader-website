import {
  buildPublicCategoryTree,
  getVisibleCategoryIds,
  visibleProductWhere
} from './catalogVisibility.js'
import {
  translateCategory,
  translateHero,
  translatePageTexts,
  translateProduct
} from '../helpers/translate.js'

// The homepage only renders names, images, slugs and product counts. Sending
// whole translated rows (description, specs, FAQ, detail HTML, SEO copy …) in
// __INITIAL_STATE__ bloated non-English HTML to ~200 KB (113–163 KB of inline
// JSON) — keep only the fields Home.vue actually reads.
export function pickHomeProduct(product, lang = 'en') {
  const picked = {
    id: product.id,
    slug: product.slug,
    images: product.images,
    name: product.name,
    name_en: product.name_en,
    category_id: product.category_id,
    category_name: product.category_name,
    category_name_en: product.category_name_en
  }
  if (lang !== 'en') {
    const nameKey = `name_${lang}`
    const categoryKey = `category_name_${lang}`
    if (product[nameKey]) picked[nameKey] = product[nameKey]
    if (product[categoryKey]) picked[categoryKey] = product[categoryKey]
  }
  return picked
}

export function pickHomeCategory(category, lang = 'en') {
  const picked = {
    id: category.id,
    slug: category.slug,
    name: category.name,
    name_en: category.name_en,
    image: category.image,
    product_count: category.product_count || 0
  }
  if (lang !== 'en') {
    const nameKey = `name_${lang}`
    if (category[nameKey]) picked[nameKey] = category[nameKey]
  }
  return picked
}

function translateCategoryTree(nodes, translationMap, lang) {
  for (const node of nodes) {
    translateCategory(node, translationMap, lang)
    translateCategoryTree(node.children || [], translationMap, lang)
  }
}

export function buildHomeInitialState({
  readOne,
  readAll,
  lang = 'en',
  translationMap = null
}) {
  const hero = readOne('SELECT * FROM hero_content WHERE id = 1') || {}
  const pageTexts = readOne('SELECT * FROM page_texts WHERE id = 1') || {}
  let featuredProducts = []
  let categories = []

  try {
    const rawCategories = readAll(
      'SELECT * FROM categories ORDER BY sort_order, id'
    ) || []
    const visibleCategoryIds = getVisibleCategoryIds(rawCategories)
    const visibility = visibleProductWhere('p', visibleCategoryIds)

    featuredProducts = readAll(
      `SELECT p.id, p.name, p.name_en, p.slug, p.category_id, p.images, p.is_featured, p.status, p.sort_order, c.name as category_name, c.name_en as category_name_en FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.is_featured = 1 AND p.status = 1${visibility.clause} ORDER BY p.sort_order DESC, p.id DESC LIMIT 12`,
      visibility.params
    ) || []

    const productCounts = readAll(
      'SELECT category_id, COUNT(*) as count FROM products WHERE status = 1 GROUP BY category_id'
    ) || []
    const countMap = new Map(
      productCounts.map(product => [product.category_id, product.count])
    )
    categories = buildPublicCategoryTree(rawCategories, countMap).slice(0, 6)
  } catch {
    featuredProducts = []
    categories = []
  }

  if (lang !== 'en' && translationMap) {
    translateHero(hero, translationMap, lang)
    translatePageTexts(pageTexts, translationMap, lang)
    featuredProducts.forEach(product => {
      translateProduct(product, translationMap, lang)
    })
    translateCategoryTree(categories, translationMap, lang)
  }

  return {
    hero,
    pageTexts,
    featuredProducts: featuredProducts.map(product => pickHomeProduct(product, lang)),
    categories: categories.map(category => pickHomeCategory(category, lang))
  }
}
