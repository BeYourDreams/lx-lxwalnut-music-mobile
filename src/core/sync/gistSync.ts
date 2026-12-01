import { overwriteListFull } from '@/core/list'
import { overwriteUserApis } from '@/core/userApi'
import { updateSetting } from '@/core/common'
import settingState from '@/store/setting/state'
import { confirmDialog, toast } from '@/utils/tools'
import { log } from '@/utils/log'
import { readGistFiles, writeGistFiles } from '@/utils/gist'
import { buildGistPayload, readGistPayload, GIST_CONFIG_FILE, GIST_LISTS_FILE } from './gistPayload'
import { filterSensitiveSettingsForSync, getAllDataForSync } from './syncHelpers'

type GistKind = 'config' | 'lists'

const checkConfigured = () => {
  if (!settingState.setting['sync.gist.enable'] || !settingState.setting['sync.gist.token']?.trim()) {
    toast('请先启用并填写 GitHub Token')
    return false
  }
  return true
}

export async function manualGistUpload(kind: GistKind) {
  if (!checkConfigured()) return
  const name = kind === 'config' ? '设置与音源' : '歌单'
  const confirmed = await confirmDialog({
    title: '上传到 Gist',
    message: '将用本地的' + name + '覆盖 Gist 中的对应文件，确定继续吗？',
    confirmButtonText: '上传',
  })
  if (!confirmed) return

  toast('开始上传...')
  try {
    const local = await getAllDataForSync()
    const [filename, data] = kind === 'config'
      ? [GIST_CONFIG_FILE, { settings: filterSensitiveSettingsForSync(local.settings), userApis: local.userApis }]
      : [GIST_LISTS_FILE, local.lists]
    await writeGistFiles({ [filename]: JSON.stringify(buildGistPayload(data)) })
    toast('上传成功！')
  } catch (error: any) {
    log.error('[Gist Upload] Failed: ' + (error.stack ?? error.message))
    toast('上传失败: ' + error.message, 'long')
  }
}

export async function manualGistDownload(kind: GistKind) {
  if (!checkConfigured()) return
  const name = kind === 'config' ? '设置与音源' : '歌单'
  const confirmed = await confirmDialog({
    title: '从 Gist 下载',
    message: '将用 Gist 中的' + name + '覆盖本地数据，确定继续吗？',
    confirmButtonText: '下载',
  })
  if (!confirmed) return

  toast('开始下载...')
  try {
    const filename = kind === 'config' ? GIST_CONFIG_FILE : GIST_LISTS_FILE
    const files = await readGistFiles([filename])
    const data = readGistPayload<any>(files[filename])
    if (!data) throw new Error('Gist 中没有有效的' + name + '数据')
    if (kind === 'config') {
      if (!data.settings || !Array.isArray(data.userApis?.list)) throw new Error('Gist 配置格式错误')
      updateSetting(filterSensitiveSettingsForSync(data.settings))
      await overwriteUserApis(data.userApis)
    } else {
      if (!data.defaultList || !data.userList) throw new Error('Gist 歌单格式错误')
      await overwriteListFull(data)
    }
    toast('下载成功！')
  } catch (error: any) {
    log.error('[Gist Download] Failed: ' + (error.stack ?? error.message))
    toast('下载失败: ' + error.message, 'long')
  }
}
