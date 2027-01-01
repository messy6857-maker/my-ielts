import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { apiPull, collectSyncData, getQuarantinedKeys, handleRejectedKeys, setToken } from '../src/composables/syncClient'
import * as ai from '../src/composables/useAISettings'
import { useAuth } from '../src/composables/useAuth'
import { useMockMistakeSave } from '../src/composables/useMockMistakeSave'
import { addPageBookmark, getPageBookmarks, reloadPageBookmarks } from '../src/composables/usePageBookmark'
import { useMistakes } from '../src/composables/useStudyData'
import { hasWrittenMockMistakes } from '../src/utils/mockMistakes'
import { accountKey, entryKey, saveValue } from '../src/utils/storage'

const auth = useAuth()
const wrappers: ReturnType<typeof mount>[] = []
const rect = {
  left: 50,
  top: 60,
  right: 100,
  bottom: 100,
  width: 50,
  height: 40,
  x: 50,
  y: 60,
  toJSON: () => ({}),
}
function deferred<T>() {
  let complete!: (v: T) => void
  const promise = new Promise<T>((resolve) => {
    complete = resolve
  })
  return { promise, resolve: complete }
}
async function page(Page: any, path = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path, component: Page },
    ],
  })
  await router.push(path)
  const w = mount(Page, {
    attachTo: document.body,
    global: {
      plugins: [router],
      stubs: { RouterLink: true },
    },
  })
  wrappers.push(w)
  await flushPromises()
  return { w, s: (w.vm as any).$.setupState }
}
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  auth.currentUser.value = null
  auth.currentUser.value = 'alice'
  setToken('audit-only', 'alice')
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, data: null }),
  })))
})
afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function entries(key: string) {
  return [
    {
      module: 'mock_reading' as const,
      key,
      title: key,
      detail: '',
      hint: '',
    },
  ]
}

it('retries both failed mock submissions, including one saved in the old single slot', () => {
  const records = useMistakes()
  localStorage.setItem(accountKey('mock_mistake_pending_v1', 'alice'), JSON.stringify({
    owner: 'alice',
    attemptId: 'older',
    entries: entries('first'),
  }))
  const set = Storage.prototype.setItem
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    return set.call(this, key, value)
  })
  const saver = useMockMistakeSave()
  saver.save('newer', entries('second'))
  expect(saver.failed.value).toBe(true)
  blocked.mockRestore()
  const reentered = useMockMistakeSave()
  auth.currentUser.value = 'bob'
  reentered.retry()
  expect(records.mistakes.value).toHaveLength(0)
  auth.currentUser.value = 'alice'
  // M2：只调一次 retry 就断言——调两次会掩盖“一次只修好一个”的 bug
  reentered.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count]).sort()).toEqual([
    ['first', 1],
    ['second', 1],
  ])
  expect(reentered.failed.value).toBe(false)
  expect(localStorage.getItem(accountKey('mock_mistake_pending_v1', 'alice'))).toBeNull()
  // M2：v2 新槽也要删干净，不只断言旧槽
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'newer', 'alice'))).toBeNull()
  // 第二次重试应为 no-op，不重复计
  reentered.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count]).sort()).toEqual([
    ['first', 1],
    ['second', 1],
  ])
})

it('keeps a pending task in memory when its own save fails, and retries it after storage recovers', () => {
  const records = useMistakes()
  const set = Storage.prototype.setItem
  // M2：pending 自身的 setItem 也失败（不只是错题本写失败），任务应留在内存兜底
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.includes('mock_mistake_pending_v2') || key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    return set.call(this, key, value)
  })
  const saver = useMockMistakeSave()
  saver.save('mem', entries('mem-first'))
  expect(saver.failed.value).toBe(true)
  // pending 根本没写进 localStorage，靠内存兜底才留下来
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'mem', 'alice'))).toBeNull()
  blocked.mockRestore()
  saver.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count])).toEqual([
    ['mem-first', 1],
  ])
  expect(saver.failed.value).toBe(false)
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'mem', 'alice'))).toBeNull()
})

