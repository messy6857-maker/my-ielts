<script setup>
const year = new Date().getFullYear()
</script>

<template>
  <footer
    class="mt-auto border-t border-gray-200/80 px-4 py-6 md:flex md:items-center md:justify-between dark:border-gray-800 2xl:px-0 md:py-8"
  >
    <p class="flex-1 text-center text-xs text-gray-400 leading-6 dark:text-gray-500">
      &copy; {{ year }} ·
      <span>本站改自开源作品源码，仅用于雅思学习</span>
      <span class="mx-1">·</span>
      <a
        class="hover:text-gray-600 hover:underline dark:hover:text-gray-300"
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noopener noreferrer"
        data-icp
      >浙ICP备2026108341号</a>
    </p>
  </footer>
</template>
