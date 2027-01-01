<!-- eslint-disable eslint-comments/no-unlimited-disable -->
<script setup>
import { resolveAudioUrl } from '../../composables/useAudio'
import { useAudioGroup } from '../../composables/useAudioGroup'
import { loadVocabularyDetails } from '../../composables/useVocabularyDetails'

import {
  readChapterPreference,
  writeChapterPreference,
} from '../../utils/chapterPreference'
import {
  deletionEnvelope,
  entryKey,
  readRecords,
  readValue,
  saveEnvelope,
  saveRecord,
  subscribeStorage,
} from '../../utils/storage'
import {
  emptyVocabularyShell,
  listVocabularyChapters,
  loadVocabularyChapter,
} from './loadVocabulary'

const mediaError = ref('')
const mediaRoot = ref(null)
function retryMedia() {
  mediaError.value = ''
  mediaRoot.value?.querySelectorAll('audio').forEach(audio => audio.load())
}

const managedAudio = useAudioGroup()

const CHAPTER_KEY = 'vocabulary_chapter'

// 四个开关持久化：练习模式、释义、原词、自动播放，刷新后保持上次选择。
const SWITCHES_KEY = 'myielts_vocabulary_switches_v1'
const storedSwitches = (() => {
  try {
    return JSON.parse(localStorage.getItem(SWITCHES_KEY) ?? 'null')
  }
  catch {
    return null
  }
})()
// 从“背单词”的拼写练习进来（?practice=1）直接打开练习模式
const fromSpell = useRoute()?.query?.practice === '1'
const isTrainingModel = ref(useRoute()?.query?.practice === '1' || (storedSwitches?.training ?? false))
const isShowMeaning = ref(storedSwitches?.meaning ?? true)
const isAutoPlayWordAudio = ref(storedSwitches?.autoplay ?? true)
const isOnlyShowErrors = ref(false)
const isFinishTraining = ref(false)
const isShowSource = ref(storedSwitches?.source ?? false)
watch(
  [
    isTrainingModel,
    isShowMeaning,
    isAutoPlayWordAudio,
    isShowSource,
  ],
  () => {
    try {
      localStorage.setItem(SWITCHES_KEY, JSON.stringify({
        training: isTrainingModel.value,
        meaning: isShowMeaning.value,
        autoplay: isAutoPlayWordAudio.value,
        source: isShowSource.value,
      }))
    }
    catch {}
  },
)

const trainingStats = ref('')
const chapters = listVocabularyChapters()
const { currentUser: sessionUser } = useAuth()
const category = ref(
  readChapterPreference(CHAPTER_KEY, chapters, sessionUser.value),
)

const loaded = ref(false)
const refVocabulary = reactive(emptyVocabularyShell())
const chapterDetailError = ref(false)
const chapterLoadError = ref(false)
let chapterLoadSeq = 0
async function loadChapterPayload(chapter = category.value) {
  const seq = ++chapterLoadSeq
  chapterLoadError.value = false
  loaded.value = false
  try {
    // 词表和详情（例句、音标等）是两个独立文件，同时开始下载，省一次往返
    const details = loadVocabularyDetails(chapter).catch(() => null)
    const data = await loadVocabularyChapter(chapter)
    if (seq !== chapterLoadSeq)
      return
    refVocabulary[chapter] = structuredClone(data)
    restoreSpellValues()
    await loadDetails(details)
    if (seq === chapterLoadSeq)
      loaded.value = true
  }
  catch {
    if (seq === chapterLoadSeq) {
      chapterLoadError.value = true
      loaded.value = false
    }
  }
}
async function loadDetails(pending) {
  const chapter = category.value
  chapterDetailError.value = false
  try {
    const data = (pending && await pending) || await loadVocabularyDetails(chapter)
    const cur = refVocabulary[chapter]
    if (!cur?.words?.length)
      return
    for (const word of cur.words.flat())
      Object.assign(word, data[String(word.id)] || {})
  }
  catch {
    if (category.value === chapter)
      chapterDetailError.value = true
  }
}
watch(
  category,
  () => {
    loadChapterPayload()
  },
  { immediate: true },
)
const { addMistake } = useMistakes()
const { setProgress } = useProgress()