it('merges new entries when the same attempt is saved twice (L5)', () => {
  const records = useMistakes()
  const set = Storage.prototype.setItem
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    return set.call(this, key, value)
  })
  const saver = useMockMistakeSave()
  saver.save('dup', entries('first'))
  // 第二次 save 同一 attempt，带一个新题；first 已在 remainder 里，不重复加
  saver.save('dup', [
    ...entries('first'),
    ...entries('second'),
  ])
  expect(saver.failed.value).toBe(true)
  blocked.mockRestore()
  saver.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count]).sort()).toEqual([
    ['first', 1],
    ['second', 1],
  ])
  expect(saver.failed.value).toBe(false)
})

it('drops a pending task older than 90 days instead of retrying it (L7)', () => {
  const records = useMistakes()
  const key = entryKey('mock_mistake_pending_v2', 'stale', 'alice')
  localStorage.setItem(key, JSON.stringify({
    owner: 'alice',
    attemptId: 'stale',
    entries: entries('stale-first'),
    createdAt: Date.now() - 91 * 24 * 3600 * 1000,
  }))
  const saver = useMockMistakeSave()
  // 过期任务不计入 failed，也不重试
  expect(saver.failed.value).toBe(false)
  saver.retry()
  expect(records.mistakes.value).toHaveLength(0)
  // 残留 key 被清掉
  expect(localStorage.getItem(key)).toBeNull()
})

it('recovers a pending task whose storage key does not match its attemptId (L9)', () => {
  const records = useMistakes()
  // key 是 attempt-A，里面的 attemptId 却是 attempt-B（存储损坏/手工篡改）
  const wrongKey = entryKey('mock_mistake_pending_v2', 'attempt-A', 'alice')
  localStorage.setItem(wrongKey, JSON.stringify({
    owner: 'alice',
    attemptId: 'attempt-B',
    entries: entries('recovered'),
    createdAt: Date.now(),
  }))
  const saver = useMockMistakeSave()
  expect(saver.failed.value).toBe(true)
  saver.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count])).toEqual([
    ['recovered', 1],
  ])
  expect(saver.failed.value).toBe(false)
  // 错 key 已删，对 key 也已清理
  expect(localStorage.getItem(wrongKey)).toBeNull()
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'attempt-B', 'alice'))).toBeNull()
})

it('resumes new-table quarantines only when their own capability is advertised', async () => {
  const row = entryKey('listening179_done_v1', '100', 'alice')
  const goal = entryKey('study_daily_goal_v1', 'goal', 'alice')
  const invalid = entryKey('listening179_done_v1', '101', 'alice')
  const writing = accountKey('aigrade_v2_test', 'alice')
  for (const key of [row, goal, invalid, writing])
    saveValue(key, {})
  handleRejectedKeys('alice', {
    ok: true,
    rejected: [
      ...[row, goal, writing].map(key => ({ key, reason: 'unknown-base' as const })),
      { key: invalid, reason: 'decode-failed' },
    ],
  })
  const result = {
    ok: true,
    data: null,
    protocolVersion: 2,
    studyExtensions: true,
    studyProgressEntries: false,
  }
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ...result }),
  })))
  await apiPull('alice')
  expect(getQuarantinedKeys('alice').sort()).toEqual([row, goal, invalid].sort())
  result.studyProgressEntries = true
  await apiPull('alice')
  expect(getQuarantinedKeys('alice')).toEqual([invalid])
  expect(Object.keys(collectSyncData('alice'))).toEqual(expect.arrayContaining([row, goal, writing]))
})

