<script setup>
const year = new Date().getFullYear()
</script>

<template>
  <footer
    class="px-4 py-6 md:flex md:items-center md:justify-between dark:bg-gray-800 2xl:px-0 md:py-10"
  >
    <p class="mb-4 flex-1 text-center text-sm text-gray-500 md:mb-0">
      &copy; {{ year }} ·
      <span class="text-xs">本站改自开源作品源码，仅用于雅思学习</span>
      <span class="mx-1 text-xs">·</span>
      <a
        class="text-xs text-gray-500 hover:underline"
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noopener noreferrer"
        data-icp
      >浙ICP备2026108341号</a>
    </p>
  </footer>
</template>
