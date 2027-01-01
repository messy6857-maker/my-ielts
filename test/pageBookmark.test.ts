import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import PageBookmark from '../src/components/PageBookmark.vue'
import {
  addPageBookmark,
  getPageBookmarks,
  jumpToPageBookmark,
  migrateGuestPageBookmarks,
  pageBookmarksState,
  reloadPageBookmarks,
  removePageBookmark,
  resolveBookmarkY,
} from '../src/composables/usePageBookmark'

describe('页面位置书签（多个）', () => {
  beforeEach(() => {
    localStorage.clear()
    pageBookmarksState.value = {}
  })

  it('一页可以记多个书签，按位置从上到下排', () => {
    addPageBookmark('/reading/daily', 2400)
    addPageBookmark('/reading/daily', 800)
    expect(getPageBookmarks('/reading/daily').map(b => b.y)).toEqual([800, 2400])
  })
  it('不同页面互不干扰', () => {
    addPageBookmark('/reading/daily', 1200)
    addPageBookmark('/vocabulary', 300)
    expect(getPageBookmarks('/reading/daily')).toHaveLength(1)
    expect(getPageBookmarks('/vocabulary')).toHaveLength(1)
  })
  it('50px 内重复加不产生新书签', () => {
    expect(addPageBookmark('/reading/daily', 1200)).not.toBeNull()
    expect(addPageBookmark('/reading/daily', 1220)).toBeNull()
    expect(getPageBookmarks('/reading/daily')).toHaveLength(1)
    expect(addPageBookmark('/reading/daily', 1400)).not.toBeNull()
    expect(getPageBookmarks('/reading/daily')).toHaveLength(2)
  })
  it('按 id 删除其中一个，不影响别的', () => {
    addPageBookmark('/reading/daily', 800)
    addPageBookmark('/reading/daily', 2400)
    const firstId = getPageBookmarks('/reading/daily')[0].id
    const secondId = getPageBookmarks('/reading/daily')[1].id
    removePageBookmark('/reading/daily', firstId)
    expect(getPageBookmarks('/reading/daily').map(b => b.id)).toEqual([secondId])
  })
  it('回到某个书签：立刻跳到它的位置（跟阅读 1/2 一样不用动画）；没有该书签返回 false 且不滚动', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    addPageBookmark('/reading/daily', 800)
    addPageBookmark('/reading/daily', 2400)
    const firstId = getPageBookmarks('/reading/daily')[0].id
    expect(jumpToPageBookmark('/reading/daily', firstId)).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith({ top: 800, behavior: 'instant' })
    scrollTo.mockClear()
    expect(jumpToPageBookmark('/reading/daily', 'no-such-id')).toBe(false)
    expect(scrollTo).not.toHaveBeenCalled()
    scrollTo.mockRestore()
  })
  it('存进 localStorage（每条书签一个 key），刷新后还在', () => {
    addPageBookmark('/reading/daily', 1200)
    addPageBookmark('/reading/daily', 2400)
    const keys = Object.keys(localStorage).filter(k => k.startsWith('myielts_page_bookmark_v2:'))
    expect(keys).toHaveLength(2)
    expect(keys.map(k => JSON.parse(localStorage.getItem(k)!).y).sort((x, y) => x - y)).toEqual([1200, 2400])
    pageBookmarksState.value = {}
    reloadPageBookmarks()
    expect(getPageBookmarks('/reading/daily').map(b => b.y)).toEqual([1200, 2400])
  })
  it('兼容旧版：单个数值自动转成一个书签', () => {
    localStorage.setItem('myielts_page_bookmarks_v1', JSON.stringify({ '/reading/daily': 1200 }))
    reloadPageBookmarks()
    const list = getPageBookmarks('/reading/daily')
    expect(list).toHaveLength(1)
    expect(list[0].y).toBe(1200)
  })
  it('m1：有锚点/无锚点混用时同一位置不重复加', () => {
    expect(addPageBookmark('/reading/daily', 1200)).not.toBeNull()
    expect(addPageBookmark('/reading/daily', 1200, { article: 'news-0', paragraph: 0, offset: 30 })).toBeNull()
    expect(getPageBookmarks('/reading/daily')).toHaveLength(1)
    // 反过来：先有锚点，再在同一位置加无锚点，也去重
    expect(addPageBookmark('/vocabulary', 800, { article: 'vocab', paragraph: 2, offset: 10 })).not.toBeNull()
    expect(addPageBookmark('/vocabulary', 800)).toBeNull()
    expect(getPageBookmarks('/vocabulary')).toHaveLength(1)
  })
  it('每日阅读一次只显示一篇：两篇里滚动位置相同不算重复，按文章顺序排', () => {
    expect(addPageBookmark('/reading/daily:x', 1200, undefined, 'news-1')).toBeTruthy()
    expect(addPageBookmark('/reading/daily:x', 1200, undefined, 'news-0')).toBeTruthy()
    expect(addPageBookmark('/reading/daily:x', 1210, undefined, 'news-0')).toBeNull()
    reloadPageBookmarks()
    expect(getPageBookmarks('/reading/daily:x').map(b => b.article)).toEqual(['news-0', 'news-1'])
  })
  it('l2：锚点段落找不到了回退到记录时的 y，而不是不跳', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    addPageBookmark('/reading/daily', 1200, { article: 'news-0', paragraph: 0, offset: 30 })
    const id = getPageBookmarks('/reading/daily')[0].id
    // jsdom 里没有 .passage-text 段落，锚点解析不到
    expect(jumpToPageBookmark('/reading/daily', id)).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith({ top: 1200, behavior: 'instant' })
    scrollTo.mockRestore()
  })
  it('l3：resolveBookmarkY 段落在时按当前布局算，找不到时回退到记录时的 y', () => {
    const item = {
      id: 'x',
      y: 1200,
      createdAt: 0,
      anchor: { article: 'news-0', paragraph: 0, offset: 30 },
    }
    expect(resolveBookmarkY(item)).toBe(1200)
    const passage = document.createElement('div')
    passage.className = 'passage-text'
    passage.setAttribute('data-article', 'news-0')
    const p = document.createElement('p')
    passage.appendChild(p)
    document.body.appendChild(passage)
    const previous = Object.getOwnPropertyDescriptor(window, 'scrollY')
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 500 })
    vi.spyOn(p, 'getBoundingClientRect').mockReturnValue({
      top: 200,
      bottom: 240,
      height: 40,
      left: 0,
      right: 100,
      width: 100,
      x: 0,
      y: 200,
      toJSON: () => ({}),
    } as DOMRect)
    try {
      // 500 + 200 + min(30, 40) - 90 = 640
      expect(resolveBookmarkY(item)).toBe(640)
    }
    finally {
      document.body.removeChild(passage)
      if (previous)
        Object.defineProperty(window, 'scrollY', previous)
    }
  })
  it('l3：列表按锚点当前布局位置排序，而不是记录时的旧 y', () => {
    const passage = document.createElement('div')
    passage.className = 'passage-text'
    passage.setAttribute('data-article', 'news-0')
    const p0 = document.createElement('p')
    const p1 = document.createElement('p')
    passage.appendChild(p0)
    passage.appendChild(p1)
    document.body.appendChild(passage)
    const previous = Object.getOwnPropertyDescriptor(window, 'scrollY')
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    vi.spyOn(p0, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 140,
      height: 40,
      left: 0,
      right: 100,
      width: 100,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect)
    vi.spyOn(p1, 'getBoundingClientRect').mockReturnValue({
      top: 300,
      bottom: 340,
      height: 40,
      left: 0,
      right: 100,
      width: 100,
      x: 0,
      y: 300,
      toJSON: () => ({}),
    } as DOMRect)
    try {
      // A 记录时 y=1000（段落 0），B 记录时 y=500（段落 1）；当前布局下 A 在 40，B 在 220
      addPageBookmark('/reading/daily', 1000, { article: 'news-0', paragraph: 0, offset: 30 })
      addPageBookmark('/reading/daily', 500, { article: 'news-0', paragraph: 1, offset: 10 })
      expect(getPageBookmarks('/reading/daily').map(b => b.y)).toEqual([1000, 500])
    }
    finally {
      document.body.removeChild(passage)
      if (previous)
        Object.defineProperty(window, 'scrollY', previous)
    }
  })
})

