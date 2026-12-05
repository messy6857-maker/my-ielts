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

// inline：嵌进每日阅读页的阅读索引里（直接当它的 flex 孩子，贴着阅读 1/2/3，
// 有几个 pill 就自适应顶上去）；不 inline 时是全站右下角的固定按钮。
// contentKey：文章内容变化时 daily.vue 传入的新值（文章加载完成/换日期），
// 用于在 DOM 更新后刷新锚点书签的位置与百分比；addDisabled：文章未加载时禁用「＋ 书签」。
const props = withDefaults(defineProps<{ inline?: boolean, scope?: string, contentKey?: string, addDisabled?: boolean }>(), { inline: false })
const route = useRoute()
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
// 按钮放在同一列的最下面（即右下角），书签增减时整列自适应上下移动。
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
    : undefined)
  // 写入存储失败：书签没有加上，告诉用户，而不是先显示出来、过后又消失
  if (added === false)
    notice.value = '书签保存失败（可能是浏览器存储空间不足），请稍后重试'
}
function onJump(id: string) {
  notice.value = ''
  jumpFailed.value = !jumpToPageBookmark(bookmarkPath.value, id)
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
  <div
    v-if="visible"
    :class="props.inline
      ? 'flex flex-col items-end gap-2'
      : 'fixed bottom-4 right-3 z-40 flex flex-col items-end gap-2 sm:bottom-6 sm:right-6'"
  >
    <p v-if="jumpFailed" role="status" class="rounded bg-white px-2 py-1 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      当前文章未加载或原段落已变更
    </p>
    <p v-if="notice" role="status" class="rounded bg-white px-2 py-1 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      {{ notice }}
    </p>
    <button
      v-if="hasLegacy"
      type="button"
      class="rounded bg-white px-2 py-1 text-xs text-gray-600 shadow dark:bg-gray-800 dark:text-gray-300"
      :aria-expanded="showLegacy"
      @click="showLegacy = !showLegacy; jumpFailed = false"
    >
      {{ showLegacy ? '返回当前日期书签' : '查看旧书签（日期未知）' }}
    </button>
    <div
      v-for="(bm, i) in bookmarks"
      :key="bm.id"
      class="relative"
    >
      <button
        type="button"
        class="border border-gray-200 rounded-full bg-white/90 px-3.5 py-1.5 text-xs text-gray-600 font-medium shadow-md backdrop-blur transition-colors dark:border-gray-700 hover:border-primary-300 dark:bg-gray-800/90 hover:bg-primary-50 dark:text-gray-300 hover:text-primary-700 dark:hover:border-primary-500/60 dark:hover:bg-primary-500/15 dark:hover:text-primary-300"
        :title="`回到书签 ${i + 1}（页面 ${bookmarkPercent(bm)}% 处）`"
        :aria-label="`回到书签 ${i + 1}`"
        @click="onJump(bm.id)"
      >
        <i class="i-ph-bookmark-simple-fill mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" /><span class="hidden sm:inline">书签</span> {{ i + 1 }}<span class="hidden sm:inline"> · {{ bookmarkPercent(bm) }}%</span>
      </button>
      <button
        type="button"
        class="absolute h-5 w-5 flex items-center justify-center rounded-full bg-gray-500 text-xs text-white leading-none shadow -right-2 -top-2 hover:bg-red-500"
        title="删除这个书签"
        :aria-label="`删除书签 ${i + 1}`"
        @click="onRemove(bm.id)"
      >
        ×
      </button>
    </div>
    <button
      type="button"
      class="h-10 w-10 flex items-center justify-center gap-1 border border-gray-200 rounded-full bg-white/90 text-sm text-gray-600 font-medium shadow-md backdrop-blur transition sm:h-auto sm:w-auto disabled:cursor-not-allowed dark:border-gray-700 hover:border-primary-300 dark:bg-gray-800/90 sm:px-3.5 sm:py-2 dark:text-gray-300 hover:text-primary-700 disabled:opacity-50 dark:hover:border-primary-500/60 dark:hover:text-primary-300"
      :title="props.addDisabled ? '文章加载中，加载完成后再加书签' : '在当前位置增加一个书签'"
      aria-label="增加书签"
      :disabled="props.addDisabled"
      @click="onAdd"
    >
      <i class="i-ph-bookmark-simple-duotone text-base" aria-hidden="true" /><span class="hidden sm:inline">书签</span>
    </button>
    <button
      v-if="showBackToTop"
      type="button"
      class="h-10 w-10 flex items-center justify-center gap-1 border border-gray-200 rounded-full bg-white/90 text-sm text-gray-600 font-medium shadow-md backdrop-blur transition sm:h-auto sm:w-auto dark:border-gray-700 hover:border-primary-300 dark:bg-gray-800/90 sm:px-3.5 sm:py-2 dark:text-gray-300 hover:text-primary-700 dark:hover:border-primary-500/60 dark:hover:text-primary-300"
      title="回到页面顶部"
      aria-label="回到顶部"
      @click="backToTop"
    >
      <i class="i-ph-arrow-up" aria-hidden="true" /><span class="hidden sm:inline">顶部</span>
    </button>
  </div>
</template>
