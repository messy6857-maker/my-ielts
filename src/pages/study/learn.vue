<script setup lang="ts">
import type { StudyPlan } from '../../components/StudyCardSession.vue'
import type { DeckId, StudyCard } from '../../utils/studyDeck'
import type { WordList } from '../../utils/wordLists'
import { planQueue } from '../../composables/useDeckStore'
import { confirmDialog } from '../../composables/useDialog'
import { nsKey } from '../../composables/useStudyData'
import { useStudyDeck } from '../../composables/useStudyDeck'
import { readChapterPreference, writeChapterPreference } from '../../utils/chapterPreference'
import { loadDeckCards, loadWordLists } from '../../utils/loadStudyCards'
import { DECK_IDS, DECK_META } from '../../utils/studyDeck'
import { listVocabularyChapters } from '../vocabulary/loadVocabulary'

// 学新词：选词库（词汇表再选章节），用统一的卡片自测学今天的新词，顺带复习这个词库里少量到期的词。
// 每个词库的每日新词目标、复习进度各自独立，沿用原来的记录。
defineOptions({ name: 'StudyLearnPage' })

const route = useRoute()
const router = useRouter()
const { currentUser } = useAuth()
const { setProgress, clearChapterProgress } = useProgress()

// 地址里没指定词库时，回到上次学的那个词库
const DECK_KEY = 'study_learn_deck'
function parseDeck(value: unknown): DeckId {
  return DECK_IDS.includes(value as DeckId)
    ? value as DeckId
    : readChapterPreference(DECK_KEY, [...DECK_IDS], currentUser.value, 'vocabulary') as DeckId
}
const deck = ref<DeckId>(parseDeck(route.query.deck))
// 进来先选，点“开始”才出卡片；卡片页的返回键回到这个选择页
const started = ref(false)
// 看完词条要不要再把词遮住拼一遍。阅读考点词不要求拼写。
// 旧版本存的是 recognize / spell / related 三选一，related 按不拼写处理。
type Practice = 'recognize' | 'spell'
const PRACTICE_KEY = 'study_learn_practice'
const spellPref = ref(readChapterPreference(PRACTICE_KEY, ['recognize', 'spell', 'related'], currentUser.value, 'recognize') === 'spell')
const canSpell = computed(() => deck.value !== 'reading538')
const practice = computed<Practice>(() => spellPref.value && canSpell.value
  ? 'spell'
  : 'recognize')
function setSpell(on: boolean) {
  spellPref.value = on
  writeChapterPreference(PRACTICE_KEY, on ? 'spell' : 'recognize', currentUser.value)
}
watch(() => route.query.deck, (value) => {
  deck.value = parseDeck(value)
})
watch(deck, (value) => {
  writeChapterPreference(DECK_KEY, value, currentUser.value)
  if (route.query.deck !== value) {
    router.replace({
      query: { ...route.query, deck: value },
    })
  }
}, { immediate: true })
const stores = Object.fromEntries(DECK_IDS.map(d => [
  d,
  useStudyDeck(d),
])) as Record<DeckId, ReturnType<typeof useStudyDeck>>
const store = computed(() => stores[deck.value])

// 词汇表的章节（和原单词自测记同一个偏好）
const CHAPTER_KEY = 'vocabulary_flashcard_chapter'
const chapters = listVocabularyChapters()
const category = ref(readChapterPreference(CHAPTER_KEY, chapters, currentUser.value))

// 我的词表：选其中一个词表来学（记住上次选的；地址里可以带 list=<词表 id>）
const LIST_KEY = 'study_learn_list'
const wordLists = shallowRef<WordList[]>([])
const listId = ref('')
function pickList(lists: WordList[], user: string | null) {
  const wanted = [
    route.query.list,
    localStorage.getItem(nsKey(LIST_KEY, user)),
  ].find(id => lists.some(l => l.id === id))
  return (wanted as string | undefined) ?? lists[0]?.id ?? ''
}

