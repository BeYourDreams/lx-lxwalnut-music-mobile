export const GIST_CONFIG_FILE = 'lx_music_settings.json'
export const GIST_LISTS_FILE = 'lx_music_playlists.json'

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

export const readGistPayload = <T>(content: string | null | undefined): T | null => {
  if (!content) return null
  try {
    const payload = JSON.parse(content) as GistPayload<T>
    return payload?.data ?? null
  } catch {
    return null
  }
}
