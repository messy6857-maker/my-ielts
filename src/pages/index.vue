<script setup lang="ts">
import type { DeckId } from '../utils/studyDeck'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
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
    <section>
      <!-- 今日任务 -->
      <div
        class="card p-5 sm:p-6"
      >
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 class="page-title">
            今日任务
            <span class="ml-2 align-middle text-sm text-gray-400 font-normal tracking-normal">
              {{ currentUser ? `账号：${currentUser}` : '游客模式' }}
            </span>
          </h1>
          <button
            class="btn-ghost px-2.5 py-1.5 text-xs"
            @click="refreshTasks"
          >
            <i class="i-ph-arrow-clockwise" aria-hidden="true" /> 刷新
          </button>
        </div>

        <!-- 今天学什么：做完一项勾一项 -->
        <div class="mb-5" data-daily-checklist>
          <div class="mb-2 flex items-center justify-between gap-2">
            <h2 class="text-sm text-gray-800 font-semibold dark:text-gray-200">
              今天学什么
            </h2>
            <span class="text-xs text-gray-500 tabular-nums dark:text-gray-400">已完成 {{ checklistDone }} / {{ checklist.length }}</span>
          </div>
          <div class="mb-3 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
            <div class="h-full rounded-full bg-emerald-500 transition-all duration-300" :style="{ width: `${(checklistDone / checklist.length) * 100}%` }" />
          </div>
          <ul class="grid gap-2 sm:grid-cols-2">
            <li v-for="item in checklist" :key="item.id">
              <component
                :is="item.to ? RouterLink : 'div'"
                :to="item.to"
                class="flex items-center gap-3 border rounded-lg px-3 py-2.5 transition"
                :class="[
                  item.done
                    ? 'border-gray-100 bg-gray-50/60 dark:border-gray-700/60 dark:bg-gray-900/30'
                    : nextItem?.id === item.id
                      ? 'border-primary-300 bg-primary-50/60 dark:border-primary-500/50 dark:bg-primary-500/10'
                      : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800',
                  item.to && !item.done ? 'hover:border-primary-300 hover:bg-primary-50/60 dark:hover:border-primary-500/50' : '',
                ]"
                :data-checklist-item="item.id"
                :data-today-mistakes="item.id === 'mistakes' ? '' : undefined"
                :data-done="item.done ? '1' : undefined"
              >
                <i
                  class="shrink-0 text-xl"
                  :class="item.done ? 'i-ph-check-circle-fill text-emerald-500' : `${item.icon} text-gray-400 dark:text-gray-500`"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-medium" :class="item.done ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-900 dark:text-white'">{{ item.label }}</span>
                  <span class="block text-xs text-gray-500 dark:text-gray-400">{{ item.detail }}</span>
                </span>
                <span v-if="nextItem?.id === item.id" class="shrink-0 rounded-full bg-primary-600 px-2 py-0.5 text-xs text-white font-medium">下一步</span>
                <i v-else-if="item.to && !item.done" class="i-ph-caret-right shrink-0 text-gray-300 dark:text-gray-600" aria-hidden="true" />
              </component>
            </li>
          </ul>
          <p v-if="checklistDone === checklist.length" class="fx-pop mt-3 text-center text-sm text-emerald-600 font-medium dark:text-emerald-400">
            今天的任务都完成了 🎉
          </p>
        </div>

        <div v-if="!today.isEmpty" class="text-sm space-y-3">
          <div v-if="today.recentMistakes.length">
            <p class="mb-1 text-gray-800 font-medium dark:text-gray-200">
              最近错题
            </p>
            <ul class="space-y-1">
              <li
                v-for="m in today.recentMistakes"
                :key="m.key"
                class="flex flex-wrap items-baseline gap-2 text-gray-600 dark:text-gray-300"
              >
                <span class="rounded bg-gray-100 px-1.5 text-xs dark:bg-gray-700">{{
                  MISTAKE_MODULE_LABEL[m.module] || m.module
                }}</span>
                <span class="truncate">{{ m.title }}</span>
              </li>
            </ul>
          </div>
          <div v-if="today.unfinishedMocks.length">
            <p class="mb-1 text-gray-800 font-medium dark:text-gray-200">
              未完成模考
            </p>
            <div class="flex flex-wrap gap-2">
              <RouterLink
                v-for="m in today.unfinishedMocks"
                :key="`${m.kind}:${m.testId}`"
                :to="m.path"
                class="btn-primary px-3 py-1.5 text-xs"
              >
                继续 {{ m.label }}（{{ m.kind === 'listening' ? '听力' : '阅读' }}）
                <span v-if="m.updatedAt"> · {{ formatDate(m.updatedAt) }}</span>
              </RouterLink>
            </div>
          </div>
          <div v-if="today.writingDrafts.length">
            <p class="mb-1 text-gray-800 font-medium dark:text-gray-200">
              写作草稿
            </p>
            <div class="flex flex-wrap gap-2">
              <RouterLink
                v-for="d in today.writingDrafts"
                :key="`${d.task}:${d.promptId}:${d.versionId || ''}`"
                :to="d.path"
                class="btn-secondary px-3 py-1.5 text-xs"
              >
                继续 {{ d.task === 'task1' ? '小作文' : '大作文' }} · {{ d.promptId }}
                <span v-if="d.editedAt ?? d.updatedAt ?? d.stateAt">
                  · {{ formatDate(d.editedAt ?? d.updatedAt ?? d.stateAt ?? 0) }}
                </span>
              </RouterLink>
            </div>
          </div>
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
    </section>
  </div>
</template>
