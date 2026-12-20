import type { NextApiRequest, NextApiResponse } from 'next'
import type { CheckResult, Error as ApiError, Song } from 'npo'
import positionsLight from '../../positions_light.json'
import {
  DEFAULT_TOP2000_YEAR,
  extractVotedSongsFromHtml,
  getChartApiUrl,
  matchAndSortSongs,
  normalizeCoverUrl,
  NpoChartResponse,
  resolveShareTarget,
  transformChartPositions,
  VotedSong,
} from '../../lib/top2000'

const CHART_CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
const CHART_FETCH_TIMEOUT_MS = 5000
const chartCache = new Map<number, { fetchedAt: number; songs: Song[] }>()

async function getChartPositions(year: number): Promise<Song[]> {
  if (
    typeof positionsLight.chartDate === 'string' &&
    positionsLight.chartDate.startsWith(`${year}-`) &&
    positionsLight.songs.length > 0
  ) {
    return positionsLight.songs as Song[]
  }

  const cached = chartCache.get(year)
  if (cached && Date.now() - cached.fetchedAt < CHART_CACHE_TTL_MS) {
    return cached.songs
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CHART_FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(getChartApiUrl(year), {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'my-top2000/2026',
      },
    })

    if (response.ok) {
      const data = (await response.json()) as NpoChartResponse
      const songs = transformChartPositions(data)
      if (songs.length > 0) {
        chartCache.set(year, { fetchedAt: Date.now(), songs })
        return songs
      }
    }
  } catch {
    // Fall through to cached or bundled data
  } finally {
    clearTimeout(timeout)
  }

  if (cached) return cached.songs

  throw new Error(`Could not load Top 2000 chart data for ${year}`)
}

async function fetchVotedSongs(shareUrl: string): Promise<{ songs: VotedSong[]; year: number }> {
  const target = resolveShareTarget(shareUrl, DEFAULT_TOP2000_YEAR)
  if (!target) {
    throw new Error('INVALID_SHARE_URL')
  }

  if (target.kind === 'legacy-api') {
    const response = await fetch(target.url)
    if (!response.ok) {
      throw new Error('FETCH_FAILED')
    }
    const raw = await response.json()
    if (!Array.isArray(raw?.shortlist)) {
      throw new Error('NO_SONGS_FOUND')
    }
    const songs: VotedSong[] = raw.shortlist
      .filter((item: any) => item?._source?.artist && item?._source?.title)
      .map((item: any) => ({
        artist: String(item._source.artist),
        title: String(item._source.title),
        coverUrl: normalizeCoverUrl(item._source.image, 'https://stem.nporadio2.nl'),
      }))
    return { songs, year: target.year }
  }

  const response = await fetch(target.url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent':
        'Mozilla/5.0 (compatible; my-top2000/2026; +https://github.com/relisora/my-top2000)',
    },
  })

  if (!response.ok) {
    throw new Error('FETCH_FAILED')
  }

  const html = await response.text()
  const songs = extractVotedSongsFromHtml(html)
  if (songs.length === 0) {
    throw new Error('NO_SONGS_FOUND')
  }

  return { songs, year: target.year }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<CheckResult | ApiError>
) {
  const rawShareUrl =
    typeof req.query.share_url === 'string' ? req.query.share_url.trim() : ''

  if (!rawShareUrl) {
    return res.status(400).json({ error: 'No sharing link provided.' })
  }

  let votedResult: { songs: VotedSong[]; year: number }
  try {
    votedResult = await fetchVotedSongs(rawShareUrl)
  } catch (err) {
    const code = err instanceof Error ? err.message : ''
    if (code === 'INVALID_SHARE_URL') {
      return res.status(400).json({
        error:
          'Invalid sharing link. Please paste your NPO Radio 2 Top 2000 sharing URL (e.g. https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/...).',
      })
    }
    if (code === 'NO_SONGS_FOUND') {
      return res.status(404).json({
        error: 'Could not find any voted songs on that sharing page.',
      })
    }
    return res.status(404).json({ error: 'Could not fetch your song list.' })
  }

  let chartPositions: Song[]
  try {
    chartPositions = await getChartPositions(votedResult.year)
  } catch {
    return res.status(502).json({
      error: `Could not fetch Top 2000 chart data for ${votedResult.year}.`,
    })
  }

  const ordered = matchAndSortSongs(votedResult.songs, chartPositions)
  res.setHeader(
    'Cache-Control',
    'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
  )
  return res.status(200).json({ year: votedResult.year, songs: ordered })
}
