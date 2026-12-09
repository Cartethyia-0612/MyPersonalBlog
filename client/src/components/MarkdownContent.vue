<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import ImageLightbox from '@/components/ImageLightbox.vue'
import { decorateCodeBlocks, handleCodeCopyClick } from '@/lib/codeCopy'
import { renderMarkdown } from '@/lib/markdown'
import { collectHeadings, type TocHeading } from '@/lib/toc'

const props = defineProps<{ source: string }>()

const emit = defineEmits<{
  toc: [headings: TocHeading[]]
}>()

interface LightboxImage {
  src: string
  alt: string
  caption: string
}

const root = ref<HTMLElement | null>(null)
const lightbox = ref<LightboxImage | null>(null)
const html = computed(() => renderMarkdown(props.source))

function decorateImages(container: HTMLElement): void {
  container.querySelectorAll<HTMLImageElement>('img:not(.markdown-image)').forEach((image) => {
    image.classList.add('markdown-image')
    const caption = (image.alt || image.title || '').trim()
    const linked = Boolean(image.closest('a'))

    if (!linked) {
      image.tabIndex = 0
      image.setAttribute('role', 'button')
      image.setAttribute('aria-label', caption ? `查看大图：${caption}` : '查看大图')

      const paragraph = image.parentElement
      if (paragraph?.tagName === 'P' && !image.closest('figure')) {
        const meaningfulNodes = Array.from(paragraph.childNodes).filter(
          (node) => node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim() !== '',
        )
        if (meaningfulNodes.length === 1) {
          const figure = document.createElement('figure')
          figure.className = 'markdown-figure'
          paragraph.parentNode?.insertBefore(figure, paragraph)
          figure.appendChild(image)
          if (caption) {
            const figcaption = document.createElement('figcaption')
            figcaption.className = 'markdown-figure__caption'
            figcaption.textContent = caption
            figure.appendChild(figcaption)
          }
          paragraph.remove()
        }
      }
    }
  })
}

function decorate(): void {
  if (!root.value) return
  decorateCodeBlocks(root.value)
  decorateImages(root.value)
  emit('toc', collectHeadings(root.value))
}

function openLightbox(image: HTMLImageElement): void {
  if (!image.src) return
  lightbox.value = {
    src: image.currentSrc || image.src,
    alt: image.alt,
    caption: (image.alt || image.title || '').trim(),
  }
}

function onRootClick(event: MouseEvent): void {
  if (!root.value) return
  void handleCodeCopyClick(event, root.value)
  if (event.defaultPrevented) return

  const target = event.target
  if (!(target instanceof Element)) return
  const image = target.closest<HTMLImageElement>('img.markdown-image')
  if (!image || !root.value.contains(image) || image.closest('a')) return
  openLightbox(image)
}

function onRootKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const target = event.target
  if (!(target instanceof HTMLImageElement)) return
  if (!target.classList.contains('markdown-image') || target.closest('a')) return
  event.preventDefault()
  openLightbox(target)
}

watch(html, decorate, { flush: 'post' })
onMounted(decorate)
</script>

<template>
  <div
    ref="root"
    class="markdown-body"
    @click="onRootClick"
    @keydown="onRootKeydown"
    v-html="html"
  />
  <ImageLightbox
    :open="lightbox !== null"
    :src="lightbox?.src ?? ''"
    :alt="lightbox?.alt ?? ''"
    :caption="lightbox?.caption ?? ''"
    @close="lightbox = null"
  />
</template>
