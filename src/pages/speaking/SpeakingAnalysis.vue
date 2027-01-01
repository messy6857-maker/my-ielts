<script setup lang="ts">
import type { SpeakingAnalysis, TranscriptSegment } from '~/utils/speechAnalysis'
import { computed, onUnmounted, ref, watch } from 'vue'
import { analyzeRecordingBlob, analyzeSpeaking } from '~/utils/speechAnalysis'

// 录音结束后自动出分：在本机解码录音算停顿/语调，结合转写算语速/填充词，
// 估流利度和发音两项。录音不上传，不需要 AI 密钥。
const props = defineProps<{
  blob: Blob | null
  transcript: string
  segments: TranscriptSegment[]
  /** 录音时长（秒），解码失败时用来算语速 */
  elapsed: number
}>()
const emit = defineEmits<{ analyzed: [SpeakingAnalysis | null] }>()

const analyzing = ref(false)
const result = ref<SpeakingAnalysis | null>(null)
let seq = 0
let disposed = false

async function run() {
  const id = ++seq
  result.value = null
  emit('analyzed', null)
  if (!props.blob && !props.transcript.trim()) {
    analyzing.value = false
    return
  }
  analyzing.value = true
  // 让“正在分析”先渲染出来，解码 2 分钟录音要几百毫秒
  await new Promise(r => setTimeout(r, 0))
  const audio = props.blob
    ? await analyzeRecordingBlob(props.blob)
    : null
  if (disposed || id !== seq)
    return
  const value = analyzeSpeaking(audio, props.transcript, props.segments, props.elapsed)
  result.value = value
  analyzing.value = false
  emit('analyzed', value)
}

watch(() => [props.blob, props.transcript, props.segments] as const, run, { immediate: true })
onUnmounted(() => {
  disposed = true
  seq++
})

function scoreColor(s: number | null) {
  if (s == null)
    return 'text-gray-300 dark:text-gray-600'
  if (s >= 7)
    return 'text-emerald-600 dark:text-emerald-400'
  if (s >= 6)
    return 'text-primary-600 dark:text-primary-400'
  if (s >= 5)
    return 'text-amber-600 dark:text-amber-400'
  return 'text-red-500'
}

const metrics = computed(() => {
  const r = result.value
  if (!r)
    return []
  const list: { label: string, value: string, warn: boolean, hint: string }[] = []
  // 没识别出文字时，语速、填充词、重复都是假的 0，不显示
  if (r.words > 0) {
    list.push({
      label: '语速',
      value: `${r.wpm} 词/分`,
      warn: r.wpm > 0 && r.wpm < 90,
      hint: '自然交谈约 120~160 词/分钟',
    })
  }
  if (r.hasAudio) {
    list.push({
      label: '长停顿',
      value: `${r.longPauseCount} 次`,
      warn: r.longPauseCount > 2,
      hint: '超过 1.2 秒的停顿',
    })
  }
  if (r.words > 0) {
    list.push(
      {
        label: '填充词',
        value: `${r.fillerCount} 个`,
        warn: r.fillerCount / r.words > 0.03,
        hint: 'um / uh / you know 等',
      },
      {
        label: '重复',
        value: `${r.repetitions.length} 处`,
        warn: r.repetitions.length > 2,
        hint: '连说两遍的词',
      },
    )
  }
  if (r.confidence != null) {
    list.push({
      label: '识别把握',
      value: `${Math.round(r.confidence * 100)}%`,
      warn: r.confidence < 0.8,
      hint: '语音识别平均有多确定听懂了你',
    })
  }
  if (r.pitchSd != null) {
    list.push({
      label: '语调起伏',
      value: `${r.pitchSd} 半音`,
      warn: r.pitchSd < 1.5,
      hint: '音高变化幅度，太小会显得平',
    })
  }
  return list
})
</script>

<template>
  <section class="mt-3 card p-4" data-speaking-analysis>
    <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h4 class="text-sm text-gray-900 font-semibold dark:text-white">
        <i class="i-ph-waveform-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />录音评分
        <span class="ml-1 text-xs text-gray-400 font-normal">本机分析，不需要 AI 密钥</span>
      </h4>
      <span v-if="result" class="text-xs text-gray-400">说了 {{ result.speakingSeconds }} 秒 · {{ result.words }} 词</span>
    </div>

    <p v-if="analyzing" class="text-xs text-gray-500">
      <i class="i-ph-circle-notch mr-1 inline-block animate-spin align-[-2px]" aria-hidden="true" />正在分析录音…
    </p>

    <template v-else-if="result">
      <div class="grid grid-cols-2 mb-3 gap-2">
        <div class="rounded-lg bg-gray-50 p-3 text-center dark:bg-gray-900/40" data-band="fluency">
          <div class="text-3xl font-bold" :class="scoreColor(result.fluency.band)">
            {{ result.fluency.band?.toFixed(1) ?? '—' }}
          </div>
          <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            流利度（估）
          </div>
        </div>
        <div class="rounded-lg bg-gray-50 p-3 text-center dark:bg-gray-900/40" data-band="pronunciation">
          <div class="text-3xl font-bold" :class="scoreColor(result.pronunciation.band)">
            {{ result.pronunciation.band?.toFixed(1) ?? '—' }}
          </div>
          <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            发音（估）
          </div>
        </div>
      </div>

      <div class="mb-3 flex flex-wrap gap-1.5">
        <span
          v-for="m in metrics"
          :key="m.label"
          class="rounded-full px-2 py-0.5 text-xs"
          :class="m.warn
            ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'
            : 'bg-gray-100 text-gray-600 dark:bg-gray-700/60 dark:text-gray-300'"
          :title="m.hint"
        >{{ m.label }} <b class="font-semibold">{{ m.value }}</b></span>
      </div>

      <div class="text-xs text-gray-600 leading-5 space-y-2 dark:text-gray-300">
        <div>
          <div class="text-gray-900 font-bold dark:text-white">
            流利度与连贯性
          </div>
          <ul class="list-disc pl-4">
            <li v-for="(n, i) in result.fluency.notes" :key="i">
              {{ n }}
            </li>
          </ul>
        </div>
        <div>
          <div class="text-gray-900 font-bold dark:text-white">
            发音
          </div>
          <ul class="list-disc pl-4">
            <li v-for="(n, i) in result.pronunciation.notes" :key="i">
              {{ n }}
            </li>
          </ul>
          <ul v-if="result.unclearSegments.length" class="mt-1.5 space-y-1" data-unclear>
            <li
              v-for="(s, i) in result.unclearSegments.slice(0, 5)"
              :key="i"
              class="rounded bg-amber-50 px-2 py-1 text-amber-900 italic dark:bg-amber-500/10 dark:text-amber-200"
            >
              {{ s }}
            </li>
          </ul>
        </div>
      </div>
      <p class="mt-3 text-xs text-gray-400">
        按语速、停顿、填充词估流利度，按识别清晰度和语调起伏估发音，是规则估算，仅供练习参考；词汇和语法可用 AI 评分。
      </p>
    </template>
  </section>
</template>
