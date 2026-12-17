const fs = require('fs')

const positions = JSON.parse(fs.readFileSync('./positions.json', 'utf8'))

const lightPositions = positions.positions.map((song) => ({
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

fs.writeFileSync('./positions_light.json', JSON.stringify({
  chartDate: positions.chartDate,
  songs: lightPositions,
}))
console.log(`Wrote ${lightPositions.length} positions to positions_light.json`)