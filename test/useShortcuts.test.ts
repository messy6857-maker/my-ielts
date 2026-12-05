import { describe, expect, it, vi } from 'vitest'
import { handleShortcut } from '../src/composables/useShortcuts'

function press(key: string, target: Partial<HTMLElement> | null = document.body, extra: Partial<KeyboardEvent> = {}) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...extra })
  Object.defineProperty(event, 'target', { value: target })
  return event
}

describe('keyboard shortcuts', () => {
  it('runs the mapped action and prevents default', () => {
    const run = vi.fn()
    const event = press('3')
    expect(handleShortcut(event, { 3: run })).toBe(true)
    expect(run).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
  })
  it('matches letters case-insensitively', () => {
    const run = vi.fn()
    handleShortcut(press('P'), { p: run })
    expect(run).toHaveBeenCalledOnce()
  })
  it('ignores typing in fields, modifier combos and key repeat', () => {
    const run = vi.fn()
    const input = document.createElement('input')
    handleShortcut(press('3', input), { 3: run })
    handleShortcut(press('3', document.body, { ctrlKey: true }), { 3: run })
    handleShortcut(press('3', document.body, { repeat: true }), { 3: run })
    expect(run).not.toHaveBeenCalled()
  })
  it('leaves space and enter to a focused button', () => {
    const run = vi.fn()
    const button = document.createElement('button')
    document.body.appendChild(button)
    handleShortcut(press(' ', button), { ' ': run })
    handleShortcut(press('Enter', button), { Enter: run })
    expect(run).not.toHaveBeenCalled()
    handleShortcut(press('1', button), { 1: run })
    expect(run).toHaveBeenCalledOnce()
  })
})
