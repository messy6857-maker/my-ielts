<script setup lang="ts">
import type { AIGradeResult } from '~/composables/useAISettings'
import type { DiffToken } from '~/composables/useWordDiff'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { onSyncApplied } from '~/composables/syncClient'
import {
  gradeEssayWithAI,
  hasAISettings,
  repairSavedGrade,
} from '~/composables/useAISettings'
import { readJson, useAuth } from '~/composables/useAuth'
import { diffWords } from '~/composables/useWordDiff'
import { saveAiArchive } from '~/utils/archives'

const props = defineProps<{
  task: 'task1' | 'task2'
  question: string
  essay: string
}>()

const { currentUser, logout } = useAuth()
const router = useRouter()

// 登录过期时：先退出再去登录页（登录页已登录会直接跳首页）
async function goRelogin() {
  const result = await logout()
  if (result.cancelled)
    return
  router.push('/login')
}
// AI 批改：所有登录账号可用，每人填自己的 API Key
const canUseAI = computed(() => !!currentUser.value)

const aiLoading = ref(false)
const aiResult = ref<AIGradeResult | null>(null)
const aiError = ref('')
const gradeStep = ref('')

// AI 结果按账号 + 作文内容持久化，切走再回来仍保留。
// 哈希由单 32 位换成双 32 位（FNV-1a + djb2）拼接，碰撞概率远低于原版。
function hashKey(s: string): string {
  let a = 0x811C9DC5
  let b = 5381
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = ((b << 5) + b + c) | 0
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}
function legacyStorageKey(): string {
  const user = currentUser.value
    ? `u_${currentUser.value}`
    : 'guest'
  const s = `${props.task}|${props.question}|${props.essay}`
  let h = 0
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return `myielts_${user}_aigrade_v1_${h.toString(36)}`
}
function storageKey(): string {
  const user = currentUser.value
    ? `u_${currentUser.value}`
    : 'guest'
  const s = `${props.task}|${props.question}|${props.essay}`
  return `myielts_${user}_aigrade_v2_${hashKey(s)}`
}

function loadSaved(): boolean {
  try {
    const key = storageKey()
    const current = repairSavedGrade(readJson<AIGradeResult | null>(key, null), props.task)
    if (current) {
      aiResult.value = current
      return true
    }
    const legacy = repairSavedGrade(readJson<AIGradeResult | null>(legacyStorageKey(), null), props.task)
    if (legacy) {
      aiResult.value = legacy
      // Opening a legacy result is a read. Only a new grading result writes
      // v2, so viewing a result never consumes another archive slot.
      return true
    }
  }
  catch {
    /* ignore */
  }
  return false
}

onMounted(() => {
  loadSaved()
})

const criterionLabels: Record<'ta' | 'cc' | 'lr' | 'gra', string>
  = props.task === 'task1'
    ? {
        ta: '任务完成',
        cc: '连贯衔接',
        lr: '词汇资源',
        gra: '语法',
      }
    : {
        ta: '任务回应',
        cc: '连贯衔接',
        lr: '词汇资源',
        gra: '语法',
      }

let requestId = 0
let controller: AbortController | null = null
let stepTimer: ReturnType<typeof setInterval> | undefined
function invalidate() {
  requestId++
  controller?.abort()
  controller = null
  clearInterval(stepTimer)
  stepTimer = undefined
  aiLoading.value = false
  gradeStep.value = ''
}
async function runAIGrade() {
  if (!canUseAI.value) {
    aiError.value = '请先登录账号再使用 AI 批改'
    return
  }
  invalidate()
  const sequence = requestId
  const owner = currentUser.value
  const key = storageKey()
  controller = new AbortController()
  aiLoading.value = true
  aiError.value = ''
  aiResult.value = null
  const steps = [
    '正在连接 AI…',
    '正在分析作文…',
    '正在按四项标准评分…',
    '正在生成修改建议…',
  ]
  let step = 0
  gradeStep.value = steps[0]
  stepTimer = setInterval(() => {
    gradeStep.value = steps[Math.min(++step, steps.length - 1)]
  }, 4000)
  try {
    const value = await gradeEssayWithAI(
      props.task,
      props.question,
      props.essay,
      controller.signal,
    )
    if (
      sequence !== requestId
      || owner !== currentUser.value
      || key !== storageKey()
    ) {
      return
    }
    aiResult.value = value
    if (!saveAiArchive(key, value, owner))
      aiError.value = '评分已显示，但存档未能保存，请导出备份并清理空间'
  }
  catch (e) {
    if (sequence === requestId) {
      aiError.value = e instanceof Error
        ? e.message
        : '批改失败，请重试'
    }
  }
  finally {
    if (sequence === requestId) {
      clearInterval(stepTimer)
      gradeStep.value = ''
      aiLoading.value = false
    }
  }
}
watch(
  [
    currentUser,
    () => props.task,
    () => props.question,
    () => props.essay,
  ],
  () => {
    invalidate()
    aiResult.value = null
    aiError.value = ''
    loadSaved()
  },
)
const offSync = onSyncApplied(() => {
  if (!aiLoading.value)
    loadSaved()
})
onUnmounted(() => {
  invalidate()
  offSync()
})