// 逐词拼写答案按账号持久化（只存非空输入；进度总数仍走 setProgress 持久化，不改回会话内计算）。
// 键：nsKey('vocabulary_spell_v1')（按账号隔离）；值：{ 章名: { 词 id: 输入 } }。
const SPELL_KEY = 'vocabulary_spell_v2'
function readSpellMap() {
  const owner = useAuth().currentUser.value
  const old = readValue(nsKey('vocabulary_spell_v1'), {})
  for (const [chapter, words] of Object.entries(old)) {
    for (const [id, value] of Object.entries(words || {})) {
      const key = entryKey(SPELL_KEY, `${chapter}|${id}`, owner)
      if (
        typeof value === 'string'
        && value.trim()
        && localStorage.getItem(key) === null
        && !deletionEnvelope(key, owner)
      ) {
        saveEnvelope(
          key,
          {
            __ielts: 2,
            stamp: [0, 'legacy'],
            value,
          },
          'remote',
        )
      }
    }
  }
  const map = {}
  for (const [key, value] of Object.entries(readRecords(SPELL_KEY, owner))) {
    const split = key.lastIndexOf('|')
    const chapter = key.slice(0, split)
    const id = key.slice(split + 1);
    (map[chapter] ||= {})[id] = value
  }
  return map
}
function saveSpellMap(item) {
  if (!item)
    return
  saveRecord(
    SPELL_KEY,
    `${category.value}|${item.id}`,
    item.spellValue || undefined,
    useAuth().currentUser.value,
  )
}
function onSpellInput(event, item) {
  // 纯空白输入在输入时即按未完成处理：不计正确、不持久化空格串，
  // 与失焦归一化口径统一（B3）；此前仅空格会先被计为正确并存盘。
  if (event.target.value && !event.target.value.trim()) {
    item.spellValue = ''
    item.spellError = false
    // :value 绑定值前后同为空，Vue 不会重写 DOM，手动清掉框内空格。
    event.target.value = ''
    saveSpellMap(item)
    trainingStats.value = calcStats()
    syncProgress()
    return
  }
  item.spellValue = event.target.value
  item.spellError
    = !!item.spellValue.trim()
      && !item.word
        .map(v => v.toLowerCase().trim())
        .includes(item.spellValue.toLowerCase().trim())
  saveSpellMap(item)
  trainingStats.value = calcStats()
  syncProgress()
}
function restoreSpellValues() {
  const map = readSpellMap()
  for (const [chapter, cur] of Object.entries(refVocabulary)) {
    if (!cur)
      continue
    const saved = map[chapter] || {}
    for (const group of cur.words) {
      for (const item of group) {
        const stored = saved[item.id]
        const alternatives
          = typeof stored === 'object'
            ? (stored?.alternatives || []).filter(
                value => typeof value === 'string' && value.trim(),
              )
            : []
        // 7d711167 时代已存的无标记分歧对象：无 requiresSelection 但 alternatives > 1，
        // 与新合并对象同款处理（显示置空、强制选择），并一次性把标记写回存储，
        // 使进度派生等其他消费者同步识别；已标记对象不再重复写。
        const needsSelection
          = !!stored?.requiresSelection || alternatives.length > 1
        if (
          typeof stored === 'object'
          && alternatives.length > 1
          && !stored.requiresSelection
        ) {
          saveRecord(
            SPELL_KEY,
            `${chapter}|${item.id}`,
            { ...stored, alternatives, requiresSelection: true },
            useAuth().currentUser.value,
          )
        }
        const value
          = typeof stored === 'string'
            ? stored
            : needsSelection
              ? ''
              : stored?.text
        item.spellAlternatives = alternatives
        if (typeof value === 'string' && value.length > 0) {
          item.spellValue = value
          item.spellError = !item.word
            .map(v => v.toLowerCase().trim())
            .includes(value.toLowerCase().trim())
        }
        else {
          item.spellValue = ''
          item.spellError = false
        }
      }
    }
  }
  trainingStats.value = calcStats()
}
const offSpell = subscribeStorage((key, source) => {
  if (source === 'remote' && (!key || key.startsWith(nsKey(SPELL_KEY))))
    restoreSpellValues()
})
onUnmounted(offSpell)
// 切账号：恢复该账号章节偏好与拼写记录
watch(sessionUser, (user) => {
  const next = readChapterPreference(CHAPTER_KEY, chapters, user)
  if (category.value !== next)
    category.value = next
  restoreSpellValues()
})

