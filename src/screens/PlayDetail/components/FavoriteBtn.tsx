import { memo, useCallback, useEffect, useState } from 'react'
import { TouchableOpacity } from 'react-native'

import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import { scaleSizeW } from '@/utils/pixelRatio'
import { useI18n } from '@/lang'
import { addListMusics, removeListMusics } from '@/core/list'
import { LIST_IDS } from '@/config/constant'
import playerState from '@/store/player/state'
import settingState from '@/store/setting/state'
import { getListMusicSync } from '@/utils/listManage'

// 一键收藏/取消收藏当前歌曲（本地“我的收藏”列表）
export default memo(() => {
  const theme = useTheme()
  const t = useI18n()

  // 当前播放的歌曲（可能变化，需要重渲染）
  const [, setPlayInfoVersion] = useState(0)
  useEffect(() => {
    const handleUpdate = () => setPlayInfoVersion((v) => v + 1)
    global.state_event.on('playMusicInfoChanged', handleUpdate)
    return () => {
      global.state_event.off('playMusicInfoChanged', handleUpdate)
    }
  }, [])

  const playing = playerState.playMusicInfo.musicInfo
  const musicInfo = playing
    ? 'progress' in playing
      ? playing.metadata.musicInfo
      : playing
    : null
  const musicId = musicInfo?.id ?? ''

  // 收藏状态：当前歌曲是否已在“我的收藏”列表中
  const isFavorite =
    !!musicInfo && getListMusicSync(LIST_IDS.LOVE).some((m) => String(m.id) === String(musicId))

  useEffect(() => {
    const syncFavorite = () => {
      // 列表变化时同步收藏状态
      setPlayInfoVersion((v) => v + 1)
    }
    global.app_event.on('myListMusicUpdate', syncFavorite)
    global.app_event.on('mylistUpdated', syncFavorite)
    return () => {
      global.app_event.off('myListMusicUpdate', syncFavorite)
      global.app_event.off('mylistUpdated', syncFavorite)
    }
  }, [])

  const handlePress = useCallback(() => {
    if (!musicInfo) return
    if (isFavorite) {
      void removeListMusics(LIST_IDS.LOVE, [musicInfo.id])
        .then(() => toast(t('list_edit_action_tip_remove_success')))
        .catch(() => toast(t('list_edit_action_tip_add_failed')))
    } else {
      void addListMusics(
        LIST_IDS.LOVE,
        [musicInfo],
        settingState.setting['list.addMusicLocationType']
      )
        .then(() => toast(t('list_edit_action_tip_add_success')))
        .catch(() => toast(t('list_edit_action_tip_add_failed')))
    }
  }, [isFavorite, musicInfo, t])

  return (
    <TouchableOpacity style={styles.btn} activeOpacity={0.5} onPress={handlePress}>
      <Icon
        name={isFavorite ? 'love-filled' : 'love'}
        color={isFavorite ? theme['c-liked'] : theme['c-font-label']}
        size={24}
      />
    </TouchableOpacity>
  )
})

const styles = createStyle({
  btn: {
    width: scaleSizeW(36),
    height: scaleSizeW(36),
    marginLeft: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
})
