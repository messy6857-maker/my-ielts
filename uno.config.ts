import {
  defineConfig,
  presetAttributify,
  presetIcons,
  presetUno,
  transformerDirectives,
} from 'unocss'

export default defineConfig({
  // 全站设计规范：页面容器、卡片、按钮、图标块都从这里取，页面里少写零散的颜色和圆角
  shortcuts: [
    // 页面容器：hub/统计类页面统一 max-w-5xl，阅读/表单类用 page-narrow
    ['page', 'mx-auto w-full max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8'],
    ['page-wide', 'mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8'],
    ['page-narrow', 'mx-auto w-full max-w-3xl px-4 pt-6 sm:px-6 sm:pt-8'],
    ['page-title', 'text-2xl text-gray-900 font-bold tracking-tight dark:text-white'],
    ['page-desc', 'mt-1.5 text-sm text-gray-500 leading-6 dark:text-gray-400'],
    ['section-label', 'mb-3 text-xs text-gray-500 font-semibold tracking-wider uppercase dark:text-gray-400'],
    // 卡片：统一圆角 xl、细边框、轻阴影；card-link 为可点入口，悬停微浮起
    ['card', 'border border-gray-200/80 rounded-xl bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-800/80'],
    ['card-link', 'card block transition duration-200 hover:border-primary-300 hover:shadow-md hover:-translate-y-0.5 dark:hover:border-primary-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500'],
    // 图标块：入口卡片左侧的彩色方块，用法 tile tile-blue
    ['tile', 'h-10 w-10 shrink-0 grid place-items-center rounded-xl text-xl'],
    [
      /^tile-(\w+)$/,
      ([, c]) => `bg-${c}-50 text-${c}-600 dark:bg-${c}-500/15 dark:text-${c}-300`,
    ],
    // 按钮
    ['btn', 'inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition cursor-pointer select-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900'],
    ['btn-primary', 'btn bg-primary-600 text-white shadow-sm hover:bg-primary-700 dark:bg-primary-500 dark:hover:bg-primary-400'],
    ['btn-secondary', 'btn border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'],
    ['btn-ghost', 'btn text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700/60'],
    ['icon-btn', 'inline-flex items-center justify-center rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700/60 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500'],
    // 表单控件：输入框 / 下拉框统一样式（宽度按需另加 w-*）
    ['field', 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm transition focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/30 dark:border-gray-600 dark:bg-gray-800 dark:text-white'],
    ['card-title', 'text-base text-gray-900 font-semibold dark:text-white'],
    ['link', 'text-primary-600 font-medium hover:text-primary-700 hover:underline dark:text-primary-400 dark:hover:text-primary-300'],
  ],
  theme: {
    colors: {
      primary: {
        50: '#eff6ff',
        100: '#dbeafe',
        200: '#bfdbfe',
        300: '#93c5fd',
        400: '#60a5fa',
        500: '#3b82f6',
        600: '#2563eb',
        700: '#1d4ed8',
        800: '#1e40af',
        900: '#1e3a8a',
        950: '#172554',
      },
    },
    fontFamily: {
      sans: [
        'Inter',
        'ui-sans-serif',
        'system-ui',
        '-apple-system',
        'Segoe UI',
        'PingFang SC',
        'Hiragino Sans GB',
        'Microsoft YaHei',
        'Roboto',
        'Helvetica Neue',
        'Arial',
        'Noto Sans',
        'sans-serif',
        'Apple Color Emoji',
        'Segoe UI Emoji',
        'Segoe UI Symbol',
        'Noto Color Emoji',
      ],
      body: [
        'Inter',
        'ui-sans-serif',
        'system-ui',
        '-apple-system',
        'Segoe UI',
        'PingFang SC',
        'Hiragino Sans GB',
        'Microsoft YaHei',
        'Roboto',
        'Helvetica Neue',
        'Arial',
        'Noto Sans',
        'sans-serif',
        'Apple Color Emoji',
        'Segoe UI Emoji',
        'Segoe UI Symbol',
        'Noto Color Emoji',
      ],
      mono: [
        'ui-monospace',
        'SFMono-Regular',
        'Menlo',
        'Monaco',
        'Consolas',
        'Liberation Mono',
        'Courier New',
        'monospace',
      ],
    },
    transitionProperty: {
      width: 'width',
    },
    textDecoration: ['active'],
    minWidth: {
      kanban: '28rem',
    },
  },
  presets: [
    presetUno(),
    presetAttributify(),
    presetIcons({
      scale: 1.2,
      warn: true,
      collections: {
        carbon: () => import('@iconify-json/carbon/icons.json').then(i => i.default),
        simpleIcons: () => import('@iconify-json/simple-icons/icons.json').then(i => i.default),
        ph: () => import('@iconify-json/ph/icons.json').then(i => i.default),
      },
    }),
  ],
  // 让 <style> 里的 @apply 生效（如单词打字页输入框的聚焦高亮）
  transformers: [
    transformerDirectives(),
  ],
})
