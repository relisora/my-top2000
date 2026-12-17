import fs from 'node:fs'
import path from 'node:path'

const yearArg = Number(process.argv[2]) || Number(process.env.TOP2000_YEAR) || 2026
const prefix = yearArg < 2024 ? '' : 'npo-radio-2-'
const url = `https://www.nporadio2.nl/api/charts/${prefix}top-2000-van-${yearArg}-12-25`

async function main() {
  console.log(`Fetching Top 2000 (${yearArg}) chart from ${url}...`)
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'my-top2000/2026',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch chart data: HTTP ${response.status} ${response.statusText}`)
  }

  const data = await response.json()
  if (!Array.isArray(data?.positions) || data.positions.length === 0) {
    throw new Error('Unexpected response format: missing positions array')
  }
  data.chartDate ??= `${yearArg}-12-25`

  const root = process.cwd()
  fs.writeFileSync(path.join(root, 'positions.json'), JSON.stringify(data, null, 4) + '\n')

  const lightPositions = data.positions.map((song) => ({
    ...(song.track.id ?? song.id ? { id: song.track.id ?? song.id } : {}),
    artist: song.track.artist,
    title: song.track.title,
    ...(song.track.detailUrl ? { detailUrl: song.track.detailUrl } : {}),
    historyUrl: song.track.historyUrl,
    coverUrl: song.track.coverUrl ?? null,
    previewUrl: song.track.previewUrl,
    broadcastTime: song.broadcastUnixTime,
    position: {
      current: song.position.current,
      previous: song.position.previous,
    },
  }))

  fs.writeFileSync(path.join(root, 'positions_light.json'), JSON.stringify({
    chartDate: data.chartDate,
    songs: lightPositions,
  }))
  console.log(`Updated positions.json and positions_light.json with ${lightPositions.length} songs for ${yearArg}.`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
