<script setup lang="ts">
import type { MistakeItem, MistakeModule } from '../composables/useStudyData'
import { resolveMediaUrl } from '~/composables/useAudio'
import { confirmDialog } from '../composables/useDialog'
import { MISTAKE_MODULE_LABEL } from '../composables/useStudyData'
import { diffDictation } from '../utils/dictationDiff'
import { isMistakeDue, MISTAKE_REVIEW_PASSES, reviewLabel } from '../utils/mistakeReview'
import {
  decodeMockMistakeMeta,
  mockReviewMatches,
} from '../utils/mockMistakes'

const { currentUser } = useAuth()
let reviewTimer: ReturnType<typeof setTimeout> | undefined
watch(
  currentUser,
  () => {
    clearTimeout(reviewTimer)
    stopReview()
  },
  { flush: 'sync' },
)
onUnmounted(() => clearTimeout(reviewTimer))

const {
  grouped,
  totalCount,
  removeMistake,
  recordMistakeReview,
  clearMistakes,
  assignLegacyActivity,
} = useMistakes()

const isReviewing = ref(false)
const reviewItem = ref<MistakeItem | null>(null)
const reviewInput = ref('')
const reviewState = ref<'answering' | 'wrong' | 'correct'>('answering')
const reviewAudioEl = ref<HTMLAudioElement | null>(null)
// A-4: 复习范围快照。开始复习时固定本轮范围；筛选项清完即停止，
// 绝不回落到全部错题。快照为 ref，剩余计数随其变化而更新。
const reviewSnapshot = ref<MistakeItem[]>([])
// 本轮复习里已经答对的（按记忆曲线排到以后再考，本轮不再出现）
const reviewPassed = ref(new Set<string>())
// 答对后的说明：移出了，还是几天后再考
const reviewPassNote = ref('')
const reviewRemaining = computed(() => reviewPool().length)

const filterModule = ref<'all' | MistakeModule>('all')
const filterTestId = ref('all')
const filterPart = ref('all')

const MOCK_MODULES: MistakeModule[] = ['mock_listening', 'mock_reading']

function isMockItem(item: MistakeItem) {
  return MOCK_MODULES.includes(item.module) || !!decodeMockMistakeMeta(item.hint)
}

function allMistakes(): MistakeItem[] {
  return grouped.value.flatMap(g => g.items)
}

const filteredItems = computed(() => {
  return allMistakes().filter((item) => {
    if (filterModule.value !== 'all' && item.module !== filterModule.value)
      return false
    const meta = decodeMockMistakeMeta(item.hint)
    if (filterTestId.value !== 'all') {
      if (!meta || meta.testId !== filterTestId.value)
        return false
    }
    if (filterPart.value !== 'all') {
      if (!meta || meta.part !== filterPart.value)
        return false
    }
    return true
  })
})

const filteredGrouped = computed(() => {
  const map = new Map<MistakeModule, MistakeItem[]>()
  for (const item of filteredItems.value) {
    const list = map.get(item.module) ?? []
    list.push(item)
    map.set(item.module, list)
  }
  return [
    ...map.entries(),
  ].map(([module, items]) => ({
    module,
    label: MISTAKE_MODULE_LABEL[module] ?? module,
    items,
  }))
})

// 分批显示：错题多时一次渲染全部会让页面卡顿（每条十几个元素，上千条就是上万个元素）。
// 每组都显示标题和总数，组内先显示 PAGE_SIZE 条，其余点本组的“再显示”；筛选、复习、清空仍针对全部错题。
// 筛选条件或账号变化时回到第一批。
const PAGE_SIZE = 50
const groupLimits = ref<Partial<Record<MistakeModule, number>>>({})
watch([
  filterModule,
  filterTestId,
  filterPart,
  currentUser,
], () => {
  groupLimits.value = {}
})
const pagedGrouped = computed(() => filteredGrouped.value.map((group) => {
  const limit = groupLimits.value[group.module] ?? PAGE_SIZE
  return {
    module: group.module,
    label: group.label,
    total: group.items.length,
    items: group.items.slice(0, limit),
    hidden: Math.max(0, group.items.length - limit),
  }
}))
function showMore(module: MistakeModule) {
  groupLimits.value = { ...groupLimits.value, [module]: (groupLimits.value[module] ?? PAGE_SIZE) + PAGE_SIZE }
}
function showAll(module: MistakeModule, total: number) {
  groupLimits.value = { ...groupLimits.value, [module]: total }
}

