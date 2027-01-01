<script setup lang="ts">
import type { Part2Card } from './part2'
import type { SpeakingAnalysis as Analysis } from '~/utils/speechAnalysis'
import { computed, onUnmounted, ref } from 'vue'
import { hasAISettings } from '~/composables/useAISettings'
import { formatRecordingClock, useRecorder } from '~/composables/useRecorder'
import { summarizeForAI } from '~/utils/speechAnalysis'
import AIGradeSpeaking from './AIGradeSpeaking.vue'
import SpeakingAnalysis from './SpeakingAnalysis.vue'
import SpeakingSelfRubric from './SpeakingSelfRubric.vue'

defineProps<{ card: Part2Card }>()
const emit = defineEmits<{ back: [] }>()

type Phase = 'ready' | 'prep' | 'awaiting' | 'talk' | 'done'
const phase = ref<Phase>('ready')
const countdown = ref(0)

const PREP_SECONDS = 60
const TALK_SECONDS = 120

let timer: ReturnType<typeof setInterval> | null = null
let endAt = 0
const recorder = useRecorder()
const analysis = ref<Analysis | null>(null)

const phaseLabel = computed(
  () =>
    ({
      ready: '准备',
      prep: '⏳ 准备中（1 分钟）',
      awaiting: '准备结束，请点击开始陈述',
      talk: '🎙 陈述中（2 分钟）',
      done: '✅ 完成',
    })[phase.value],
)

function clearTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function startPrep() {
  phase.value = 'prep'
  countdown.value = PREP_SECONDS
  clearTimer()
  // 墙钟锚点：后台节流时剩余时间仍按真实时间重算
  endAt = Date.now() + PREP_SECONDS * 1000
  timer = setInterval(() => {
    countdown.value = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
    if (countdown.value <= 0) {
      clearTimer()
      phase.value = 'awaiting'
    }
  }, 1000)
}

async function startTalk() {
  if (recorder.starting.value)
    return
  clearTimer()
  // 陈述开始自动录音：麦克风不可用时不进入 talk 阶段、不启动倒计时，
  // 直接进 done 阶段展示 recorder.error（此前会假装录音倒数 2 分钟）
  const ok = await recorder.start()
  if (!ok) {
    phase.value = 'done'
    return
  }
  phase.value = 'talk'
  countdown.value = TALK_SECONDS
  // 录音成功后才定锚点：权限等待时间不计入 2 分钟陈述
  endAt = Date.now() + TALK_SECONDS * 1000
  timer = setInterval(() => {
    countdown.value = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
    if (countdown.value <= 0)
      finishTalk()
  }, 1000)
}

function finishTalk() {
  clearTimer()
  recorder.stop()
  phase.value = 'done'
}

function retry() {
  clearTimer()
  recorder.clear()
  phase.value = 'ready'
  countdown.value = 0
}

function goBack() {
  // The parent confirms before unmounting. Cancel leaves the recording running.
  emit('back')
}

onUnmounted(() => {
  clearTimer()
  recorder.stop()
})
</script>

