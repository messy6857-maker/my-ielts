<script setup lang="ts">
import { computed, ref } from 'vue'
import { checkSentences, ISSUE_LABEL } from '../utils/sentenceCheck'

// 写作逐句检查（不需要 AI 密钥）：原文里把可以改进的句子标黄，下面逐句列出问题和改法。
const props = defineProps<{ essay: string, task: 'task1' | 'task2' }>()
const result = computed(() => checkSentences(props.essay, props.task))
const flaggedList = computed(() => result.value.paragraphs.flat().filter(s => s.issues.length))
const counts = computed(() => Object.entries(result.value.counts) as Array<[keyof typeof ISSUE_LABEL, number]>)
const active = ref<number | null>(null)
function focus(index: number) {
  active.value = index
  document.getElementById(`sc-item-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
</script>

<template>
  <section class="mb-6 card p-5" data-sentence-check>
    <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h4 class="text-base text-gray-900 font-semibold dark:text-white">
        <i class="i-ph-list-magnifying-glass-duotone mr-1 inline-block align-[-2px] text-primary-500" aria-hidden="true" />逐句检查
        <span class="ml-1 text-xs text-gray-400 font-normal">不需要 AI 密钥</span>
      </h4>
      <span class="text-sm text-gray-500 dark:text-gray-400" data-sentence-summary>
        共 {{ result.total }} 句，<b :class="result.flagged ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'">{{ result.flagged }}</b> 句可以改进
      </span>
    </div>
    <div v-if="counts.length" class="mb-4 flex flex-wrap gap-1.5">
      <span
        v-for="[type, n] in counts"
        :key="type"
        class="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
      >{{ ISSUE_LABEL[type] }} {{ n }}</span>
    </div>

    <!-- 原文：可以改进的句子标黄，点一下跳到下面的说明 -->
    <div class="text-sm text-gray-800 leading-7 space-y-3 dark:text-gray-200">
      <p v-for="(para, pi) in result.paragraphs" :key="pi">
        <template v-for="s in para" :key="s.index">
          <button
            v-if="s.issues.length"
            type="button"
            class="sc-flag"
            :class="{ 'sc-active': active === s.index }"
            :title="s.issues.map(i => i.label).join('、')"
            @click="focus(s.index)"
          >
            {{ s.text }}<sup class="ml-0.5 text-[10px] text-amber-700 font-bold dark:text-amber-300">{{ s.index }}</sup>
          </button>
          <span v-else>{{ s.text }}</span>{{ ' ' }}
        </template>
      </p>
    </div>

    <ol v-if="flaggedList.length" class="mt-5 border-t border-gray-100 pt-4 space-y-3 dark:border-gray-700/60">
      <li
        v-for="s in flaggedList"
        :id="`sc-item-${s.index}`"
        :key="s.index"
        class="rounded-lg p-3 text-sm transition"
        :class="active === s.index ? 'bg-amber-50 dark:bg-amber-500/10' : 'bg-gray-50/70 dark:bg-gray-900/30'"
        data-sentence-item
      >
        <p class="mb-1.5 text-gray-500 dark:text-gray-400">
          <span class="mr-1 text-amber-700 font-bold dark:text-amber-300">第 {{ s.index }} 句</span>
          <span class="italic">{{ s.text.length > 120 ? `${s.text.slice(0, 120)}…` : s.text }}</span>
        </p>
        <ul class="space-y-1">
          <li v-for="(issue, ii) in s.issues" :key="ii" class="flex items-start gap-2">
            <span class="shrink-0 rounded bg-amber-100 px-1.5 text-xs text-amber-800 leading-5 dark:bg-amber-500/20 dark:text-amber-200">{{ issue.label }}</span>
            <span class="text-gray-700 dark:text-gray-300">{{ issue.tip }}</span>
          </li>
        </ul>
      </li>
    </ol>
    <p v-else class="mt-4 text-sm text-emerald-600 dark:text-emerald-400">
      没发现常见的句子问题 👍
    </p>
    <p class="mt-4 text-xs text-gray-400">
      按规则检查缩写、口语词、逗号连句、主谓一致、冠词、句子长度等常见问题，可能漏报或误报，不是评分；需要逐句改写可以用下面的 AI 批改。
    </p>
  </section>
</template>

<style scoped>
.sc-flag {
  @apply inline cursor-pointer rounded bg-amber-100/70 px-0.5 text-left decoration-amber-500 decoration-wavy underline underline-offset-4 transition hover:bg-amber-200/70 dark:bg-amber-500/15 dark:hover:bg-amber-500/25;
}
.sc-active {
  @apply bg-amber-200 dark:bg-amber-500/30;
}
</style>
