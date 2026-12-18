declare module "npo" {
  interface Song {
    id?: string
    artist: string
    title: string
    detailUrl?: string
    historyUrl?: string
    coverUrl: string | null
    previewUrl?: string
    broadcastTime?: number
    position: {
      current: number,
      previous: number
    }
  }

  interface Error {
    error: string
  }

  interface CheckResult {
    year: number
    songs: Song[]
  }
}