<script setup lang="ts">
import type { DiffToken } from '../../utils/dictationDiff'
import type { SentenceTiming } from './timings/loadTimings'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { resolveMediaUrl } from '../../composables/useAudio'
import { useAuth } from '../../composables/useAuth'
import { useMistakes } from '../../composables/useStudyData'
import { useStudyTimer } from '../../composables/useStudyTimer'
import { readChapterPreference, writeChapterPreference } from '../../utils/chapterPreference'
import { diffDictation } from '../../utils/dictationDiff'
import {
  getDictationPartProgress,
  saveDictationPartProgress,
  summarizeDictationPart,
} from '../../utils/dictationProgress'
import { transcriptSentenceEntries } from '../../utils/text'
import { lookupVocabularyWord } from '../vocabulary/loadVocabulary'
import { loadTestTimings, prefersOriginalAudio } from './timings/loadTimings'

const mediaError = ref('')
// 点读 TTS 失败提示：与上方 mediaError 同款式；取消朗读触发的 onerror
// 因 sequence 已过期而跳过，不会误报。
const ttsError = ref('')
const mediaRoot = ref<HTMLElement | null>(null)
function retryMedia() {
  mediaError.value = ''
  mediaRoot.value?.querySelectorAll('audio').forEach(audio => audio.load())
}

// 16 套题的 transcript，按需导入
const transcriptModules: Record<string, () => Promise<any>> = {
  'cam18-test1': () => import('../mock/cam18-test1-listening-transcript'),
  'cam18-test2': () => import('../mock/cam18-test2-listening-transcript'),
  'cam18-test3': () => import('../mock/cam18-test3-listening-transcript'),
  'cam18-test4': () => import('../mock/cam18-test4-listening-transcript'),
  'cam19-test1': () => import('../mock/cam19-test1-listening-transcript'),
  'cam19-test2': () => import('../mock/cam19-test2-listening-transcript'),
  'cam19-test3': () => import('../mock/cam19-test3-listening-transcript'),
  'cam19-test4': () => import('../mock/cam19-test4-listening-transcript'),
  'cam20-test1': () => import('../mock/cam20-test1-listening-transcript'),
  'cam20-test2': () => import('../mock/cam20-test2-listening-transcript'),
  'cam20-test3': () => import('../mock/cam20-test3-listening-transcript'),
  'cam20-test4': () => import('../mock/cam20-test4-listening-transcript'),
  'cam21-test1': () => import('../mock/cam21-test1-listening-transcript'),
  'cam21-test2': () => import('../mock/cam21-test2-listening-transcript'),
  'cam21-test3': () => import('../mock/cam21-test3-listening-transcript'),
  'cam21-test4': () => import('../mock/cam21-test4-listening-transcript'),
}

const testOptions = [
  { id: 'cam18-test1', label: '剑18 Test 1' },
  { id: 'cam18-test2', label: '剑18 Test 2' },
  { id: 'cam18-test3', label: '剑18 Test 3' },
  { id: 'cam18-test4', label: '剑18 Test 4' },
  { id: 'cam19-test1', label: '剑19 Test 1' },
  { id: 'cam19-test2', label: '剑19 Test 2' },
  { id: 'cam19-test3', label: '剑19 Test 3' },
  { id: 'cam19-test4', label: '剑19 Test 4' },
  { id: 'cam20-test1', label: '剑20 Test 1' },
  { id: 'cam20-test2', label: '剑20 Test 2' },
  { id: 'cam20-test3', label: '剑20 Test 3' },
  { id: 'cam20-test4', label: '剑20 Test 4' },
  { id: 'cam21-test1', label: '剑21 Test 1' },
  { id: 'cam21-test2', label: '剑21 Test 2' },
  { id: 'cam21-test3', label: '剑21 Test 3' },
  { id: 'cam21-test4', label: '剑21 Test 4' },
]

const partOptions = [
  { id: 'part1', label: 'Part 1' },
  { id: 'part2', label: 'Part 2' },
  { id: 'part3', label: 'Part 3' },
  { id: 'part4', label: 'Part 4' },
]

