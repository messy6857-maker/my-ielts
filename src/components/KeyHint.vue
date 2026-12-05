<script setup lang="ts">
// 快捷键提示：一行小字列出按键和作用。只在有鼠标的设备（电脑）上显示，手机上隐藏。
defineProps<{ items: Array<[string, string]> }>()
</script>

<template>
  <p class="key-hint" aria-hidden="true">
    <span v-for="[key, label] in items" :key="key" class="inline-flex items-center gap-1">
      <kbd class="kbd">{{ key }}</kbd>{{ label }}
    </span>
  </p>
</template>

<style scoped>
.key-hint {
  @apply mt-4 hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-gray-400 dark:text-gray-500;
}
@media (hover: hover) and (pointer: fine) {
  .key-hint {
    display: flex;
  }
}
.kbd {
  @apply min-w-5 inline-flex items-center justify-center border border-gray-300 rounded border-b-2 bg-white px-1 font-sans text-[11px] text-gray-600 leading-4 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300;
}
</style>