describe('「＋ 书签」按钮（文章未加载时禁用，L1）', () => {
  async function mountBookmark(props: Record<string, unknown> = {}) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/:p(.*)*', component: PageBookmark },
      ],
    })
    await router.push('/grammar')
    await router.isReady()
    return mount(PageBookmark, {
      props,
      global: {
        plugins: [router],
      },
    })
  }

  it('入口页、选择页不显示书签按钮（那里已经加过书签的照常显示）', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/:p(.*)*', component: PageBookmark },
      ],
    })
    for (const path of [
      '/',
      '/study',
      '/study/learn',
      '/ielts',
    ]) {
      await router.push(path)
      const w = mount(PageBookmark, {
        global: {
          plugins: [router],
        },
      })
      expect(w.find('[aria-label="增加书签"]').exists()).toBe(false)
      w.unmount()
    }
  })

  it('addDisabled 时按钮禁用', async () => {
    const w = await mountBookmark({ addDisabled: true })
    expect(w.find('[aria-label="增加书签"]').attributes('disabled')).toBeDefined()
    w.unmount()
  })

  it('addDisabled 为 false 时按钮可用', async () => {
    const w = await mountBookmark({ addDisabled: false })
    expect(w.find('[aria-label="增加书签"]').attributes('disabled')).toBeUndefined()
    w.unmount()
  })
})