// 记住上次练到哪套、哪个 Part、哪种模式，下次打开接着练
const TEST_KEY = 'listening_intensive_test'
const PART_KEY = 'listening_intensive_part'
const MODE_KEY = 'listening_intensive_mode'
const { currentUser } = useAuth()
function readSelection(user: string | null) {
  return {
    test: readChapterPreference(TEST_KEY, testOptions.map(t => t.id), user),
    part: readChapterPreference(PART_KEY, partOptions.map(p => p.id), user),
    mode: readChapterPreference(MODE_KEY, ['intensive', 'dictation'], user) as StudyMode,
  }
}
const initialSelection = readSelection(currentUser.value)
const selectedTest = ref(initialSelection.test)
const selectedPart = ref(initialSelection.part)
const transcript = ref('')
const showTranscript = ref(false)
const loading = ref(false)
const loadError = ref(false)
const speakingIndex = ref(-1)
const partTimings = ref<SentenceTiming[] | null>(null)
// B-1: timings load in parallel with the transcript; while they load, the
// per-sentence status is unknown — never render it as 'tts' (that would
// mislabel original-audio sentences and actually play TTS).
const timingsLoading = ref(false)
// B-3: a failed dynamic import leaves partTimings null (TTS fallback for
// every sentence) with no hint and no retry; surface it.
const timingsError = ref(false)

type StudyMode = 'intensive' | 'dictation'
const mode = ref<StudyMode>(initialSelection.mode)
watch([selectedTest, selectedPart, mode], ([test, part, studyMode]) => {
  writeChapterPreference(TEST_KEY, test, currentUser.value)
  writeChapterPreference(PART_KEY, part, currentUser.value)
  writeChapterPreference(MODE_KEY, studyMode, currentUser.value)
})

const { addMistake } = useMistakes()
const timer = useStudyTimer()

const sentenceEntries = computed(() =>
  transcriptSentenceEntries(transcript.value),
)
const sentences = computed(() => sentenceEntries.value.map(x => x.display))
const audioEl = ref<HTMLAudioElement | null>(null)
const playbackRate = ref(1)
const rateOptions = [0.75, 1, 1.25, 1.5]
// 单句循环：点读/听写播完一句后停顿一下自动重播，直到点停止
const loopSentence = ref(false)
// 整段播放时跟读高亮：原录音正在播哪一句
const followIndex = ref(-1)
const transcriptListEl = ref<HTMLElement | null>(null)
// 句级原音时间：[start, end, status]，status 为 ok/weak（播原音）、
// tts（无时间，走浏览器朗读并标注）、skip（无可播内容，不配按钮）
function sentenceTiming(idx: number): SentenceTiming | undefined {
  const arr = partTimings.value
  // 只有时间数组与当前显示的分句一一对应时才用原音；否则（如原文
  // 未按预期加载）一律走 TTS，绝不按序号播错句的音频
  if (!arr || arr.length !== sentenceEntries.value.length)
    return undefined
  return arr[idx]
}
function timingStatus(idx: number): string {
  if (timingsLoading.value)
    return 'loading'
  return sentenceTiming(idx)?.[2] ?? 'tts'
}

let timingsSequence = 0
async function loadTimingsForSelection() {
  const sequence = ++timingsSequence
  const test = selectedTest.value
  const part = selectedPart.value
  const isCurrent = () =>
    sequence === timingsSequence && test === selectedTest.value && part === selectedPart.value
  partTimings.value = null
  timingsLoading.value = true
  timingsError.value = false
  try {
    const parts = await loadTestTimings(test)
    if (isCurrent()) {
      partTimings.value = parts?.[part] ?? null
      // M10：该 part 没有时间数据是正常状态（尚未对齐），静默走 TTS；
      // 只有动态 import 失败（catch）才算加载错误。
      timingsError.value = false
    }
  }
  catch {
    if (isCurrent())
      timingsError.value = true
  }
  finally {
    if (isCurrent())
      timingsLoading.value = false
  }
}

// 点读一句：有原音时间就播原录音的这一段，否则用浏览器朗读兜底（在 useSentencePlayback 里）
const {
  sentenceAudioEl,
  stopSentenceAudio,
  onSentenceTimeUpdate,
  playSentence,
  stopSentence,
  cancelSpeech,
} = useSentencePlayback({
  sentences,
  sentenceEntries,
  sentenceTiming,
  timingsLoading,
  audioEl,
  playbackRate,
  loopSentence,
  speakingIndex,
  mediaError,
  ttsError,
})

const audioSrc = computed(() => {
  // mock/cam18-test1-listening-part1.mp3
  const [cam, test] = selectedTest.value.split('-')
  return resolveMediaUrl(
    `mock/${cam}-${test}-listening-${selectedPart.value}.mp3`,
  )
})

const audioRelPath = computed(() => {
  const [cam, test] = selectedTest.value.split('-')
  return `mock/${cam}-${test}-listening-${selectedPart.value}.mp3`
})