const mockTestOptions = computed(() => {
  const ids = new Set<string>()
  for (const item of allMistakes()) {
    const meta = decodeMockMistakeMeta(item.hint)
    if (meta)
      ids.add(meta.testId)
  }
  return [...ids].sort()
})

const mockPartOptions = computed(() => {
  const parts = new Set<string>()
  for (const item of allMistakes()) {
    const meta = decodeMockMistakeMeta(item.hint)
    if (!meta)
      continue
    if (filterTestId.value !== 'all' && meta.testId !== filterTestId.value)
      continue
    if (filterModule.value === 'mock_listening' && meta.kind !== 'listening')
      continue
    if (filterModule.value === 'mock_reading' && meta.kind !== 'reading')
      continue
    parts.add(meta.part)
  }
  return [...parts].sort()
})

const moduleFilterOptions = computed(() => {
  const present = new Set(allMistakes().map(m => m.module))
  return (Object.keys(MISTAKE_MODULE_LABEL) as MistakeModule[])
    .filter(m => present.has(m))
    .map(m => ({ value: m, label: MISTAKE_MODULE_LABEL[m] }))
})

watch(filterModule, () => {
  filterTestId.value = 'all'
  filterPart.value = 'all'
})
watch(filterTestId, () => {
  filterPart.value = 'all'
})

// 默认只复习到期的（没复习过的、或按记忆曲线到了该再考的日子）；onlyDue=false 时全部重练
const dueFilteredCount = computed(() => filteredItems.value.filter(m => isMistakeDue(m)).length)
function startReview(onlyFiltered = true, onlyDue = true) {
  const pool = (onlyFiltered
    ? filteredItems.value
    : allMistakes()).filter(m => !onlyDue || isMistakeDue(m))
  if (pool.length === 0)
    return
  reviewPassed.value = new Set()
  reviewSnapshot.value = [...pool]
  isReviewing.value = true
  nextCard()
}

function stopReview() {
  isReviewing.value = false
  reviewItem.value = null
  reviewSnapshot.value = []
  reviewAudioEl.value?.pause()
}

function reviewPool(): MistakeItem[] {
  const live = new Map(allMistakes().map(m => [m.key, m]))
  return reviewSnapshot.value
    .filter(m => live.has(m.key) && !reviewPassed.value.has(m.key))
    .map(m => live.get(m.key)!)
}

function nextCard() {
  const pool = reviewPool()
  // 答错后点“下一个”应重看同一张（仅剩当前一张时也一样）；
  // 范围内一张不剩才停止，绝不越出快照范围。
  const others = pool.filter(m => m.key !== reviewItem.value?.key)
  const candidates = others.length > 0
    ? others
    : pool
  if (candidates.length === 0) {
    stopReview()
    return
  }
  reviewItem.value = candidates[Math.floor(Math.random() * candidates.length)]
  reviewInput.value = ''
  reviewState.value = 'answering'
  reviewAudioEl.value?.pause()
}

function answerMatches(item: MistakeItem, input: string): boolean {
  if (isMockItem(item))
    return mockReviewMatches(item.title, input)
  if (item.module === 'writing')
    return mockReviewMatches(item.title, input, false)
  if (item.module === 'dictation')
    return diffDictation(item.title, input).perfect
  const answer = input.trim().toLowerCase()
  const expected = item.title
    .toLowerCase()
    .split(/\s+\/\s+|\s*;\s*/)
    .map(s => s.trim())
  return !!answer && expected.includes(answer)
}

function submitAnswer() {
  if (!reviewItem.value || reviewState.value !== 'answering')
    return
  if (answerMatches(reviewItem.value, reviewInput.value)) {
    reviewState.value = 'correct'
    const key = reviewItem.value.key
    const removed = recordMistakeReview(key, true)
    const streak = allMistakes().find(m => m.key === key)?.review?.streak ?? 0
    reviewPassNote.value = removed
      ? `连对 ${MISTAKE_REVIEW_PASSES} 次，已从错词本移出 ✓`
      : `答对了 ✓ ${reviewLabel({ review: allMistakes().find(m => m.key === key)?.review })}，再连对 ${MISTAKE_REVIEW_PASSES - streak} 次移出`
    reviewPassed.value = new Set(reviewPassed.value).add(key)
    const owner = currentUser.value
    reviewTimer = setTimeout(() => {
      if (currentUser.value === owner)
        nextCard()
    }, 800)
  }
  else {
    reviewState.value = 'wrong'
    recordMistakeReview(reviewItem.value.key, false)
  }
}

