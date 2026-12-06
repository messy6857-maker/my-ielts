<script setup lang="ts">
import type { WordInfo } from '../composables/useWordInfo'
import type { StudyCard } from '../utils/studyDeck'
import { parseExtra } from '../pages/vocabulary/extraParser'
import {
  ensureMnemonic,
  ensureSynonymMeanings,
  mnemonicFn,
  synonymMeaning,
  synonymPos,
} from '../pages/vocabulary/vocabExtras'

// 词汇表卡片自评后的词条：释义下面只放一句例句，其余（更多例句、同义词、拓展词、巧记）收进一个“更多”折叠框。
// 自评前不显示任何提示，免得例句、同义词提前透露意思，自评不准。
// 父组件按卡片 key 重建本组件，展开状态每张卡重置。
const props = defineProps<{
  card: StudyCard
  wordInfo: WordInfo | null
  /** 这个词累计答错次数；记错 2 次以上时“更多”默认展开 */
  lapses?: number
}>()

ensureMnemonic()

const mnemonic = computed(() => {
  const m = mnemonicFn.value
    ? mnemonicFn.value(props.card.word, props.card.meaning, props.card.example)
    : null
  // 填空式巧记就是例句挖空，看词条时单词已经露出来了，不再重复
  return m && m.kind !== 'sentence'
    ? m
    : null
})
const extras = computed(() => parseExtra(props.card.extra))
// 联网例句里和词条自带例句重复的去掉
const moreExamples = computed(() => {
  const own = props.card.example?.trim().toLowerCase()
  return (props.wordInfo?.examples ?? [])
    .filter(ex => ex.trim().toLowerCase() !== own)
    .slice(0, 2)
})
const synonyms = computed(() => (props.wordInfo?.synonyms ?? []).slice(0, 8))
const sections = computed(() => [
  moreExamples.value.length > 0 && '例句',
  synonyms.value.length > 0 && '同义词',
  extras.value.length > 0 && '拓展词',
  mnemonic.value && '巧记',
].filter(Boolean) as string[])
const struggling = computed(() => (props.lapses ?? 0) >= 2)
// 同义词中文释义文件较大（约 110KB），只在“更多”展开且确实有同义词时才下载
const opened = ref(false)
watch([
  () => opened.value || struggling.value,
  () => synonyms.value.length,
], ([open, n]) => {
  if (open && n > 0)
    ensureSynonymMeanings()
}, { immediate: true })
</script>

<template>
  <p v-if="card.example" class="mb-6 text-center text-sm text-gray-500 italic dark:text-gray-400" data-example>
    {{ card.example }}
  </p>
  <details
    v-if="sections.length > 0"
    :open="struggling"
    class="mb-6 border border-gray-200 rounded-xl px-4 py-3 text-left text-sm dark:border-gray-700"
    data-more
    @toggle="opened = ($event.target as HTMLDetailsElement).open"
  >
    <summary class="cursor-pointer text-gray-600 font-bold dark:text-gray-300">
      更多：{{ sections.join(' · ') }}
      <span v-if="struggling" class="ml-1 text-xs text-amber-600 font-normal dark:text-amber-400">（这个词你已记错 {{ lapses }} 次）</span>
    </summary>
    <div class="mt-3 space-y-3">
      <div v-if="moreExamples.length > 0">
        <p class="mb-1 text-xs text-gray-500 dark:text-gray-400">
          例句
        </p>
        <p v-for="(ex, i) in moreExamples" :key="i" class="mb-1 text-gray-600 leading-relaxed italic dark:text-gray-400">
          “{{ ex }}”
          <span v-if="wordInfo && wordInfo.word !== card.word.toLowerCase()" class="text-xs text-gray-400 not-italic">（{{ wordInfo.word }} 的例句）</span>
        </p>
      </div>
      <div v-if="synonyms.length > 0" data-synonym-list>
        <p class="mb-1 text-xs text-gray-500 dark:text-gray-400">
          同义词
        </p>
        <ul class="space-y-1">
          <li v-for="(syn, i) in synonyms" :key="i">
            <span class="text-gray-900 font-bold dark:text-white">{{ syn }}</span>
            <span v-if="synonymPos(syn)" class="ml-1 text-gray-500 italic dark:text-gray-400" style="font-family: times">{{ synonymPos(syn) }}</span>
            <span v-if="synonymMeaning(syn)" class="ml-2 text-gray-600 dark:text-gray-400">{{ synonymMeaning(syn) }}</span>
          </li>
        </ul>
      </div>
      <div v-if="extras.length > 0" data-extra-list>
        <p class="mb-1 text-xs text-gray-500 dark:text-gray-400">
          拓展词
        </p>
        <ul class="space-y-1">
          <li v-for="(ex, i) in extras" :key="i" class="leading-relaxed">
            <span class="text-gray-900 font-bold dark:text-white">{{ ex.word }}</span>
            <span v-if="ex.pos" class="ml-1 text-gray-500 italic dark:text-gray-400" style="font-family: times">{{ ex.pos }}</span>
            <span class="ml-2 text-gray-600 dark:text-gray-400">{{ ex.meaning }}</span>
          </li>
        </ul>
      </div>
      <div v-if="mnemonic" data-mnemonic>
        <p class="mb-1 text-xs text-gray-500 dark:text-gray-400">
          {{ mnemonic.title }}
        </p>
        <div v-if="mnemonic.kind === 'parts'" class="mb-1 flex flex-wrap gap-2">
          <span v-for="(part, i) in mnemonic.parts" :key="i" class="rounded bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{{ part.text }}<span class="text-amber-500">（{{ part.gloss }}）</span></span>
        </div>
        <p class="text-gray-700 dark:text-gray-300">
          {{ mnemonic.body }}
        </p>
      </div>
    </div>
  </details>
</template>