let transcriptSequence = 0
async function loadTranscript() {
  const sequence = ++transcriptSequence
  const test = selectedTest.value
  const part = selectedPart.value
  loading.value = true
  loadError.value = false
  transcript.value = ''
  try {
    const mod = await transcriptModules[test]()
    // 导出名如 cam18Test1ListeningTranscript
    if (
      sequence !== transcriptSequence
      || test !== selectedTest.value
      || part !== selectedPart.value
    ) {
      return
    }
    const key = Object.keys(mod).find(k => k.endsWith('ListeningTranscript'))
    if (key)
      transcript.value = mod[key][part] || ''
  }
  catch (e) {
    console.error('加载原文失败', e)
    if (sequence === transcriptSequence)
      loadError.value = true
  }
  if (sequence === transcriptSequence)
    loading.value = false
}

// —— 听写模式 ——
const dictationIndex = ref(0)
const dictationDrafts = reactive(new Map<number, string>())
let stableDictationPool: number[] = []
const dictationTokens = ref<DiffToken[] | null>(null)
const dictationChecked = ref(false)
const dictationPerfect = ref(false)
const dictationAccuracy = ref(0)
const dictationAddedMistake = ref(false)
const dictationMistakeError = ref(false)
// 核对后可以加入“我的词表”的词（没写对、词库里有的）；加到哪个词表可以选，记住上次选的
interface ListWord { key: string, word: string, meaning: string, pos: string }
const dictationListWords = ref<ListWord[]>([])
const wordList = useAddToList()
let listWordSeq = 0
const partSummary = ref({ attempted: 0, perfect: 0, accuracy: 0 })
// A-13: surfaced when a dictation progress save fails, so a lost write is
// visible instead of silent.
const dictationSaveFailed = ref(false)

const dictatableIndexes = computed(() =>
  sentenceEntries.value
    .map((_, i) => i)
    .filter((i) => {
      const status = timingStatus(i)
      // 听写优先原音句；无原音时间的句仍可听写（用 TTS 播）
      return status !== 'skip'
    }),
)

const currentDictationIdx = computed(() => {
  const pool = dictatableIndexes.value
  if (!pool.length)
    return -1
  const i = Math.min(Math.max(0, dictationIndex.value), pool.length - 1)
  return pool[i]
})

const currentDictationEntry = computed(() => {
  const i = currentDictationIdx.value
  return i >= 0
    ? sentenceEntries.value[i]
    : null
})

const dictationInput = computed({
  get: () => dictationDrafts.get(currentDictationIdx.value) ?? '',
  set: (value: string) => {
    const id = currentDictationIdx.value
    if (id < 0)
      return
    if (value)
      dictationDrafts.set(id, value)
    else
      dictationDrafts.delete(id)
  },
})
const displacedDrafts = computed(() =>
  [...dictationDrafts].filter(([id]) => !dictatableIndexes.value.includes(id)),
)

watch([selectedTest, selectedPart, currentUser], () => {
  dictationDrafts.clear()
  stableDictationPool = []
  dictationSaveFailed.value = false
  resetDictationUi()
}, { flush: 'sync' })

function refreshPartSummary() {
  const progress = getDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
  )
  partSummary.value = summarizeDictationPart(progress)
}

// 核对后，没写对的词里词库有的那些：可以加入“我的词表”，之后在背单词或单词地牢里练
async function findListWords(tokens: DiffToken[]) {
  const seq = ++listWordSeq
  dictationListWords.value = []
  const owner = currentUser.value
  const found = new Map<string, ListWord>()
  try {
    for (const tok of tokens) {
      if ((tok.mark !== 'wrong' && tok.mark !== 'missing') || !tok.expected || !/^[a-z][a-z'-]+$/.test(tok.expected))
        continue
      const hit = await lookupVocabularyWord(tok.expected)
      if (hit && hit.word) {
        found.set(`vocab:${hit.id}`, {
          key: `vocab:${hit.id}`,
          word: hit.word,
          meaning: hit.meaning,
          pos: hit.pos ?? '',
        })
      }
    }
  }
  catch {
    // 词库没加载出来：这次不显示，不影响听写
  }
  if (seq !== listWordSeq || owner !== currentUser.value)
    return
  dictationListWords.value = [
    ...found.values(),
  ]
}
function addListWord(word: ListWord) {
  return wordList.add({
    word: word.word,
    meaning: word.meaning,
    pos: word.pos,
    synonyms: [],
  })
}

function resetDictationUi() {
  listWordSeq++
  dictationListWords.value = []
  dictationTokens.value = null
  dictationChecked.value = false
  dictationPerfect.value = false
  dictationAccuracy.value = 0
  dictationAddedMistake.value = false
  dictationMistakeError.value = false
}

function loadDictationCursor() {
  const progress = getDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
  )
  const poolLen = dictatableIndexes.value.length
  dictationIndex.value
    = poolLen > 0
      ? Math.min(progress.cursor, poolLen - 1)
      : 0
  refreshPartSummary()
  resetDictationUi()
}

function playCurrentDictation() {
  const i = currentDictationIdx.value
  if (i < 0)
    return
  playSentence(i)
}

function checkDictation() {
  const entry = currentDictationEntry.value
  // A-11: empty input must not count as a failed attempt. The button is
  // already disabled when empty; this guard closes the Ctrl+Enter path.
  if (!entry || loading.value || timingsLoading.value || dictationChecked.value || !dictationInput.value.trim())
    return
  const expected = entry.text
  const result = diffDictation(expected, dictationInput.value)
  dictationTokens.value = result.tokens
  findListWords(result.tokens)
  dictationChecked.value = true
  dictationPerfect.value = result.perfect
  dictationAccuracy.value = result.accuracy

  const progress = getDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
  )
  const sid = String(currentDictationIdx.value)
  const prev = progress.sentences[sid]
  progress.sentences[sid] = {
    attempts: (prev?.attempts ?? 0) + 1,
    perfect: (prev?.perfect ?? 0) + (result.perfect ? 1 : 0),
    lastAccuracy: result.accuracy,
    lastAt: Date.now(),
  }
  progress.cursor = dictationIndex.value
  // A-13: surface a save failure instead of silently dropping progress.
  dictationSaveFailed.value = !saveDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
    progress,
  )
  refreshPartSummary()
}

