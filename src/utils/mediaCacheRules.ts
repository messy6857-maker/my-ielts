// 媒体站哪些文件存进离线缓存（Service Worker 和测试共用，不能 import 页面代码）。
// 只存小文件：单词发音（每个几十 KB）和图片；整章音频、模考听力（几 MB 到几十 MB）不存。
export const MEDIA_ORIGIN_BASE = 'https://messy6857-maker.github.io/my-ielts-media/'

export type MediaCacheName = 'media-clips' | 'media-images'

export function mediaCacheOf(href: string): MediaCacheName | null {
  if (!href.startsWith(MEDIA_ORIGIN_BASE))
    return null
  const path = href.slice(MEDIA_ORIGIN_BASE.length).split(/[?#]/)[0]
  // 179_audios/<词>.mp3、vocabulary/audio/<章>/<词>.mp3（章节整段音频 vocabulary/audio/<章>.mp3 不算）
  if (/^(?:179_audios\/[^/]+|vocabulary\/audio\/[^/]+\/[^/]+)\.mp3$/i.test(path))
    return 'media-clips'
  if (/\.(?:png|jpe?g|webp|gif|svg)$/i.test(path))
    return 'media-images'
  return null
}
