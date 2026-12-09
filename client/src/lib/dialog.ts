import { nextTick, onBeforeUnmount, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

let lockCount = 0
let previousBodyOverflow = ''

export function lockBodyScroll(): void {
  if (typeof document === 'undefined') return
  if (lockCount === 0) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1
}

export function unlockBodyScroll(): void {
  if (typeof document === 'undefined') return
  if (lockCount === 0) return
  lockCount -= 1
  if (lockCount === 0) {
    document.body.style.overflow = previousBodyOverflow
    previousBodyOverflow = ''
  }
}

export interface DialogA11yOptions {
  active: MaybeRefOrGetter<boolean>
  panel: Ref<HTMLElement | null>
  initialFocus?: Ref<HTMLElement | null>
  onEscape?: () => void
  restoreFocus?: boolean
}

/**
 * Shared modal behaviour: body scroll locking with a refcount, initial focus,
 * a Tab focus loop and focus restoration. Multiple dialogs can be nested
 * without one closing dialog re-enabling page scroll for another.
 */
export function useDialogA11y(options: DialogA11yOptions): void {
  let wasActive = false
  let lastFocused: HTMLElement | null = null

  function focusableElements(): HTMLElement[] {
    const panel = options.panel.value
    if (!panel) return []
    const all = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    const visible = all.filter((element) => element.offsetParent !== null)
    return visible.length > 0 ? visible : all
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!toValue(options.active)) return

    if (event.key === 'Escape') {
      event.preventDefault()
      options.onEscape?.()
      return
    }
    if (event.key !== 'Tab') return

    const focusable = focusableElements()
    if (focusable.length === 0) {
      options.panel.value?.focus()
      event.preventDefault()
      return
    }

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  document.addEventListener('keydown', onKeydown)

  watch(
    () => toValue(options.active),
    async (active) => {
      if (active) {
        wasActive = true
        lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
        lockBodyScroll()
        await nextTick()
        const target = options.initialFocus?.value ?? focusableElements()[0] ?? options.panel.value
        target?.focus()
        return
      }

      if (!wasActive) return
      wasActive = false
      unlockBodyScroll()
      if (options.restoreFocus === false) {
        lastFocused = null
        return
      }
      await nextTick()
      if (lastFocused?.isConnected) lastFocused.focus()
      lastFocused = null
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
    if (wasActive) {
      wasActive = false
      unlockBodyScroll()
    }
  })
}