function addDictationMistake() {
  const entry = currentDictationEntry.value
  const i = currentDictationIdx.value
  if (!entry || i < 0 || dictationAddedMistake.value)
    return
  const testLabel
    = testOptions.find(t => t.id === selectedTest.value)?.label
      ?? selectedTest.value
  const partLabel
    = partOptions.find(p => p.id === selectedPart.value)?.label
      ?? selectedPart.value
  const timing = sentenceTiming(i)
  const hintParts = [
    `dictationmeta:${JSON.stringify({
      testId: selectedTest.value,
      part: selectedPart.value,
      sentence: i,
      audio: audioRelPath.value,
      start: timing?.[0] ?? null,
      end: timing?.[1] ?? null,
    })}`,
  ]
  const saved = addMistake('dictation', {
    key: `dictation:${selectedTest.value}:${selectedPart.value}:${i}`,
    title: entry.text,
    detail: [
      `${testLabel} · ${partLabel} · 第 ${i + 1} 句`,
      `你的作答：${dictationInput.value.trim() || '（空）'}`,
    ].join('\n'),
    hint: hintParts[0],
  })
  dictationAddedMistake.value = saved
  dictationMistakeError.value = !saved
}

function nextDictationSentence() {
  if (timingsLoading.value)
    return
  const pool = dictatableIndexes.value
  if (!pool.length)
    return
  if (dictationChecked.value)
    dictationDrafts.delete(currentDictationIdx.value)
  if (dictationIndex.value < pool.length - 1)
    dictationIndex.value += 1
  else
    dictationIndex.value = 0
  const progress = getDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
  )
  progress.cursor = dictationIndex.value
  dictationSaveFailed.value = !saveDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
    progress,
  )
  resetDictationUi()
  stopSentence()
}

function prevDictationSentence() {
  if (timingsLoading.value)
    return
  const pool = dictatableIndexes.value
  if (!pool.length)
    return
  if (dictationChecked.value)
    dictationDrafts.delete(currentDictationIdx.value)
  dictationIndex.value
    = dictationIndex.value > 0
      ? dictationIndex.value - 1
      : pool.length - 1
  const progress = getDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
  )
  progress.cursor = dictationIndex.value
  dictationSaveFailed.value = !saveDictationPartProgress(
    currentUser.value,
    selectedTest.value,
    selectedPart.value,
    progress,
  )
  resetDictationUi()
  stopSentence()
}

function tokenClass(mark: DiffToken['mark']) {
  if (mark === 'ok')
    return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
  if (mark === 'wrong')
    return 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 line-through'
  if (mark === 'extra')
    return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200 line-through'
  return 'bg-red-50 text-red-700 underline decoration-wavy dark:bg-red-900/30 dark:text-red-300'
}

watch(
  [selectedTest, selectedPart],
  () => {
    // 切篇/切 Part 先停掉旧朗读并复位高亮，避免旧句读完、新篇高亮错位
    cancelSpeech()
    stopSentenceAudio()
    speakingIndex.value = -1
    followIndex.value = -1
    showTranscript.value = false
    loadTranscript()
    loadTimingsForSelection()
  },
  { immediate: true },
)