watch(category, (newVal) => {
  writeChapterPreference(CHAPTER_KEY, newVal, sessionUser.value)
  // 完成态只属于当轮：切章后新章不得沿用旧章的红/绿完成着色（B2）。
  isFinishTraining.value = false
  trainingStats.value = calcStats()
})

// 开关练习模式时重算统计并清除完成态：刷新后以非练习模式算出的
// 0,0,0 不得在重开练习模式时继续显示（B1）；完成着色只属于当轮（B2）。
watch(isTrainingModel, () => {
  isFinishTraining.value = false
  trainingStats.value = calcStats()
})

function calcStats() {
  let error = 0
  let missing = 0
  let correct = 0
  if (isTrainingModel.value) {
    const cur = refVocabulary[category.value]
    // 遍历所有单词的属性
    for (const group of cur?.words || []) {
      for (const item of group) {
        if (item.spellValue) {
          if (item.spellError)
            error++
          else correct++
        }
        else {
          missing++
        }
      }
    }
  }
  return `${missing} 个未完成，${correct} 个正确，${error} 个错误`
}

onMounted(() => {
  loaded.value = true

  // 只能同时播放一个音频
  const audioTags = document.getElementsByTagName('audio')
  for (const audio of audioTags) {
    audio.onplay = () => {
      for (const _audio of audioTags) {
        _audio.blur()
        if (audio !== _audio)
          _audio.pause()
      }
    }
  }
})

// 音频快捷键：方向键快进/退、空格播放/暂停。
// 只在非输入场景生效（输入框里打空格、移光标不受影响），
// 且离开词汇页时卸载，避免监听常驻全站、每次进页叠加。
function onAudioKeydown(ev) {
  const t = ev.target
  if (
    t
    && (t.tagName === 'INPUT'
      || t.tagName === 'TEXTAREA'
      || t.tagName === 'SELECT'
      || t.tagName === 'BUTTON'
      || t.isContentEditable)
  ) {
    return
  }
  if (!['ArrowLeft', 'ArrowRight', ' '].includes(ev.key))
    return
  // 只控制本页的章节音频（不碰页面别处的播放器）
  const audioTag = mediaRoot.value?.querySelector('audio.chapter')
  if (!audioTag)
    return
  ev.preventDefault()
  const keyMap = {
    ArrowLeft: -5,
    ArrowRight: 5,
  }
  audioTag.blur()
  if (keyMap[ev.key])
    audioTag.currentTime = Math.max(0, audioTag.currentTime + keyMap[ev.key])
  if (ev.key === ' ') {
    if (audioTag.paused) {
      // 还没加载好、被别的声音打断或断网时 play() 会失败：这里不当错误处理
      audioTag.play()?.catch(() => {})
    }
    else {
      audioTag.pause()
    }
  }
}

onMounted(() => document.addEventListener('keydown', onAudioKeydown))
onUnmounted(() => document.removeEventListener('keydown', onAudioKeydown))

function play(audioPath) {
  const word = decodeURIComponent(
    audioPath
      .split('/')
      .pop()
      .replace(/\.mp3$/, ''),
  )
  managedAudio.play(audioPath, word, () => {
    mediaError.value = '单词音频加载失败，已尝试浏览器朗读，可重试音频'
  })
}

function copyText(item) {
  const text = `${item.word} ${item.pos} ${item.meaning}`
  navigator.clipboard.writeText(text)
}

function onInputKeydown(e) {
  e.stopPropagation()
  const { key, target } = e
  // console.log(key, target.id)
  if (key === 'Enter') {
    // 切换到下一个 input
    document.getElementById((Number(target.id) + 1).toString())?.focus()
  }
}