it('renders async word translation, and aborts the old private popup on account changes', async () => {
  const translation = deferred<string>()
  const translate = vi.spyOn(ai, 'translateWithAI').mockReturnValue(translation.promise)
  const { w, s } = await page((await import('../src/pages/reading/daily.vue')).default)
  const done = s.openWordPopup('zzqauditnonword', [], rect)
  await flushPromises()
  expect(w.get('[role=dialog]').find('[role=status]').exists()).toBe(true)
  translation.resolve('测试释义')
  await done
  await nextTick()
  expect(w.get('[role=dialog]').text()).toContain('测试释义')

  const stale = deferred<string>()
  translate.mockReturnValue(stale.promise)
  s.openSelectionPopup('Private vocabulary sentence', rect)
  const pending = s.runAITranslate()
  const signal = translate.mock.calls.at(-1)?.[1]
  auth.currentUser.value = 'bob'
  await nextTick()
  expect(signal?.aborted).toBe(true)
  stale.resolve('旧账号译文')
  await pending
  expect(w.find('[role=dialog]').exists()).toBe(false)
})

it('uses the standard caret method and closes the translation on a date change', async () => {
  const { w, s } = await page((await import('../src/pages/reading/daily.vue')).default)
  const node = document.createTextNode('sample word')
  Object.defineProperty(document, 'caretPositionFromPoint', {
    configurable: true,
    value: () => ({ offsetNode: node, offset: 2 }),
  })
  const range = document.createRange()
  Object.defineProperty(range, 'getBoundingClientRect', {
    value: () => rect,
  })
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  try {
    expect(s.wordAtPoint(60, 70)?.word).toBe('sample')
    await s.openWordPopup('sample', [
      { word: 'sample', meaning: '样本', pos: 'n.' },
    ], rect)
    expect(w.get('[role=dialog]').text()).toContain('样本')
    s.selectedDate = s.dates[1]
    await nextTick()
    expect(w.find('[role=dialog]').exists()).toBe(false)
  }
  finally {
    Reflect.deleteProperty(document, 'caretPositionFromPoint')
  }
})

it('wordAtPoint falls back to caretRangeFromPoint when the caret node is not text (L4)', async () => {
  const { s } = await page((await import('../src/pages/reading/daily.vue')).default)
  const textNode = document.createTextNode('sample word')
  const caretRange = document.createRange()
  caretRange.setStart(textNode, 2)
  caretRange.setEnd(textNode, 2)
  // Firefox 点在元素边界时 caretPositionFromPoint 可能返回非文本节点
  Object.defineProperty(document, 'caretPositionFromPoint', {
    configurable: true,
    value: () => ({
      offsetNode: document.createElement('div'),
      offset: 0,
    }),
  })
  Object.defineProperty(document, 'caretRangeFromPoint', {
    configurable: true,
    value: () => caretRange,
  })
  const wordRange = document.createRange()
  Object.defineProperty(wordRange, 'getBoundingClientRect', {
    value: () => rect,
  })
  vi.spyOn(document, 'createRange').mockReturnValue(wordRange)
  try {
    expect(s.wordAtPoint(60, 70)?.word).toBe('sample')
  }
  finally {
    Reflect.deleteProperty(document, 'caretPositionFromPoint')
    Reflect.deleteProperty(document, 'caretRangeFromPoint')
  }
})