watch(
  [
    mode,
    selectedTest,
    selectedPart,
    () => sentenceEntries.value.length,
    currentUser,
  ],
  () => {
    if (mode.value === 'dictation')
      loadDictationCursor()
  },
)

watch([
  dictatableIndexes,
  timingsLoading,
  loading,
  mode,
  currentUser,
], ([indexes, loadingTimes, loadingText, activeMode]) => {
  if (activeMode !== 'dictation' || loadingTimes || loadingText)
    return
  const previous = stableDictationPool
  stableDictationPool = indexes
  const position = dictationIndex.value
  const former = previous[Math.min(position, previous.length - 1)]
  if (former !== undefined) {
    const index = indexes.indexOf(former)
    if (index >= 0) {
      dictationIndex.value = index
      return
    }
    dictationIndex.value = Math.max(0, Math.min(position, indexes.length - 1))
    resetDictationUi()
    stopSentence()
    return
  }
  loadDictationCursor()
})
watch(mode, stopSentence)

onMounted(() => {
  timer.start()
  // 让整段播放器能吸顶（见 main.css 的 listening-sticky-page）
  document.body.classList.add('listening-sticky-page')
})

// 离页时停掉 TTS 与原录音，避免后台继续出声
onUnmounted(() => {
  transcriptSequence++
  timingsSequence++
  cancelSpeech()
  audioEl.value?.pause()
  stopSentenceAudio()
  speakingIndex.value = -1
  timer.pause()
  document.body.classList.remove('listening-sticky-page')
})

function setRate(r: number) {
  playbackRate.value = r
  if (audioEl.value)
    audioEl.value.playbackRate = r
  if (sentenceAudioEl.value)
    sentenceAudioEl.value.playbackRate = r
}

// 整段播放到哪一句：取开始时间不晚于当前时间的最后一句（ok/weak 才有时间）
function sentenceAt(time: number): number {
  let found = -1
  for (let i = 0; i < sentenceEntries.value.length; i++) {
    const timing = sentenceTiming(i)
    if (!prefersOriginalAudio(timing))
      continue
    if (timing![0]! <= time + 0.05) {
      found = time < timing![1]! + 1.5
        ? i
        : -1
    }
    else {
      break
    }
  }
  return found
}

function onMainTimeUpdate() {
  const el = audioEl.value
  if (!el)
    return
  const idx = el.paused && el.currentTime === 0
    ? -1
    : sentenceAt(el.currentTime)
  if (idx === followIndex.value)
    return
  followIndex.value = idx
  if (idx < 0 || el.paused || !showTranscript.value)
    return
  // 跟读时把当前句滚到可见处（只在它跑出视野时才滚，不打扰手动翻看）
  const row = transcriptListEl.value?.querySelector<HTMLElement>(`[data-sentence="${idx}"]`)
  if (!row)
    return
  const rect = row.getBoundingClientRect()
  if (rect.top < 200 || rect.bottom > window.innerHeight - 40)
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

// 点句子文字：整段播放器跳到这一句接着往下播
function seekMainTo(idx: number) {
  // 拖选文字（想复制句子、查词）时松手也会触发点击：有选中文字就不跳播
  if (window.getSelection?.()?.toString().trim())
    return
  const timing = sentenceTiming(idx)
  const el = audioEl.value
  if (!el || !prefersOriginalAudio(timing))
    return
  stopSentence()
  try {
    el.currentTime = Math.max(0, timing![0]!)
  }
  catch {
    return
  }
  followIndex.value = idx
  el.playbackRate = playbackRate.value
  el.play()?.catch(() => {
    mediaError.value = '原音播放失败，请检查网络后重试'
  })
}

// 剑 20 原文的说话人写成 “Speaker 1 (Tamara)”：显示时只留括号里的名字
function speakerLabel(speaker: string) {
  return speaker.match(/^Speaker(?:\s+\d+)?\s*\(([^)]+)\)$/i)?.[1] ?? speaker
}

const testLabel = computed(
  () => testOptions.find(t => t.id === selectedTest.value)?.label ?? selectedTest.value,
)
</script>

