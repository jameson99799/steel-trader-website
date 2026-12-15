<template>
  <transition name="ral-fade">
    <div
      v-if="color"
      class="ral-lightbox"
      role="dialog"
      aria-modal="true"
      @click.self="$emit('close')"
    >
      <div class="ral-lightbox-card">
        <button class="ral-lb-close" type="button" :aria-label="t('close')" @click="$emit('close')">✕</button>
        <!-- Color swatch: 80% of card height -->
        <div class="ral-lb-swatch" :style="{ background: color.hex }"></div>
        <!-- Info: only RAL code + localized name -->
        <div class="ral-lb-body">
          <p class="ral-lb-code">{{ displayCode }}</p>
          <p class="ral-lb-name" v-if="displayName">{{ displayName }}</p>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { computed, watch, onUnmounted } from 'vue'
import { useLang } from '../composables/useLang'
import { formatRalCode } from '../utils/ralColors'

const { t } = useLang()

const props = defineProps({
  // { code, name, hex } — shared by the RAL chart page, roofing profiles and picker
  color: { type: Object, default: null }
})

const emit = defineEmits(['close'])

const displayCode = computed(() => {
  const c = props.color
  if (!c) return ''
  const code = formatRalCode(c.code)
  if (code) return code
  return String(c.hex || '').toUpperCase()
})

const displayName = computed(() => String(props.color?.name || '').trim())

function onKey(e) {
  if (e.key === 'Escape' && props.color) emit('close')
}

function setBodyLock(locked) {
  if (typeof document === 'undefined') return
  document.body.style.overflow = locked ? 'hidden' : ''
}

watch(
  () => props.color,
  (val) => {
    setBodyLock(!!val)
    if (typeof window === 'undefined') return
    if (val) window.addEventListener('keydown', onKey)
    else window.removeEventListener('keydown', onKey)
  },
  { immediate: true }
)

onUnmounted(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey)
  setBodyLock(false)
})
</script>

<style scoped>
.ral-fade-enter-active,
.ral-fade-leave-active { transition: opacity .2s; }
.ral-fade-enter-from,
.ral-fade-leave-to { opacity: 0; }

.ral-lightbox {
  position: fixed; inset: 0; z-index: 9000;
  background: rgba(0, 0, 0, .65); backdrop-filter: blur(6px);
  display: flex; align-items: center; justify-content: center;
  padding: 24px;
}

.ral-lightbox-card {
  background: #fff; border-radius: 20px;
  width: 100%; max-width: 640px;
  overflow: hidden; position: relative;
  box-shadow: 0 40px 100px rgba(0, 0, 0, .45);
  animation: ralSlideUp .2s ease;
  /* Total height: swatch 80% + info 20% */
  display: flex; flex-direction: column;
}
@keyframes ralSlideUp {
  from { transform: translateY(20px); opacity: 0; }
  to   { transform: translateY(0);    opacity: 1; }
}

.ral-lb-close {
  position: absolute; top: 14px; right: 14px; z-index: 10;
  width: 36px; height: 36px; border-radius: 50%;
  border: none; background: rgba(0, 0, 0, .35);
  color: #fff; font-size: 16px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background .15s;
}
.ral-lb-close:hover { background: rgba(0, 0, 0, .55); }

/* Swatch: 80% of the card */
.ral-lb-swatch {
  flex: 4;          /* ratio 4:1 with ral-lb-body */
  min-height: 320px;
}

/* Info: 20% of the card — only code + name */
.ral-lb-body {
  flex: 1;
  min-height: 80px;
  display: flex; flex-direction: column;
  align-items: center; justify-content: center;
  padding: 14px 24px;
  background: #fff;
  border-top: 1px solid #f0f0f0;
  gap: 4px;
}
.ral-lb-code {
  font-size: 15px; font-weight: 700;
  color: #374151; margin: 0;
  letter-spacing: .5px;
}
.ral-lb-name {
  font-size: 18px; font-weight: 700;
  color: #111827; margin: 0;
}

@media (max-width: 640px) {
  .ral-lightbox-card { max-width: 100%; border-radius: 14px; }
  .ral-lb-swatch { min-height: 220px; }
}
</style>
