<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

import MarkdownContent from '@/components/MarkdownContent.vue'
import { adminApi } from '@/lib/adminApi'
import { readingTime } from '@/lib/format'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    minHeight?: string
  }>(),
  {
    placeholder: '在这里写下正文，支持 Markdown…',
    minHeight: '340px',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
])
const MAX_IMAGE_BYTES = 2 * 1024 * 1024

const textareaId = `markdown-editor-${useId()}`
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const previewRef = ref<HTMLElement | null>(null)
const imageInput = ref<HTMLInputElement | null>(null)
const mode = ref<'write' | 'preview' | 'split'>('write')
const previewSource = ref(props.modelValue)
const uploading = ref(false)
const uploadError = ref('')
const isWide = ref(true)
let previewTimer = 0
let mediaQuery: MediaQueryList | null = null

const characterCount = computed(() => props.modelValue.replace(/\s+/g, '').length)
const wordCount = computed(() => {
  const chinese = (props.modelValue.match(/[\u4e00-\u9fff]/g) ?? []).length
  const latin = (props.modelValue.match(/[a-zA-Z0-9]+/g) ?? []).length
  return chinese + latin
})
const readingLabel = computed(() => readingTime(props.modelValue))

function update(value: string): void {
  emit('update:modelValue', value)
}

function insert(before: string, after = '', placeholder = '文本'): void {
  const textarea = textareaRef.value
  if (!textarea) return
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const selected = props.modelValue.slice(start, end) || placeholder
  const next = `${props.modelValue.slice(0, start)}${before}${selected}${after}${props.modelValue.slice(end)}`
  update(next)
  void nextTick(() => {
    textarea.focus()
    const cursorStart = start + before.length
    textarea.setSelectionRange(cursorStart, cursorStart + selected.length)
  })
}

function prefixLine(prefix: string): void {
  const textarea = textareaRef.value
  if (!textarea) return
  const start = textarea.selectionStart
  const lineStart = props.modelValue.lastIndexOf('\n', start - 1) + 1
  const next = `${props.modelValue.slice(0, lineStart)}${prefix}${props.modelValue.slice(lineStart)}`
  update(next)
  void nextTick(() => {
    textarea.focus()
    const cursor = start + prefix.length
    textarea.setSelectionRange(cursor, cursor)
  })
}

function insertBlock(markdown: string): void {
  const textarea = textareaRef.value
  const start = textarea?.selectionStart ?? props.modelValue.length
  const end = textarea?.selectionEnd ?? start
  const before = props.modelValue.slice(0, start)
  const after = props.modelValue.slice(end)
  const prefix = before.length > 0 && !before.endsWith('\n') ? '\n\n' : ''
  const suffix = after.length > 0 && !after.startsWith('\n') ? '\n\n' : ''
  const inserted = `${prefix}${markdown}${suffix}`
  update(`${before}${inserted}${after}`)
  void nextTick(() => {
    textarea?.focus()
    const cursor = start + inserted.length
    textarea?.setSelectionRange(cursor, cursor)
    syncPreviewScroll()
  })
}

function imageAlt(file: File): string {
  return (
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[[\]]/g, '')
      .trim() || '图片'
  )
}

async function uploadImageFile(file: File): Promise<void> {
  if (!IMAGE_TYPES.has(file.type)) {
    uploadError.value = '仅支持 PNG、JPEG、GIF、WebP 或 ICO 图片'
    return
  }
  if (file.size > MAX_IMAGE_BYTES) {
    uploadError.value = '图片不能超过 2MB'
    return
  }

  uploading.value = true
  uploadError.value = ''
  try {
    const uploaded = await adminApi.uploadImage(file, 'image')
    insertBlock(`![${imageAlt(file)}](${uploaded.url})`)
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : '图片上传失败'
  } finally {
    uploading.value = false
  }
}

function triggerImageUpload(): void {
  if (uploading.value) return
  imageInput.value?.click()
}