it('discards a stale AI provider response after editing the Key and accepts a fresh response', async () => {
  const waiting = deferred<ai.AIDetectResult>()
  const detect = vi.spyOn(ai, 'detectAIProvider').mockReturnValueOnce(waiting.promise)
  const { s } = await page((await import('../src/pages/settings.vue')).default)
  s.form.apiKey = 'fake-deepseek-original'
  const done = s.onDetect()
  s.form.apiKey = 'fake-openai-new'
  waiting.resolve({ provider: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com' })
  await done
  expect(detect).toHaveBeenCalledWith('fake-deepseek-original')
  expect(s.form.apiKeys?.deepseek).toBeUndefined()
  expect(s.form.baseUrl).not.toBe('https://api.deepseek.com')
  detect.mockResolvedValueOnce({ provider: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' })
  await s.onDetect()
  expect(s.form.apiKeys.openai).toBe('fake-openai-new')
})

it('daily bookmarks follow a paragraph after layout changes and stay scoped to their date', async () => {
  reloadPageBookmarks()
  addPageBookmark('/reading/daily', 1200)
  const { w, s } = await page((await import('../src/pages/reading/daily.vue')).default, '/reading/daily')
  // 每日阅读数据是动态导入的，冷启动时要等真正的宏任务，不能只刷微任务
  for (let i = 0; i < 100 && s.dailyLoading; i++) {
    await new Promise(resolve => setTimeout(resolve, 10))
    await flushPromises()
  }
  expect(s.dailyLoading).toBe(false)
  const paragraph = w.get('.passage-text > p').element
  vi.spyOn(paragraph, 'getBoundingClientRect').mockReturnValue(rect)
  const previous = Object.getOwnPropertyDescriptor(window, 'scrollY')
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 350 })
  try {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await w.get('button[aria-label="增加书签"]').trigger('click')
    const key = `/reading/daily:${JSON.stringify([s.selectedDate, 'alice'])}`
    expect(getPageBookmarks(key)[0]?.anchor).toEqual({ article: 'news-0', paragraph: 0, offset: 30 })
    vi.spyOn(paragraph, 'getBoundingClientRect').mockReturnValue({ ...rect, top: 90, bottom: 130 })
    await w.get('button[aria-label="回到书签 1"]').trigger('click')
    expect(scrollTo).toHaveBeenCalledWith({ top: 380, behavior: 'instant' })
    s.selectedDate = s.dates[1]
    await flushPromises()
    expect(w.find('button[aria-label="回到书签 1"]').exists()).toBe(false)
    await w.findAll('button').find((b: any) => b.text().includes('查看旧书签'))!.trigger('click')
    expect(w.find('button[aria-label="回到书签 1"]').exists()).toBe(true)
  }
  finally {
    if (previous)
      Object.defineProperty(window, 'scrollY', previous)
  }
})

it('daily reading shows one article at a time; a bookmark in the other article brings it back', async () => {
  const { w, s } = await page((await import('../src/pages/reading/daily.vue')).default, '/reading/daily')
  for (let i = 0; i < 100 && (s.dailyLoading || s.vocabLoading); i++) {
    await new Promise(resolve => setTimeout(resolve, 10))
    await flushPromises()
  }
  const shown = () => w.findAll('article').filter((a: any) => a.element.style.display !== 'none').map((a: any) => a.attributes('id'))
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  expect(shown()).toEqual(['reading-news-0'])
  await w.get('[data-next-article]').trigger('click')
  expect(shown()).toEqual(['reading-news-1'])
  await w.get('button[aria-label="增加书签"]').trigger('click')
  await w.findAll('[data-daily-contents] button')[0].trigger('click')
  expect(shown()).toEqual(['reading-news-0'])
  await w.get('button[aria-label="回到书签 1"]').trigger('click')
  await flushPromises()
  expect(shown()).toEqual(['reading-news-1'])
})

it('does not lose entries when another tab saves the same attempt concurrently (Item 3)', () => {
  const records = useMistakes()
  const set = Storage.prototype.setItem
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    return set.call(this, key, value)
  })
  const saver = useMockMistakeSave()
  saver.save('race', entries('a'))
  const pendingKey = entryKey('mock_mistake_pending_v2', 'race', 'alice')
  const stored = JSON.parse(localStorage.getItem(pendingKey)!)
  expect(stored.entries.map((e: any) => e.key)).toEqual(['a'])
  // 模拟另一页签在 save() 的重读之前又存了一题：第二次读到该 pending 时多出 'b'。
  // 旧代码只在 save 开头读一次，会把 'b' 覆盖丢掉；新代码写前重读再合并，'b' 应保留。
  const get = Storage.prototype.getItem
  let reads = 0
  const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
    const value = get.call(this, key)
    if (key === pendingKey) {
      reads++
      if (reads >= 2) {
        return JSON.stringify({
          ...stored,
          entries: [
            ...stored.entries,
            ...entries('b'),
          ],
        })
      }
    }
    return value
  })
  try {
    saver.save('race', entries('c'))
  }
  finally {
    getSpy.mockRestore()
  }
  const final = JSON.parse(localStorage.getItem(pendingKey)!)
  expect(final.entries.map((e: any) => e.key).sort()).toEqual(['a', 'b', 'c'])
  blocked.mockRestore()
  saver.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count]).sort()).toEqual([
    ['a', 1],
    ['b', 1],
    ['c', 1],
  ])
  expect(saver.failed.value).toBe(false)
})