// 聚焦时的拼写值（按输入框 id 存），供失焦时判断是否真的改过
const focusSpellValues = {}
function onInputFocusIn(e, audioPath) {
  focusSpellValues[e.target.id] = (e.target.value || '').toLowerCase().trim()
  if (isAutoPlayWordAudio.value)
    play(audioPath)
}

function onInputFocusOut(e, item) {
  const { target } = e
  const spellValue = target.value.toLowerCase().trim()
  if (spellValue.length < 1) {
    item.spellValue = ''
    item.spellError = false
  }
  else {
    item.spellValue = spellValue
    item.spellError = !item.word
      .map(v => v.toLowerCase().trim())
      .includes(spellValue)
    if (item.spellError) {
      // 只有本次输入与聚焦时不一致才记入错词本，同一错词反复失焦不重复计数
      if (spellValue !== focusSpellValues[target.id]) {
        addMistake('vocabulary', {
          key: `spelling:${item.id}`,
          title: item.word.join(' / '),
          detail: `${item.pos} ${item.meaning}`,
          hint: item.example,
        })
      }
    }
  }
  trainingStats.value = calcStats()
  syncProgress()
  saveSpellMap(item)
}

function syncProgress() {
  let done = 0
  let total = 0
  const cur = refVocabulary[category.value]
  if (cur) {
    for (const group of cur.words) {
      for (const item of group) {
        total++
        if (item.spellValue)
          done++
      }
    }
  }
  setProgress('vocabulary', done, total)
  setProgress(`spelling:${category.value}`, done, total)
}

function getInputStyleClass(item) {
  const cls = {
    error:
      'fx-shake ml-4 inline-block border border-red-500 rounded-lg bg-red-50 p-2.5 text-sm text-red-900 dark:border-red-500 focus:border-red-500 dark:bg-gray-700 dark:text-red-500 focus:ring-red-500 placeholder-red-700 dark:placeholder-red-500',
    normal:
      'ml-4 inline-block field py-2.5 dark:placeholder-gray-400',
    success:
      'ml-4 inline-block border border-green-500 rounded-lg bg-green-50 p-2.5 text-sm text-green-900 dark:border-green-500 focus:border-green-500 dark:bg-gray-700 dark:text-green-400 focus:ring-green-500 placeholder-green-700 dark:placeholder-green-500',
  }
  if (isFinishTraining.value) {
    if (item.spellError)
      return cls.error
    if (item.spellValue.length > 0 && !item.spellError)
      return cls.success
  }
  return cls.normal
}

function copyAllError() {
  const words = refVocabulary[category.value].words
  const errorWords = []
  for (const group of words) {
    for (const item of group) {
      if (item.spellError)
        errorWords.push(`${item.word} ${item.pos} ${item.meaning}`)
    }
  }
  navigator.clipboard.writeText(errorWords.join('\n\n'))
}

// 手机上每个词只显示单词和释义，点一下那一行再展开例句和拓展（桌面表格本来就全部显示）
const openRows = ref(new Set())
function toggleRow(event, id) {
  if (isTrainingModel.value || event.target.closest('a, input, .wt-play'))
    return
  if (openRows.value.has(id))
    openRows.value.delete(id)
  else openRows.value.add(id)
}
</script>

