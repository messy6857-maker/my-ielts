import type { RouteRecordRaw } from 'vue-router'
import routes from 'virtual:generated-pages'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import { installErrorReporter } from './utils/errorReporter'
import { installRoutePrefetch } from './utils/prefetchRoutes'
import { registerServiceWorker } from './utils/registerSW'

import '@unocss/reset/tailwind.css'
import './styles/main.css'
import 'uno.css'

const app = createApp(App)
const router = createRouter({
  // 改成 Hash 模式
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    // 旧地址的跳转都写在这里。/listening 原来是听力基本概念，已搬到“雅思考试 → 做题方法”
    ...routes.map(r => r.path === '/listening'
      ? {
          ...r,
          children: [
            { path: '', redirect: '/ielts/guide?part=listening' },
            ...(r.children ?? []),
          ],
        } as RouteRecordRaw
      : r),
    { path: '/ielts/practice', redirect: '/study/spell?source=listening179&mode=synonym' },
    // 各词库的卡片自测已合并到“学新词”，旧地址跳过去
    // 词汇表的单词自测：到期复习去“复习到期的词”，其余去“学新词”
    {
      path: '/vocabulary/flashcard',
      redirect: to => to.query.review === 'due'
        ? { path: '/study/review', query: {} }
        : {
            path: '/study/learn',
            query: { deck: 'vocabulary' },
          },
    },
    { path: '/reading/flashcard', redirect: '/study/learn?deck=reading538' },
    { path: '/listening/flashcard', redirect: '/study/learn?deck=listening179' },
    { path: '/listening/corpus-flashcard', redirect: '/study/learn?deck=corpus' },
    // 各自的拼写练习页已合并到“练拼写”，旧地址带着词源和练法跳过去
    { path: '/vocabulary/typing', redirect: '/study/spell?source=vocabulary&mode=typing' },
    { path: '/listening/179practice', redirect: '/study/spell?source=listening179&mode=synonym' },
    { path: '/listening/corpus-spelling', redirect: '/study/spell?source=corpus&mode=meaning' },
  ],
  // Hash 模式下切换路由浏览器不自动回顶：前进/新开回顶，后退恢复保存的位置（B1）。
  scrollBehavior(to, from, savedPosition) {
    return savedPosition ?? { top: 0 }
  },
})
installErrorReporter(app, router)
app.use(router)
app.mount('#app')
installRoutePrefetch(router)
registerServiceWorker()