async function confirmClearAll() {
  if (await confirmDialog('确定要清空整个错词本吗？', { danger: true, confirmText: '清空' }))
    clearMistakes()
}

async function confirmClearModule(module: string, label: string) {
  if (await confirmDialog(`确定要清空「${label}」的错词吗？`, { danger: true, confirmText: '清空' }))
    clearMistakes(module as any)
}

const legacyListeningKeys = computed(() =>
  allMistakes()
    .filter(
      m =>
        m.key.startsWith('listening:') && !m.key.startsWith('listening179:'),
    )
    .map(m => m.key),
)
async function confirmClearLegacyListening() {
  const count = legacyListeningKeys.value.length
  if (count === 0)
    return
  if (
    await confirmDialog(
      `确定要清理 ${count} 条旧听力错题吗？仅删除 listening: 开头、且非 listening179: 的旧键条目（键统一之前产生），新键 listening179: 与其他分组不受影响。此操作不可撤销。`,
      { danger: true, confirmText: '清理' },
    )
  ) {
    legacyListeningKeys.value.forEach(key => removeMistake(key))
  }
}

function mockOpenPath(item: MistakeItem): string | null {
  const meta = decodeMockMistakeMeta(item.hint)
  if (!meta)
    return null
  const path
    = meta.kind === 'listening'
      ? '/mock/listening-test'
      : '/mock/reading-test'
  return `${path}?test=${encodeURIComponent(meta.testId)}`
}

function playReviewAudio() {
  const meta = decodeMockMistakeMeta(reviewItem.value?.hint)
  if (!meta?.audio || !reviewAudioEl.value)
    return
  const el = reviewAudioEl.value
  el.src = resolveMediaUrl(meta.audio)
  el.play().catch(() => {})
}

function formatDate(ts: number) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function detailLines(detail: string) {
  return detail.split('\n').filter(Boolean)
}
</script>

