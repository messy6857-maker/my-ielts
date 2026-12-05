<script setup lang="ts">
import PageBookmark from '../../components/PageBookmark.vue'

import TextHighlights from '../../components/TextHighlights.vue'
import { getToken } from '../../composables/syncClient'
import { useAddToList } from '../../composables/useAddToList'
import { speechLanguage } from '../../composables/useAudioGroup'
import { useAuth } from '../../composables/useAuth'
import { adoptLegacyGuestPageBookmarks, migrateGuestPageBookmarks } from '../../composables/usePageBookmark'
import { stopAllAudio } from '../../composables/useSingleAudio'
import { getDeviceId } from '../../composables/useStudyTimer'
import { useWordLookupPopup } from '../../composables/useWordLookupPopup'
import { SYNC_API_BASE } from '../../sync-config'
import { markDailyReadingDone } from '../../utils/dailyReadingDone'
import { wordPhonetics } from '../vocabulary/wordPhonetics'
import indexData from './daily/index.json'

const { currentUser } = useAuth()
// L11：游客没有账号，用设备 id 区分（同一设备先后两位游客仍共享，localStorage 本来就是设备级的；
// 不同设备/浏览器互不干扰）。Item 6：登录后把本设备游客的书签迁到账号名下（见下方 watch/onMounted），
// 免得游客时期记的书签登录后看不见；迁移按日期合并去重。
const guestId = getDeviceId()
// 旧版游客书签（scope 里账号是 null）并入本设备游客，否则看不见
adoptLegacyGuestPageBookmarks(guestId)

interface WordNote {
  word: string
  pos: string
  meaning: string
}

interface Question {
  q: string
  options: string[]
  answer: number
}

interface Reading {
  title: string
  source?: string
  basedOn?: string[]
  passage: string
  notes: WordNote[]
  questions: Question[]
}

interface DailyData {
  date: string
  newsReadings: Reading[]
}

// 加载所有日期数据（构建时打包）
const modules = import.meta.glob('./daily/[0-9]*.json', {
  eager: false,
}) as Record<string, () => Promise<{ default: DailyData }>>

const dates = computed(() => {
  const list = (indexData.dates as string[]).filter(
    d => modules[`./daily/${d}.json`],
  )
  return [...list].sort().reverse()
})

const selectedDate = ref(dates.value[0] ?? '')
const daily = ref<DailyData | null>(null)
const dailyLoading = ref(false)
const dailyLoadError = ref(false)
let dailySequence = 0
async function loadDaily() {
  const sequence = ++dailySequence
  daily.value = null
  dailyLoading.value = true
  dailyLoadError.value = false
  try {
    const data = await modules[`./daily/${selectedDate.value}.json`]?.()
    if (sequence === dailySequence)
      daily.value = data?.default ?? null
  }
  catch {
    if (sequence === dailySequence)
      dailyLoadError.value = true
  }
  finally {
    if (sequence === dailySequence)
      dailyLoading.value = false
  }
}
watch(selectedDate, loadDaily, { immediate: true })

// 当前账号的词汇阅读：从后端按 JWT 取，只能拿到自己的
const myVocabReading = ref<Reading | null>(null)
const vocabLoading = ref(false)
const vocabError = ref(false)
// 请求序号：快速切日期时，旧日期的慢响应不覆盖新日期
let vocabReqSeq = 0
let vocabController: AbortController | null = null
async function loadMyVocabReading() {
  const seq = ++vocabReqSeq
  vocabController?.abort()
  vocabController = new AbortController()
  myVocabReading.value = null
  vocabError.value = false
  vocabLoading.value = false
  const owner = currentUser.value
  const t = getToken(owner)
  if (!currentUser.value || !t || !selectedDate.value)
    return
  vocabLoading.value = true
  try {
    const resp = await fetch(
      `${SYNC_API_BASE}/daily-reading?date=${selectedDate.value}`,
      {
        headers: { Authorization: `Bearer ${t}` },
        signal: vocabController.signal,
      },
    )
    if (
      seq !== vocabReqSeq
      || owner !== currentUser.value
      || t !== getToken(owner)
    ) {
      return
    }
    if (!resp.ok)
      throw new Error(`HTTP ${resp.status}`)
    const data = await resp.json()
    if (
      seq !== vocabReqSeq
      || owner !== currentUser.value
      || t !== getToken(owner)
    ) {
      return
    }
    if (
      data.ok
      && data.reading
      && typeof data.reading.title === 'string'
      && typeof data.reading.passage === 'string'
      && Array.isArray(data.reading.notes)
      && Array.isArray(data.reading.questions)
      && data.reading.notes.every(
        (n: WordNote) =>
          n
          && typeof n.word === 'string'
          && typeof n.meaning === 'string'
          && typeof n.pos === 'string',
      )
      && data.reading.questions.every(
        (q: Question) =>
          q
          && typeof q.q === 'string'
          && Array.isArray(q.options)
          && q.options.every(o => typeof o === 'string')
          && Number.isInteger(q.answer)
          && q.answer >= 0
          && q.answer < q.options.length,
      )
    ) {
      myVocabReading.value = data.reading
    }
    // 校验失败不是“无阅读”：后端结构损坏时与 HTTP 失败同态，走加载失败分支；
    // 只有 ok:true 且 reading:null 才是真正无阅读，仍落入“暂无”分支。
    else if (seq === vocabReqSeq && !(data.ok && data.reading === null)) {
      vocabError.value = true
    }
  }
  catch {
    // 只有最新请求才置失败态，旧请求的失败不干扰新日期
    if (seq === vocabReqSeq)
      vocabError.value = true
  }
  finally {
    if (seq === vocabReqSeq)
      vocabLoading.value = false
  }
}
watch([selectedDate, currentUser], loadMyVocabReading, { immediate: true })
onUnmounted(() => {
  vocabReqSeq++
  vocabController?.abort()
})

