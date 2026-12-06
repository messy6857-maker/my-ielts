/// <reference types="vitest/config" />

import path from 'node:path'
import Vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import Pages from 'vite-plugin-pages'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '',
  // 每次构建的版本号：新版页签打开时写进 localStorage，还开着的旧版页签据此提示刷新
  define: {
    __APP_BUILD__: JSON.stringify(Date.now()),
  },
  server: {
    host: '0.0.0.0',
    port: 3333,
  },
  resolve: {
    alias: {
      '~/': `${path.resolve(__dirname, 'src')}/`,
    },
  },
  plugins: [
    // Vue 3.5 自带 defineModel、props 解构和 defineOptions，不再需要 Vue Macros
    Vue(),

    // https://github.com/hannoeru/vite-plugin-pages
    Pages({
      extensions: ['vue'],
    }),

    // https://github.com/antfu/unplugin-auto-import
    AutoImport({
      imports: [
        'vue',
        'vue-router',
        '@vueuse/core',
      ],
      dts: true,
      dirs: [
        './src/composables',
      ],
      vueTemplate: true,
    }),

    // https://github.com/antfu/vite-plugin-components
    Components({
      dts: true,
    }),

    // https://github.com/antfu/unocss
    // see uno.config.ts for config
    UnoCSS(),

    // 离线可用 + 可安装：Service Worker 写在 src/sw.ts，注册在 src/utils/registerSW.ts
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      manifest: {
        name: 'My IELTS',
        short_name: 'My IELTS',
        description: '雅思备考：背单词、每日阅读、真题模考',
        lang: 'zh-CN',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f9fafb',
        theme_color: '#2563eb',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        // 网站代码全部预缓存（都带哈希，只在内容变了时重新下载）；404 插图和语法大地图不预缓存。
        // manifest 和其中的图标由插件自动加入，这里不重复列
        globPatterns: ['**/*.{js,css,html}', 'favicon.svg', 'favicon.png'],
        globIgnores: ['404.svg', 'grammar/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],

  build: {
    rollupOptions: {
      output: {
        // 词汇数据模块与组件代码拆包：vocabulary.js（词库）与 wordSentences.ts
        // （例句）本身无任何 import，单独成包可避免被并入组件 chunk、随首屏
        // 或任一组件 chunk 重复加载；组件 chunk 只 import 它们，不内联数据。
        manualChunks(id) {
          if (id.includes('pages/vocabulary/vocabulary.'))
            return 'vocabulary-data'
          // word-sentences-data 规则已删：wordSentences.ts 在应用内仅被
          // import type 引用（构建时擦除），该规则从不产生 chunk。
          return undefined
        },
      },
    },
  },

  // https://github.com/vitest-dev/vitest
  test: {
    environment: 'jsdom',
    // vmThreads：每个测试文件仍各自隔离，但 jsdom 每个线程只建一次，整套测试从约 70 秒降到十几秒
    pool: 'vmThreads',
  },
})