<template>
  <div class="page">
    <div class="mb-5 flex flex-col items-start gap-3">
      <StudyBack to="/" label="首页" />
      <div>
        <h3 class="page-title">
          错词本
        </h3>
        <p class="page-desc">
          做错的会自动收进来。答对后隔 1、3、7 天再考，连对 {{ MISTAKE_REVIEW_PASSES }} 次自动移出。
        </p>
      </div>
    </div>
    <div
      class="card p-4 sm:p-6"
    >
      <div class="items-center justify-between gap-3 lg:flex">
        <div class="mb-4 lg:mb-0">
          <span class="text-sm text-gray-500 font-normal dark:text-gray-400">
            共 {{ totalCount }} 个<template v-if="filteredItems.length !== totalCount">；当前筛选 {{ filteredItems.length }} 个</template>
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="dueFilteredCount > 0 && !isReviewing"
            type="button"
            class="btn-primary"
            title="没复习过的，和按记忆曲线到了该再考的"
            @click="startReview(true)"
          >
            <i class="i-ph-clock-countdown-duotone" aria-hidden="true" />复习今天到期的（{{ dueFilteredCount }}）
          </button>
          <button
            v-if="filteredItems.length > 0 && !isReviewing"
            type="button"
            :class="dueFilteredCount > 0 ? 'btn-secondary' : 'btn-primary'"
            @click="startReview(true, false)"
          >
            全部重练（{{ filteredItems.length }}）
          </button>
          <button
            v-if="legacyListeningKeys.length > 0"
            type="button"
            class="btn bg-amber-100 text-amber-800 dark:bg-amber-500/15 hover:bg-amber-200 dark:text-amber-200"
            @click="confirmClearLegacyListening"
          >
            清理旧听力键（{{ legacyListeningKeys.length }} 条）
          </button>
          <button
            v-if="totalCount > 0"
            type="button"
            class="btn-ghost text-gray-500 hover:text-red-600 dark:hover:text-red-400"
            @click="confirmClearAll"
          >
            清空全部
          </button>
        </div>
      </div>

      <!-- filters -->
      <div
        v-if="totalCount > 0 && !isReviewing"
        class="mt-5 flex flex-wrap gap-3 border-t border-gray-100 pt-4 dark:border-gray-700/60"
      >
        <label class="text-sm text-gray-600 dark:text-gray-300">
          分组
          <select
            v-model="filterModule"
            class="ml-2 field py-1.5"
          >
            <option value="all">
              全部
            </option>
            <option
              v-for="opt in moduleFilterOptions"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </label>
        <label
          v-if="mockTestOptions.length > 0"
          class="text-sm text-gray-600 dark:text-gray-300"
        >
          套卷
          <select
            v-model="filterTestId"
            class="ml-2 field py-1.5"
          >
            <option value="all">
              全部套卷
            </option>
            <option v-for="id in mockTestOptions" :key="id" :value="id">
              {{ id }}
            </option>
          </select>
        </label>
        <label
          v-if="mockPartOptions.length > 0"
          class="text-sm text-gray-600 dark:text-gray-300"
        >
          Part
          <select
            v-model="filterPart"
            class="ml-2 field py-1.5"
          >
            <option value="all">
              全部 Part
            </option>
            <option v-for="p in mockPartOptions" :key="p" :value="p">
              {{ p }}
            </option>
          </select>
        </label>
      </div>

      <!-- 复习模式 -->
      <div v-if="isReviewing && reviewItem" class="mt-6">
        <div
          class="mx-auto max-w-xl border border-gray-200/80 rounded-2xl bg-gray-50/70 p-6 text-center dark:border-gray-700/60 dark:bg-gray-900/40 sm:p-8"
        >
          <div class="mb-2 text-xs text-gray-500 tracking-wider uppercase">
            {{ MISTAKE_MODULE_LABEL[reviewItem.module] || reviewItem.module }} · 剩余
            {{ reviewRemaining }}
          </div>
          <div
            class="mb-3 whitespace-pre-line text-left text-sm text-gray-700 leading-6 dark:text-gray-300"
          >
            <p
              v-for="(line, i) in detailLines(reviewItem.detail)"
              :key="i"
              :class="i === 0 ? 'font-medium text-gray-900 dark:text-white' : ''"
            >
              {{ line }}
            </p>
          </div>
          <div
            v-if="decodeMockMistakeMeta(reviewItem.hint)?.audio"
            class="mb-4"
          >
            <audio ref="reviewAudioEl" class="hidden" preload="none" />
            <button
              type="button"
              class="btn-primary"
              @click="playReviewAudio"
            >
              播放听力原音
            </button>
          </div>
          <div
            v-if="reviewState === 'wrong'"
            class="fx-shake mb-4 rounded-lg bg-red-50 p-3 text-left text-red-700 dark:bg-red-900/30 dark:text-red-300"
          >
            不对，正确答案是：<span class="font-bold">{{
              reviewItem.title
            }}</span>
            <button class="ml-3 underline" @click="nextCard">
              下一个
            </button>
          </div>
          <div
            v-if="reviewState === 'correct'"
            class="fx-pop mb-4 rounded-lg bg-green-50 p-3 text-green-700 font-bold dark:bg-green-900/30 dark:text-green-300"
          >
            {{ reviewPassNote }}
          </div>
          <div v-if="reviewState === 'answering'" class="flex flex-col gap-2 sm:flex-row">
            <input
              v-model="reviewInput"
              type="text"
              autocomplete="off"
              spellcheck="false"
              :placeholder="isMockItem(reviewItem) ? '输入正确答案（选项字母或原文）' : '输入这个单词'"
              class="flex-1 field px-3 py-2.5 text-base"
              @keydown.enter="submitAnswer"
            >
            <button
              type="button"
              class="btn-primary px-5"
              @click="submitAnswer"
            >
              确认
            </button>
          </div>
          <div class="mt-6 flex flex-wrap justify-center gap-4 text-sm">
            <RouterLink
              v-if="mockOpenPath(reviewItem)"
              :to="mockOpenPath(reviewItem)!"
              class="text-blue-600 underline dark:text-blue-400"
            >
              打开原套卷
            </RouterLink>
            <button class="text-gray-400 underline" @click="stopReview">
              退出复习
            </button>
          </div>
        </div>
      </div>

      <!-- 列表模式 -->
      <div v-else class="mt-6">
        <div v-if="totalCount === 0" class="py-16 text-center text-gray-400">
          <span class="tile mx-auto mb-4 h-14 w-14 rounded-2xl tile-emerald text-3xl" aria-hidden="true"><i class="i-ph-check-circle-duotone" /></span>
          <p>
            错词本还是空的。词汇 / 打字 / 听力 179 / 模考 / 听写 / 写作练习里记错后会自动收录。
          </p>
        </div>
        <div
          v-else-if="filteredItems.length === 0"
          class="py-12 text-center text-gray-400"
        >
          当前筛选没有错题，试试换成「全部」或其它套卷。
        </div>
        <template v-for="group in pagedGrouped" :key="group.module">
          <div class="mb-2 mt-6 flex items-center justify-between">
            <h4 class="card-title">
              {{ group.label }}（{{ group.total }}）
            </h4>
            <button
              class="text-sm text-gray-400 underline hover:text-gray-600"
              @click="confirmClearModule(group.module, group.label)"
            >
              清空本组
            </button>
          </div>
          <div class="overflow-x-auto border border-gray-100 rounded-lg dark:border-gray-700/60">
            <table
              class="w-full text-left text-sm text-gray-500 dark:text-gray-400"
            >
              <thead
                class="bg-gray-50 text-xs text-gray-500 font-medium dark:bg-gray-900/40 dark:text-gray-400"
              >
                <tr>
                  <th class="px-4 py-3 sm:px-6">
                    答案 / 题目
                  </th>
                  <th class="px-4 py-3 sm:px-6">
                    详情
                  </th>
                  <th class="w-0 px-4 py-3 sm:px-6">
                    错几次
                  </th>
                  <th class="w-0 px-4 py-3 sm:px-6">
                    最近
                  </th>
                  <th class="w-0 px-4 py-3 sm:px-6" />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in group.items"
                  :key="item.key"
                  class="border-b border-gray-100 bg-white transition last:border-b-0 dark:border-gray-700/60 dark:bg-gray-800 hover:bg-gray-50/70 dark:hover:bg-gray-700/30"
                >
                  <td
                    class="px-4 py-4 text-gray-900 font-medium sm:px-6 dark:text-white"
                  >
                    {{ item.title }}
                  </td>
                  <td class="px-4 py-4 sm:px-6">
                    <div class="whitespace-pre-line">
                      {{ item.detail }}
                    </div>
                    <div v-if="item.legacySource" class="mt-1 text-xs">
                      仅调整旧版计数归属：
                      <button
                        class="mr-2 underline"
                        @click="assignLegacyActivity(item.key, 'flashcard')"
                      >
                        重新归入单词自测
                      </button>
                      <button
                        class="underline"
                        @click="assignLegacyActivity(item.key, 'vocabulary')"
                      >
                        重新归入词汇拼写
                      </button>
                    </div>
                    <RouterLink
                      v-if="mockOpenPath(item)"
                      :to="mockOpenPath(item)!"
                      class="mt-1 inline-block text-xs text-blue-600 underline dark:text-blue-400"
                    >
                      打开原套卷
                    </RouterLink>
                  </td>
                  <td class="px-4 py-4 sm:px-6">
                    <span
                      class="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700 font-bold dark:bg-red-900/40 dark:text-red-300"
                    >
                      {{ item.count }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-4 sm:px-6">
                    {{ formatDate(item.lastAt) }}
                    <span
                      v-if="reviewLabel(item)"
                      class="block text-xs"
                      :class="isMistakeDue(item) ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400'"
                      data-review-label
                    >{{ reviewLabel(item) }}</span>
                  </td>
                  <td class="px-4 py-4 sm:px-6">
                    <button
                      title="已掌握，从错词本移除"
                      class="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-green-600 dark:hover:bg-gray-700"
                      @click="removeMistake(item.key)"
                    >
                      <i class="i-carbon-checkmark block" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div
            v-if="group.hidden > 0"
            class="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm"
          >
            <span class="text-gray-500 dark:text-gray-400">本组还有 {{ group.hidden }} 条未显示</span>
            <button
              class="btn-secondary"
              @click="showMore(group.module)"
            >
              再显示 {{ Math.min(PAGE_SIZE, group.hidden) }} 条
            </button>
            <button class="text-gray-500 underline dark:text-gray-400" @click="showAll(group.module, group.total)">
              全部显示
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
