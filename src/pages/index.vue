<script setup lang="ts">
import type { DeckId } from '../utils/studyDeck'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { useDeckStore } from '../composables/useDeckStore'
import { useWordSchedule } from '../composables/useSpacedRepetition'
import {
  formatDate,
  MISTAKE_MODULE_LABEL,
  useMistakes,
} from '../composables/useStudyData'
import { useStudyDeck } from '../composables/useStudyDeck'
import { useStudyTimer } from '../composables/useStudyTimer'
import { readChapterPreference } from '../utils/chapterPreference'
import { buildDailyChecklist, nextChecklistItem } from '../utils/dailyChecklist'
import { readDailyReadingDone } from '../utils/dailyReadingDone'
import { DECK_IDS } from '../utils/studyDeck'
import { buildTodayTasks } from '../utils/todayTasks'
import indexData from './reading/daily/index.json'

defineOptions({
  name: 'IndexPage',
})

const { mistakes, dueCount: mistakeDueCount } = useMistakes()
const { currentUser } = useAuth()
const { schedules } = useWordSchedule()
// 到期复习按全部词库算（词汇表、阅读考点词、听力 179、语料库，各自的键互不重叠）
const deckSchedules = [
  'reading538',
  'listening179',
  'corpus',
  'custom',
].map(ns => useDeckStore(ns).schedules)
const allSchedules = computed(() => Object.assign({}, schedules.value, ...deckSchedules.map(d => d.value)))
const timer = useStudyTimer()

const tasksTick = ref(0)
function refreshTasks() {
  tasksTick.value++
  timer.refresh()
}

const today = computed(() => {
  const revision = tasksTick.value
  return buildTodayTasks({
    schedules: allSchedules.value,
    mistakes: mistakes.value,
    owner: currentUser.value,
    studySeconds: timer.dailySeconds.value,
    now: Date.now() + revision * 0,
  })
})

watch(currentUser, refreshTasks)

// “今天学什么”清单：新词按“学新词”页上次选的词库算（每个词库有自己的每日目标）
const learnDeck = computed(() => {
  void tasksTick.value
  return readChapterPreference('study_learn_deck', [...DECK_IDS], currentUser.value, 'vocabulary') as DeckId
})
const deckStores = Object.fromEntries(DECK_IDS.map(d => [
  d,
  useStudyDeck(d),
])) as Record<DeckId, ReturnType<typeof useStudyDeck>>
const latestReading = (indexData as { dates?: string[] }).dates?.[0] ?? ''
const checklist = computed(() => {
  void tasksTick.value
  const deck = deckStores[learnDeck.value]
  return buildDailyChecklist({
    dueWords: today.value.dueWordCount,
    dueMistakes: mistakeDueCount.value,
    newWordsToday: deck.dailyCount(),
    newWordGoal: deck.goal(),
    latestReading,
    readingDoneDate: readDailyReadingDone(currentUser.value),
    studySeconds: timer.dailySeconds.value,
    studyGoalSeconds: timer.dailyGoal,
  })
})
const checklistDone = computed(() => checklist.value.filter(i => i.done).length)
const nextItem = computed(() => nextChecklistItem(checklist.value))

// A-15: a home page left open across midnight must roll to the new day.
// Poll once a minute for a date change; on rollover re-run the same refresh
// used at mount / account switch (tasks + timer daily seconds).
const dayStamp = ref(new Date().toDateString())
let midnightTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  refreshTasks()
  midnightTimer = setInterval(() => {
    const stamp = new Date().toDateString()
    if (stamp !== dayStamp.value) {
      dayStamp.value = stamp
      refreshTasks()
    }
  }, 60_000)
})
onUnmounted(() => {
  if (midnightTimer !== undefined)
    clearInterval(midnightTimer)
})

