<template>
  <div class="ral-picker">
    <input
      class="ral-picker-input"
      type="text"
      :value="modelValue"
      :placeholder="placeholder || 'e.g. RAL 9016'"
      :aria-label="ariaLabel || 'RAL color code'"
      autocomplete="off"
      spellcheck="false"
      @input="onInput"
      @keydown.enter.prevent="openLightbox"
    />
    <button
      type="button"
      class="ral-picker-swatch"
      :class="{
        'is-empty': !display.hasInput,
        'is-light': display.hasInput && isLightColor(display.hex)
      }"
      :style="display.hasInput ? { backgroundColor: display.hex } : null"
      :disabled="!display.hasInput"
      :title="swatchTitle"
      :aria-label="swatchTitle"
      @click="openLightbox"
    >
      <span v-if="display.hasInput" class="ral-picker-swatch-code">{{ display.label }}</span>
      <span v-else class="ral-picker-swatch-hint">{{ t('colorSelectRal') || 'RAL Color' }}</span>
    </button>

    <RalColorLightbox :color="lightboxColor" @close="lightboxColor = null" />
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { useLang } from '../composables/useLang'
import { useRalColors } from '../composables/useRalColors'
import { resolveRalDisplay, isLightColor, RAL_FALLBACK_HEX } from '../utils/ralColors'
import RalColorLightbox from './RalColorLightbox.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  ariaLabel: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'select'])

const { lang, t } = useLang()
const { colors, load } = useRalColors()
const lightboxColor = ref(null)

const display = computed(() =>
  resolveRalDisplay(colors.value, props.modelValue, {
    fallbackHex: RAL_FALLBACK_HEX,
    customName: t('colorCustom') || ''
  })
)

const swatchTitle = computed(() => {
  if (!display.value.hasInput) return t('colorSelectRal') || 'Select RAL color'
  return display.value.name ? `${display.value.label} ${display.value.name}` : display.value.label
})

function onInput(event) {
  emit('update:modelValue', event.target.value)
}

function openLightbox() {
  const d = display.value
  if (!d.hasInput) return
  lightboxColor.value = {
    code: d.code,
    name: d.name || (d.matched ? '' : (t('colorCustom') || 'Custom Color')),
    hex: d.hex || RAL_FALLBACK_HEX
  }
  emit('select', lightboxColor.value)
}

onMounted(() => {
  load({ lang: lang.value })
})

watch(lang, (next, prev) => {
  if (next !== prev) load({ lang: next, force: true })
})
</script>

<style scoped>
.ral-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ral-picker-input {
  flex: 1 1 140px;
  min-width: 110px;
  max-width: 200px;
  padding: 7px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 14px;
  font-family: inherit;
  color: #0f172a;
  background: #fff;
  outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.ral-picker-input:focus {
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, .12);
}

.ral-picker-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 92px;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, .15);
  background: #e2e8f0;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .02em;
  cursor: pointer;
  transition: transform .12s, box-shadow .15s;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .25);
}
.ral-picker-swatch:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(15, 23, 42, .18);
}
.ral-picker-swatch:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}
.ral-picker-swatch.is-empty {
  background: #f1f5f9;
  color: #64748b;
  border-style: dashed;
  cursor: default;
  font-weight: 500;
  font-size: 12px;
  box-shadow: none;
}
.ral-picker-swatch.is-light {
  color: #0f172a;
  text-shadow: none;
}
.ral-picker-swatch-code {
  text-shadow: 0 1px 2px rgba(0, 0, 0, .35);
}
.ral-picker-swatch.is-light .ral-picker-swatch-code {
  text-shadow: none;
}
.ral-picker-swatch-hint {
  white-space: nowrap;
}
</style>
