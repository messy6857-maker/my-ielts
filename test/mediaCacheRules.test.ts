import { describe, expect, it } from 'vitest'
import { MEDIA_BASE, resolveAudioUrl, resolveMediaUrl } from '../src/composables/useAudio'
import { MEDIA_ORIGIN_BASE, mediaCacheOf } from '../src/utils/mediaCacheRules'

describe('offline media cache rules', () => {
  it('uses the same media site as the app', () => {
    expect(MEDIA_ORIGIN_BASE).toBe(`${MEDIA_BASE}/`)
  })
  it('caches word clips and images', () => {
    expect(mediaCacheOf(resolveAudioUrl('179_audios/accommodation.mp3'))).toBe('media-clips')
    expect(mediaCacheOf(resolveAudioUrl('vocabulary/audio/01_自然地理/volcano.mp3'))).toBe('media-clips')
    expect(mediaCacheOf(resolveMediaUrl('writing/cam19-test1-task1.png'))).toBe('media-images')
  })
  it('skips long audio and other sites', () => {
    expect(mediaCacheOf(resolveAudioUrl('vocabulary/audio/01_自然地理.mp3'))).toBeNull()
    expect(mediaCacheOf(resolveMediaUrl('mock/cam19-test2-listening-part4.mp3'))).toBeNull()
    expect(mediaCacheOf('https://api.messyey.com/api/sync')).toBeNull()
    expect(mediaCacheOf('https://example.com/a.png')).toBeNull()
  })
})
