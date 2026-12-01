export const GIST_CONFIG_FILE = 'lx_music_settings.json'
export const GIST_LISTS_FILE = 'lx_music_playlists.json'
export const GIST_DEFAULT_INTERVAL = 30
export const GIST_MIN_INTERVAL = 10

export const normalizeGistInterval = (minutes: number): number => {
  const value = Math.floor(Number(minutes))
  return Number.isFinite(value) ? Math.max(GIST_MIN_INTERVAL, value) : GIST_DEFAULT_INTERVAL
}

export interface GistPayload<T> {
  version: '1'
  lastModified: number
  data: T
}

export const buildGistPayload = <T>(data: T): GistPayload<T> => ({
  version: '1',
  lastModified: Date.now(),
  data,
})

export const readGistEnvelope = <T = any>(content: string | null | undefined): GistPayload<T> | null => {
  if (!content) return null
  try {
    const payload = JSON.parse(content) as GistPayload<T>
    return typeof payload?.lastModified === 'number' ? payload : null
  } catch {
    return null
  }
}

export const readGistPayload = <T>(content: string | null | undefined): T | null =>
  readGistEnvelope<T>(content)?.data ?? null

export type GistSyncAction = 'download' | 'upload' | 'skip'

export const resolveGistSyncAction = <T>(
  envelope: GistPayload<T> | null,
  syncedAt: number,
  localData: T
): GistSyncAction => {
  if (!envelope) return 'upload'
  if (envelope.lastModified > syncedAt) return 'download'
  return JSON.stringify(envelope.data) === JSON.stringify(localData) ? 'skip' : 'upload'
}
