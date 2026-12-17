import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getChartApiUrl,
  resolveShareTarget,
  extractVotedSongsFromHtml,
  matchAndSortSongs,
  transformChartPositions,
} from '../lib/top2000.ts'

describe('getChartApiUrl', () => {
  it('uses the npo-radio-2- prefix for 2024 and newer editions', () => {
    assert.equal(
      getChartApiUrl(2026),
      'https://www.nporadio2.nl/api/charts/npo-radio-2-top-2000-van-2026-12-25'
    )
    assert.equal(
      getChartApiUrl(2024),
      'https://www.nporadio2.nl/api/charts/npo-radio-2-top-2000-van-2024-12-25'
    )
  })

  it('uses the legacy slug for 2023 and older editions', () => {
    assert.equal(
      getChartApiUrl(2023),
      'https://www.nporadio2.nl/api/charts/top-2000-van-2023-12-25'
    )
  })
})

describe('resolveShareTarget', () => {
  it('parses a 2026 NPO inzending URL with trailing slash and query params', () => {
    const result = resolveShareTarget(
      'https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/019ae423-5404-729d-818e-b85e011a546f/?utm_source=share'
    )
    assert.deepEqual(result, {
      kind: 'npo-page',
      url: 'https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/019ae423-5404-729d-818e-b85e011a546f',
      year: 2026,
    })
  })

  it('accepts a bare sharing UUID and defaults to 2026', () => {
    const result = resolveShareTarget('019ae423-5404-729d-818e-b85e011a546f', 2026)
    assert.deepEqual(result, {
      kind: 'npo-page',
      url: 'https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/019ae423-5404-729d-818e-b85e011a546f',
      year: 2026,
    })
  })

  it('supports legacy stem.nporadio2.nl share links', () => {
    const result = resolveShareTarget(
      'https://stem.nporadio2.nl/top2000-2022/share/abc123def456'
    )
    assert.deepEqual(result, {
      kind: 'legacy-api',
      url: 'https://backend.stem.nporadio.nl/api/form/top2000-2022/abc123def456',
      year: 2022,
    })
  })

  it('rejects non-NPO URLs and invalid paths to prevent SSRF', () => {
    assert.equal(resolveShareTarget('https://evil.example.com/luister/stem/npo-radio-2-top-2000-2026/inzending/123'), null)
    assert.equal(resolveShareTarget('https://npo.nl/other/path'), null)
    assert.equal(resolveShareTarget('http://127.0.0.1/admin'), null)
    assert.equal(resolveShareTarget('   '), null)
  })
})

describe('extractVotedSongsFromHtml', () => {
  it('extracts and deduplicates tracks from Next.js App Router self.__next_f.push chunks', () => {
    const payload = JSON.stringify([
      1,
      '12:{"tracks":[{"artist":"Queen","title":"Bohemian Rhapsody","coverUrl":"https://broadcast-images.nporadio.nl/q.jpg"},{"artist":"Youp van \'t Hek","title":"Flappie"},{"artist":"Queen","title":"Bohemian Rhapsody"}]}',
    ])
    const html = `<html><body><script>self.__next_f.push(${payload})</script></body></html>`

    const songs = extractVotedSongsFromHtml(html)
    assert.deepEqual(songs, [
      {
        artist: 'Queen',
        title: 'Bohemian Rhapsody',
        coverUrl: 'https://broadcast-images.nporadio.nl/q.jpg',
      },
      {
        artist: "Youp van 't Hek",
        title: 'Flappie',
        coverUrl: null,
      },
    ])
  })

  it('extracts tracks with nested metadata objects, braces in titles, and "])" sequences in RSC chunks', () => {
    const rscChunk = JSON.stringify([
      1,
      '12:{"tracks":[{"artist":"Queen","title":"Bohemian {Rhapsody} (Live])","artwork":{"url":"https://images.npo.nl/queen.jpg","width":500},"meta":{"year":1975}},{"artist":"Pink Floyd","title":"Wish You \\"Were\\" Here","position":{"current":9,"previous":10}}]}\n',
    ])
    const html = `<html><body><script>self.__next_f.push(${rscChunk})</script></body></html>`

    const songs = extractVotedSongsFromHtml(html)
    assert.deepEqual(songs, [
      {
        artist: 'Queen',
        title: 'Bohemian {Rhapsody} (Live])',
        coverUrl: 'https://images.npo.nl/queen.jpg',
      },
      {
        artist: 'Pink Floyd',
        title: 'Wish You "Were" Here',
        coverUrl: null,
      },
    ])
  })

  it('extracts tracks from __NEXT_DATA__ when present', () => {
    const html = `<html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          tracks: [{ artist: 'Dolly Parton', title: 'Jolene' }],
        },
      },
    })}</script></head></html>`

    const songs = extractVotedSongsFromHtml(html)
    assert.deepEqual(songs, [{ artist: 'Dolly Parton', title: 'Jolene', coverUrl: null }])
  })
})

describe('transformChartPositions & matchAndSortSongs', () => {
  it('transforms NPO chart JSON, matches case/diacritic-insensitively, and sorts by rank', () => {
    const chart = transformChartPositions({
      chartDate: '2026-12-25 00:00:00',
      positions: [
        {
          broadcastUnixTime: 1798757400000,
          position: { current: 10, previous: 98 },
          track: {
            artist: 'Dolly Parton',
            title: 'Jolene',
            historyUrl: '/top2000/statistieken/door-de-jaren-heen/dolly-parton/jolene',
            coverUrl: 'https://broadcast-images.nporadio.nl/jolene.jpg',
          },
        },
        {
          broadcastUnixTime: 1798757700000,
          position: { current: 1, previous: 1 },
          track: {
            artist: 'Queen',
            title: 'Bohemian Rhapsody',
            historyUrl: '/top2000/statistieken/door-de-jaren-heen/queen/bohemian-rhapsody',
            coverUrl: 'https://broadcast-images.nporadio.nl/queen.jpg',
          },
        },
      ],
    })

    const voted = [
      { artist: 'Unranked Artist', title: 'Deep Cut', coverUrl: null },
      { artist: 'dolly parton', title: '  JOLENE ', coverUrl: null },
      { artist: 'Queen', title: 'Bohemian Rhapsody', coverUrl: null },
    ]

    const result = matchAndSortSongs(voted, chart)
    assert.deepEqual(
      result.map((s) => ({ artist: s.artist, title: s.title, current: s.position.current })),
      [
        { artist: 'Queen', title: 'Bohemian Rhapsody', current: 1 },
        { artist: 'Dolly Parton', title: 'Jolene', current: 10 },
        { artist: 'Unranked Artist', title: 'Deep Cut', current: 0 },
      ]
    )
  })
})
