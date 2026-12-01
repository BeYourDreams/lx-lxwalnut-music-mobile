export const GIST_CONFIG_FILE = 'lx_music_settings.json'
export const GIST_LISTS_FILE = 'lx_music_playlists.json'
export const GIST_DESCRIPTION = 'LX Music Mobile sync'

export interface GistSummary {
  id: string
  description?: string | null
  updated_at?: string
  files?: Record<string, unknown> | null
}

/** 本机没记 ID 时，从账号里找回本应用创建的 gist（取最近更新的一个）。 */
export const findSyncGistId = (gists: GistSummary[]): string => gists
  .filter(gist => gist.description?.trim() === GIST_DESCRIPTION &&
    [GIST_CONFIG_FILE, GIST_LISTS_FILE].some(name => gist.files?.[name]))
  .sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))[0]?.id ?? ''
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