function scoreColor(s: number) {
  if (s >= 7)
    return 'text-green-600 dark:text-green-400'
  if (s >= 6)
    return 'text-blue-600 dark:text-blue-400'
  if (s >= 5)
    return 'text-amber-600 dark:text-amber-400'
  return 'text-red-500'
}

// 分数渲染兜底：字符串分数（如 "6.5"）没有 toFixed，非法值显示 — 而不是抛错
function fmtScore(s: unknown): string {
  return typeof s === 'number' && Number.isFinite(s)
    ? s.toFixed(1)
    : '—'
}

// 改写全文与原文的单词级 diff，用于颜色标注改动处
const showDiff = ref(false)
const rewrittenTokens = computed(() => {
  if (!aiResult.value?.rewritten)
    return []
  return diffWords(props.essay, aiResult.value.rewritten)
})

// 按换行切分成段落，每段独立 <p> 显示，段落感分明
const rewrittenParagraphs = computed(() => {
  const paras: DiffToken[][] = [[]]
  for (const t of rewrittenTokens.value) {
    if (/^\s+$/.test(t.text) && t.text.includes('\n')) {
      if (paras[paras.length - 1].length > 0)
        paras.push([])
    }
    else {
      paras[paras.length - 1].push(t)
    }
  }
  return paras.filter(p => p.length > 0)
})

// 非对照模式下过滤掉被删的词（只看改写后）
const visibleParagraphs = computed(() =>
  rewrittenParagraphs.value
    .map(para =>
      showDiff.value
        ? para
        : para.filter(t => t.type !== 'del'),
    )
    .filter(p => p.length > 0),
)

function tokenClass(t: DiffToken): string {
  if (t.type === 'del')
    return 'rounded bg-red-200 px-0.5 text-red-700 line-through dark:bg-red-900/50 dark:text-red-300'
  if (t.type === 'ins') {
    return showDiff.value
      ? 'rounded bg-green-200 px-0.5 text-green-800 dark:bg-green-900/60 dark:text-green-200'
      : 'rounded bg-green-200 px-0.5 dark:bg-green-900/60 dark:text-green-200'
  }
  return ''
}
</script>