<template>
  <p v-if="chapterDetailError" class="m-4 text-amber-700" role="alert">
    例句加载失败。<button class="underline" @click="loadDetails()">
      重试加载
    </button>
  </p>
  <div ref="mediaRoot" class="page-wide">
    <!-- 词汇表在“背单词 → 查单词表”里；从“练拼写”进来的原路返回练拼写 -->
    <div v-if="fromSpell" class="mb-3">
      <StudyBack to="/study/spell" label="练拼写" />
    </div>
    <SectionTabs v-else group="words" />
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
    <div
      class="card p-4 sm:p-6"
    >
      <!-- Card header -->
      <div class="items-center justify-between lg:flex">
        <div class="mb-4 lg:mb-0">
          <h3 class="mb-2 text-xl text-gray-900 font-bold dark:text-white">
            雅思词汇真经
          </h3>
          <span class="text-base text-gray-500 font-normal dark:text-gray-400">涵盖雅思必备核心词，逻辑词群记忆法</span>
        </div>
        <div class="w-full lg:w-auto">
          <!-- 小屏换行，避免「自测卡片」与开关叠在一起 -->
          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="category"
              class="block min-w-[12rem] w-full field sm:w-auto sm:flex-1"
            >
              <!-- <option value="">
                全部章节
              </option> -->
              <option v-for="k in chapters" :key="k" :value="k">
                {{ k }}
              </option>
            </select>
            <p
              v-if="chapterLoadError"
              class="w-full text-sm text-amber-700"
              role="status"
            >
              词表加载失败。<button class="underline" @click="loadChapterPayload()">
                重试
              </button>
            </p>
            <!-- <input type="text" name="email" class="ml-3 block w-full border border-gray-300 rounded-lg bg-gray-50 p-2.5 text-gray-900 dark:border-gray-600 focus:border-primary-500 dark:bg-gray-700 sm:text-sm dark:text-white focus:ring-primary-500 dark:focus:border-primary-500 dark:focus:ring-primary-500 dark:placeholder-gray-400" placeholder="关键词"> -->
            <!-- <div class="relative ml-2 flex-1">
              <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" aria-hidden="true"
                  xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 20 20">
                  <path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z" />
                </svg>
              </div>
              <input v-model="keyword" type="search"
                class="block w-full field py-2.5 pl-10 dark:placeholder-gray-400"
                placeholder="搜索">
            </div> -->
            <label class="inline-flex cursor-pointer items-center">
              <input
                v-model="isTrainingModel"
                type="checkbox"
                class="peer sr-only"
              >
              <div
                class="peer relative h-6 w-11 shrink-0 rounded-full bg-gray-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:border after:border-gray-300 dark:border-gray-600 after:rounded-full after:bg-white dark:bg-gray-700 peer-checked:bg-blue-600 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white dark:peer-focus:ring-blue-800 rtl:peer-checked:after:-translate-x-full"
              />
              <span
                class="ms-3 whitespace-nowrap text-sm text-gray-900 font-medium dark:text-gray-300"
              >练习模式</span>
            </label>
            <label
              v-if="isTrainingModel"
              class="inline-flex cursor-pointer items-center"
            >
              <input
                v-model="isShowMeaning"
                type="checkbox"
                class="peer sr-only"
              >
              <div
                class="peer relative h-6 w-11 shrink-0 rounded-full bg-gray-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:border after:border-gray-300 dark:border-gray-600 after:rounded-full after:bg-white dark:bg-gray-700 peer-checked:bg-blue-600 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white dark:peer-focus:ring-blue-800 rtl:peer-checked:after:-translate-x-full"
              />
              <span
                class="ms-3 whitespace-nowrap text-sm text-gray-900 font-medium dark:text-gray-300"
              >释义</span>
            </label>
            <label
              v-if="isTrainingModel"
              class="inline-flex cursor-pointer items-center"
            >
              <input
                v-model="isShowSource"
                type="checkbox"
                class="peer sr-only"
              >
              <div
                class="peer relative h-6 w-11 shrink-0 rounded-full bg-gray-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:border after:border-gray-300 dark:border-gray-600 after:rounded-full after:bg-white dark:bg-gray-700 peer-checked:bg-blue-600 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white dark:peer-focus:ring-blue-800 rtl:peer-checked:after:-translate-x-full"
              />
              <span
                class="ms-3 whitespace-nowrap text-sm text-gray-900 font-medium dark:text-gray-300"
              >原词</span>
            </label>
            <label
              v-if="isTrainingModel"
              class="inline-flex cursor-pointer items-center"
            >
              <input
                v-model="isAutoPlayWordAudio"
                type="checkbox"
                class="peer sr-only"
              >
              <div
                class="peer relative h-6 w-11 shrink-0 rounded-full bg-gray-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:border after:border-gray-300 dark:border-gray-600 after:rounded-full after:bg-white dark:bg-gray-700 peer-checked:bg-blue-600 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white dark:peer-focus:ring-blue-800 rtl:peer-checked:after:-translate-x-full"
              />
              <span
                class="ms-3 whitespace-nowrap text-sm text-gray-900 font-medium dark:text-gray-300"
              >自动播放</span>
            </label>
          </div>
        </div>
      </div>
      <!-- Table -->
      <div class="mt-4 flex flex-col sm:mt-6">
        <div class="overflow-x-auto rounded-lg">
          <div class="inline-block min-w-full align-middle">
            <div class="ring-1 ring-gray-200 sm:rounded-lg dark:ring-gray-700">
              <table
                class="word-table w-full sm:min-w-[620px] divide-y divide-gray-200 dark:divide-gray-700"
              >
                <thead class="bg-gray-50 dark:bg-gray-900/50">
                  <tr>
                    <th
                      class="px-2 py-3 text-left text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      #
                    </th>
                    <th
                      class="px-2 py-3 text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      <br>
                    </th>
                    <th
                      class="px-2 py-3 text-left text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      词
                    </th>
                    <th
                      class="w-0 text-left text-xs text-gray-500 font-medium dark:text-gray-400"
                    >
                      词性
                    </th>
                    <th
                      class="px-2 py-3 text-left text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      词义
                    </th>
                    <th
                      class="px-2 py-3 text-left text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      例句
                    </th>
                    <th
                      class="px-2 py-3 text-left text-xs text-gray-500 font-medium tracking-wider sm:p-4 dark:text-gray-400"
                    >
                      拓展
                    </th>
                  </tr>
                </thead>
                <tbody class="bg-white dark:bg-gray-800">
                  <tr class="wt-head bg-primary-50/60 dark:bg-primary-500/10">
                    <td
                      colspan="7"
                      class="px-3 py-4 text-sm text-gray-900 font-normal sm:px-4 sm:py-5 dark:text-white"
                    >
                      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div class="flex flex-1 flex-wrap items-center">
                          <span class="text-lg font-semibold">{{ category }}</span>
                          （ {{ refVocabulary[category].groupCount }} 组
                          {{ refVocabulary[category].wordCount }} 个词 ）
                        </div>
                        <div class="justify-items-end">
                          <audio
                            controls
                            class="chapter"
                            @error="
                              mediaError = '章节音频加载失败，请检查网络后重试'
                            "
                            @loadeddata="mediaError = ''"
                          >
                            <source
                              :src="
                                resolveAudioUrl(
                                  `vocabulary/audio/${refVocabulary[category].audio}`,
                                )
                              "
                              type="audio/mpeg"
                            >
                          </audio>
                        </div>
                      </div>
                    </td>
                  </tr>
                  <template
                    v-for="(wordGroup, i) of refVocabulary[category].words"
                    :key="wordGroup.label"
                  >
                    <tr
                      v-for="item of wordGroup"
                      v-show="
                        (isTrainingModel
                          && (isOnlyShowErrors ? item.spellError : true))
                          || !isTrainingModel
                      "
                      :id="`tr_${item.id}`"
                      :key="item.id"
                      :class="{
                        'bg-gray-50 dark:bg-gray-900/30': item.id % 2 === 0,
                        [`group-color-${i % 15}`]: true,
                        'wt-open': openRows.has(item.id),
                        'wt-train': isTrainingModel,
                      }"
                      class="text-sm text-gray-900 dark:text-white"
                      @click="toggleRow($event, item.id)"
                    >
                      <td class="wt-idx px-2 py-3 text-gray-400 sm:p-4">
                        {{ item.id }}
                      </td>
                      <td class="wt-play">
                        <i
                          class="i-ph-speaker-simple-high-bold inline-block cursor-pointer"
                          @click="
                            play(
                              resolveAudioUrl(
                                `vocabulary/audio/${category}/${item.word[0]}.mp3`,
                              ),
                            )
                          "
                        />

                        <template v-if="isTrainingModel">
                          <i
                            class="ml-4 inline-block cursor-pointer"
                            :class="item.showSource ? 'i-ph-eye-slash-bold' : 'i-ph-eye-bold'"
                            title="显示原词"
                            @click="item.showSource = !item.showSource"
                          />
                          <input
                            :id="item.id"
                            :value="item.spellValue"
                            autocomplete="off"
                            :class="getInputStyleClass(item)"
                            type="text"
                            @input="onSpellInput($event, item)"
                            @focusout="onInputFocusOut($event, item)"
                            @focusin="
                              onInputFocusIn(
                                $event,
                                resolveAudioUrl(
                                  `vocabulary/audio/${category}/${item.word[0]}.mp3`,
                                ),
                              )
                            "
                            @keydown="onInputKeydown"
                          >
                          <div
                            v-if="isFinishTraining && item.spellError"
                            class="text-xs text-gray-500"
                          >
                            正确答案：{{ item.word.join(" / ") }}
                          </div>
                          <div
                            v-if="item.spellAlternatives?.length > 1"
                            class="text-xs text-amber-700"
                          >
                            旧答案缺少可比较的时间，请选择要保留的答案：
                            <button
                              v-for="alternative in item.spellAlternatives"
                              :key="alternative"
                              class="mr-2 underline"
                              @click="
                                onSpellInput(
                                  { target: { value: alternative } },
                                  item,
                                );
                                item.spellAlternatives = [];
                              "
                            >
                              {{ alternative }}
                            </button>
                          </div>
                        </template>
                        <div
                          v-if="!isTrainingModel && item.spellAlternatives?.length > 1"
                          class="text-xs text-amber-700"
                        >
                          该词有多个旧答案未选，请到拼写练习选择保留哪一个。
                        </div>
                      </td>
                      <td class="wt-word group relative whitespace-nowrap px-2 py-3 font-medium sm:p-4">
                        <div
                          v-if="
                            !isTrainingModel
                              || item.showSource
                              || (isTrainingModel
                                && isOnlyShowErrors
                                && item.spellError)
                              || isShowSource
                          "
                        >
                          <p v-for="w in item.word" :key="w">
                            <a
                              class="hover:underline"
                              :title="`在剑桥词典中查询 ${w}`"
                              target="_blank"
                              rel="noopener noreferrer"
                              :href="`https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${w}`"
                            >{{ w }}</a>
                          </p>

                          <div
                            class="absolute right-0 top-0 hidden h-100% items-center group-hover:flex"
                            @click="copyText(item)"
                          >
                            <i class="i-ph-copy block cursor-pointer px-4" />
                          </div>
                        </div>
                      </td>
                      <td class="wt-pos" style="font-style: italic; font-family: times">
                        {{ item.pos }}
                      </td>
                      <td class="wt-mean px-2 py-3 sm:min-w-[7.5rem] sm:whitespace-nowrap sm:p-4">
                        {{ isShowMeaning ? item.meaning : "" }}
                        <button
                          v-if="!isTrainingModel"
                          type="button"
                          class="float-right px-1 text-gray-400 sm:hidden"
                          :aria-expanded="openRows.has(item.id)"
                          :aria-label="`${item.word[0]} 的例句和拓展`"
                        >
                          <i class="block transition" :class="openRows.has(item.id) ? 'i-ph-caret-up' : 'i-ph-caret-down'" aria-hidden="true" />
                        </button>
                      </td>
                      <td class="wt-more wt-fold px-2 py-3 text-gray-600 sm:min-w-[14rem] sm:p-4 dark:text-gray-300">
                        {{ isTrainingModel ? "" : item.example }}
                      </td>
                      <td :class="{ 'wt-empty': !item.extra || item.extra === '-' }" class="wt-extra wt-fold px-2 py-3 text-gray-600 sm:p-4 dark:text-gray-300">
                        {{ isTrainingModel ? "" : item.extra }}
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <!-- Card Footer -->
      <div class="flex items-center justify-between pt-3 sm:pt-6">
        <div>
          <p v-if="isTrainingModel">
            {{ trainingStats }}
          </p>
        </div>
        <div v-if="isTrainingModel" class="flex-shrink-0">
          <button
            type="button"
            class="btn-primary"
            @click="isFinishTraining = true"
          >
            完成练习
          </button>
          <button
            type="button"
            class="ml-2 btn-primary"
            @click="isOnlyShowErrors = !isOnlyShowErrors"
          >
            {{ isOnlyShowErrors ? "展示所有" : "仅展示错词" }}
          </button>
          <button
            type="button"
            class="ml-2 btn-primary"
            @click="copyAllError"
          >
            拷贝错词
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
