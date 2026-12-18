import type { Song } from 'npo'

export const DEFAULT_TOP2000_YEAR = Number(process.env.TOP2000_YEAR) || 2026

export interface VotedSong {
  id?: string
  artist: string
  title: string
  detailUrl?: string
  coverUrl?: string | null
}

export interface NpoChartPosition {
  id?: string
  broadcastUnixTime?: number
  position: {
    current: number
    previous: number
  }
  track: {
    id?: string
    artist: string
    title: string
    detailUrl?: string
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

export function normalizeCoverUrl(rawUrl: unknown, baseOrigin?: string): string | null {
  if (typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  let candidate = trimmed
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`
  }

  let parsed: URL
  try {
    if (candidate.startsWith('/')) {
      if (!baseOrigin) return null
      parsed = new URL(candidate, baseOrigin)
    } else {
      parsed = new URL(candidate)
    }
  } catch {
    return null
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }

  return parsed.toString()
}

export function transformChartPositions(rawChart: NpoChartResponse): Song[] {
  if (!rawChart || !Array.isArray(rawChart.positions)) {
    return []
  }

  return rawChart.positions.map((song) => {
    const transformed: Song = {
      artist: song.track.artist,
      title: song.track.title,
      historyUrl: song.track.historyUrl,
      coverUrl: normalizeCoverUrl(song.track.coverUrl, 'https://www.nporadio2.nl'),
      previewUrl: song.track.previewUrl,
      broadcastTime: song.broadcastUnixTime,
      position: {
        current: song.position.current,
        previous: song.position.previous,
      },
    }
    const trackId = song.track.id ?? song.id
    if (trackId) transformed.id = trackId
    if (song.track.detailUrl) transformed.detailUrl = song.track.detailUrl
    return transformed
  })
}

const BARE_ID_PATTERN = /^[a-zA-Z0-9-]+$/
const YEAR_PATTERN = /^\d{4}$/
const NPO_INZENDING_PATH_PATTERN =
  /^\/luister\/stem\/npo-radio-2-top-2000-(\d{4})\/inzending\/([a-zA-Z0-9-]+)\/?$/
const LEGACY_SHARE_PATH_PATTERN =
  /^\/top2000-(\d{4})\/share\/([a-zA-Z0-9-]+)\/?$/

export interface ShareQueryParams {
  id: string
  year?: string
  source?: 'legacy'
}

function getQueryValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value[0] ?? '').trim()
  return typeof value === 'string' ? value.trim() : ''
}

export function buildShareQuery(
  rawInput: string,
  defaultYear: number = DEFAULT_TOP2000_YEAR
): ShareQueryParams | null {
  const input = rawInput.trim()
  if (!input) return null

  if (BARE_ID_PATTERN.test(input)) {
    return { id: input }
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
    return year === defaultYear ? { id } : { id, year: String(year) }
  }

  if (host === 'stem.nporadio2.nl') {
    const match = parsed.pathname.match(LEGACY_SHARE_PATH_PATTERN)
    if (!match) return null
    const year = Number(match[1])
    const id = match[2]
    return { id, year: String(year), source: 'legacy' }
  }

  return null
}

export function buildShareInputFromQuery(
  query: {
    id?: string | string[]
    year?: string | string[]
    source?: string | string[]
  },
  defaultYear: number = DEFAULT_TOP2000_YEAR
): string | null {
  const id = getQueryValue(query.id)
  if (!id || !BARE_ID_PATTERN.test(id)) return null

  const rawYear = getQueryValue(query.year)
  if (rawYear && !YEAR_PATTERN.test(rawYear)) return null
  const year = rawYear ? Number(rawYear) : null

  const source = getQueryValue(query.source)
  if (source && source !== 'legacy') return null

  if (source === 'legacy') {
    return `https://stem.nporadio2.nl/top2000-${year ?? defaultYear}/share/${id}`
  }

  if (year !== null && year !== defaultYear) {
    return `https://npo.nl/luister/stem/npo-radio-2-top-2000-${year}/inzending/${id}`
  }

  return id
}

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function slugifyNpo(value: string): string {
  return value
    .replace(/[øØ]/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .replace(/[łŁ]/g, 'l')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/@/g, '-at-')
    .replace(/['’‘`´.,/!]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function extractDetailSlug(detailUrl?: string): string | null {
  if (!detailUrl) return null
  const clean = detailUrl.split('?')[0].replace(/\/+$/, '')
  const slug = clean.split('/').pop()
  return slug ? slug.toLowerCase() : null
}

function extractHistorySlugs(historyUrl?: string): { artist: string; title: string } | null {
  if (!historyUrl) return null
  const clean = historyUrl.split('?')[0].replace(/\/+$/, '')
  const parts = clean.split('/').filter(Boolean)
  if (parts.length < 2) return null
  return {
    artist: parts[parts.length - 2].toLowerCase(),
    title: parts[parts.length - 1].toLowerCase(),
  }
}

function normalizeText(value: string): string {
  return value
    .replace(/[øØ]/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[œŒ]/g, 'oe')
    .replace(/[łŁ]/g, 'l')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[‘’‚‛`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeCanonical(value: string): string {
  const normalized = normalizeText(value)
  const stripped = normalized
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return stripped || normalized
}

function stripTitleQualifiers(title: string): string {
  let result = normalizeText(title)

  while (true) {
    const next = result.replace(/\s*(?:\([^)]*\)|\[[^\]]*\])\s*$/, '').trim()
    if (!next || next === result) break
    result = next
  }

  result = result
    .replace(
      /\s+-\s+(?:album\s*versie|album\s*version|single\s*versie|single\s*version|radio\s*edit|live(?:\b.*)?|unplugged|acoustic|remaster(?:ed)?(?:\b.*)?|original(?:\b.*)?|remix(?:\b.*)?)$/,
      ''
    )
    .trim()

  result = result.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/, '').trim()

  return normalizeCanonical(result)
}

const ARTIST_SEPARATOR_PATTERN =
  /\s+(?:&|ft\.?|feat\.?|featuring|with|met|vs\.?|x|\+|and|en)\s+|\s*,\s*/i

function splitArtistParts(artist: string): string[] {
  const parts = normalizeText(artist)
    .split(ARTIST_SEPARATOR_PATTERN)
    .map((part) => normalizeCanonical(part).replace(/^the\s+/, '').trim())
    .filter(Boolean)

  const unique: string[] = []
  for (const part of parts) {
    if (unique.indexOf(part) === -1) {
      unique.push(part)
    }
  }
  return unique
}

function artistSetKey(parts: string[]): string {
  return parts.slice().sort().join('|')
}

function isArtistSubset(subset: string[], superset: string[]): boolean {
  if (subset.length === 0 || subset.length > superset.length) return false
  return subset.every((part) => superset.indexOf(part) !== -1)
}

function isBetterRank(candidate: Song, current: Song): boolean {
  if (candidate.position.current <= 0) return false
  if (current.position.current <= 0) return true
  return candidate.position.current < current.position.current
}

function setBestSong(map: Map<string, Song>, key: string, song: Song): void {
  const existing = map.get(key)
  if (!existing || isBetterRank(song, existing)) {
    map.set(key, song)
  }
}

function extractCoverUrl(record: Record<string, unknown>): string | null {
  for (const key of ['coverUrl', 'image', 'imageUrl', 'artwork', 'artworkUrl', 'cover', 'thumbnail', 'thumbnailUrl']) {
    const val = record[key]
    if (typeof val === 'string') {
      const normalized = normalizeCoverUrl(val, 'https://npo.nl')
      if (normalized) return normalized
    }
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = val as Record<string, unknown>
      const normalized =
        normalizeCoverUrl(nested.url, 'https://npo.nl') ??
        normalizeCoverUrl(nested.src, 'https://npo.nl')
      if (normalized) return normalized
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
        const song: VotedSong = { artist, title, coverUrl: extractCoverUrl(record) }
        if (typeof record.id === 'string' && UUID_PATTERN.test(record.id.trim())) {
          song.id = record.id.trim().toLowerCase()
        }
        if (typeof record.detailUrl === 'string' && record.detailUrl.trim()) {
          song.detailUrl = record.detailUrl.trim()
        }
        out.push(song)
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

interface IndexedChartSong {
  song: Song
  canonicalTitle: string
  artistParts: string[]
}

export function matchAndSortSongs(
  votedSongs: VotedSong[],
  chartPositions: Song[]
): Song[] {
  const idMap = new Map<string, Song[]>()
  const exactMap = new Map<string, Song>()
  const normalizedMap = new Map<string, Song>()
  const npoSlugMap = new Map<string, Song>()
  const canonicalMap = new Map<string, Song>()
  const strippedTitleMap = new Map<string, Song>()
  const byTitleKey = new Map<string, IndexedChartSong[]>()

  const addToTitleIndex = (titleKey: string, entry: IndexedChartSong) => {
    if (!titleKey) return
    const list = byTitleKey.get(titleKey)
    if (list) {
      if (list.indexOf(entry) === -1) list.push(entry)
    } else {
      byTitleKey.set(titleKey, [entry])
    }
  }

  for (const song of chartPositions) {
    if (song.id && UUID_PATTERN.test(song.id)) {
      const id = song.id.toLowerCase()
      const songs = idMap.get(id)
      if (songs) songs.push(song)
      else idMap.set(id, [song])
    }

    setBestSong(exactMap, `${song.artist}::${song.title}`, song)
    setBestSong(
      normalizedMap,
      `${normalizeText(song.artist)}::${normalizeText(song.title)}`,
      song
    )

    const artistSlug = slugifyNpo(song.artist)
    const titleSlug = slugifyNpo(song.title)
    if (artistSlug && titleSlug) {
      setBestSong(npoSlugMap, `${artistSlug}::${titleSlug}`, song)
    }

    const historySlugs = extractHistorySlugs(song.historyUrl)
    if (historySlugs) {
      setBestSong(npoSlugMap, `${historySlugs.artist}::${historySlugs.title}`, song)
    }

    const detailSlug = extractDetailSlug(song.detailUrl)
    if (artistSlug && detailSlug) {
      setBestSong(npoSlugMap, `${artistSlug}::${detailSlug}`, song)
    }

    const parts = splitArtistParts(song.artist)
    const artistKey = artistSetKey(parts)
    const canonicalTitle = normalizeCanonical(song.title)
    const strippedTitle = stripTitleQualifiers(song.title)
    const detailCanonicalTitle = detailSlug ? normalizeCanonical(detailSlug.replace(/-/g, ' ')) : ''

    if (artistKey && canonicalTitle) {
      setBestSong(canonicalMap, `${artistKey}::${canonicalTitle}`, song)
    }
    if (artistKey && detailCanonicalTitle) {
      setBestSong(canonicalMap, `${artistKey}::${detailCanonicalTitle}`, song)
    }
    if (artistKey && strippedTitle) {
      setBestSong(strippedTitleMap, `${artistKey}::${strippedTitle}`, song)
    }
    if (parts.length > 0) {
      const entry: IndexedChartSong = { song, canonicalTitle, artistParts: parts }
      addToTitleIndex(strippedTitle, entry)
      if (detailCanonicalTitle && detailCanonicalTitle !== strippedTitle) {
        addToTitleIndex(detailCanonicalTitle, entry)
      }
    }
  }

  const applyCoverFallback = (matched: Song, voted: VotedSong): Song => {
    const resolvedCoverUrl =
      normalizeCoverUrl(matched.coverUrl, 'https://www.nporadio2.nl') ??
      normalizeCoverUrl(voted.coverUrl, 'https://npo.nl')
    if (resolvedCoverUrl === matched.coverUrl) return matched
    return { ...matched, coverUrl: resolvedCoverUrl }
  }

  const findMatchedSong = (voted: VotedSong): Song | null => {
    if (voted.id && UUID_PATTERN.test(voted.id)) {
      const byId = idMap.get(voted.id.toLowerCase())
      if (byId?.length === 1) return byId[0]
      if (byId && byId.length > 1) {
        const [matched] = matchAndSortSongs([{ ...voted, id: undefined, coverUrl: null }], byId)
        if (matched && matched.position.current > 0) return matched
      }
    }

    const exact = exactMap.get(`${voted.artist}::${voted.title}`)
    if (exact) return exact

    const normalized = normalizedMap.get(
      `${normalizeText(voted.artist)}::${normalizeText(voted.title)}`
    )
    if (normalized) return normalized

    const votedArtistSlug = slugifyNpo(voted.artist)
    const votedTitleSlug = slugifyNpo(voted.title)
    if (votedArtistSlug && votedTitleSlug) {
      const bySlug = npoSlugMap.get(`${votedArtistSlug}::${votedTitleSlug}`)
      if (bySlug) return bySlug
    }

    const votedDetailSlug = extractDetailSlug(voted.detailUrl)
    if (votedArtistSlug && votedDetailSlug) {
      const byDetailSlug = npoSlugMap.get(`${votedArtistSlug}::${votedDetailSlug}`)
      if (byDetailSlug) return byDetailSlug
    }

    const votedParts = splitArtistParts(voted.artist)
    const votedArtistKey = artistSetKey(votedParts)
    const votedCanonicalTitle = normalizeCanonical(voted.title)
    const votedStrippedTitle = stripTitleQualifiers(voted.title)

    if (votedArtistKey && votedCanonicalTitle) {
      const canonical = canonicalMap.get(`${votedArtistKey}::${votedCanonicalTitle}`)
      if (canonical) return canonical
    }

    const stripped = votedArtistKey && votedStrippedTitle
      ? strippedTitleMap.get(`${votedArtistKey}::${votedStrippedTitle}`)
      : undefined
    if (stripped && votedCanonicalTitle === votedStrippedTitle) return stripped

    const titleKeysToCheck = [votedStrippedTitle]
    if (votedCanonicalTitle && votedCanonicalTitle !== votedStrippedTitle) {
      titleKeysToCheck.push(votedCanonicalTitle)
    }

    if (votedParts.length > 0) {
      let best: IndexedChartSong | null = null
      for (const titleKey of titleKeysToCheck) {
        const candidates = titleKey ? byTitleKey.get(titleKey) : undefined
        if (!candidates) continue

        for (const candidate of candidates) {
          if (
            !isArtistSubset(votedParts, candidate.artistParts) &&
            !isArtistSubset(candidate.artistParts, votedParts)
          ) {
            continue
          }

          if (!best) {
            best = candidate
            continue
          }

          const candExactTitle = candidate.canonicalTitle === votedCanonicalTitle
          const bestExactTitle = best.canonicalTitle === votedCanonicalTitle
          if (candExactTitle !== bestExactTitle) {
            if (candExactTitle) best = candidate
            continue
          }

          const candPrimary = candidate.artistParts[0] === votedParts[0]
          const bestPrimary = best.artistParts[0] === votedParts[0]
          if (candPrimary !== bestPrimary) {
            if (candPrimary) best = candidate
            continue
          }

          const candArtistDiff = Math.abs(candidate.artistParts.length - votedParts.length)
          const bestArtistDiff = Math.abs(best.artistParts.length - votedParts.length)
          if (candArtistDiff !== bestArtistDiff) {
            if (candArtistDiff < bestArtistDiff) best = candidate
            continue
          }

          if (isBetterRank(candidate.song, best.song)) {
            best = candidate
          }
        }
      }

      if (best) return best.song
    }

    if (stripped) return stripped

    return null
  }

  const checked: Song[] = votedSongs.map((voted) => {
    const matched = findMatchedSong(voted)
    if (matched) return applyCoverFallback(matched, voted)

    return {
      artist: voted.artist,
      title: voted.title,
      coverUrl: normalizeCoverUrl(voted.coverUrl, 'https://npo.nl'),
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
