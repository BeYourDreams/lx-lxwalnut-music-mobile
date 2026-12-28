import { httpGet } from '@/utils/request'
import { name, repository } from '../../package.json'
import { downloadFile, stopDownload, temporaryDirectoryPath } from '@/utils/fs'
import { getSupportedAbis, installApk } from '@/utils/nativeModules/utils'
import { APP_PROVIDER_NAME } from '@/config/constant'
import { log } from '@/utils/log'

// 仓库地址唯一来源：package.json 的 repository.url（git+https://github.com/OWNER/REPO.git）
const [, owner, repo] = (repository.url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/) || []) || []

const abis = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86', 'universal']

// gh 加速源：优先走代理读 raw version.json 与 GitHub Releases API，避开 jsdelivr CDN 缓存导致的更新延迟。
// 逐个降级，全部失败再回落到 CDN 与直连。
const GH_PROXY_MIRRORS = ['https://gh-proxy.org/', 'https://gh-proxy.com/', 'https://ghproxy.net/']
const RAW_VERSION_URL = `https://raw.githubusercontent.com/${owner}/${repo}/main/publish/version.json`
const RELEASE_API_URL = `https://api.github.com/repos/${owner}/${repo}/releases/latest`
const address = [
  ...GH_PROXY_MIRRORS.map(prefix => [`${prefix}${RAW_VERSION_URL}`, 'direct']),
  ...GH_PROXY_MIRRORS.map(prefix => [`${prefix}${RELEASE_API_URL}`, 'release']),
  [`https://cdn.jsdelivr.net/gh/${owner}/${repo}@main/publish/version.json`, 'direct'],
  [RAW_VERSION_URL, 'direct'],
  [RELEASE_API_URL, 'release'],
]

const request = async (url, retryNum = 0) => {
  return new Promise((resolve, reject) => {
    httpGet(
      url,
      {
        timeout: 8000,
      },
      (err, resp, body) => {
        if (err || resp.statusCode != 200) {
          ++retryNum >= 1
            ? reject(err || new Error(resp.statusMessage || resp.statusCode))
            : request(url, retryNum).then(resolve).catch(reject)
        } else resolve(body)
      }
    )
  })
}

const getDirectInfo = async (url) => {
  return request(url).then((info) => {
    // fetchData 返回的 body 是字符串，需 JSON.parse 后访问字段
    const parsed = typeof info == 'string' ? JSON.parse(info) : info
    if (parsed.version == null) throw new Error('failed')
    return parsed
  })
}

const getNpmPkgInfo = async (url) => {
  return request(url).then((json) => {
    if (!json.versionInfo) throw new Error('failed')
    const info = JSON.parse(json.versionInfo)
    if (info.version == null) throw new Error('failed')
    return info
  })
}

// GitHub Releases API：直接读最新 release，tag_name→version，body→desc。
// 仅检查正式发布版本，跳过 prerelease 和 draft。
const getReleaseInfo = async (url) => {
  return request(url).then((json) => {
    const parsed = typeof json == 'string' ? JSON.parse(json) : json
    if (parsed.prerelease || parsed.draft) throw new Error('failed')
    const tag = parsed.tag_name
    const body = parsed.body
    if (tag == null) throw new Error('failed')
    return {
      version: String(tag).replace(/^v/, ''),
      desc: body || '',
      history: [],
    }
  })
}

export const getVersionInfo = async (index = 0) => {
  const [url, source] = address[index]
  let promise
  switch (source) {
    case 'direct':
      promise = getDirectInfo(url)
      break
    case 'npm':
      promise = getNpmPkgInfo(url)
      break
    case 'release':
      promise = getReleaseInfo(url)
      break
  }

  return promise.catch(async (err) => {
    index++
    if (index >= address.length) throw err
    return getVersionInfo(index)
  })
}

const getTargetAbi = async () => {
  const supportedAbis = await getSupportedAbis()
  for (const abi of abis) {
    if (supportedAbis.includes(abi)) return abi
  }
  return abis[abis.length - 1]
}
let downloadJobId = null
const noop = (total, download) => {}
let apkSavePath

// APK 体积大（几十 MB），github.com 直连国内极慢/卡死：依次走 gh 加速前缀，末位空串为直连兜底。
// 镜像挂了就换下一个，不影响最终结果。
const downloadMirrors = [...GH_PROXY_MIRRORS, '']

export const downloadNewVersion = async (version, onDownload = noop) => {
  const abi = await getTargetAbi()
  const url = `https://github.com/${owner}/${repo}/releases/download/v${version}/${name}-v${version}-${abi}.apk`
const savePath = temporaryDirectoryPath + '/lx-netease-music-mobile.apk'

  for (let i = 0; i < downloadMirrors.length; i++) {
    try {
      if (downloadJobId) stopDownload(downloadJobId)

      const { jobId, promise } = downloadFile(downloadMirrors[i] + url, savePath, {
        progressInterval: 500,
        connectionTimeout: 20000,
        readTimeout: 30000,
        begin({ contentLength }) {
          onDownload(contentLength, 0)
        },
        progress({ contentLength, bytesWritten }) {
          onDownload(contentLength, bytesWritten)
        },
      })
downloadJobId = jobId
      const res = await promise
      // ponytail: 部分镜像挂掉时会返回 200 + HTML 错误页或截断文件，装前先卡一道（真实包几十 MB）
      if ((res.statusCode != null && (res.statusCode < 200 || res.statusCode >= 300)) || res.bytesWritten < 1024 * 1024)
        throw new Error(`bad response: status=${res.statusCode} size=${res.bytesWritten}`)
      apkSavePath = savePath
      return await updateApp()
    } catch (err) {
      log.warn(`下载更新包失败（${downloadMirrors[i] || '直连'}）：${err?.message ?? err}`)
    }
  }
  throw new Error('all download mirrors failed')
}

export const updateApp = async () => {
  if (!apkSavePath) throw new Error('apk Save Path is null')
  await installApk(apkSavePath, APP_PROVIDER_NAME)
}