// 顶部问候区：按时间打招呼，给出“下一步”按钮和今日完成度圆环
const router = useRouter()
const greeting = computed(() => {
  void dayStamp.value
  void tasksTick.value
  const h = new Date().getHours()
  if (h < 5)
    return '夜深了'
  if (h < 11)
    return '早上好'
  if (h < 13)
    return '中午好'
  if (h < 18)
    return '下午好'
  return '晚上好'
})
const todayLabel = computed(() => {
  void dayStamp.value
  const d = new Date()
  const week = '日一二三四五六'[d.getDay()]
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${week}`
})
const checklistLeft = computed(() => checklist.value.length - checklistDone.value)
const checklistPct = computed(() => checklist.value.length
  ? checklistDone.value / checklist.value.length
  : 0)
// 圆环：r=30 的圆周长
const RING = 2 * Math.PI * 30
const studyMinutes = computed(() => Math.floor(timer.dailySeconds.value / 60))
const goalMinutes = computed(() => Math.floor(timer.dailyGoal / 60))
const studyPct = computed(() => timer.dailyGoal > 0
  ? Math.min(1, timer.dailySeconds.value / timer.dailyGoal)
  : 0)
// “下一步”用按钮跳转：清单里已经有同一个链接，避免页面上出现重复入口
function goNext() {
  if (nextItem.value?.to)
    router.push(nextItem.value.to)
}

// 首页入口：背单词、每日阅读、雅思考试、学习统计（错词本在今日任务里）
const menus = [
  {
    label: '背单词',
    icon: 'i-ph-cards-duotone',
    tone: 'tile tile-blue',
    link: '/study',
    desc: '学新词、复习到期的词、练拼写、单词地牢，单词表也在这里',
  },
  {
    label: '每日阅读',
    icon: 'i-ph-newspaper-duotone',
    tone: 'tile tile-amber',
    link: '/reading/daily',
    desc: '每天更新：用你昨天学过的单词写的文章，加上热点新闻阅读',
  },
  {
    label: '雅思考试',
    icon: 'i-ph-graduation-cap-duotone',
    tone: 'tile tile-emerald',
    link: '/ielts',
    desc: '听说读写和语法练习、做题方法、限时模考和记录',
  },
  {
    label: '学习统计',
    icon: 'i-ph-chart-line-up-duotone',
    tone: 'tile tile-violet',
    link: '/stats',
    desc: '各模块进度、自测正确率、词汇掌握、模考成绩与打卡',
  },
]
</script>

<template>
  <div class="page">
    <!-- 问候区：今天还剩几项、下一步做什么 -->
    <section
      class="relative overflow-hidden rounded-2xl from-primary-600 to-indigo-600 bg-gradient-to-br p-5 text-white shadow-lg shadow-primary-600/20 dark:from-primary-700 dark:to-indigo-800 sm:p-7 dark:shadow-none"
      data-home-hero
    >
      <div class="pointer-events-none absolute h-56 w-56 rounded-full bg-white/10 -right-16 -top-20" aria-hidden="true" />
      <div class="pointer-events-none absolute right-24 h-40 w-40 rounded-full bg-white/5 -bottom-24" aria-hidden="true" />
      <div class="relative flex items-center justify-between gap-5">
        <div class="min-w-0">
          <p class="text-sm text-white/75">
            {{ todayLabel }} · {{ currentUser ? `账号：${currentUser}` : '游客模式' }}
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {{ greeting }}{{ currentUser ? `，${currentUser}` : '' }}
          </h1>
          <p class="mt-2 text-sm text-white/85 leading-6 sm:text-base">
            <template v-if="checklistLeft === 0">
              今天的任务都完成了，休息一下，或者去做一套模考。
            </template>
            <template v-else-if="nextItem">
              今天还剩 {{ checklistLeft }} 项，先从「{{ nextItem.label }}」开始吧。
            </template>
            <template v-else>
              今天还剩 {{ checklistLeft }} 项，学够时长就完成了。
            </template>
          </p>
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <button
              v-if="nextItem"
              type="button"
              class="btn bg-white text-primary-700 shadow-sm hover:bg-primary-50 focus-visible:ring-white"
              data-home-next
              @click="goNext"
            >
              开始：{{ nextItem.label }}<i class="i-ph-arrow-right" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="btn px-3 text-white/90 hover:bg-white/10 focus-visible:ring-white"
              @click="refreshTasks"
            >
              <i class="i-ph-arrow-clockwise" aria-hidden="true" />刷新
            </button>
          </div>
        </div>
        <!-- 今日完成度 -->
        <div class="relative hidden shrink-0 sm:block" aria-hidden="true">
          <svg viewBox="0 0 72 72" class="h-28 w-28 -rotate-90">
            <circle cx="36" cy="36" r="30" fill="none" stroke="currentColor" stroke-width="7" class="text-white/20" />
            <circle
              cx="36" cy="36" r="30" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"
              class="text-white transition-all duration-500"
              :stroke-dasharray="RING"
              :stroke-dashoffset="RING * (1 - checklistPct)"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-2xl font-bold tabular-nums">{{ checklistDone }}/{{ checklist.length }}</span>
            <span class="text-xs text-white/75">今日完成</span>
          </div>
        </div>
      </div>
    </section>

    <div class="grid mt-6 gap-6 lg:grid-cols-3">
      <!-- 今天学什么：做完一项勾一项 -->
      <section class="card p-5 lg:col-span-2 sm:p-6" data-daily-checklist>
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 class="card-title">
            今天学什么
          </h2>
          <span class="text-xs text-gray-500 tabular-nums dark:text-gray-400">已完成 {{ checklistDone }} / {{ checklist.length }}</span>
        </div>
        <div class="mb-4 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
          <div class="h-full rounded-full bg-emerald-500 transition-all duration-300" :style="{ width: `${checklistPct * 100}%` }" />
        </div>
        <ul class="space-y-2">
          <li v-for="(item, idx) in checklist" :key="item.id">
            <component
              :is="item.to ? RouterLink : 'div'"
              :to="item.to"
              class="flex items-center gap-3 border rounded-xl px-3.5 py-3 transition"
              :class="[
                item.done
                  ? 'border-transparent bg-gray-50 dark:bg-gray-900/30'
                  : nextItem?.id === item.id
                    ? 'border-primary-300 bg-primary-50/70 ring-1 ring-primary-300 dark:border-primary-500/50 dark:bg-primary-500/10 dark:ring-primary-500/40'
                    : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800',
                item.to && !item.done ? 'hover:border-primary-300 hover:bg-primary-50/60 dark:hover:border-primary-500/50' : '',
              ]"
              :data-checklist-item="item.id"
              :data-today-mistakes="item.id === 'mistakes' ? '' : undefined"
              :data-done="item.done ? '1' : undefined"
            >
              <span
                class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg text-lg"
                :class="item.done
                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : nextItem?.id === item.id
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'"
                aria-hidden="true"
              >
                <i :class="item.done ? 'i-ph-check-bold' : item.icon" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium" :class="item.done ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-900 dark:text-white'">
                  <span class="mr-1 text-gray-400 tabular-nums dark:text-gray-500">{{ idx + 1 }}.</span>{{ item.label }}
                </span>
                <span class="block text-xs text-gray-500 dark:text-gray-400">{{ item.detail }}</span>
              </span>
              <span v-if="nextItem?.id === item.id" class="shrink-0 rounded-full bg-primary-600 px-2 py-0.5 text-xs text-white font-medium">下一步</span>
              <i v-else-if="item.to && !item.done" class="i-ph-caret-right shrink-0 text-gray-300 dark:text-gray-600" aria-hidden="true" />
            </component>
          </li>
        </ul>
        <p v-if="checklistDone === checklist.length" class="fx-pop mt-4 flex items-center justify-center gap-1.5 text-sm text-emerald-600 font-medium dark:text-emerald-400">
          <i class="i-ph-confetti-duotone text-lg" aria-hidden="true" />今天的任务都完成了
        </p>
      </section>

      <div class="space-y-6">
        <!-- 今日学习时长 -->
        <section class="card p-5">
          <div class="flex items-center justify-between">
            <h2 class="text-sm text-gray-500 dark:text-gray-400">
              今日学习时长
            </h2>
            <span class="tile h-8 w-8 rounded-lg tile-blue text-lg" aria-hidden="true"><i class="i-ph-timer-duotone" /></span>
          </div>
          <p class="mt-2 text-gray-900 dark:text-white">
            <span class="text-3xl font-bold tabular-nums">{{ studyMinutes }}</span>
            <span class="ml-1 text-sm text-gray-500 dark:text-gray-400">/ {{ goalMinutes }} 分钟</span>
          </p>
          <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
            <div class="h-full rounded-full bg-primary-500 transition-all" :style="{ width: `${studyPct * 100}%` }" />
          </div>
          <RouterLink to="/stats" class="mt-3 inline-flex items-center gap-1 text-xs link">
            看学习统计<i class="i-ph-arrow-right" aria-hidden="true" />
          </RouterLink>
        </section>

        <!-- 接着上次：最近错题、没做完的模考、写作草稿 -->
        <section class="card p-5" data-home-resume>
          <h2 class="mb-3 card-title">
            接着上次
          </h2>
          <p v-if="today.isEmpty" class="text-sm text-gray-500 leading-6 dark:text-gray-400">
            没有没做完的模考或写作草稿。做题时的进度会出现在这里。
          </p>
          <div v-else class="text-sm space-y-4">
            <div v-if="today.unfinishedMocks.length">
              <p class="mb-1.5 text-xs text-gray-500 font-medium dark:text-gray-400">
                未完成模考
              </p>
              <div class="flex flex-col gap-2">
                <RouterLink
                  v-for="m in today.unfinishedMocks"
                  :key="`${m.kind}:${m.testId}`"
                  :to="m.path"
                  class="btn-primary justify-start px-3 py-1.5 text-xs"
                >
                  <i :class="m.kind === 'listening' ? 'i-ph-headphones' : 'i-ph-book-open-text'" aria-hidden="true" />
                  继续 {{ m.label }}（{{ m.kind === 'listening' ? '听力' : '阅读' }}）
                  <span v-if="m.updatedAt" class="opacity-75"> · {{ formatDate(m.updatedAt) }}</span>
                </RouterLink>
              </div>
            </div>
            <div v-if="today.writingDrafts.length">
              <p class="mb-1.5 text-xs text-gray-500 font-medium dark:text-gray-400">
                写作草稿
              </p>
              <div class="flex flex-col gap-2">
                <RouterLink
                  v-for="d in today.writingDrafts"
                  :key="`${d.task}:${d.promptId}:${d.versionId || ''}`"
                  :to="d.path"
                  class="btn-secondary justify-start px-3 py-1.5 text-xs"
                >
                  <i class="i-ph-pencil-simple-line" aria-hidden="true" />
                  继续 {{ d.task === 'task1' ? '小作文' : '大作文' }} · {{ d.promptId }}
                  <span v-if="d.editedAt ?? d.updatedAt ?? d.stateAt" class="opacity-75">
                    · {{ formatDate(d.editedAt ?? d.updatedAt ?? d.stateAt ?? 0) }}
                  </span>
                </RouterLink>
              </div>
            </div>
            <div v-if="today.recentMistakes.length">
              <p class="mb-1.5 text-xs text-gray-500 font-medium dark:text-gray-400">
                最近错题
              </p>
              <ul class="space-y-1.5">
                <li
                  v-for="m in today.recentMistakes"
                  :key="m.key"
                  class="flex items-baseline gap-2 text-gray-600 dark:text-gray-300"
                >
                  <span class="shrink-0 rounded bg-gray-100 px-1.5 text-xs dark:bg-gray-700">{{
                    MISTAKE_MODULE_LABEL[m.module] || m.module
                  }}</span>
                  <span class="truncate">{{ m.title }}</span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 入口：和顶部导航一样的三件事，加上学习统计。错词本在上面的今日任务里 -->
    <h2 class="mt-8 section-label">
      开始学习
    </h2>
    <div class="grid gap-4 lg:grid-cols-4 sm:grid-cols-2">
      <RouterLink
        v-for="m in menus"
        :key="m.link"
        :data-home-entry="m.link"
        :to="m.link"
        class="group card-link flex items-start gap-4 p-4 sm:flex-col sm:gap-0 sm:p-5"
      >
        <div class="flex items-center justify-between sm:w-full">
          <span :class="m.tone" aria-hidden="true"><i :class="m.icon" /></span>
          <i class="i-ph-arrow-right hidden text-gray-300 transition sm:block group-hover:translate-x-0.5 dark:text-gray-600 group-hover:text-primary-500" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <div class="text-base text-gray-900 font-semibold sm:mt-4 dark:text-white">
            {{ m.label }}
          </div>
          <p class="mt-1 text-sm text-gray-500 leading-6 dark:text-gray-400">
            {{ m.desc }}
          </p>
        </div>
      </RouterLink>
    </div>
  </div>
</template>
