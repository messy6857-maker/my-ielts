<script setup lang="ts">
import type { useExamRecovery } from '~/composables/useExamRecovery'
import { mockTestList } from '~/pages/mock/registry'
import { formatCountdown } from '~/pages/mock/types'

// 听力、阅读模考共用的考试顶栏：标题、换套题、倒计时、交卷。默认插槽放在标题前（阅读页的返回键）。
const props = defineProps<{
  recovery: ReturnType<typeof useExamRecovery>
  testId: string
  icon: string
  title: string
  timeLeft: number
  submitted: boolean
}>()
defineEmits<{
  changeTest: [event: Event]
  submit: []
}>()
// icon 仍传 emoji（🎧 / 📖），这里换成图标显示，和开始页一致
const iconClass = computed(() => props.icon === '🎧'
  ? 'i-ph-headphones-duotone text-sky-500'
  : 'i-ph-book-open-text-duotone text-emerald-500')
</script>

<template>
  <div class="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div class="min-w-0 flex flex-wrap items-center gap-2 sm:gap-3">
      <slot />
      <h2 class="flex items-center gap-2 whitespace-nowrap text-xl text-gray-900 font-bold tracking-tight sm:text-2xl dark:text-white">
        <i class="shrink-0" :class="iconClass" aria-hidden="true" />{{ title }}
      </h2>
      <select
        :value="testId"
        :disabled="recovery.blocked.value"
        aria-label="换一套题"
        class="field py-1.5"
        @change="$emit('changeTest', $event)"
      >
        <option v-for="t in mockTestList" :key="t.id" :value="t.id">
          {{ t.label }}
        </option>
      </select>
    </div>
    <div class="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
      <span
        class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-base font-bold font-mono tabular-nums sm:text-lg"
        :class="
          timeLeft < 300
            ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
            : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
        "
      >
        <i class="i-ph-timer-bold" aria-hidden="true" />{{ formatCountdown(timeLeft) }}
      </span>
      <button
        v-if="!submitted"
        :disabled="recovery.retired.value"
        :title="recovery.retired.value ? '退役态下交卷不可用，请用上方横幅按钮处理' : undefined"
        class="btn-primary sm:px-6"
        @click="$emit('submit')"
      >
        交卷
      </button>
    </div>
  </div>
</template>