describe('回到顶部按钮（右下角）', () => {
  async function mountBookmark() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/:p(.*)*', component: PageBookmark },
      ],
    })
    await router.push('/grammar')
    await router.isReady()
    const w = mount(PageBookmark, {
      global: {
        plugins: [router],
      },
    })
    return w
  }
  function setScrollY(y: number) {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
    window.dispatchEvent(new Event('scroll'))
  }

  it('滚过 300px 才出现，没滚到不出现', async () => {
    const w = mountBookmark()
    const wrapper = await w
    expect(wrapper.find('[aria-label="回到顶部"]').exists()).toBe(false)
    setScrollY(500)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="回到顶部"]').exists()).toBe(true)
    setScrollY(100)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="回到顶部"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('点一下立刻回顶（不用动画），与书签跳转一致', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const wrapper = await mountBookmark()
    setScrollY(800)
    await wrapper.vm.$nextTick()
    await wrapper.find('[aria-label="回到顶部"]').trigger('click')
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
    scrollTo.mockRestore()
    wrapper.unmount()
  })

  it('书签收在面板里，点开才显示；右下角只有回到顶部', async () => {
    const wrapper = await mountBookmark()
    setScrollY(800)
    await wrapper.vm.$nextTick()
    addPageBookmark('/grammar', 1200)
    await wrapper.vm.$nextTick()
    const panel = wrapper.find('[data-bookmark-panel]')
    expect((panel.element as HTMLElement).style.display).toBe('none')
    await wrapper.find('[data-bookmark-toggle]').trigger('click')
    expect((panel.element as HTMLElement).style.display).toBe('')
    expect(panel.find('[aria-label="回到书签 1"]').exists()).toBe(true)
    expect(panel.find('[aria-label="回到顶部"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('登录迁移游客书签（Item 6/L11）', () => {
  beforeEach(() => {
    localStorage.clear()
    pageBookmarksState.value = {}
  })

  it('把本设备游客的书签按日期迁到账号名下，游客 scope 删掉', () => {
    const guest = 'device-123'
    const guestPath = `/reading/daily:${JSON.stringify(['2026-11-09', guest])}`
    addPageBookmark(guestPath, 1200)
    addPageBookmark(guestPath, 2400)
    expect(getPageBookmarks(guestPath)).toHaveLength(2)
    migrateGuestPageBookmarks(guest, 'alice')
    expect(getPageBookmarks(guestPath)).toHaveLength(0)
    const userPath = `/reading/daily:${JSON.stringify(['2026-11-09', 'alice'])}`
    expect(getPageBookmarks(userPath)).toHaveLength(2)
    expect(getPageBookmarks(userPath).map(b => b.y)).toEqual([1200, 2400])
    // 落盘了，刷新后还在
    reloadPageBookmarks()
    expect(getPageBookmarks(userPath)).toHaveLength(2)
  })

  it('账号下已有同一位置的书签时不重复迁', () => {
    const guest = 'device-123'
    const guestPath = `/reading/daily:${JSON.stringify(['2026-11-09', guest])}`
    const userPath = `/reading/daily:${JSON.stringify(['2026-11-09', 'alice'])}`
    addPageBookmark(userPath, 1200)
    addPageBookmark(guestPath, 1220)
    addPageBookmark(guestPath, 3000)
    migrateGuestPageBookmarks(guest, 'alice')
    const merged = getPageBookmarks(userPath)
    expect(merged.map(b => b.y)).toEqual([1200, 3000])
  })

  it('没有游客书签时什么都不做，别人的 scope 不动', () => {
    const otherPath = `/reading/daily:${JSON.stringify(['2026-11-09', 'bob'])}`
    addPageBookmark(otherPath, 900)
    migrateGuestPageBookmarks('device-123', 'alice')
    expect(getPageBookmarks(otherPath)).toHaveLength(1)
    expect(getPageBookmarks(`/reading/daily:${JSON.stringify(['2026-11-09', 'alice'])}`)).toHaveLength(0)
  })
})

describe('零高度段落跳转（Item 8）', () => {
  beforeEach(() => {
    localStorage.clear()
    pageBookmarksState.value = {}
  })

  /** 按给定的 rect（top/height）搭一个 .passage-text，段落按 :scope > p 取 */
  function passageWithRects(rects: Array<{ top: number, height: number }>) {
    const passage = document.createElement('div')
    passage.className = 'passage-text'
    passage.setAttribute('data-article', 'news-0')
    const ps = rects.map(() => {
      const p = document.createElement('p')
      passage.appendChild(p)
      return p
    })
    document.body.appendChild(passage)
    const previous = Object.getOwnPropertyDescriptor(window, 'scrollY')
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    ps.forEach((p, i) => {
      const { top, height } = rects[i]
      vi.spyOn(p, 'getBoundingClientRect').mockReturnValue({
        top,
        bottom: top + height,
        height,
        left: 0,
        right: 100,
        width: 100,
        x: 0,
        y: top,
        toJSON: () => ({}),
      } as DOMRect)
    })
    return {
      cleanup() {
        document.body.removeChild(passage)
        if (previous)
          Object.defineProperty(window, 'scrollY', previous)
      },
    }
  }

  it('锚点段落零高度（不渲染，rect 全 0）时跳到后面第一个有高度的段落，而不是回页顶', () => {
    // 段 0 高 100（top 0），段 1 不渲染（top 0、高 0），段 2 高 100（top 120）；书签锚在段 1
    const { cleanup } = passageWithRects([
      { top: 0, height: 100 },
      { top: 0, height: 0 },
      { top: 120, height: 100 },
    ])
    try {
      const item = {
        id: 'x',
        y: 50,
        createdAt: 0,
        anchor: { article: 'news-0', paragraph: 1, offset: 30 },
      }
      // 旧算法按段 1 算：0+0+min(30,0)-90 钳到 0（回页顶，错）；新算法用段 2：120-90=30
      expect(resolveBookmarkY(item)).toBe(30)
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      addPageBookmark('/reading/daily', 50, { article: 'news-0', paragraph: 1, offset: 30 })
      const id = getPageBookmarks('/reading/daily')[0].id
      expect(jumpToPageBookmark('/reading/daily', id)).toBe(true)
      expect(scrollTo).toHaveBeenCalledWith({ top: 30, behavior: 'instant' })
      scrollTo.mockRestore()
    }
    finally {
      cleanup()
    }
  })

  it('锚点段落零高度且后面没有有高度段落时往前找', () => {
    // 段 0 高 100（top 0），段 1 高 0（top 100），段 2 不渲染（top 0、高 0）；书签锚在段 2
    const { cleanup } = passageWithRects([
      { top: 0, height: 100 },
      { top: 100, height: 0 },
      { top: 0, height: 0 },
    ])
    try {
      const item = {
        id: 'x',
        y: 50,
        createdAt: 0,
        anchor: { article: 'news-0', paragraph: 2, offset: 0 },
      }
      // 往后没有，往前找到段 0，top 0，减 90 钳到 0
      expect(resolveBookmarkY(item)).toBe(0)
    }
    finally {
      cleanup()
    }
  })

  it('有高度的段落仍按原段落加 offset 算', () => {
    const { cleanup } = passageWithRects([
      { top: 0, height: 100 },
      { top: 100, height: 80 },
      { top: 180, height: 100 },
    ])
    try {
      const item = {
        id: 'x',
        y: 50,
        createdAt: 0,
        anchor: { article: 'news-0', paragraph: 1, offset: 30 },
      }
      // 段 1 top 100，offset 30，100+30-90=40
      expect(resolveBookmarkY(item)).toBe(40)
    }
    finally {
      cleanup()
    }
  })
})

describe('删最后一个旧书签的提示（Item 7）', () => {
  async function mountBookmark(props: Record<string, unknown> = {}) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/reading/daily', component: PageBookmark },
      ],
    })
    await router.push('/reading/daily')
    await router.isReady()
    return mount(PageBookmark, {
      props,
      global: {
        plugins: [router],
      },
    })
  }

  it('删最后一个旧书签时给一句提示并回到当前日期的书签', async () => {
    // 旧书签（无 scope，按路径存）+ 当前日期书签（有 scope）
    addPageBookmark('/reading/daily', 500)
    const scope = JSON.stringify(['2026-11-09', 'alice'])
    addPageBookmark(`/reading/daily:${scope}`, 1500)
    const w = await mountBookmark({ inline: true, scope })
    await w.vm.$nextTick()
    // 点“查看旧书签”切到旧书签列表
    const legacyBtn = w.findAll('button').find(b => b.text().includes('旧书签'))
    expect(legacyBtn?.exists()).toBe(true)
    await legacyBtn!.trigger('click')
    await w.vm.$nextTick()
    expect(w.text()).toContain('书签 1')
    // 删掉唯一的旧书签
    await w.find('[aria-label="删除书签 1"]').trigger('click')
    await w.vm.$nextTick()
    expect(w.text()).toContain('旧书签已删完，已回到当前日期的书签')
    // 列表已切回当前日期的书签
    expect(getPageBookmarks('/reading/daily')).toHaveLength(0)
    expect(getPageBookmarks(`/reading/daily:${scope}`)).toHaveLength(1)
    w.unmount()
  })

  it('删的不是最后一个旧书签时不提示', async () => {
    addPageBookmark('/reading/daily', 500)
    addPageBookmark('/reading/daily', 900)
    const scope = JSON.stringify(['2026-11-09', 'alice'])
    const w = await mountBookmark({ inline: true, scope })
    await w.vm.$nextTick()
    const legacyBtn = w.findAll('button').find(b => b.text().includes('旧书签'))
    await legacyBtn!.trigger('click')
    await w.vm.$nextTick()
    await w.find('[aria-label="删除书签 1"]').trigger('click')
    await w.vm.$nextTick()
    expect(w.text()).not.toContain('旧书签已删完')
    expect(getPageBookmarks('/reading/daily')).toHaveLength(1)
    w.unmount()
  })
})