<template>
  <div
    class="mb-6 card p-5 sm:p-6"
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h4 class="flex items-center gap-2 card-title">
        <span class="tile h-8 w-8 rounded-lg tile-violet text-lg" aria-hidden="true"><i class="i-ph-sparkle-duotone" /></span>AI 批改
        <span class="text-xs text-gray-400 font-normal">（四项官方标准）</span>
      </h4>
      <div class="flex items-center gap-3">
        <span v-if="!canUseAI" class="text-gray-400" title="locked"><i class="i-ph-lock-simple-duotone inline-block text-lg" aria-hidden="true" /></span>
        <template v-else>
          <router-link
            v-if="!hasAISettings()"
            to="/settings"
            class="text-xs link"
          >
            先去设置 API →
          </router-link>
          <button
            class="btn bg-violet-600 text-white shadow-sm dark:bg-violet-500 hover:bg-violet-700 dark:hover:bg-violet-400"
            :disabled="aiLoading"
            @click="runAIGrade"
          >
            {{ aiLoading ? '批改中…' : aiResult ? '重新批改' : '开始 AI 批改' }}
          </button>
        </template>
      </div>
    </div>

    <p v-if="aiError" class="text-sm text-red-500">
      {{ aiError }}
      <button
        v-if="aiError.includes('登录已过期')"
        class="ml-2 btn-primary px-3 py-1 text-xs"
        @click="goRelogin"
      >
        去登录
      </button>
      <button
        v-else-if="aiError.includes('API Key')"
        class="ml-2 btn-primary px-3 py-1 text-xs"
        @click="$router.push('/settings')"
      >
        去设置
      </button>
    </p>

    <div
      v-if="aiLoading"
      class="flex items-center gap-3 rounded-lg bg-violet-50 p-4 dark:bg-violet-500/10"
    >
      <span
        class="inline-block h-5 w-5 animate-spin border-2 border-violet-300 border-t-violet-700 rounded-full"
      />
      <span class="text-sm text-violet-700 dark:text-violet-300">{{
        gradeStep || '正在批改…'
      }}</span>
    </div>

    <div v-if="aiResult">
      <div class="mb-5 rounded-xl from-violet-50 to-primary-50 bg-gradient-to-br py-5 text-center dark:from-violet-500/10 dark:to-primary-500/10">
        <div
          class="text-5xl font-black tabular-nums"
          :class="scoreColor(aiResult.scores.overall)"
        >
          {{ fmtScore(aiResult.scores.overall) }}
        </div>
        <div class="mt-1 text-xs text-gray-400">
          AI 预估总分
        </div>
      </div>
      <div class="grid grid-cols-2 mb-5 gap-3 sm:grid-cols-4">
        <div
          v-for="(label, key) in criterionLabels"
          :key="key"
          class="border border-gray-100 rounded-lg bg-gray-50/70 p-3 text-center dark:border-gray-700/60 dark:bg-gray-900/40"
        >
          <div
            class="text-2xl font-bold"
            :class="scoreColor(aiResult.scores[key])"
          >
            {{ fmtScore(aiResult.scores[key]) }}
          </div>
          <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {{ label }}
          </div>
        </div>
      </div>

      <div class="mb-5 space-y-3">
        <div v-for="(label, key) in criterionLabels" :key="key">
          <div class="mb-1 text-sm font-bold dark:text-white">
            {{ label }}
          </div>
          <p class="text-sm text-gray-600 leading-6 dark:text-gray-300">
            {{ aiResult.comments?.[key] ?? '' }}
          </p>
        </div>
      </div>

      <div v-if="aiResult.advice" class="mb-5">
        <div class="mb-2 text-sm font-bold dark:text-white">
          📋 四项标准详细修改建议
        </div>
        <div class="space-y-2">
          <div
            v-for="(label, key) in criterionLabels"
            :key="key"
            class="border border-blue-100 rounded-lg bg-blue-50/50 p-3 dark:border-blue-900/40 dark:bg-blue-900/10"
          >
            <div
              class="mb-1 text-xs text-blue-700 font-bold dark:text-blue-300"
            >
              {{ label }} · {{ fmtScore(aiResult.scores[key]) }}分
            </div>
            <p class="text-sm text-gray-700 leading-6 dark:text-gray-200">
              {{ aiResult.advice?.[key] ?? '' }}
            </p>
          </div>
        </div>
      </div>

      <div v-if="aiResult.corrections?.length" class="mb-5">
        <div class="mb-2 text-sm font-bold dark:text-white">
          <i class="i-ph-pencil-simple-line-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />逐句修改
        </div>
        <div class="space-y-2">
          <div
            v-for="(c, i) in aiResult.corrections"
            :key="i"
            class="rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-900/40"
          >
            <p class="text-gray-500 line-through dark:text-gray-400">
              {{ c.original }}
            </p>
            <p class="mt-1 text-green-700 font-medium dark:text-green-400">
              {{ c.fixed }}
            </p>
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              <i class="i-ph-lightbulb-duotone mr-0.5 inline-block align-[-2px] text-amber-500" aria-hidden="true" />{{ c.reason }}
            </p>
          </div>
        </div>
      </div>

      <div v-if="aiResult.rewritten" class="mb-5">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span class="text-sm font-bold dark:text-white"><i class="i-ph-file-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />改写后全文</span>
          <button
            class="text-xs link"
            @click="showDiff = !showDiff"
          >
            {{ showDiff ? '只看改写后' : '对照查看改动' }}
          </button>
        </div>
        <div
          class="break-words rounded-lg bg-gray-50 p-4 text-sm leading-7 dark:bg-gray-900/40 dark:text-gray-200"
        >
          <p
            v-for="(para, pi) in visibleParagraphs"
            :key="pi"
            class="mb-3 last:mb-0"
          >
            <span v-for="(t, i) in para" :key="i" :class="tokenClass(t)">{{
              t.text
            }}</span>
          </p>
        </div>
        <p class="mt-1 text-xs text-gray-400">
          <span class="rounded bg-green-200 px-1 dark:bg-green-900/60">绿色</span>
          为改写新增/修改的词<span v-if="showDiff">，<span
            class="rounded bg-red-200 px-1 line-through dark:bg-red-900/50"
          >红色删除线</span>
            为原文删掉的词</span>
        </p>
      </div>

      <div
        class="border border-violet-100 rounded-lg bg-violet-50/70 p-4 text-sm leading-6 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-gray-200"
      >
        <span class="font-bold"><i class="i-ph-trend-up-duotone mr-1 inline-block align-[-2px] text-violet-500" aria-hidden="true" />提分建议：</span>{{ aiResult.suggestion }}
      </div>
      <p class="mt-3 text-xs text-gray-400">
        AI 批改仅供练习参考，不是官方评分
      </p>
    </div>

    <p
      v-else-if="!aiLoading && !aiError"
      class="text-xs text-gray-400 leading-5"
    >
      <template v-if="canUseAI">
        AI
        会按雅思四项官方标准打分，指出每项的问题，并逐句给出修改建议。需要先在右上角
        <i class="i-ph-gear-six-duotone mr-0.5 inline-block align-[-2px]" aria-hidden="true" />设置页填写 API 地址、Key 和模型。
      </template>
      <template v-else>
        AI 批改需要登录账号（每人填自己的 API Key），游客请先注册/登录。
      </template>
    </p>
  </div>
</template>
