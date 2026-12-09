<script setup lang="ts">
import { ref } from 'vue'

import { useDialogA11y } from '@/lib/dialog'

const props = withDefaults(
  defineProps<{
    open: boolean
    src: string
    alt?: string
    caption?: string
  }>(),
  {
    alt: '',
    caption: '',
  },
)

const emit = defineEmits<{
  close: []
}>()

const panel = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

useDialogA11y({
  active: () => props.open,
  panel,
  initialFocus: closeButton,
  onEscape: () => emit('close'),
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lightbox">
      <div v-if="open" class="image-lightbox" @click.self="emit('close')">
        <figure
          ref="panel"
          class="image-lightbox__panel"
          role="dialog"
          tabindex="-1"
          aria-modal="true"
          aria-label="图片预览"
        >
          <button
            ref="closeButton"
            type="button"
            class="image-lightbox__close"
            aria-label="关闭图片预览"
            @click="emit('close')"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
          <img class="image-lightbox__image" :src="src" :alt="alt" />
          <figcaption v-if="caption" class="image-lightbox__caption">{{ caption }}</figcaption>
          <p class="image-lightbox__hint mono">ESC / 点击空白处关闭</p>
        </figure>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.image-lightbox {
  position: fixed;
  inset: 0;
  z-index: 330;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(2, 9, 16, 0.86);
  backdrop-filter: blur(calc(10px * var(--blur-factor)));
}

.image-lightbox__panel {
  position: relative;
  display: grid;
  max-width: min(94vw, 1400px);
  max-height: 92vh;
  justify-items: center;
  gap: 12px;
  margin: 0;
}

.image-lightbox__image {
  max-width: 92vw;
  max-height: 84vh;
  border-radius: var(--radius-md);
  object-fit: contain;
  box-shadow: var(--shadow-md);
}

.image-lightbox__caption {
  max-width: min(760px, 82vw);
  color: #d7edf8;
  font-size: var(--text-meta);
  line-height: 1.7;
  text-align: center;
}

.image-lightbox__hint {
  color: rgba(215, 237, 248, 0.55);
  font-size: var(--text-caption);
  letter-spacing: 0.08em;
}

.image-lightbox__close {
  position: absolute;
  top: -14px;
  right: -14px;
  z-index: 1;
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 1px solid rgba(215, 237, 248, 0.24);
  border-radius: 50%;
  background: rgba(3, 15, 25, 0.9);
  color: #d7edf8;
}

.image-lightbox__close:hover {
  border-color: rgba(var(--brand-rgb), 0.6);
  color: #fff;
}

.lightbox-enter-active,
.lightbox-leave-active {
  transition: opacity 180ms ease;
}

.lightbox-enter-active .image-lightbox__panel,
.lightbox-leave-active .image-lightbox__panel {
  transition: transform 220ms var(--ease-out);
}

.lightbox-enter-from,
.lightbox-leave-to {
  opacity: 0;
}

.lightbox-enter-from .image-lightbox__panel,
.lightbox-leave-to .image-lightbox__panel {
  transform: scale(0.97);
}

@media (max-width: 640px) {
  .image-lightbox {
    padding: 14px;
  }

  .image-lightbox__close {
    top: 6px;
    right: 6px;
  }

  .image-lightbox__hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lightbox-enter-active,
  .lightbox-leave-active,
  .lightbox-enter-active .image-lightbox__panel,
  .lightbox-leave-active .image-lightbox__panel {
    transition: none;
  }
}
</style>
