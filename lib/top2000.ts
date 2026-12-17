import type { Song } from 'npo'

export const DEFAULT_TOP2000_YEAR = Number(process.env.TOP2000_YEAR) || 2026

export interface VotedSong {
  artist: string
  title: string
  coverUrl?: string | null
}

export interface NpoChartPosition {
  broadcastUnixTime?: number
  position: {
    current: number
    previous: number
  }
  track: {
    artist: string
    title: string
    historyUrl?: string
    coverUrl?: string | null
    previewUrl?: string
  }
}

export interface NpoChartResponse {
  chartDate?: string
  positions: NpoChartPosition[]
}

export type ShareTarget =
  | { kind: 'npo-page'; url: string; year: number }
  | { kind: 'legacy-api'; url: string; year: number }

export function getChartApiUrl(year: number = DEFAULT_TOP2000_YEAR): string {
  const prefix = year < 2024 ? '' : 'npo-radio-2-'
  return `https://www.nporadio2.nl/api/charts/${prefix}top-2000-van-${year}-12-25`
}

export function transformChartPositions(rawChart: NpoChartResponse): Song[] {
  if (!rawChart || !Array.isArray(rawChart.positions)) {
    return []
  }

  return rawChart.positions.map((song) => ({
    artist: song.track.artist,
    title: song.track.title,
    historyUrl: song.track.historyUrl,
    coverUrl: song.track.coverUrl ?? null,
    previewUrl: song.track.previewUrl,
    broadcastTime: song.broadcastUnixTime,
    position: {
      current: song.position.current,
      previous: song.position.previous,
    },
  }))
}

const BARE_ID_PATTERN = /^[a-zA-Z0-9-]+$/
const NPO_INZENDING_PATH_PATTERN =
  /^\/luister\/stem\/npo-radio-2-top-2000-(\d{4})\/inzending\/([a-zA-Z0-9-]+)\/?$/
const LEGACY_SHARE_PATH_PATTERN =
  /^\/top2000-(\d{4})\/share\/([a-zA-Z0-9-]+)\/?$/

export function resolveShareTarget(
  rawInput: string,
  defaultYear: number = DEFAULT_TOP2000_YEAR
): ShareTarget | null {
  const input = rawInput.trim()
  if (!input) return null

  if (BARE_ID_PATTERN.test(input)) {
    return {
      kind: 'npo-page',
      url: `https://npo.nl/luister/stem/npo-radio-2-top-2000-${defaultYear}/inzending/${input}`,
      year: defaultYear,
    }
  }

  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return null
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }

  const host = parsed.hostname.toLowerCase()

  if (host === 'npo.nl' || host === 'www.npo.nl') {
    const match = parsed.pathname.match(NPO_INZENDING_PATH_PATTERN)
    if (!match) return null
    const year = Number(match[1])
    const id = match[2]
    return {
      kind: 'npo-page',
      url: `https://npo.nl/luister/stem/npo-radio-2-top-2000-${year}/inzending/${id}`,
      year,
    }
  }

  if (host === 'stem.nporadio2.nl') {
    const match = parsed.pathname.match(LEGACY_SHARE_PATH_PATTERN)
    if (!match) return null
    const year = Number(match[1])
    const id = match[2]
    return {
      kind: 'legacy-api',
      url: `https://backend.stem.nporadio.nl/api/form/top2000-${year}/${id}`,
      year,
    }
  }

  return null
}

function normalizeText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function extractCoverUrl(record: Record<string, unknown>): string | null {
  for (const key of ['coverUrl', 'image', 'imageUrl', 'artwork']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nestedUrl = (val as Record<string, unknown>).url
      if (typeof nestedUrl === 'string' && nestedUrl.trim()) return nestedUrl
    }
  }
  return null
}

