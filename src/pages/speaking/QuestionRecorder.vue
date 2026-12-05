<script setup lang="ts">
import type { SpeakingAnalysis as Analysis } from '~/utils/speechAnalysis'
import { onUnmounted, ref } from 'vue'
import { hasAISettings } from '~/composables/useAISettings'
import { formatRecordingClock, useRecorder } from '~/composables/useRecorder'
import { summarizeForAI } from '~/utils/speechAnalysis'
import AIGradeSpeaking from './AIGradeSpeaking.vue'
import SpeakingAnalysis from './SpeakingAnalysis.vue'
import SpeakingSelfRubric from './SpeakingSelfRubric.vue'

defineProps<{ question: string }>()

const {
  isRecording,
  processing,
  starting,
  audioUrl,
  error,
  elapsed,
  transcript,
  segments,
  audioBlob,
  transcriptionSupported,
  transcriptionStopped,
  start,
  stop,
  clear,
} = useRecorder()

const analysis = ref<Analysis | null>(null)

async function toggle() {
  if (isRecording.value)
    stop()
  else await start()
}

// 收起话题/切页签会卸载本组件：卸载时必须停录音，否则麦克风在后台继续开着
onUnmounted(() => {
  stop()
})
</script>

<template>
  <div class="mt-2">
    <div class="flex flex-wrap items-center gap-2">
      <button
        class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-white font-semibold shadow-sm transition disabled:opacity-50"
        :class="
          isRecording
            ? 'bg-red-600 hover:bg-red-700'
            : 'bg-blue-600 hover:bg-blue-700'
        "
        :disabled="starting || processing"
        @click="toggle"
      >
        <i v-if="isRecording" class="i-ph-stop-fill" /><i v-else class="i-ph-microphone-fill" />
        <span v-if="isRecording">停止（{{ formatRecordingClock(elapsed) }}）</span>
        <span v-else>录音回答</span>
      </button>
      <span
        v-if="isRecording"
        class="flex items-center gap-1 text-xs text-red-500"
      >
        <span
          class="inline-block h-2 w-2 animate-pulse rounded-full bg-red-500"
        />录音中…
      </span>
      <span
        v-if="isRecording && !transcriptionSupported"
        class="text-xs text-gray-400"
      >
        转写不可用
      </span>
      <span
        v-else-if="isRecording && transcriptionStopped"
        class="text-xs text-amber-600"
      >
        转写已停止
      </span>
      <span
        v-else-if="isRecording"
        class="text-xs text-green-600"
      >
        转写进行中
      </span>
      <audio
        v-if="audioUrl && !isRecording && !processing"
        :src="audioUrl"
        controls
        class="h-8 max-w-full"
        @error="error = '录音回放失败，请尝试重新录制'"
      />
      <button
        v-if="audioUrl && !isRecording && !processing"
        class="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
        @click="clear"
      >
        清除
      </button>
    </div>
    <p v-if="starting || processing" class="text-xs text-gray-500">
      {{ starting ? '正在等待麦克风权限…' : '正在保存录音…' }}
    </p>
    <p v-if="error" class="mt-1 text-xs text-red-500">
      {{ error }}
    </p>

    <!-- 语音转写 -->
    <div
      v-if="transcript || (audioUrl && !isRecording && !processing)"
      class="mt-2 rounded-lg bg-gray-50 p-3 text-xs leading-5 dark:bg-gray-900/40"
    >
      <div class="mb-1 text-gray-500 font-bold dark:text-gray-400">
        <i class="i-ph-note-pencil-duotone mr-0.5 inline-block align-[-2px]" aria-hidden="true" />语音转写
      </div>
      <p v-if="transcript" class="text-gray-700 dark:text-gray-200">
        {{ transcript }}
      </p>
      <p v-else-if="!transcriptionSupported" class="text-gray-400">
        当前浏览器不支持语音转写（请用 Chrome/Edge），AI
        评分不可用，但录音回放正常。
      </p>
      <p v-else class="text-gray-400">
        未识别出语音内容
      </p>
    </div>

    <!-- 本机录音评分（流利度/发音）→ AI 评分 → 本地自评 -->
    <SpeakingAnalysis
      v-if="audioUrl && !isRecording && !processing"
      :blob="audioBlob"
      :transcript="transcript"
      :segments="segments"
      :elapsed="elapsed"
      @analyzed="analysis = $event"
    />
    <AIGradeSpeaking
      v-if="audioUrl && !isRecording && !processing && transcript.trim() && hasAISettings()"
      :question="question"
      :transcript="transcript"
      :measured="analysis ? summarizeForAI(analysis) : ''"
      :pronunciation="analysis?.pronunciation.band ?? null"
    />
    <SpeakingSelfRubric
      v-if="audioUrl && !isRecording && !processing"
      :question="question"
    />
  </div>
</template>