function handleImagePicked(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void uploadImageFile(file)
}

function handlePaste(event: ClipboardEvent): void {
  const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
    item.type.startsWith('image/'),
  )
  if (!file) return
  event.preventDefault()
  void uploadImageFile(file)
}

function handleDrop(event: DragEvent): void {
  event.preventDefault()
  const file = Array.from(event.dataTransfer?.files ?? []).find((item) =>
    item.type.startsWith('image/'),
  )
  if (file) void uploadImageFile(file)
}

function syncPreviewScroll(): void {
  if (mode.value !== 'split' || !textareaRef.value || !previewRef.value) return
  const textarea = textareaRef.value
  const preview = previewRef.value
  const editable = textarea.scrollHeight - textarea.clientHeight
  if (editable <= 0) return
  const ratio = textarea.scrollTop / editable
  preview.scrollTop = ratio * (preview.scrollHeight - preview.clientHeight)
}

function selectMode(next: 'write' | 'preview' | 'split'): void {
  mode.value = next
  if (next !== 'write') previewSource.value = props.modelValue
  if (next === 'split') void nextTick(syncPreviewScroll)
}

watch(
  () => props.modelValue,
  (value) => {
    window.clearTimeout(previewTimer)
    previewTimer = window.setTimeout(() => {
      previewSource.value = value
    }, 120)
  },
)

function updateWideState(event: MediaQueryListEvent | MediaQueryList): void {
  isWide.value = event.matches
  if (!isWide.value && mode.value === 'split') mode.value = 'write'
}

onMounted(() => {
  mediaQuery = window.matchMedia('(min-width: 961px)')
  updateWideState(mediaQuery)
  mediaQuery.addEventListener('change', updateWideState)
})

onBeforeUnmount(() => {
  window.clearTimeout(previewTimer)
  mediaQuery?.removeEventListener('change', updateWideState)
})
</script>