// 生词注释：点击展开/收起中文（复用自测卡片的彩色样式）
const dotColors = [
  'bg-blue-500',
  'bg-purple-500',
  'bg-pink-500',
  'bg-orange-500',
  'bg-teal-500',
  'bg-indigo-500',
]
const textColors = [
  'text-blue-600 dark:text-blue-400',
  'text-purple-600 dark:text-purple-400',
  'text-pink-600 dark:text-pink-400',
  'text-orange-600 dark:text-orange-400',
  'text-teal-600 dark:text-teal-400',
  'text-indigo-600 dark:text-indigo-400',
]
// 生词送进“我的词表”，之后在背单词里练（阅读页本身不做练习）
const wordList = useAddToList()
function addNote(n: WordNote) {
  wordList.add({
    word: n.word.trim(),
    meaning: n.meaning,
    pos: n.pos,
    synonyms: [],
  })
}
const expandedNotes = ref(new Set<string>())
function toggleNote(key: string) {
  if (expandedNotes.value.has(key))
    expandedNotes.value.delete(key)
  else expandedNotes.value.add(key)
}

// 选择题：记录每题所选选项
const answers = ref<Record<string, number>>({})
function selectOption(key: string, idx: number) {
  // 已作答后不允许更改
  if (key in answers.value)
    return
  answers.value[key] = idx
  // 首页“今天学什么”清单：做了一题就算读过这一天的文章
  markDailyReadingDone(selectedDate.value, currentUser.value)
}
function optionClass(
  articleKey: string,
  qIdx: number,
  optIdx: number,
  correctIdx: number,
) {
  const key = `${articleKey}-${qIdx}`
  const chosen = answers.value[key]
  const base
    = 'option-btn flex w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm leading-6 transition-colors '
  if (chosen === undefined) {
    return `${
      base
    }border-gray-200 bg-white text-gray-700 hover:border-primary-300 hover:bg-primary-50/60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-primary-500/50 dark:hover:bg-primary-500/10`
  }
  if (optIdx === correctIdx) {
    return `${
      base
    }fx-pop is-correct border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/70 dark:bg-emerald-500/15 dark:text-emerald-200`
  }
  if (optIdx === chosen) {
    return `${
      base
    }fx-shake is-wrong border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-500/70 dark:bg-rose-500/15 dark:text-rose-200`
  }
  return `${
    base
  }border-gray-200 bg-white opacity-60 dark:border-gray-700 dark:bg-gray-800`
}

watch(selectedDate, () => {
  expandedNotes.value = new Set()
  answers.value = {}
})
watch(currentUser, (user) => {
  // Public news answers remain valid. Private reading changes with owner.
  const privatePrefix = `${selectedDate.value}-vocab-`
  answers.value = Object.fromEntries(
    Object.entries(answers.value).filter(([key]) => !key.startsWith(privatePrefix)),
  )
  expandedNotes.value = new Set(
    [...expandedNotes.value].filter(key => !key.startsWith(privatePrefix)),
  )
  // Item 6/L11：登录后把本设备游客的书签迁到账号名下（按日期合并去重）；
  // 没有游客书签时是空操作。
  if (user)
    migrateGuestPageBookmarks(guestId, user)
}, { flush: 'sync' })

// 右下角阅读索引：点击直接跳到对应文章（词汇阅读 + 热点阅读按顺序编号）
const readingIndex = computed(() => {
  const items: { id: string, label: string }[] = []
  if (myVocabReading.value)
    items.push({ id: 'reading-vocab', label: '阅读1' })
  const n = daily.value?.newsReadings.length ?? 0
  for (let i = 0; i < n; i++)
    items.push({ id: `reading-news-${i}`, label: `阅读${items.length + 1}` })
  return items
})
// 顶部“今天的内容”目录：每篇文章的标题、词数、预计阅读时间和题数
function wordCount(text: string) {
  return text.trim()
    ? text.trim().split(/\s+/).length
    : 0
}
function readMinutes(text: string) {
  return Math.max(1, Math.round(wordCount(text) / 180))
}
const contents = computed(() => {
  const items: { id: string, kind: 'vocab' | 'news', title: string, words: number, minutes: number, questions: number }[] = []
  const v = myVocabReading.value
  if (v) {
    items.push({
      id: 'reading-vocab',
      kind: 'vocab',
      title: v.title,
      words: wordCount(v.passage),
      minutes: readMinutes(v.passage),
      questions: v.questions.length,
    })
  }
  daily.value?.newsReadings.forEach((art, i) => {
    items.push({
      id: `reading-news-${i}`,
      kind: 'news',
      title: art.title,
      words: wordCount(art.passage),
      minutes: readMinutes(art.passage),
      questions: art.questions.length,
    })
  })
  return items
})
function answeredCount(prefix: string, total: number) {
  let n = 0
  for (let i = 0; i < total; i++) {
    if (`${prefix}-${i}` in answers.value)
      n++
  }
  return n
}
function jumpTo(id: string) {
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: 'instant', block: 'start' })
}