<template>
  <div>
    <button
      class="mb-4 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800"
      @click="goBack"
    >
      <i class="i-ph-arrow-left" aria-hidden="true" />返回卡片列表
    </button>

    <!-- Cue card -->
    <div
      class="mb-4 border border-amber-200 rounded-xl bg-amber-50 p-5 dark:border-amber-900/50 dark:bg-amber-900/10"
    >
      <div class="mb-1 text-xs text-gray-500 dark:text-gray-400">
        {{ card.category }} · Part 2
      </div>
      <h3 class="mb-3 text-lg font-bold dark:text-white">
        {{ card.title }}
      </h3>
      <p class="mb-2 text-sm text-gray-500 dark:text-gray-400">
        {{ card.titleCn }}
      </p>
      <div class="text-sm font-bold dark:text-white">
        You should say:
      </div>
      <ul
        class="mt-1 list-disc pl-5 text-sm text-gray-700 leading-6 space-y-1 dark:text-gray-300"
      >
        <li v-for="(b, i) in card.bullets" :key="i">
          {{ b }}
        </li>
      </ul>
    </div>

    <!-- 阶段控制 -->
    <div
      class="card p-5"
    >
      <div class="mb-4 flex items-center justify-between">
        <span class="text-sm font-bold dark:text-white">{{ phaseLabel }}</span>
        <span
          v-if="phase === 'prep' || phase === 'talk'"
          class="text-3xl font-bold tabular-nums"
          :class="
            countdown <= 10
              ? 'text-red-500'
              : 'text-blue-600 dark:text-blue-400'
          "
        >
          {{ formatRecordingClock(countdown) }}
        </span>
      </div>

      <div v-if="phase === 'ready'" class="space-y-3">
        <p class="text-sm text-gray-500 leading-6 dark:text-gray-400">
          考试流程：先 <b>1 分钟准备</b>（可以在纸上记要点），然后
          <b>1–2 分钟陈述</b>。准备结束后点击开始陈述以授权录音，结束后可以回放检查流利度、语法和词汇。
        </p>
        <button
          class="btn-primary"
          @click="startPrep"
        >
          <i class="i-ph-play-fill" />开始 1 分钟准备
        </button>
      </div>

      <div v-if="phase === 'prep' || phase === 'awaiting'" class="space-y-3">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          在纸上快速记下要点，想好开头、中间、结尾。准备好可提前开始。
        </p>
        <button
          class="btn bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
          :disabled="recorder.starting.value"
          @click="startTalk"
        >
          <i class="i-ph-microphone-fill" />{{ phase === 'awaiting' ? '开始陈述' : '提前开始陈述' }}
        </button>
      </div>

      <div v-if="phase === 'talk'" class="space-y-3">
        <p class="flex items-center gap-2 text-sm text-red-500">
          <span
            class="inline-block h-2 w-2 animate-pulse rounded-full bg-red-500"
          />
          正在录音…覆盖所有 bullet points，保持说到 1 分半以上
        </p>
        <button
          class="btn bg-gray-800 text-white shadow-sm dark:bg-gray-600 hover:bg-gray-700 dark:hover:bg-gray-500"
          @click="finishTalk"
        >
          <i class="i-ph-stop-fill" />结束陈述
        </button>
      </div>

      <div v-if="phase === 'done'" class="space-y-3">
        <p
          v-if="recorder.audioUrl.value"
          class="text-sm text-gray-500 dark:text-gray-400"
        >
          回放你的陈述，检查：有没有说满时间？四个要点都覆盖了吗？有没有长时间卡壳？
        </p>
        <p
          v-else-if="!recorder.processing.value"
          class="text-sm text-gray-500 dark:text-gray-400"
        >
          本次没有录音可回放，请检查麦克风后重试。
        </p>
        <p v-if="recorder.processing.value" class="text-sm text-gray-500">
          正在保存录音…
        </p>
        <audio
          v-if="recorder.audioUrl.value"
          :src="recorder.audioUrl.value"
          controls
          class="w-full"
          @error="recorder.error.value = '录音回放失败，请尝试重新录制'"
        />
        <p v-if="recorder.error.value" class="text-sm text-red-500">
          {{ recorder.error.value }}
        </p>
        <div
          v-if="recorder.transcript.value"
          class="rounded-lg bg-gray-50 p-3 text-xs leading-5 dark:bg-gray-900/40"
        >
          <div class="mb-1 text-gray-500 font-bold dark:text-gray-400">
            <i class="i-ph-note-pencil-duotone mr-0.5 inline-block align-[-2px]" aria-hidden="true" />语音转写
          </div>
          <p class="text-gray-700 dark:text-gray-200">
            {{ recorder.transcript.value }}
          </p>
        </div>
        <div
          v-else-if="recorder.audioUrl.value && !recorder.processing.value"
          class="rounded-lg bg-gray-50 p-3 text-xs leading-5 dark:bg-gray-900/40"
        >
          <div class="mb-1 text-gray-500 font-bold dark:text-gray-400">
            <i class="i-ph-note-pencil-duotone mr-0.5 inline-block align-[-2px]" aria-hidden="true" />语音转写
          </div>
          <p v-if="!recorder.transcriptionSupported" class="text-gray-400">
            当前浏览器不支持语音转写（请用 Chrome/Edge），AI
            评分不可用，但录音回放正常。
          </p>
          <p v-else class="text-gray-400">
            未识别出语音内容
          </p>
        </div>
        <SpeakingAnalysis
          v-if="recorder.audioUrl.value && !recorder.processing.value"
          :blob="recorder.audioBlob.value"
          :transcript="recorder.transcript.value"
          :segments="recorder.segments.value"
          :elapsed="recorder.elapsed.value"
          @analyzed="analysis = $event"
        />
        <AIGradeSpeaking
          v-if="recorder.transcript.value.trim() && !recorder.processing.value && hasAISettings()"
          part="part2"
          :question="card.title"
          :transcript="recorder.transcript.value"
          :measured="analysis ? summarizeForAI(analysis) : ''"
          :pronunciation="analysis?.pronunciation.band ?? null"
        />
        <SpeakingSelfRubric
          v-if="!recorder.processing.value && recorder.audioUrl.value"
          part="part2"
          :question="card.title"
        />
        <div class="flex gap-2">
          <button
            class="btn-primary"
            @click="retry"
          >
            <i class="i-ph-arrow-counter-clockwise" />再练一次
          </button>
          <button
            class="btn-secondary"
            @click="goBack"
          >
            换一张卡
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