it('does not mark an attempt written when saved with no entries (Item 4)', () => {
  const saver = useMockMistakeSave()
  saver.save('empty', [])
  // 空保存不建 pending，也不标记已写（零错题不等于“已记过”）
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'empty', 'alice'))).toBeNull()
  expect(hasWrittenMockMistakes('empty')).toBe(false)
  expect(saver.failed.value).toBe(false)
})

it('still records later entries after an empty save (Item 4)', () => {
  const records = useMistakes()
  const set = Storage.prototype.setItem
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    return set.call(this, key, value)
  })
  const saver = useMockMistakeSave()
  saver.save('empty-then-real', [])
  expect(hasWrittenMockMistakes('empty-then-real')).toBe(false)
  saver.save('empty-then-real', entries('real'))
  // 有新错题就建 pending 兜底重试，不因之前空保存而跳过
  expect(saver.failed.value).toBe(true)
  expect(localStorage.getItem(entryKey('mock_mistake_pending_v2', 'empty-then-real', 'alice'))).not.toBeNull()
  blocked.mockRestore()
  saver.retry()
  expect(records.mistakes.value.map(({ key, count }) => [key, count])).toEqual([
    ['real', 1],
  ])
  expect(saver.failed.value).toBe(false)
})

it('frees space by pruning expired pending tasks when a write fails (Item 5)', () => {
  // 一个已过期（91 天）的 pending 任务占着地方；新任务第一次写模拟存储满了，
  // 清掉过期任务后重试应成功落盘（而不是只剩内存兜底）。
  const staleKey = entryKey('mock_mistake_pending_v2', 'stale', 'alice')
  localStorage.setItem(staleKey, JSON.stringify({
    owner: 'alice',
    attemptId: 'stale',
    entries: entries('stale-first'),
    createdAt: Date.now() - 91 * 24 * 3600 * 1000,
  }))
  const set = Storage.prototype.setItem
  const newKey = entryKey('mock_mistake_pending_v2', 'fresh', 'alice')
  let failedOnce = false
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    // 错题本身写不进去（pending 才留得住），新 pending 第一次写模拟存储满了
    if (key.includes('_mistake_parts_v2__entry_'))
      throw new DOMException('fixture', 'QuotaExceededError')
    if (key === newKey && !failedOnce) {
      failedOnce = true
      throw new DOMException('fixture', 'QuotaExceededError')
    }
    return set.call(this, key, value)
  })
  try {
    const saver = useMockMistakeSave()
    saver.save('fresh', entries('fresh-first'))
    // 过期任务被清掉腾地方，新任务落盘成功（不在内存兜底里）
    expect(localStorage.getItem(staleKey)).toBeNull()
    expect(localStorage.getItem(newKey)).not.toBeNull()
    expect(JSON.parse(localStorage.getItem(newKey)!).entries.map((e: any) => e.key)).toEqual(['fresh-first'])
    expect(saver.failed.value).toBe(true)
  }
  finally {
    spy.mockRestore()
  }
})