// 词汇注释：音标 + 朗读
function phoneticOf(word: string): string {
  return wordPhonetics[word.toLowerCase().trim()] ?? ''
}
function speak(word: string) {
  try {
    stopAllAudio()
    const synth = window.speechSynthesis
    synth.cancel()
    const u = new SpeechSynthesisUtterance(word)
    u.lang = speechLanguage()
    u.rate = 0.85
    synth.speak(u)
  }
  catch {
    // 不支持的浏览器静默忽略
  }
}

// 点词查义 / 选中翻译：单词旁边的浮动翻译卡片（卡片本身在 useWordLookupPopup 里）
const {
  translatePopup,
  translatePopupEl,
  popupStyle,
  addPopupWord,
  closeTranslatePopup,
  runAITranslate,
  openWordPopup,
  openSelectionPopup,
  wordAtPoint,
  cancelPendingLookup,
} = useWordLookupPopup({
  phoneticOf,
  addWord: entry => wordList.add({ ...entry, synonyms: [] }),
})

function onPassageClick(e: MouseEvent, notes: WordNote[]) {
  // 有选区时不处理点词（选区走翻译分支）
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed)
    return
  const hit = wordAtPoint(e.clientX, e.clientY)
  if (!hit)
    return
  openWordPopup(hit.word, notes, hit.rect)
}

/** 选区所在文章的注释（双击选词时也要先查文章注释）。 */
function articleNotesForNode(node: Node | null): WordNote[] {
  const el = node instanceof Element
    ? node
    : node?.parentElement
  const container = el?.closest?.('[data-article]')
  const key = container?.getAttribute('data-article') ?? ''
  if (key === 'vocab')
    return myVocabReading.value?.notes ?? []
  if (key.startsWith('news-')) {
    const idx = Number(key.slice(5))
    return daily.value?.newsReadings[idx]?.notes ?? []
  }
  return []
}

let selectionTimer: ReturnType<typeof setTimeout> | null = null
watch([selectedDate, currentUser], () => {
  if (selectionTimer)
    clearTimeout(selectionTimer)
  selectionTimer = null
  closeTranslatePopup()
}, { flush: 'sync' })

function onSelectionChange() {
  if (selectionTimer)
    clearTimeout(selectionTimer)
  selectionTimer = setTimeout(() => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed)
      return
    const text = sel.toString().trim()
    if (text.length < 2 || text.length > 2000)
      return
    // 只处理正文选区（不含注释列表/题目）
    const anchor = sel.anchorNode
    if (!anchor)
      return
    const el = anchor instanceof Element
      ? anchor
      : anchor.parentElement
    const passage = el?.closest('.passage-text')
    const range = sel.rangeCount > 0
      ? sel.getRangeAt(0)
      : null
    if (!passage || !range || !passage.contains(range.commonAncestorContainer))
      return
    const rect = range?.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0))
      return
    // 单词选区（双击）直接给释义，不用再点翻译
    if (/^[A-Z]+(?:'[A-Z]+)?$/i.test(text)) {
      openWordPopup(text, articleNotesForNode(anchor), rect)
      return
    }
    openSelectionPopup(text, rect)
  }, 400)
}

/** 点在卡片外就关掉（点在正文单词上时，onPassageClick 会紧接着打开新卡片）。 */
function onDocumentClickCapture(e: MouseEvent) {
  if (!translatePopup.value)
    return
  const el = translatePopupEl.value
  if (el && el.contains(e.target as Node))
    return
  closeTranslatePopup()
}
/** 滚动后锚点单词移位，卡片跟着关掉（卡片内滚动不关）。 */
function onWindowScroll(e: Event) {
  if (!translatePopup.value)
    return
  const el = translatePopupEl.value
  if (el && el.contains(e.target as Node))
    return
  closeTranslatePopup()
}

onMounted(() => {
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('click', onDocumentClickCapture, true)
  window.addEventListener('scroll', onWindowScroll, { capture: true, passive: true })
  // Item 6/L11：已登录进页时也迁一次（补迁上次游客时期留下的书签）；没有游客书签时是空操作。
  if (currentUser.value)
    migrateGuestPageBookmarks(guestId, currentUser.value)
})
onUnmounted(() => {
  document.removeEventListener('selectionchange', onSelectionChange)
  document.removeEventListener('click', onDocumentClickCapture, true)
  window.removeEventListener('scroll', onWindowScroll, true)
  if (selectionTimer)
    clearTimeout(selectionTimer)
  cancelPendingLookup()
})

function paragraphs(passage: string): string[] {
  return passage
    .split('\n\n')
    .map(p => p.trim())
    .filter(Boolean)
}
</script>

