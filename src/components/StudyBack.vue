<script setup lang="ts">
// 返回上一级：背单词里每个页面左上角都有，去哪一级写死，不依赖浏览器历史。
defineProps<{ to: string, label: string }>()
</script>

<template>
  <RouterLink
    :to="to"
    data-back
    class="btn-ghost shrink-0 px-2.5 py-1.5 text-gray-500 -ml-2.5 dark:text-gray-400"
  >
    <i class="i-ph-arrow-left" aria-hidden="true" />返回{{ label }}
  </RouterLink>
</template>