const cards = shallowRef<StudyCard[]>([])
const ready = ref(false)
const loadError = ref(false)
const version = ref(0)
let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  ready.value = false
  loadError.value = false
  const which = deck.value
  try {
    if (which === 'custom') {
      const lists = await loadWordLists()
      if (seq !== loadSeq)
        return
      wordLists.value = lists
      if (!lists.some(l => l.id === listId.value))
        listId.value = pickList(lists, currentUser.value)
    }
    const list = await loadDeckCards(which, which === 'vocabulary'
      ? category.value
      : which === 'custom'
        ? listId.value || 'none'
        : undefined)
    if (seq !== loadSeq)
      return
    cards.value = list
    ready.value = true
    version.value++
  }
  catch {
    if (seq === loadSeq)
      loadError.value = true
  }
}
watch([deck, category, listId], () => {
  if (deck.value === 'vocabulary')
    writeChapterPreference(CHAPTER_KEY, category.value, currentUser.value)
  if (deck.value === 'custom' && listId.value)
    writeChapterPreference(LIST_KEY, listId.value, currentUser.value)
  load()
}, { immediate: true })
watch(currentUser, (user) => {
  started.value = false
  spellPref.value = readChapterPreference(PRACTICE_KEY, ['recognize', 'spell', 'related'], user, 'recognize') === 'spell'
  deck.value = readChapterPreference(DECK_KEY, [...DECK_IDS], user, deck.value) as DeckId
  listId.value = ''
  const next = readChapterPreference(CHAPTER_KEY, chapters, user)
  if (category.value !== next)
    category.value = next
  else load()
})

// 一轮：今日剩余新词名额 + 这个词库里到期的词（复习配额为每日目标的 3 倍，到期优先）
function build(): StudyPlan {
  const s = store.value
  const plan = planQueue(cards.value, id => s.getSchedule(id), s.goal(), s.remaining())
  return {
    items: [
      ...plan.reviews.map(card => ({ card, isNew: false })),
      ...plan.newWords.map(card => ({ card, isNew: true })),
    ],
    reviewCount: plan.reviews.length,
    dueCount: plan.dueCount,
    newCount: plan.newWords.length,
  }
}
function onFinished({ known, total }: { known: number, total: number }) {
  if (deck.value === 'vocabulary')
    setProgress(`flashcard:${category.value}`, known, total)
  else setProgress(DECK_META[deck.value].progressModule, known, total)
}

const goal = computed({
  get: () => store.value.goal(),
  set: (v: string | number) => store.value.setGoal(Number(v)),
})
const preview = computed(() => {
  void version.value
  return ready.value
    ? build()
    : null
})
function start() {
  if (ready.value)
    started.value = true
}
// 从首页“开始：学新词”进来（start=1）：词表一加载好就用上次的设置开始；没有可学的词就停在选择页。
// 用过就从地址里去掉，返回或刷新时不会又自动开始。
const quickStart = ref(route.query.start === '1')
watch([ready, loadError], () => {
  if (!quickStart.value || (!ready.value && !loadError.value))
    return
  quickStart.value = false
  router.replace({
    query: { ...route.query, deck: deck.value, start: undefined },
  })
  if (preview.value && preview.value.items.length > 0)
    start()
}, { immediate: true })
// 重置记忆：二次确认后清空这个词库的复习进度、自测进度和今日新词计数（错词本、打卡、统计不受影响）
async function resetMemory() {
  const name = DECK_META[deck.value].name
  const ok = await confirmDialog(
    `确定要重置“${name}”的记忆吗？此操作不可撤销。\n\n将清除：\n- ${name}全部单词的记忆曲线（所有词回到新词）\n- ${name}的自测进度\n- 今日已学新词计数\n\n不受影响：错词本、打卡、模考记录、学习统计历史`,
    { danger: true, confirmText: '重置' },
  )
  if (!ok)
    return
  const s = store.value
  s.clear()
  if (deck.value === 'vocabulary') {
    clearChapterProgress()
    setProgress('flashcard', 0, 0)
  }
  else {
    setProgress(DECK_META[deck.value].progressModule, 0, 0)
  }
  s.resetDaily()
}

const SUBTITLE: Record<DeckId, string> = {
  vocabulary: '看到单词先凭感觉自评，再看例句、巧记和拓展词',
  reading538: '看到单词先凭感觉自评，重点记同义替换',
  listening179: '看到单词先凭感觉自评，重点记同义替换',
  corpus: '看到单词先凭感觉自评，再看拼写要点',
  custom: '自己导入或从网站词库里选的词，进度单独记',
}
</script>