<template>
  <div ref="mediaRoot">
    <p
      v-if="mediaError"
      role="alert"
      class="my-3 border border-amber-300 rounded p-3 text-sm text-amber-800 dark:text-amber-300"
    >
      {{ mediaError }}
      <button class="underline" @click="retryMedia">
        重试
      </button>
    </p>
    <p
      v-if="ttsError"
      role="alert"
      class="my-3 border border-amber-300 rounded p-3 text-sm text-amber-800 dark:text-amber-300"
    >
      {{ ttsError }}
    </p>
    <div class="mb-5">
      <h1 class="page-title">
        听力精听
      </h1>
      <p class="page-desc">
        剑 18–21 共 16 套真题原文；精听对照原文逐句点读，或切换听写模式遮住原文跟写
      </p>
    </div>

    <!-- 模式切换 -->
    <div class="mb-4 flex flex-wrap gap-2">
      <button
        :class="mode === 'intensive' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:text-white'"
        class="rounded-lg px-4 py-2 text-sm font-medium"
        @click="mode = 'intensive'"
      >
        精听对照
      </button>
      <button
        :class="mode === 'dictation' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:text-white'"
        class="rounded-lg px-4 py-2 text-sm font-medium"
        @click="mode = 'dictation'"
      >
        听写模式
      </button>
    </div>

    <!-- 选择器 -->
    <div class="mb-4 flex flex-wrap gap-3">
      <select
        v-model="selectedTest"
        class="field"
      >
        <option v-for="t in testOptions" :key="t.id" :value="t.id">
          {{ t.label }}
        </option>
      </select>
      <div class="flex gap-1">
        <button
          v-for="p in partOptions"
          :key="p.id"
          :class="
            selectedPart === p.id
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:text-white'
          "
          class="rounded-lg px-4 py-2 text-sm font-medium"
          @click="selectedPart = p.id"
        >
          {{ p.label }}
        </button>
      </div>
    </div>

    <!-- 音频播放器（精听模式显示整段；听写模式隐藏整段控件，改用句级原音） -->
    <!-- 整段播放器吸顶：往下翻原文时也能随时暂停、调速 -->
    <div
      v-if="mode === 'intensive'"
      class="sticky top-16 z-10 mb-4 card p-3 sm:p-4"
    >
      <audio
        ref="audioEl"
        :src="audioSrc"
        controls
        preload="metadata"
        class="w-full dark:[color-scheme:dark]"
        @error="mediaError = '音频加载失败，请检查网络后重试'"
        @loadeddata="mediaError = ''"
        @loadedmetadata="setRate(playbackRate)"
        @play="stopSentence()"
        @timeupdate="onMainTimeUpdate"
        @seeked="onMainTimeUpdate"
      />
      <!-- 点句原音用独立 audio，避免触发上方播放器的 @play 停句逻辑 -->
      <audio
        ref="sentenceAudioEl"
        :src="audioSrc"
        preload="metadata"
        class="hidden"
        @timeupdate="onSentenceTimeUpdate"
        @ended="stopSentence"
      />
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <span class="text-xs text-gray-500">语速：</span>
        <button
          v-for="r in rateOptions"
          :key="r"
          :class="
            playbackRate === r
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:text-white'
          "
          class="rounded-md px-2.5 py-1 text-xs font-medium transition"
          @click="setRate(r)"
        >
          {{ r }}x
        </button>
        <label class="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
          <input v-model="loopSentence" type="checkbox" class="accent-blue-600">
          点读单句循环
        </label>
      </div>
    </div>
    <audio
      v-else
      ref="sentenceAudioEl"
      :src="audioSrc"
      preload="metadata"
      class="hidden"
      @timeupdate="onSentenceTimeUpdate"
      @ended="stopSentence"
      @error="mediaError = '音频加载失败，请检查网络后重试'"
    />

    <!-- 听写模式 -->
    <div
      v-if="mode === 'dictation'"
      class="mb-4 card p-4"
    >
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-gray-600 dark:text-gray-300">
          {{ testLabel }} · {{ selectedPart.replace('part', 'Part ') }}
          · 第 {{ dictationIndex + 1 }} / {{ dictatableIndexes.length || 0 }} 句
        </p>
        <p class="text-xs text-gray-500 dark:text-gray-400">
          本 Part 各句最近正确率平均
          {{ Math.round(partSummary.accuracy * 100) }}%
          （{{ partSummary.perfect }}/{{ partSummary.attempted || 0 }} 次全对）
        </p>
      </div>

      <p v-if="dictationSaveFailed" class="mb-2 text-xs text-red-600">
        进度保存失败，本次练习记录未落盘，请稍后重试
      </p>

      <details v-if="displacedDrafts.length" class="mb-3 text-sm text-amber-700 dark:text-amber-300">
        <summary>原句已退出听写范围，原作答已保留</summary>
        <p v-for="[id, text] in displacedDrafts" :key="id" class="mt-1 whitespace-pre-wrap break-words">
          第 {{ id + 1 }} 句：{{ text }}
        </p>
      </details>

      <div v-if="loading" class="text-sm text-gray-500">
        加载中…
      </div>
      <div v-else-if="currentDictationEntry" class="space-y-3">
        <p class="text-xs text-gray-400">
          原文已遮住。先听原声（可重播、调慢），再输入整句；比对忽略大小写与标点，数字写法可互通。
        </p>
        <div
          class="min-h-16 flex items-center justify-center rounded-lg bg-gray-100 px-3 py-6 text-sm text-gray-400 dark:bg-gray-900/50"
          aria-hidden="true"
        >
          ░░░░░ 原文已隐藏 ░░░░░
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            class="btn-primary"
            :disabled="timingsLoading"
            @click="speakingIndex === currentDictationIdx ? stopSentence() : playCurrentDictation()"
          >
            {{ timingsLoading ? '加载时间戳…' : speakingIndex === currentDictationIdx ? '停止' : prefersOriginalAudio(sentenceTiming(currentDictationIdx)) ? '播放原声' : '浏览器朗读' }}
          </button>
          <button
            class="btn-secondary"
            :disabled="timingsLoading"
            @click="playCurrentDictation()"
          >
            重播
          </button>
          <span class="text-xs text-gray-500">语速：</span>
          <button
            v-for="r in rateOptions"
            :key="r"
            :class="playbackRate === r ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:text-white'"
            class="rounded px-2 py-1 text-xs"
            @click="setRate(r)"
          >
            {{ r }}x
          </button>
          <label class="flex cursor-pointer items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
            <input v-model="loopSentence" type="checkbox" class="accent-blue-600">
            单句循环
          </label>
        </div>
        <textarea
          v-model="dictationInput"
          rows="3"
          :disabled="dictationChecked || timingsLoading"
          placeholder="在此输入你听到的句子…"
          class="w-full field"
          @keydown.ctrl.enter.prevent="checkDictation"
        />
        <div class="flex flex-wrap gap-2">
          <button
            class="btn bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
            :disabled="dictationChecked || timingsLoading || !dictationInput.trim()"
            @click="checkDictation"
          >
            核对
          </button>
          <button
            class="btn-secondary"
            :disabled="timingsLoading"
            @click="prevDictationSentence"
          >
            上一句
          </button>
          <button
            class="btn-secondary"
            :disabled="timingsLoading"
            @click="nextDictationSentence"
          >
            下一句
          </button>
        </div>

        <div v-if="dictationChecked" class="border-t border-gray-100 pt-3 space-y-2 dark:border-gray-700">
          <p class="text-sm font-medium dark:text-white">
            {{ dictationPerfect ? '全对 ✓' : '有差异' }}
            · 本句正确率 {{ Math.round(dictationAccuracy * 100) }}%
          </p>
          <p class="text-xs text-gray-500">
            绿=正确 · 黄=替换 · 红删线=多写 · 红波浪=漏写
          </p>
          <p class="flex flex-wrap gap-1 text-sm leading-7">
            <span
              v-for="(tok, ti) in dictationTokens"
              :key="ti"
              class="rounded px-1"
              :class="tokenClass(tok.mark)"
            >
              <template v-if="tok.mark === 'ok'">{{ tok.actual }}</template>
              <template v-else-if="tok.mark === 'wrong'">{{ tok.actual }}→{{ tok.expected }}</template>
              <template v-else-if="tok.mark === 'extra'">+{{ tok.actual }}</template>
              <template v-else>⌫{{ tok.expected }}</template>
            </span>
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            原文：{{ currentDictationEntry.text }}
          </p>
          <div v-if="dictationListWords.length" class="text-sm" data-list-words>
            <p class="mb-1 text-xs text-gray-500 dark:text-gray-400">
              没写对的词里，词库有这些。加入我的词表后，可以在背单词或单词地牢里练：
            </p>
            <label v-if="wordList.lists.value.length > 1" class="mb-2 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              加到
              <select
                :value="wordList.target.value"
                aria-label="加到哪个词表"
                class="field px-2 py-1 text-xs"
                @change="wordList.choose(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="l in wordList.lists.value" :key="l.id" :value="l.id">{{ l.name }}</option>
              </select>
            </label>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="w in dictationListWords"
                :key="w.key"
                class="border border-blue-300 rounded-lg px-2 py-1 text-blue-700 dark:border-blue-800 disabled:border-gray-200 dark:text-blue-300 disabled:text-gray-400 dark:disabled:border-gray-700"
                :disabled="wordList.has(w.word)"
                :title="w.meaning"
                @click="addListWord(w)"
              >
                {{ wordList.has(w.word) ? `${w.word} 已在词表里` : `＋ ${w.word} 加入我的词表` }}
              </button>
            </div>
          </div>
          <button
            v-if="!dictationPerfect"
            class="border border-red-300 rounded-lg px-3 py-1.5 text-sm text-red-700 dark:border-red-800 dark:text-red-300 disabled:opacity-50"
            :disabled="dictationAddedMistake"
            @click="addDictationMistake"
          >
            {{ dictationAddedMistake ? '已加入错词本' : '加入错词本' }}
          </button>
          <p v-if="dictationMistakeError" role="alert" class="text-xs text-red-600">
            错题保存失败，请释放空间后重试
          </p>
        </div>
      </div>
      <div v-else-if="loadError" class="text-sm text-gray-500">
        原文加载失败
        <button class="ml-2 underline" @click="loadTranscript()">
          重试
        </button>
      </div>
      <div v-else class="text-sm text-gray-500">
        本 Part 暂无可听写句子
      </div>
    </div>

    <!-- 原文对照（精听模式） -->
    <div
      v-if="mode === 'intensive'"
      class="card"
    >
      <button
        class="w-full flex items-center justify-between p-4 text-left"
        @click="showTranscript = !showTranscript"
      >
        <span class="text-gray-900 font-medium dark:text-white">
          <i class="i-ph-file-text-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />{{ showTranscript ? "隐藏原文" : "查看原文对照" }}
        </span>
        <i class="i-ph-caret-down text-gray-400 transition" :class="showTranscript ? 'rotate-180' : ''" aria-hidden="true" />
      </button>
      <div
        v-if="showTranscript"
        class="border-t border-gray-200 p-4 dark:border-gray-700"
      >
        <div v-if="loading" class="text-sm text-gray-500">
          加载中…
        </div>
        <div v-else-if="sentences.length" ref="transcriptListEl" class="space-y-1">
          <p class="px-2 pb-1 text-xs text-gray-400">
            🔊 只播这一句（可开单句循环）；点句子文字，上方整段录音从这句接着往下播，播到哪句高亮哪句。个别原录音里找不到的句子标 TTS，用系统朗读。
          </p>
          <p v-if="timingsLoading" class="px-2 pb-1 text-xs text-gray-400">
            音频定位加载中，点读按钮稍后出现…
          </p>
          <p v-if="timingsError" class="px-2 pb-1 text-xs text-amber-600">
            音频定位加载失败，点读暂按系统朗读，可
            <button class="ml-1 underline" @click="loadTimingsForSelection()">
              重试
            </button>
          </p>
          <template v-for="(entry, i) in sentenceEntries" :key="i">
            <div
              v-if="timingStatus(i) !== 'skip'"
              :data-sentence="i"
              :class="speakingIndex === i || followIndex === i ? 'bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-900/30 dark:ring-blue-800' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'"
              class="flex items-start gap-2 rounded-lg px-2 py-1.5"
            >
              <button
                v-if="(timingStatus(i) !== 'skip' && timingStatus(i) !== 'loading') || speakingIndex === i"
                class="mt-0.5 shrink-0 rounded-full p-1 text-gray-400 hover:bg-blue-100 hover:text-blue-600 dark:hover:bg-blue-900"
                :title="speakingIndex === i ? '停止' : (timingStatus(i) === 'tts' ? '系统朗读（暂无原音时间）' : '播放原音')"
                @click="speakingIndex === i ? stopSentence() : playSentence(i)"
              >
                <span
                  v-if="speakingIndex === i"
                  class="block h-4 w-4 text-blue-600"
                >⏹</span>
                <span v-else class="i-carbon-volume-up-filled block h-4 w-4" />
              </button>
              <span
                v-if="timingStatus(i) === 'tts'"
                class="mt-1 shrink-0 text-[10px] text-gray-400"
              >TTS</span>
              <p
                class="text-sm text-gray-800 leading-7 dark:text-gray-200"
                :class="prefersOriginalAudio(sentenceTiming(i)) ? 'cursor-pointer' : ''"
                @click="seekMainTo(i)"
              >
                <span
                  v-if="entry.speaker"
                  class="mr-2 rounded bg-gray-100 px-1 text-xs text-gray-600 font-bold dark:bg-gray-700 dark:text-gray-300"
                >{{ speakerLabel(entry.speaker) }}</span>{{ entry.text }}
              </p>
            </div>
          </template>
        </div>
        <div v-else-if="loadError" class="text-sm text-gray-500">
          原文加载失败，点击重试
          <button class="ml-2 underline" @click="loadTranscript()">
            重试
          </button>
        </div>
        <div v-else class="text-sm text-gray-500">
          暂无原文
        </div>
      </div>
    </div>

    <p class="mt-4 text-xs text-gray-400">
      建议用法：先盲听 1–2
      遍做题，再开原文逐句精听或切换听写模式跟写；点句优先播原录音片段，个别无时间戳的句子才用系统朗读。
    </p>
  </div>
</template>
