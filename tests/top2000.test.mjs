import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as top2000 from '../lib/top2000.ts'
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

describe('/api/check chart fallback', () => {
  const song = {
    artist: 'Queen',
    title: 'Bohemian Rhapsody',
    coverUrl: null,
    position: { current: 1, previous: 2 },
  }

  function createApi(snapshot, defaultYear = 2026) {
    let now = 0
    let chartResponse = null
    let chartRequests = 0
    let timeout
    const source = readFileSync(new URL('../pages/api/check.ts', import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText
    const exports = {}
    class Clock extends Date {
      static now() { return now }
    }
    const fetch = async (url, options) => {
      if (url.includes('/api/charts/')) {
        chartRequests++
        if (chartResponse instanceof Error) throw chartResponse
        if (typeof chartResponse === 'function') return chartResponse(options)
        return chartResponse ?? { ok: false }
      }
      if (url.includes('backend.stem.nporadio.nl')) {
        return { ok: true, json: async () => ({ shortlist: [{ _source: song }] }) }
      }
      return {
        ok: true,
        text: async () => `<script id="__NEXT_DATA__">${JSON.stringify({ tracks: [song] })}</script>`,
      }
    }
    runInNewContext(compiled, {
      exports, fetch, Date: Clock, AbortController,
      setTimeout: (callback, delay) => {
        assert.equal(delay, 5000)
        timeout = callback
        return callback
      },
      clearTimeout: () => { timeout = null },
      require: (name) => {
        if (name === '../../positions_light.json') return snapshot
        if (name === '../../lib/top2000') return { ...top2000, DEFAULT_TOP2000_YEAR: defaultYear }
        throw new Error(`Unexpected import: ${name}`)
      },
    })
    return {
      setChartResponse: (response) => { chartResponse = response },
      setNow: (value) => { now = value },
      getChartRequests: () => chartRequests,
      expireTimeout: () => { assert.ok(timeout); timeout() },
      hasTimeout: () => timeout !== null && timeout !== undefined,
      async check(shareUrl) {
        const res = {
          status(code) { this.code = code; return this },
          json(body) { return { status: this.code, body: JSON.parse(JSON.stringify(body)) } },
        }
        return exports.default({ query: { share_url: shareUrl } }, res)
      },
    }
  }

  it('uses matching snapshot metadata without broadcast times and rejects other years', async () => {
    const api = createApi({ chartDate: '2022-12-25 00:00:00', songs: [song] })
    const result = await api.check('https://stem.nporadio2.nl/top2000-2022/share/abc')
    assert.equal(result.status, 200)
    assert.equal(result.body.year, 2022)
    assert.equal(result.body.songs[0].position.current, 1)
    assert.equal((await api.check('https://stem.nporadio2.nl/top2000-2023/share/abc')).status, 502)
    const missingDate = createApi({ songs: [song] })
    assert.equal((await missingDate.check('abc')).status, 502)
  })

  it('prefers expired same-year cache over a snapshot on failed refresh and retries later', async () => {
    const api = createApi({ chartDate: '2026-12-25', songs: [{ ...song, position: { current: 99, previous: 0 } }] })
    api.setChartResponse({
      ok: true,
      json: async () => ({
        positions: [{ track: song, position: song.position }],
      }),
    })
    assert.equal((await api.check('abc')).body.songs[0].position.current, 1)
    api.setNow(60 * 60 * 1000)
    api.setChartResponse(new Error('offline'))
    assert.equal((await api.check('abc')).body.songs[0].position.current, 1)
    assert.equal((await api.check('abc')).body.songs[0].position.current, 1)
    assert.equal(api.getChartRequests(), 3)
    assert.equal((await api.check('https://stem.nporadio2.nl/top2000-2022/share/abc')).status, 502)
  })

  it('returns the configured default year for bare IDs', async () => {
    const api = createApi({ chartDate: '2024-12-25', songs: [song] }, 2024)
    const result = await api.check('abc')
    assert.equal(result.status, 200)
    assert.equal(result.body.year, 2024)
  })

  it('aborts stalled chart requests and uses matching fallback data', async () => {
    for (const stallBody of [false, true]) {
      const api = createApi({
        chartDate: '2026-12-25',
        songs: [{ ...song, position: { current: 99, previous: 0 } }],
      })
      if (stallBody) {
        api.setChartResponse({ ok: true, json: async () => ({ positions: [{ track: song, position: song.position }] }) })
        assert.equal((await api.check('abc')).status, 200)
        assert.equal(api.hasTimeout(), false)
        api.setNow(60 * 60 * 1000)
      }

      let started
      const chartStarted = new Promise((resolve) => { started = resolve })
      api.setChartResponse(({ signal }) => {
        const stalled = () => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
          started()
        })
        return stallBody ? { ok: true, json: stalled } : stalled()
      })
      const result = api.check('abc')
      await chartStarted
      api.expireTimeout()
      assert.equal((await result).body.songs[0].position.current, stallBody ? 1 : 99)
      assert.equal(api.hasTimeout(), false)
    }
  })
})

describe('snapshot generation', () => {
  it('preserves edition metadata without requiring broadcast timestamps', () => {
    const dir = mkdtempSync(join(tmpdir(), 'top2000-'))
    try {
      const chart = {
        chartDate: '2022-12-25 00:00:00',
        positions: [{ track: { artist: 'Queen', title: 'Bohemian Rhapsody' }, position: { current: 1, previous: 2 } }],
      }
      writeFileSync(join(dir, 'positions.json'), JSON.stringify(chart))
      const clean = spawnSync(process.execPath, [new URL('../clean_positions.js', import.meta.url).pathname], { cwd: dir, encoding: 'utf8' })
      assert.equal(clean.status, 0, clean.stderr)
      let light = JSON.parse(readFileSync(join(dir, 'positions_light.json'), 'utf8'))
      assert.equal(light.chartDate, chart.chartDate)
      assert.equal(light.songs[0].broadcastTime, undefined)

      delete chart.chartDate
      const mockFetch = 'globalThis.fetch = async () => ({ok:true,json:async()=>JSON.parse(process.env.MOCK_CHART)})'
      const update = spawnSync(process.execPath, [
        '--import', `data:text/javascript,${encodeURIComponent(mockFetch)}`,
        new URL('../scripts/update-positions.mjs', import.meta.url).pathname, '2024',
      ], { cwd: dir, encoding: 'utf8', env: { ...process.env, MOCK_CHART: JSON.stringify(chart) } })
      assert.equal(update.status, 0, update.stderr)
      light = JSON.parse(readFileSync(join(dir, 'positions_light.json'), 'utf8'))
      assert.equal(light.chartDate, '2024-12-25')
      assert.equal(light.songs[0].broadcastTime, undefined)
      assert.equal(JSON.parse(readFileSync(join(dir, 'positions.json'), 'utf8')).chartDate, light.chartDate)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
