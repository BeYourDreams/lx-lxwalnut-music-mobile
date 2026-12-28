import { getMusicUrl } from '@/core/music'
import { LOWEST_QUALITY, getNextPlayMusicInfos, resetRandomNextMusicInfo } from '@/core/player/player'
import { checkUrl } from '@/utils/request'
import playerState from '@/store/player/state'
import { isCached } from '@/plugins/player/utils'

// 每次播放当前曲后预取的接下来的歌曲数量
const PRELOAD_COUNT = 3

const preloadMusicInfo = {
  isLoading: false,
  preProgress: 0,
  info: null as LX.Player.PlayMusicInfo | null,
}
const resetPreloadInfo = () => {
  preloadMusicInfo.preProgress = 0
  preloadMusicInfo.info = null
  preloadMusicInfo.isLoading = false
}

// 本轮会话内已处理过 / 跳过 / 请求中的歌曲，避免重复请求
const resolvedIds = new Set<string>()
const skippedIds = new Set<string>()
const requestingIds = new Set<string>()

const resetPrefetchState = () => {
  resolvedIds.clear()
  skippedIds.clear()
  requestingIds.clear()
}

const preloadNextMusicUrl = async (curTime: number, force = false) => {
  if (preloadMusicInfo.isLoading || (!force && curTime - preloadMusicInfo.preProgress < 3)) return
  preloadMusicInfo.isLoading = true
  try {
    // 取接下来的 PRELOAD_COUNT 首（与播放侧相同的选歌逻辑）
    const infos = await getNextPlayMusicInfos(PRELOAD_COUNT)
    for (const info of infos) {
      const musicInfo = info.musicInfo
      if (resolvedIds.has(musicInfo.id) || skippedIds.has(musicInfo.id)) continue
      if (requestingIds.has(musicInfo.id)) continue
      requestingIds.add(musicInfo.id)
      try {
        // 与播放侧同一策略：首选音质失败就降 128k 预取
        const url =
          (await getMusicUrl({ musicInfo }).catch(() => '')) ||
          (await getMusicUrl({ musicInfo, quality: LOWEST_QUALITY }).catch(() => ''))
        if (!url) {
          // 解析失败则跳过该首，本轮不再重复请求
          skippedIds.add(musicInfo.id)
          continue
        }
        // 如果已缓存则跳过
        if (await isCached(url)) {
          resolvedIds.add(musicInfo.id)
          continue
        }
        const available = await checkUrl(url).then(() => true).catch(() => false)
        if (!available) {
          // 缓存失败的歌曲跳过，本轮不再重复请求
          skippedIds.add(musicInfo.id)
          continue
        }
        resolvedIds.add(musicInfo.id)
      } finally {
        requestingIds.delete(musicInfo.id)
      }
    }
  } finally {
    preloadMusicInfo.isLoading = false
  }
}

export default () => {
  const setProgress = (time: number) => {
    if (!playerState.musicInfo.id) return
    preloadMusicInfo.preProgress = time
  }

  const handleSetPlayInfo = () => {
    resetPreloadInfo()
    resetPrefetchState()
  }

  const handleConfigUpdated: typeof global.state_event.configUpdated = (keys, settings) => {
    if (!keys.includes('player.togglePlayMethod')) return
    resetRandomNextMusicInfo()
    resetPrefetchState()
    preloadMusicInfo.info = null
    preloadMusicInfo.preProgress = playerState.progress.nowPlayTime
  }

  const handlePlaying = () => {
    // 当前歌曲开始播放即预加载接下来的歌曲，不必等最后 10 秒
    if (!playerState.musicInfo.id) return
    void preloadNextMusicUrl(playerState.progress.nowPlayTime, true)
  }

  const handlePlayProgressChanged: typeof global.state_event.playProgressChanged = (progress) => {
    const duration = progress.maxPlayTime
    if (duration > 10 && duration - progress.nowPlayTime < 10) {
      void preloadNextMusicUrl(progress.nowPlayTime)
    }
  }

  global.app_event.on('setProgress', setProgress)
  global.app_event.on('musicToggled', handleSetPlayInfo)
  global.state_event.on('configUpdated', handleConfigUpdated)
  global.app_event.on('playerPlaying', handlePlaying)
  global.state_event.on('playProgressChanged', handlePlayProgressChanged)
}
