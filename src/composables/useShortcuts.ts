import { onBeforeUnmount, onMounted } from 'vue'

/**
 * 页面快捷键：在输入框、下拉框、可编辑区域里打字时不触发；带 Ctrl/Alt/⌘ 的组合不触发；
 * 按钮获得焦点时空格和回车留给按钮自己（避免一次按键点两下）。
 * keys 的键名用 KeyboardEvent.key（小写字母、数字、' '、'Enter' 等）；
 * 处理函数返回 false 表示“这次不处理”，按键照常交给浏览器。
 */
export type ShortcutMap = Record<string, (event: KeyboardEvent) => unknown>

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName)
    return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

export function handleShortcut(event: KeyboardEvent, keys: ShortcutMap): boolean {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey)
    return false
  if (isTypingTarget(event.target))
    return false
  const key = event.key.length === 1
    ? event.key.toLowerCase()
    : event.key
  if ((key === ' ' || key === 'Enter') && (event.target as HTMLElement | null)?.closest?.('button, a, summary'))
    return false
  const action = keys[key]
  if (!action || event.repeat)
    return false
  if (action(event) === false)
    return false
  event.preventDefault()
  return true
}

export function useShortcuts(keys: ShortcutMap | (() => ShortcutMap)): void {
  const onKeydown = (event: KeyboardEvent) => {
    handleShortcut(event, typeof keys === 'function'
      ? keys()
      : keys)
  }
  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
