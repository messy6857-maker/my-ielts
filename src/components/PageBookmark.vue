<script setup lang="ts">
import type { PageBookmarkItem } from '../composables/usePageBookmark'
import {
  addPageBookmark,
  getPageBookmarks,
  jumpToPageBookmark,
  readingBookmarkAnchor,
  removePageBookmark,
  resolveBookmarkY,
} from '../composables/usePageBookmark'

// 书签收在页头的一个按钮里，点开才看到列表，不挡正文；右下角只留“回到顶部”。
// inline：每日阅读页自己放的那一份（带日期和账号 scope），全站那份在该页不显示。
// beforeJump：跳转前让页面先显示书签所在的文章；articleTitles：列表里显示书签属于哪篇。
// contentKey：文章内容变化时 daily.vue 传入的新值（文章加载完成/换日期），
// 用于在 DOM 更新后刷新锚点书签的位置与百分比；addDisabled：文章未加载时禁用「＋ 书签」。
const props = withDefaults(defineProps<{ inline?: boolean, scope?: string, contentKey?: string, addDisabled?: boolean, article?: string, articleTitles?: Record<string, string>, beforeJump?: (article: string) => unknown }>(), { inline: false })
const route = useRoute()
// 页头先于页面挂载；单独挂载（没有页头）时原地显示
const slot = document.querySelector('#header-tools')
const open = ref(false)
const root = ref<HTMLElement | null>(null)
onClickOutside(root, () => {
  open.value = false
})
onKeyStroke('Escape', () => {
  open.value = false
})
watch(() => route.path, () => {
  open.value = false
})
const path = computed(() => route.path)
// 模考页不显示：考试页右下角已有“原文”按钮，且考试时不需要书签
const hidden = computed(() => path.value.startsWith('/mock'))
// 入口页、选择页很短，用不上书签：不显示（这些页已经加过书签的照常显示，方便删掉）
const SHORT_PAGES = new Set([
  '/',
  '/study',
  '/study/learn',
  '/study/review',
  '/study/spell',
  '/study/lists',
  '/game',
  '/ielts',
  '/mistakes',
  '/settings',
  '/stats',
  '/login',
])
// 固定版在每日阅读页不显示（那页由 daily.vue 内嵌一份，免得出现两个）
const visible = computed(() => {
  if (hidden.value)
    return false
  if (props.inline)
    return true
  if (SHORT_PAGES.has(path.value) && getPageBookmarks(path.value).length === 0)
    return false
  return path.value !== '/reading/daily'
})
// 按位置从上到下排，书签 1 在最上面
const scopedPath = computed(() => props.scope
  ? `${path.value}:${props.scope}`
  : path.value)
const showLegacy = ref(false)
const hasLegacy = computed(() => !!props.scope && getPageBookmarks(path.value).length > 0)
const bookmarkPath = computed(() => showLegacy.value && hasLegacy.value
  ? path.value
  : scopedPath.value)
// L3：锚点书签的位置按当前布局解析（resolveBookmarkY 读 DOM），布局变化时需重算。
// contentKey 变化（文章加载/换日期）与窗口 resize 时 bump，flush 'post' 保证 DOM 已更新。
const layoutTick = ref(0)
watch(() => props.contentKey, () => {
  layoutTick.value++
}, { flush: 'post' })
const bookmarks = computed(() => {
  // 显式依赖 layoutTick：文章加载/换日期/resize 后 bump，触发重算锚点位置
  const tick = layoutTick.value
  return tick >= 0
    ? getPageBookmarks(bookmarkPath.value)
    : []
})
const jumpFailed = ref(false)
// Item 7：删最后一个旧书签时列表静默切回当前日期书签的提示（与 jumpFailed 同样式，
// 下一次操作时清掉）。
const notice = ref('')
watch(scopedPath, () => {
  showLegacy.value = false
  jumpFailed.value = false
  notice.value = ''
})