<template>
  <p v-if="dailyLoadError" class="m-4 text-amber-700" role="alert">
    文章加载失败。<button @click="loadDaily">
      重试
    </button>
  </p>
  <p v-if="dailyLoading" class="m-4" role="status">
    正在加载文章…
  </p>
  <div class="page-narrow pb-20 sm:pb-0">
    <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 class="page-title">
          每日阅读
        </h2>
        <p class="page-desc">
          每天早上更新：按你昨天学过的单词写的词汇阅读，加上热点新闻精读。
        </p>
      </div>
      <div v-if="dates.length" class="flex items-center gap-2">
        <label
          for="daily-date"
          class="inline-flex items-center gap-1.5 text-sm text-gray-500 font-medium dark:text-gray-400"
        ><i class="i-ph-calendar-blank-duotone text-base" aria-hidden="true" />日期</label>
        <select
          id="daily-date"
          v-model="selectedDate"
          class="field py-1.5"
        >
          <option v-for="d in dates" :key="d" :value="d">
            {{ d }}
          </option>
        </select>
      </div>
    </div>

    <!-- 无数据 -->
    <div
      v-if="dates.length === 0"
      class="card p-12 text-center"
    >
      <p class="mb-4 text-4xl text-primary-400">
        <i class="i-ph-moon-stars-duotone inline-block" aria-hidden="true" />
      </p>
      <p class="text-lg text-gray-600 dark:text-gray-300">
        暂无每日阅读，明早8点见
      </p>
    </div>

    <template v-else>
      <template v-if="daily">
        <!-- 今天的内容：目录 -->
        <nav v-if="contents.length" class="mb-8 card p-4 sm:p-5" aria-label="今天的内容" data-daily-contents>
          <p class="mb-3 section-label">
            今天的内容 · {{ contents.length }} 篇
          </p>
          <ul class="space-y-1">
            <li v-for="c in contents" :key="c.id">
              <button
                type="button"
                class="group w-full flex items-center gap-3 rounded-lg px-2 py-2 text-left transition -mx-2 hover:bg-gray-50 dark:hover:bg-gray-700/40"
                @click="jumpTo(c.id)"
              >
                <span class="tile h-9 w-9 rounded-lg text-lg" :class="c.kind === 'vocab' ? 'tile-blue' : 'tile-amber'" aria-hidden="true">
                  <i :class="c.kind === 'vocab' ? 'i-ph-book-open-text-duotone' : 'i-ph-newspaper-duotone'" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm text-gray-900 font-medium dark:text-white group-hover:text-primary-700 dark:group-hover:text-primary-300">{{ c.title }}</span>
                  <span class="block text-xs text-gray-500 dark:text-gray-400">
                    {{ c.kind === 'vocab' ? '词汇阅读' : '热点阅读' }} · {{ c.words }} 词 · 约 {{ c.minutes }} 分钟<template v-if="c.questions"> · {{ c.questions }} 道题</template>
                  </span>
                </span>
                <i class="i-ph-arrow-down shrink-0 text-gray-300 transition dark:text-gray-600 group-hover:text-primary-500" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </nav>

        <!-- 第一部分：词汇阅读（按账号个性化；游客不显示） -->
        <section v-if="myVocabReading" class="mb-8">
          <h3 class="mb-4 flex items-center gap-2 text-lg text-gray-900 font-bold dark:text-white">
            <span class="tile h-8 w-8 tile-blue text-lg" aria-hidden="true"><i class="i-ph-book-open-text-duotone" /></span>
            词汇阅读
            <span
              class="text-sm text-gray-500 font-normal dark:text-gray-400"
            >基于你昨天学过的单词</span>
          </h3>
          <article
            id="reading-vocab"
            class="scroll-mt-20 card p-5 sm:p-8"
          >
            <h4 class="article-title mb-2">
              {{ myVocabReading.title }}
            </h4>
            <p class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400 dark:text-gray-500">
              <span class="inline-flex items-center gap-1"><i class="i-ph-clock" aria-hidden="true" />约 {{ readMinutes(myVocabReading.passage) }} 分钟</span>
              <span>{{ wordCount(myVocabReading.passage) }} 词</span>
              <span v-if="myVocabReading.questions.length">{{ myVocabReading.questions.length }} 道题</span>
            </p>
            <p class="mb-3 text-xs text-gray-400 dark:text-gray-500">
              <i class="i-ph-lightbulb-duotone mr-1 inline-block align-[-2px] text-amber-500" aria-hidden="true" />点单词查中文意思，选中一句话可以翻译
            </p>
            <div
              v-if="myVocabReading.basedOn?.length"
              class="mb-4 flex flex-wrap gap-2"
            >
              <span
                v-for="w in myVocabReading.basedOn"
                :key="w"
                class="rounded-full bg-primary-50 px-3 py-1 text-xs text-primary-700 font-medium ring-1 ring-primary-100 dark:bg-primary-500/15 dark:text-primary-300 dark:ring-primary-500/20"
              >
                {{ w }}
              </span>
            </div>
            <div
              class="passage-text article-body mb-6 space-y-5"
              data-article="vocab"
              @click="onPassageClick($event, myVocabReading.notes)"
            >
              <p v-for="(p, i) in paragraphs(myVocabReading.passage)" :key="i">
                <TextHighlights
                  :text="p"
                  :words="myVocabReading.notes.map((n) => n.word)"
                  :colors="textColors"
                />
              </p>
            </div>

            <!-- 生词注释 -->
            <div
              v-if="myVocabReading.notes.length"
              class="mb-6 rounded-xl bg-gray-50 p-4 dark:bg-gray-900/40 sm:p-5"
            >
              <p
                class="mb-3 flex flex-wrap items-center gap-x-1 text-sm text-gray-800 font-semibold dark:text-gray-200"
              >
                <i class="i-ph-bookmarks-simple-duotone text-base text-primary-500" aria-hidden="true" />生词注释
                <span class="text-gray-400 font-normal">（点击单词查看中文）</span>
                <select
                  v-if="wordList.lists.value.length > 1"
                  :value="wordList.target.value"
                  aria-label="加到哪个词表"
                  title="点“＋ 词表”时加到这个词表"
                  class="ml-auto field px-2 py-1 text-xs font-normal"
                  @change="wordList.choose(($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="l in wordList.lists.value" :key="l.id" :value="l.id">
                    加到：{{ l.name }}
                  </option>
                </select>
              </p>
              <ul class="grid gap-2 sm:grid-cols-2">
                <li
                  v-for="(n, i) in myVocabReading.notes"
                  :key="i"
                  class="rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-gray-100 dark:bg-gray-800 dark:ring-gray-700/60"
                >
                  <span
                    class="mr-1.5 inline-block h-2 w-2 rounded-full"
                    :class="dotColors[i % dotColors.length]"
                  />
                  <button
                    class="font-bold underline underline-offset-2 decoration-dotted"
                    :class="textColors[i % textColors.length]"
                    @click="toggleNote(`${selectedDate}-vocab-${i}`)"
                  >
                    {{ n.word }}
                  </button>
                  <span
                    v-if="phoneticOf(n.word)"
                    class="ml-1.5 text-xs text-gray-400 dark:text-gray-500"
                  >{{ phoneticOf(n.word) }}</span>
                  <button
                    type="button"
                    class="ml-1 align-[-2px] text-sm text-gray-400 hover:text-primary-600 dark:hover:text-primary-400"
                    title="朗读发音"
                    aria-label="朗读发音"
                    @click="speak(n.word)"
                  >
                    <i class="i-ph-speaker-high-duotone inline-block" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-add-note
                    class="ml-1.5 rounded-full bg-primary-50 px-2 py-0.5 text-xs text-primary-700 font-medium transition dark:bg-primary-500/15 disabled:bg-transparent hover:bg-primary-100 dark:text-primary-300 disabled:text-gray-400 disabled:hover:bg-transparent"
                    :title="wordList.has(n.word) ? '已在词表里' : `把 ${n.word} 加入我的词表`"
                    :disabled="wordList.has(n.word)"
                    @click="addNote(n)"
                  >
                    {{ wordList.has(n.word) ? '✓ 已在词表' : '＋ 词表' }}
                  </button>
                  <span
                    v-if="n.pos"
                    class="ml-1 text-gray-500 italic dark:text-gray-400"
                    style="font-family: times"
                  >{{ n.pos }}</span>
                  <span
                    v-if="expandedNotes.has(`${selectedDate}-vocab-${i}`)"
                    class="mt-1 block text-gray-600 dark:text-gray-400"
                  >{{ n.meaning }}</span>
                </li>
              </ul>
            </div>

            <!-- 选择题 -->
            <div v-if="myVocabReading.questions.length" class="space-y-4">
              <p class="flex items-center justify-between gap-2 text-sm text-gray-800 font-semibold dark:text-gray-200">
                <span class="inline-flex items-center gap-1"><i class="i-ph-list-checks-duotone text-base text-primary-500" aria-hidden="true" />阅读理解</span>
                <span class="text-xs text-gray-500 font-normal tabular-nums dark:text-gray-400">已答 {{ answeredCount(`${selectedDate}-vocab`, myVocabReading.questions.length) }} / {{ myVocabReading.questions.length }}</span>
              </p>
              <div
                v-for="(qs, qi) in myVocabReading.questions"
                :key="qi"
                class="border border-gray-200 rounded-xl p-4 dark:border-gray-700/60 sm:p-5"
              >
                <p
                  class="mb-3 flex gap-2.5 text-sm text-gray-800 font-medium leading-6 dark:text-gray-200"
                >
                  <span class="q-num">{{ qi + 1 }}</span>
                  <span>{{ qs.q }}</span>
                </p>
                <div class="space-y-2 sm:pl-9">
                  <button
                    v-for="(opt, oi) in qs.options"
                    :key="oi"
                    :class="
                      optionClass(`${selectedDate}-vocab`, qi, oi, qs.answer)
                    "
                    @click="selectOption(`${selectedDate}-vocab-${qi}`, oi)"
                  >
                    <span class="opt-letter" aria-hidden="true">{{ 'ABCDEFG'[oi] }}</span>{{ opt }}
                  </button>
                </div>
                <p
                  v-if="`${selectedDate}-vocab-${qi}` in answers"
                  class="mt-3 text-sm font-medium sm:pl-9"
                  :class="
                    answers[`${selectedDate}-vocab-${qi}`] === qs.answer
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  "
                >
                  {{
                    answers[`${selectedDate}-vocab-${qi}`] === qs.answer
                      ? "✓ 回答正确"
                      : `✗ 答错了，正确答案是 ${qs.options[qs.answer]}`
                  }}
                </p>
              </div>
            </div>
          </article>
        </section>
        <!-- 词汇阅读加载态 -->
        <section v-else-if="currentUser && vocabLoading" class="mb-8">
          <div
            class="card p-6 text-center"
          >
            <p class="text-sm text-gray-500 dark:text-gray-400">
              <i class="i-ph-book-open-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />词汇阅读加载中…
            </p>
          </div>
        </section>
        <!-- 词汇阅读加载失败 -->
        <section v-else-if="currentUser && vocabError" class="mb-8">
          <div
            class="card p-6 text-center"
          >
            <p class="text-sm text-gray-500 dark:text-gray-400">
              <i class="i-ph-book-open-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />词汇阅读加载失败，请稍后重试
            </p>
          </div>
        </section>
        <!-- 登录用户本日暂无词汇阅读 -->
        <section v-else-if="currentUser" class="mb-8">
          <div
            class="border border-gray-300 rounded-xl border-dashed bg-white/60 p-6 text-center dark:border-gray-700 dark:bg-gray-800/40"
          >
            <p class="text-sm text-gray-500 dark:text-gray-400">
              <i class="i-ph-book-open-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />本日暂无词汇阅读
            </p>
          </div>
        </section>
        <!-- 游客提示：登录后可看个性化词汇阅读 -->
        <section v-else-if="!currentUser" class="mb-8">
          <div
            class="border border-gray-300 rounded-xl border-dashed bg-white/60 p-6 text-center dark:border-gray-700 dark:bg-gray-800/40"
          >
            <p class="text-sm text-gray-500 dark:text-gray-400">
              <i class="i-ph-book-open-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />词汇阅读是按你的学词记录个性化生成的，
              <router-link
                to="/login"
                class="link"
              >
                登录
              </router-link>
              后可见
            </p>
          </div>
        </section>

        <!-- 第二部分：热点阅读 -->
        <section v-if="daily.newsReadings.length" class="mb-8">
          <h3 class="mb-4 flex items-center gap-2 text-lg text-gray-900 font-bold dark:text-white">
            <span class="tile h-8 w-8 tile-amber text-lg" aria-hidden="true"><i class="i-ph-newspaper-duotone" /></span>
            热点阅读
            <span
              class="text-sm text-gray-500 font-normal dark:text-gray-400"
            >{{ daily.newsReadings.length }} 篇</span>
          </h3>
          <article
            v-for="(art, ai) in daily.newsReadings"
            :id="`reading-news-${ai}`"
            :key="ai"
            class="mb-6 scroll-mt-20 card p-5 sm:p-8"
          >
            <h4 class="article-title mb-2">
              {{ art.title }}
            </h4>
            <p class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400 dark:text-gray-500">
              <span class="inline-flex items-center gap-1"><i class="i-ph-clock" aria-hidden="true" />约 {{ readMinutes(art.passage) }} 分钟</span>
              <span>{{ wordCount(art.passage) }} 词</span>
              <span v-if="art.questions.length">{{ art.questions.length }} 道题</span>
              <span v-if="art.source" class="min-w-0 basis-full truncate sm:basis-auto">来源：{{ art.source }}</span>
            </p>
            <p class="mb-4 flex flex-wrap gap-2 text-sm" :data-typing-links="ai">
              <RouterLink
                :to="{ path: '/reading/typing', query: { date: selectedDate, a: String(ai) } }"
                class="btn-secondary px-3 py-1.5 text-xs"
              >
                <i class="i-ph-keyboard-duotone text-sm text-primary-500" aria-hidden="true" />逐句跟打
              </RouterLink>
              <RouterLink
                :to="{ path: '/reading/typing', query: { date: selectedDate, a: String(ai), mode: 'dictation' } }"
                class="btn-secondary px-3 py-1.5 text-xs"
              >
                <i class="i-ph-pencil-simple-line-duotone text-sm text-primary-500" aria-hidden="true" />逐句默写
              </RouterLink>
            </p>
            <p class="mb-3 text-xs text-gray-400 dark:text-gray-500">
              <i class="i-ph-lightbulb-duotone mr-1 inline-block align-[-2px] text-amber-500" aria-hidden="true" />点单词查中文意思，选中一句话可以翻译
            </p>
            <div
              class="passage-text article-body mb-6 space-y-5"
              :data-article="`news-${ai}`"
              @click="onPassageClick($event, art.notes)"
            >
              <p v-for="(p, i) in paragraphs(art.passage)" :key="i">
                <TextHighlights
                  :text="p"
                  :words="art.notes.map((n) => n.word)"
                  :colors="textColors"
                />
              </p>
            </div>

            <!-- 生词注释 -->
            <div
              v-if="art.notes.length"
              class="mb-6 rounded-xl bg-gray-50 p-4 dark:bg-gray-900/40 sm:p-5"
            >
              <p
                class="mb-3 flex flex-wrap items-center gap-x-1 text-sm text-gray-800 font-semibold dark:text-gray-200"
              >
                <i class="i-ph-bookmarks-simple-duotone text-base text-primary-500" aria-hidden="true" />生词注释
                <span class="text-gray-400 font-normal">（点击单词查看中文）</span>
                <select
                  v-if="wordList.lists.value.length > 1"
                  :value="wordList.target.value"
                  aria-label="加到哪个词表"
                  title="点“＋ 词表”时加到这个词表"
                  class="ml-auto field px-2 py-1 text-xs font-normal"
                  @change="wordList.choose(($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="l in wordList.lists.value" :key="l.id" :value="l.id">
                    加到：{{ l.name }}
                  </option>
                </select>
              </p>
              <ul class="grid gap-2 sm:grid-cols-2">
                <li v-for="(n, i) in art.notes" :key="i" class="rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-gray-100 dark:bg-gray-800 dark:ring-gray-700/60">
                  <span
                    class="mr-1.5 inline-block h-2 w-2 rounded-full"
                    :class="dotColors[i % dotColors.length]"
                  />
                  <button
                    class="font-bold underline underline-offset-2 decoration-dotted"
                    :class="textColors[i % textColors.length]"
                    @click="toggleNote(`${selectedDate}-news${ai}-${i}`)"
                  >
                    {{ n.word }}
                  </button>
                  <button
                    type="button"
                    data-add-note
                    class="ml-1.5 rounded-full bg-primary-50 px-2 py-0.5 text-xs text-primary-700 font-medium transition dark:bg-primary-500/15 disabled:bg-transparent hover:bg-primary-100 dark:text-primary-300 disabled:text-gray-400 disabled:hover:bg-transparent"
                    :title="wordList.has(n.word) ? '已在词表里' : `把 ${n.word} 加入我的词表`"
                    :disabled="wordList.has(n.word)"
                    @click="addNote(n)"
                  >
                    {{ wordList.has(n.word) ? '✓ 已在词表' : '＋ 词表' }}
                  </button>
                  <span
                    v-if="n.pos"
                    class="ml-1 text-gray-500 italic dark:text-gray-400"
                    style="font-family: times"
                  >{{ n.pos }}</span>
                  <span
                    v-if="expandedNotes.has(`${selectedDate}-news${ai}-${i}`)"
                    class="mt-1 block text-gray-600 dark:text-gray-400"
                  >{{ n.meaning }}</span>
                </li>
              </ul>
            </div>

            <!-- 选择题 -->
            <div v-if="art.questions.length" class="space-y-4">
              <p class="flex items-center justify-between gap-2 text-sm text-gray-800 font-semibold dark:text-gray-200">
                <span class="inline-flex items-center gap-1"><i class="i-ph-list-checks-duotone text-base text-primary-500" aria-hidden="true" />阅读理解</span>
                <span class="text-xs text-gray-500 font-normal tabular-nums dark:text-gray-400">已答 {{ answeredCount(`${selectedDate}-news${ai}`, art.questions.length) }} / {{ art.questions.length }}</span>
              </p>
              <div
                v-for="(qs, qi) in art.questions"
                :key="qi"
                class="border border-gray-200 rounded-xl p-4 dark:border-gray-700/60 sm:p-5"
              >
                <p
                  class="mb-3 flex gap-2.5 text-sm text-gray-800 font-medium leading-6 dark:text-gray-200"
                >
                  <span class="q-num">{{ qi + 1 }}</span>
                  <span>{{ qs.q }}</span>
                </p>
                <div class="space-y-2 sm:pl-9">
                  <button
                    v-for="(opt, oi) in qs.options"
                    :key="oi"
                    :class="
                      optionClass(
                        `${selectedDate}-news${ai}`,
                        qi,
                        oi,
                        qs.answer,
                      )
                    "
                    @click="selectOption(`${selectedDate}-news${ai}-${qi}`, oi)"
                  >
                    <span class="opt-letter" aria-hidden="true">{{ 'ABCDEFG'[oi] }}</span>{{ opt }}
                  </button>
                </div>
                <p
                  v-if="`${selectedDate}-news${ai}-${qi}` in answers"
                  class="mt-3 text-sm font-medium sm:pl-9"
                  :class="
                    answers[`${selectedDate}-news${ai}-${qi}`] === qs.answer
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  "
                >
                  {{
                    answers[`${selectedDate}-news${ai}-${qi}`] === qs.answer
                      ? "✓ 回答正确"
                      : `✗ 答错了，正确答案是 ${qs.options[qs.answer]}`
                  }}
                </p>
              </div>
            </div>
          </article>
        </section>
        <!-- 这里只读文章；想练雅思真题的题型去限时模考 -->
        <p class="mb-8 flex flex-wrap items-center justify-center gap-x-1 rounded-xl bg-primary-50/60 px-4 py-3 text-center text-sm text-gray-600 dark:bg-primary-500/10 dark:text-gray-300" data-exam-hint>
          <i class="i-ph-sparkle-duotone text-base text-primary-500" aria-hidden="true" />生词点“＋ 词表”加进我的词表，在背单词里练。想练雅思真题的题型？
          <RouterLink to="/mock/reading-test" class="link">
            去限时模考 →
          </RouterLink>
        </p>
      </template>
    </template>

    <!-- 右下角：书签贴着阅读索引（自适应，有几个 pill 就顶上去） -->
    <nav
      class="fixed inset-x-0 bottom-0 z-40 flex flex-row items-end justify-end gap-2 border-t border-gray-200 bg-white/90 px-3 py-2 backdrop-blur sm:inset-x-auto sm:bottom-6 sm:right-6 sm:flex-col sm:border-0 dark:border-gray-700 dark:bg-gray-900/90 sm:bg-transparent sm:p-0 sm:backdrop-blur-none sm:dark:bg-transparent"
      aria-label="书签与阅读目录"
    >
      <PageBookmark
        inline
        :scope="JSON.stringify([selectedDate, currentUser ?? guestId])"
        :content-key="daily ? selectedDate : ''"
        :add-disabled="!daily"
      />
      <template v-if="readingIndex.length > 1">
        <button
          v-for="item in readingIndex"
          :key="item.id"
          type="button"
          class="border border-gray-200 rounded-full bg-white/90 px-3.5 py-1.5 text-xs text-gray-600 font-medium shadow-md backdrop-blur transition-colors dark:border-gray-700 hover:border-primary-300 dark:bg-gray-800/90 hover:bg-primary-50 dark:text-gray-300 hover:text-primary-700 dark:hover:border-primary-500/60 dark:hover:bg-primary-500/15 dark:hover:text-primary-300"
          @click="jumpTo(item.id)"
        >
          {{ item.label }}
        </button>
      </template>
    </nav>

    <!-- 点词查义 / 选中翻译：单词旁边的浮动卡片 -->
    <div
      v-if="translatePopup"
      ref="translatePopupEl"
      class="fixed z-50 max-h-[60vh] w-[min(320px,calc(100vw-16px))] overflow-y-auto border border-gray-200 rounded-xl bg-white p-4 shadow-xl dark:border-gray-600 dark:bg-gray-800"
      :style="popupStyle"
      role="dialog"
      aria-label="翻译"
    >
      <div class="mb-2 flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="break-words text-base text-gray-900 font-bold dark:text-white">
            {{ translatePopup.source }}
          </p>
          <p v-if="translatePopup.phonetic || translatePopup.pos" class="mt-0.5 text-xs text-gray-400">
            {{ translatePopup.phonetic }}
            <span v-if="translatePopup.pos" class="ml-1 italic" style="font-family: times">{{ translatePopup.pos }}</span>
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-full px-1.5 py-0.5 text-base text-gray-400 leading-none hover:bg-gray-100 dark:hover:bg-gray-700"
          aria-label="关闭"
          @click="closeTranslatePopup"
        >
          ×
        </button>
      </div>
      <div v-if="translatePopup.loading" class="text-sm text-gray-500 dark:text-gray-400" role="status">
        翻译中…
      </div>
      <p v-else-if="translatePopup.meaning" class="text-sm text-gray-800 leading-relaxed dark:text-gray-200">
        {{ translatePopup.meaning }}
      </p>
      <div v-else-if="translatePopup.error" class="text-sm text-red-600 dark:text-red-400" role="alert">
        {{ translatePopup.error }}
        <router-link
          v-if="translatePopup.error.includes('设置页')"
          to="/settings"
          class="ml-1 underline underline-offset-2"
        >
          去设置
        </router-link>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <button
          v-if="translatePopup.kind === 'word'"
          type="button"
          class="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white font-medium hover:bg-blue-700"
          @click="speak(translatePopup.source)"
        >
          🔊 朗读
        </button>
        <button
          v-if="translatePopup.kind === 'word'"
          type="button"
          data-add-word
          class="border border-blue-300 rounded-lg px-3 py-1.5 text-sm text-blue-700 font-medium dark:border-blue-800 disabled:border-gray-200 dark:text-blue-300 disabled:text-gray-400"
          :disabled="translatePopup.loading || !!translatePopup.addedAs || wordList.has(translatePopup.source)"
          @click="addPopupWord"
        >
          {{ translatePopup.addedAs || wordList.has(translatePopup.source) ? '已在词表里' : '＋ 加入我的词表' }}
        </button>
        <button
          v-if="translatePopup.showTranslateButton"
          type="button"
          class="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white font-medium hover:bg-blue-700 disabled:opacity-50"
          :disabled="translatePopup.loading"
          @click="runAITranslate"
        >
          {{ translatePopup.kind === 'selection' ? '翻译成中文' : 'AI 翻译' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.article-title {
  @apply text-xl sm:text-2xl text-gray-900 font-bold leading-snug tracking-tight dark:text-white;
}
/* 英文正文：衬线字体、稍大字号和宽松行距，长文更好读 */
.article-body {
  @apply text-gray-800 dark:text-gray-200;
  font-family: Charter, 'Iowan Old Style', Georgia, Cambria, 'Times New Roman', 'Noto Serif', serif;
  font-size: 1.075rem;
  line-height: 1.8;
}
.q-num {
  @apply mt-0.5 h-6 w-6 shrink-0 grid place-items-center rounded-full bg-primary-50 text-xs text-primary-700 font-semibold dark:bg-primary-500/15 dark:text-primary-300;
}
.opt-letter {
  @apply mt-0.5 h-5 w-5 shrink-0 grid place-items-center rounded-md border border-gray-200 text-[11px] text-gray-500 font-semibold leading-none dark:border-gray-600 dark:text-gray-400;
}
.is-correct .opt-letter {
  @apply border-emerald-500 bg-emerald-500 text-white;
}
.is-wrong .opt-letter {
  @apply border-rose-500 bg-rose-500 text-white;
}
</style>