<template>
  <div
    class="md-editor"
    :class="{ 'is-split': mode === 'split' }"
    @dragover.prevent
    @drop="handleDrop"
  >
    <div class="md-editor__top">
      <div class="md-editor__tabs" role="tablist" aria-label="Markdown 编辑模式">
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'write'"
          class="md-editor__tab"
          :class="{ 'is-active': mode === 'write' }"
          @click="selectMode('write')"
        >
          编辑
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'preview'"
          class="md-editor__tab"
          :class="{ 'is-active': mode === 'preview' }"
          @click="selectMode('preview')"
        >
          预览
        </button>
        <button
          v-if="isWide"
          type="button"
          role="tab"
          :aria-selected="mode === 'split'"
          class="md-editor__tab md-editor__tab--split"
          :class="{ 'is-active': mode === 'split' }"
          @click="selectMode('split')"
        >
          分栏
        </button>
      </div>
      <span class="md-editor__count mono">
        {{ characterCount }} 字 · {{ wordCount }} 词 · {{ readingLabel }}
      </span>
    </div>

    <div
      v-if="mode !== 'preview'"
      class="md-editor__toolbar"
      role="toolbar"
      aria-label="Markdown 快捷工具"
    >
      <button type="button" title="二级标题" @click="prefixLine('## ')">H2</button>
      <button type="button" title="粗体" @click="insert('**', '**', '粗体文本')">B</button>
      <button type="button" title="斜体" @click="insert('*', '*', '斜体文本')"><em>I</em></button>
      <button type="button" title="行内代码" @click="insert('`', '`', 'code')">`</button>
      <button type="button" title="代码块" @click="insert('```ts\n', '\n```', 'const hello = 1')">
        &lt;/&gt;
      </button>
      <button type="button" title="引用" @click="prefixLine('> ')">❝</button>
      <button type="button" title="无序列表" @click="prefixLine('- ')">≡</button>
      <button type="button" title="链接" @click="insert('[', '](https://example.com)', '链接文字')">
        ↗
      </button>
      <button
        type="button"
        title="上传图片并插入"
        :disabled="uploading"
        @click="triggerImageUpload"
      >
        {{ uploading ? '…' : '▧' }}
      </button>
      <input
        ref="imageInput"
        class="sr-only"
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/x-icon"
        @change="handleImagePicked"
      />
      <span v-if="uploading" class="md-editor__upload mono">UPLOADING…</span>
    </div>

    <p v-if="uploadError" class="md-editor__error" role="alert">{{ uploadError }}</p>

    <div
      class="md-editor__panes"
      :class="{ 'is-split': mode === 'split' }"
      :style="{ '--md-editor-height': minHeight }"
    >
      <div v-show="mode !== 'preview'" class="md-editor__pane">
        <textarea
          :id="textareaId"
          ref="textareaRef"
          class="md-editor__textarea"
          :value="modelValue"
          :placeholder="placeholder"
          :style="{ minHeight }"
          spellcheck="false"
          @input="update(($event.target as HTMLTextAreaElement).value)"
          @scroll="syncPreviewScroll"
          @paste="handlePaste"
        />
      </div>

      <div
        v-show="mode !== 'write'"
        ref="previewRef"
        class="md-editor__preview"
        :style="{ minHeight }"
      >
        <MarkdownContent v-if="previewSource.trim()" :source="previewSource" />
        <p v-else class="md-editor__empty">还没有内容。切回编辑模式开始写吧。</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.md-editor {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-solid);
}

.md-editor__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 11px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-alt);
}

.md-editor__tabs {
  display: flex;
  gap: 3px;
}

.md-editor__tab {
  padding: 5px 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--muted);
  font-size: 0.76rem;
  font-weight: 600;
}

.md-editor__tab.is-active {
  background: var(--surface-solid);
  color: var(--text);
  box-shadow: var(--shadow-sm);
}

.md-editor__count {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--text-caption);
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.md-editor__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 7px 9px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-solid);
}

.md-editor__toolbar button {
  display: inline-flex;
  width: 30px;
  height: 29px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 0.69rem;
  font-weight: 600;
}

.md-editor__toolbar button:hover:not(:disabled) {
  background: rgba(var(--brand-rgb), 0.11);
  color: var(--brand-ink);
}

.md-editor__toolbar button:disabled {
  cursor: wait;
  opacity: 0.55;
}

.md-editor__upload {
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  color: var(--brand-ink);
  font-size: var(--text-caption);
  letter-spacing: 0.06em;
}

.md-editor__error {
  padding: 8px 13px;
  border-bottom: 1px solid rgba(220, 80, 80, 0.2);
  background: rgba(220, 80, 80, 0.06);
  color: #b83e3e;
  font-size: var(--text-meta);
}

:root[data-theme='dark'] .md-editor__error {
  color: #ff9a9a;
}

.md-editor__panes {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.md-editor__panes.is-split {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.md-editor__pane {
  min-width: 0;
}

.md-editor__textarea {
  display: block;
  width: 100%;
  padding: 18px;
  border: 0;
  outline: none;
  background: var(--surface-solid);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  line-height: 1.8;
  resize: vertical;
}

.md-editor__panes.is-split .md-editor__textarea {
  height: var(--md-editor-height);
  min-height: var(--md-editor-height);
  resize: none;
}

.md-editor__textarea::placeholder {
  color: var(--muted);
}

.md-editor__preview {
  overflow: auto;
  padding: 22px;
}

.md-editor__panes.is-split .md-editor__preview {
  height: var(--md-editor-height);
  min-height: var(--md-editor-height);
  border-left: 1px solid var(--border);
  background: var(--surface-alt);
}

.md-editor__empty {
  color: var(--muted);
  font-size: 0.85rem;
}

@media (max-width: 640px) {
  .md-editor__textarea {
    padding: 14px;
    font-size: 0.8rem;
  }

  .md-editor__preview {
    padding: 16px;
  }
}
</style>