/** 该书签在页面里的进度（方便区分几个书签都在哪）；锚点书签按当前布局下的位置算 */
function bookmarkPercent(item: PageBookmarkItem): number {
  const y = resolveBookmarkY(item)
  const max = document.documentElement.scrollHeight - window.innerHeight
  if (max <= 0)
    return 0
  return Math.min(100, Math.max(0, Math.round((y / max) * 100)))
}
// 回到顶部：滚过 300px 才出现，点一下立刻回顶（跟书签跳转一样不用动画）
const showBackToTop = ref(false)
function updateBackToTop() {
  showBackToTop.value = window.scrollY > 300
}
function backToTop() {
  window.scrollTo({ top: 0, behavior: 'instant' })
}
onMounted(() => {
  updateBackToTop()
  window.addEventListener('scroll', updateBackToTop, { passive: true })
  // L3：窗口 resize 会改变段落位置，重算锚点书签的百分比与排序
  window.addEventListener('resize', bumpLayoutTick)
})
onUnmounted(() => {
  window.removeEventListener('scroll', updateBackToTop)
  window.removeEventListener('resize', bumpLayoutTick)
})
function bumpLayoutTick() {
  layoutTick.value++
}
function onAdd() {
  showLegacy.value = false
  jumpFailed.value = false
  notice.value = ''
  const added = addPageBookmark(scopedPath.value, window.scrollY, props.scope
    ? readingBookmarkAnchor()
    : undefined, props.article)
  // 写入存储失败：书签没有加上，告诉用户，而不是先显示出来、过后又消失
  if (added === false)
    notice.value = '书签保存失败（可能是浏览器存储空间不足），请稍后重试'
}
async function onJump(item: PageBookmarkItem) {
  notice.value = ''
  const article = item.anchor?.article ?? item.article
  if (article && props.beforeJump) {
    props.beforeJump(article)
    await nextTick()
  }
  jumpFailed.value = !jumpToPageBookmark(bookmarkPath.value, item.id)
  if (!jumpFailed.value)
    open.value = false
}
/** 书签属于哪篇文章（每日阅读）；别的页面显示在页面百分之几 */
function bookmarkLabel(item: PageBookmarkItem): string {
  const article = item.anchor?.article ?? item.article
  return (article && props.articleTitles?.[article]) || `页面 ${bookmarkPercent(item)}% 处`
}
function onRemove(id: string) {
  jumpFailed.value = false
  notice.value = ''
  // Item 7：删最后一个旧书签时列表会静默切回当前日期的书签（hasLegacy 变 false，
  // bookmarkPath 自动变回 scoped），用户不知道发生了什么。删完给一句提示。
  const viewingLegacy = showLegacy.value && hasLegacy.value
  const legacyCount = viewingLegacy
    ? getPageBookmarks(path.value).length
    : 0
  if (!removePageBookmark(bookmarkPath.value, id)) {
    notice.value = '书签已删除，但没能保存到浏览器（可能存储空间不足），刷新页面后可能还会出现'
    return
  }
  if (viewingLegacy && legacyCount <= 1) {
    showLegacy.value = false
    notice.value = '旧书签已删完，已回到当前日期的书签'
  }
}
</script>

<template>
  <Teleport v-if="visible" :to="slot ?? 'body'" :disabled="!slot">
    <div ref="root">
      <button
        type="button"
        class="relative icon-btn"
        title="书签"
        aria-label="书签"
        :aria-expanded="open"
        data-bookmark-toggle
        @click="open = !open"
      >
        <i class="text-lg" :class="bookmarks.length ? 'i-ph-bookmark-simple-fill text-primary-500' : 'i-ph-bookmark-simple'" aria-hidden="true" />
        <span v-if="bookmarks.length" class="absolute right-0.5 top-0.5 rounded-full bg-primary-600 px-1 text-[10px] text-white font-bold leading-4">{{ bookmarks.length }}</span>
      </button>
      <div
        v-show="open"
        class="absolute right-2 top-16 mt-1 max-h-[60vh] w-72 overflow-y-auto border border-gray-200 rounded-xl bg-white p-3 text-sm shadow-xl dark:border-gray-700 dark:bg-gray-800"
        data-bookmark-panel
      >
        <p v-if="jumpFailed" role="status" class="mb-2 text-xs text-gray-600 dark:text-gray-300">
          当前文章未加载或原段落已变更
        </p>
        <p v-if="notice" role="status" class="mb-2 text-xs text-gray-600 dark:text-gray-300">
          {{ notice }}
        </p>
        <p v-if="!bookmarks.length" class="mb-2 text-xs text-gray-500 dark:text-gray-400">
          还没有书签。记下现在读到的位置，下次可以直接跳回来。
        </p>
        <ul v-else class="mb-2 space-y-1">
          <li v-for="(bm, i) in bookmarks" :key="bm.id" class="flex items-center gap-1">
            <button
              type="button"
              class="min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700/60"
              :title="`回到书签 ${i + 1}`"
              :aria-label="`回到书签 ${i + 1}`"
              @click="onJump(bm)"
            >
              <span class="block truncate">书签 {{ i + 1 }} · {{ bookmarkLabel(bm) }}</span>
            </button>
            <button
              type="button"
              class="icon-btn hover:text-red-600"
              title="删除这个书签"
              :aria-label="`删除书签 ${i + 1}`"
              @click.stop="onRemove(bm.id)"
            >
              <i class="i-ph-x" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <button
          type="button"
          class="w-full btn-secondary px-3 py-1.5"
          :title="props.addDisabled ? '文章加载中，加载完成后再加书签' : '在当前位置增加一个书签'"
          aria-label="增加书签"
          :disabled="props.addDisabled"
          @click="onAdd"
        >
          <i class="i-ph-plus" aria-hidden="true" />在当前位置加书签
        </button>
        <button
          v-if="hasLegacy"
          type="button"
          class="mt-2 text-xs text-gray-500 underline dark:text-gray-400"
          :aria-expanded="showLegacy"
          @click="showLegacy = !showLegacy; jumpFailed = false"
        >
          {{ showLegacy ? '返回当前日期书签' : '查看旧书签（日期未知）' }}
        </button>
      </div>
    </div>
  </Teleport>
  <button
    v-if="visible && showBackToTop"
    type="button"
    class="fixed bottom-18 right-3 z-20 h-10 w-10 flex items-center justify-center border border-gray-200 rounded-full bg-white/90 text-gray-600 shadow-md backdrop-blur transition lg:bottom-6 lg:right-6 dark:border-gray-700 hover:border-primary-300 dark:bg-gray-800/90 dark:text-gray-300 hover:text-primary-700 dark:hover:text-primary-300"
    title="回到页面顶部"
    aria-label="回到顶部"
    @click="backToTop"
  >
    <i class="i-ph-arrow-up" aria-hidden="true" />
  </button>
</template>