function collectTracksFromUnknown(value: unknown, out: VotedSong[], seen: Set<string>): void {
  if (!value || typeof value !== 'object') return

  if (Array.isArray(value)) {
    for (const item of value) {
      collectTracksFromUnknown(item, out, seen)
    }
    return
  }

  const record = value as Record<string, unknown>
  if (typeof record.artist === 'string' && typeof record.title === 'string') {
    const artist = record.artist.trim()
    const title = record.title.trim()
    if (artist && title) {
      const key = `${normalizeText(artist)}::${normalizeText(title)}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ artist, title, coverUrl: extractCoverUrl(record) })
      }
    }
  }

  for (const nested of Object.values(record)) {
    if (nested && typeof nested === 'object') {
      collectTracksFromUnknown(nested, out, seen)
    }
  }
}

function findBalancedJsonEnd(text: string, start: number): number {
  const open = text[start]
  if (open !== '{' && open !== '[') return -1

  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
    } else if (ch === '{' || ch === '[') {
      depth++
    } else if (ch === '}' || ch === ']') {
      depth--
      if (depth === 0) return i
    }
  }

  return -1
}

function extractTrackObjectsFromText(text: string, out: VotedSong[], seen: Set<string>): void {
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch !== '{' && ch !== '[') {
      i++
      continue
    }

    const end = findBalancedJsonEnd(text, i)
    if (end === -1) {
      i++
      continue
    }

    const candidate = text.slice(i, end + 1)
    if (!candidate.includes('"artist"') || !candidate.includes('"title"')) {
      i = end + 1
      continue
    }

    try {
      const parsed = JSON.parse(candidate) as unknown
      collectTracksFromUnknown(parsed, out, seen)
      i = end + 1
    } catch {
      i++
    }
  }
}

export function extractVotedSongsFromHtml(html: string): VotedSong[] {
  const songs: VotedSong[] = []
  const seen = new Set<string>()

  // 1. Check __NEXT_DATA__ if present (Pages Router)
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (nextDataMatch) {
    try {
      const parsed = JSON.parse(nextDataMatch[1])
      collectTracksFromUnknown(parsed, songs, seen)
      if (songs.length > 0) return songs
    } catch {
      // Fall through to App Router RSC chunks
    }
  }

  // 2. Parse Next.js App Router self.__next_f.push([...]) payloads
  const pushMarker = 'self.__next_f.push('
  let searchFrom = 0
  let combinedPayload = ''

  while (true) {
    const markerIndex = html.indexOf(pushMarker, searchFrom)
    if (markerIndex === -1) break

    let arrayStart = markerIndex + pushMarker.length
    while (arrayStart < html.length && /\s/.test(html[arrayStart])) {
      arrayStart++
    }

    const arrayEnd = findBalancedJsonEnd(html, arrayStart)
    if (arrayEnd === -1) {
      searchFrom = arrayStart + 1
      continue
    }

    const rawArray = html.slice(arrayStart, arrayEnd + 1)
    searchFrom = arrayEnd + 1

    try {
      const args = JSON.parse(rawArray) as unknown[]
      for (const arg of args) {
        if (typeof arg === 'string') {
          combinedPayload += arg
        } else if (arg && typeof arg === 'object') {
          collectTracksFromUnknown(arg, songs, seen)
        }
      }
    } catch {
      // Fallback: unescape basic JSON string escapes from the raw chunk
      const raw = rawArray.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      extractTrackObjectsFromText(raw, songs, seen)
    }
  }

  if (combinedPayload) {
    extractTrackObjectsFromText(combinedPayload, songs, seen)
  }

  return songs
}

export function matchAndSortSongs(
  votedSongs: VotedSong[],
  chartPositions: Song[]
): Song[] {
  const exactMap = new Map<string, Song>()
  const normalizedMap = new Map<string, Song>()

  for (const song of chartPositions) {
    exactMap.set(`${song.artist}::${song.title}`, song)
    const normKey = `${normalizeText(song.artist)}::${normalizeText(song.title)}`
    if (!normalizedMap.has(normKey)) {
      normalizedMap.set(normKey, song)
    }
  }

  const checked: Song[] = votedSongs.map((voted) => {
    const exact = exactMap.get(`${voted.artist}::${voted.title}`)
    if (exact) return exact

    const normalized = normalizedMap.get(
      `${normalizeText(voted.artist)}::${normalizeText(voted.title)}`
    )
    if (normalized) return normalized

    return {
      artist: voted.artist,
      title: voted.title,
      coverUrl: voted.coverUrl ?? null,
      position: {
        current: 0,
        previous: 0,
      },
    }
  })

  return checked.sort((a, b) => {
    if (a.position.current === 0 && b.position.current === 0) return 0
    if (a.position.current === 0) return 1
    if (b.position.current === 0) return -1
    return a.position.current - b.position.current
  })
}