<template>
  <StudyCardSession
    v-if="started"
    :title="`学新词 · ${DECK_META[deck].name}`"
    :ready="ready"
    :version="version"
    :build="build"
    back-label="选择"
    :practice="practice"
    @finished="onFinished"
    @exit="started = false"
  />
  <p v-else-if="quickStart" class="page-narrow text-sm text-gray-500 dark:text-gray-400" role="status">
    词表加载中…
  </p>
  <div v-else class="page-narrow" data-setup>
    <div>
      <div class="mb-5 flex flex-col items-start gap-3">
        <StudyBack to="/study" label="背单词" />
        <h3 class="page-title">
          学新词
        </h3>
      </div>

      <div class="card p-4 sm:p-6">
        <div class="mb-2 text-sm text-gray-700 font-bold dark:text-gray-200">
          词库
        </div>
        <div class="grid grid-cols-2 mb-2 gap-2 sm:grid-cols-5">
          <button
            v-for="d in DECK_IDS"
            :key="d"
            :data-deck-choice="d"
            :aria-pressed="deck === d"
            class="border rounded-lg px-3 py-2 text-sm font-medium"
            :class="deck === d ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-200 dark:hover:border-gray-600'"
            @click="deck = d"
          >
            {{ DECK_META[d].name }}
          </button>
        </div>
        <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
          {{ SUBTITLE[deck] }}
        </p>

        <label v-if="canSpell" class="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
          <input
            type="checkbox"
            class="h-4 w-4"
            data-spell-toggle
            :checked="spellPref"
            @change="setSpell(($event.target as HTMLInputElement).checked)"
          >
          看完词条后，遮住单词拼一遍
        </label>

        <div v-if="deck === 'vocabulary'" class="mb-4">
          <label class="mb-2 block text-sm text-gray-700 font-bold dark:text-gray-200" for="learn-chapter">章节</label>
          <select id="learn-chapter" v-model="category" aria-label="章节" class="block w-full field sm:w-60">
            <option v-for="c in chapters" :key="c" :value="c">
              {{ c }}
            </option>
          </select>
        </div>

        <div v-if="deck === 'custom'" class="mb-4">
          <label class="mb-2 block text-sm text-gray-700 font-bold dark:text-gray-200" for="learn-list">词表</label>
          <select v-if="wordLists.length" id="learn-list" v-model="listId" aria-label="词表" class="block w-full field sm:w-72">
            <option v-for="l in wordLists" :key="l.id" :value="l.id">
              {{ l.name }}（{{ l.words.length }}）
            </option>
          </select>
          <p class="mt-2 text-sm text-gray-600 dark:text-gray-300">
            <template v-if="ready && !wordLists.length">
              还没有词表。
            </template>
            <RouterLink to="/study/lists" class="underline" data-manage-lists>
              {{ wordLists.length ? '管理词表' : '去新建一个' }}
            </RouterLink>
          </p>
        </div>

        <p v-if="loadError" class="mb-3 text-sm text-amber-700" role="alert">
          词表加载失败。<button class="underline" @click="load">
            重试
          </button>
        </p>
        <button
          v-else
          data-start
          class="rounded-lg bg-blue-600 px-8 py-2.5 text-white font-bold hover:bg-blue-700 disabled:opacity-50"
          :disabled="!ready || cards.length === 0"
          @click="start"
        >
          开始<span v-if="preview" class="font-normal" data-preview>（新词 {{ preview.newCount }} 个 · 复习 {{ preview.reviewCount }} 个）</span>
        </button>
        <p v-if="preview" class="mt-2 text-xs text-gray-500 dark:text-gray-400">
          今日新词 {{ store.dailyCount() }} / {{ store.goal() }}
        </p>

        <!-- 不常改的放进“更多设置”：每天学几个新词、重置记忆 -->
        <details class="mt-6 border-t border-gray-200 pt-4 dark:border-gray-700" data-more-settings>
          <summary class="cursor-pointer text-sm text-gray-600 dark:text-gray-300">
            设置：每天学几个新词（现在 {{ store.goal() }} 个）、重置记忆
          </summary>
          <div class="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <label class="mb-2 block text-sm text-gray-700 font-bold dark:text-gray-200" for="learn-goal">这个词库每天学几个新词</label>
              <input
                id="learn-goal"
                v-model.lazy="goal"
                type="number"
                min="1"
                max="500"
                aria-label="每日新词目标"
                class="block w-24 border border-gray-300 rounded-lg bg-white p-2.5 text-center text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              >
            </div>
            <button
              title="重置记忆：这个词库全部单词回到新词，从 0 开始"
              class="border border-red-300 rounded-lg bg-white px-3 py-2 text-sm text-red-600 dark:border-red-800 dark:bg-gray-800 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
              @click="resetMemory"
            >
              🔄 重置这个词库的记忆
            </button>
          </div>
        </details>
      </div>
    </div>
  </div>
</template>
