import Head from 'next/head'
import Image from 'next/image'
import { useRouter } from 'next/router'
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import FeatherIcon from 'feather-icons-react'

import { CheckResult, Error as ApiError, Song } from 'npo'
import { buildShareInputFromQuery, buildShareQuery, ShareQueryParams } from '../lib/top2000'
import styles from '../styles/Home.module.scss'

const CURRENT_YEAR = 2026
const DEFAULT_COVER_URL = '/default.png'

function serializeShareQuery(query: ShareQueryParams): string {
  const params = new URLSearchParams({ id: query.id })
  if (query.year) params.set('year', query.year)
  if (query.source) params.set('source', query.source)
  return params.toString()
}

function formatHistoryHref(historyUrl: string) {
  return historyUrl.startsWith('http') ? historyUrl : `https://www.nporadio2.nl${historyUrl}`
}

function formatBroadcastTime(time: number) {
  return new Date(time).toLocaleString('en-GB', {
    timeZone: 'Europe/Amsterdam',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function SongCover({ coverUrl, title }: { coverUrl: string | null; title: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const src = coverUrl && failedUrl !== coverUrl ? coverUrl : DEFAULT_COVER_URL

  return (
    <Image
      src={src}
      width={44}
      height={44}
      alt=""
      title={title}
      unoptimized
      referrerPolicy="no-referrer"
      className={styles.cover}
      onError={() => {
        if (coverUrl && failedUrl !== coverUrl) {
          setFailedUrl(coverUrl)
        }
      }}
    />
  )
}

function Movement({ position }: { position: Song['position'] }) {
  const { current, previous } = position
  if (!current) {
    return <span className={styles.muted}>{previous ? `Was #${previous}` : 'Not listed'}</span>
  }
  if (previous === 0) return <span className={styles.new}>New</span>
  if (current < previous) {
    return <span className={styles.up} aria-label={`Up ${previous - current} places`}>▲ {previous - current}</span>
  }
  if (current > previous) {
    return <span className={styles.down} aria-label={`Down ${current - previous} places`}>▼ {current - previous}</span>
  }
  return <span className={styles.muted}>Same</span>
}

function Track({ song }: { song: Song }) {
  const inChart = song.position.current > 0
  return (
    <li className={inChart ? styles.track : `${styles.track} ${styles.trackOut}`}>
      <span className={styles.rank}>{inChart ? song.position.current : '—'}</span>
      <SongCover coverUrl={song.coverUrl} title={song.title} />
      <span className={styles.songInfo}>
        <span className={styles.songTitle}>{song.title}</span>
        <span className={styles.songArtist}>{song.artist}</span>
      </span>
      <span className={styles.trackMeta}>
        <Movement position={song.position} />
        {song.broadcastTime && (
          <time dateTime={new Date(song.broadcastTime).toISOString()}>{formatBroadcastTime(song.broadcastTime)}</time>
        )}
        {song.historyUrl && (
          <a className={styles.history} href={formatHistoryHref(song.historyUrl)} target="_blank" rel="noopener noreferrer">
            History<FeatherIcon icon="arrow-up-right" size={12} />
          </a>
        )}
      </span>
    </li>
  )
}

interface SearchResult {
  key: string | null
  songs: Song[]
  year: number | null
  error: string | null
}

const EMPTY_RESULT: SearchResult = {
  key: null,
  songs: [],
  year: null,
  error: null,
}

export default function Home() {
  const router = useRouter()
  const [isSubmitting, setSubmitting] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [result, setResult] = useState<SearchResult>(EMPTY_RESULT)
  const abortControllerRef = useRef<AbortController | null>(null)

  const queryId = Array.isArray(router.query.id) ? router.query.id[0] : router.query.id
  const queryYear = Array.isArray(router.query.year) ? router.query.year[0] : router.query.year
  const querySource = Array.isArray(router.query.source) ? router.query.source[0] : router.query.source

  const rawId = queryId?.trim() ?? ''
  const rawYear = queryYear?.trim() ?? ''
  const rawSource = querySource?.trim() ?? ''

  let queryKey: string | null = null
  if (router.isReady && rawId) {
    const keyParams = new URLSearchParams({ id: rawId })
    if (rawYear) keyParams.set('year', rawYear)
    if (rawSource) keyParams.set('source', rawSource)
    queryKey = keyParams.toString()
  }

  const shareInputFromQuery = router.isReady && rawId
    ? buildShareInputFromQuery({ id: queryId, year: queryYear, source: querySource }, CURRENT_YEAR)
    : null

  const isQueryLoading = Boolean(router.isReady && shareInputFromQuery && result.key !== queryKey)
  const isLoading = isSubmitting || isQueryLoading
  const hasMatchingResult = result.key === queryKey
  const songList = hasMatchingResult ? result.songs : []
  const chartYear = hasMatchingResult ? result.year : null
  const invalidQueryError = router.isReady && rawId && !shareInputFromQuery
    ? `Invalid sharing link. Please paste your NPO Radio 2 Top 2000 sharing URL (e.g. https://npo.nl/luister/stem/npo-radio-2-top-2000-${CURRENT_YEAR}/inzending/...).`
    : null
  const error = (hasMatchingResult ? result.error : null) ?? invalidQueryError

  const changeShareUrl = (event: ChangeEvent<HTMLInputElement>) => {
    setShareUrl(event.target.value)
    if (result.error) {
      setResult((prev) => ({ ...prev, error: null }))
    }
  }

  const shareUrlInvalid = (): boolean => {
    return shareUrl.trim() === ""
  }

  const requestSongs = useCallback(async (input: string, signal?: AbortSignal): Promise<Omit<SearchResult, 'key'> | null> => {
    try {
      const response = await fetch(`/api/check?share_url=${encodeURIComponent(input.trim())}`, { signal })
      const payload: CheckResult | ApiError = await response.json()
      if (signal?.aborted) return null
      if (!response.ok || !('songs' in payload) || !Array.isArray(payload.songs) || typeof payload.year !== 'number') {
        const message = 'error' in payload && payload.error
          ? payload.error
          : 'Could not check your song list. Please verify your sharing link and try again.'
        return { songs: [], year: null, error: message }
      }
      return { songs: payload.songs, year: payload.year, error: null }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return null
      }
      return {
        songs: [],
        year: null,
        error: 'Network error while checking your song list. Please try again.',
      }
    }
  }, [])

  useEffect(() => {
    if (!router.isReady || !shareInputFromQuery || !queryKey) return
    if (result.key === queryKey) return

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    void requestSongs(shareInputFromQuery, controller.signal).then((fetched) => {
      if (!fetched || controller.signal.aborted) return
      setShareUrl((prev) => (prev.trim() ? prev : shareInputFromQuery))
      setResult({ key: queryKey, ...fetched })
    })

    return () => {
      controller.abort()
    }
  }, [router.isReady, shareInputFromQuery, queryKey, result.key, requestSongs])

  const checkSongs = async (event?: FormEvent) => {
    if (event) event.preventDefault()
    if (shareUrlInvalid()) return

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    setSubmitting(true)
    const trimmed = shareUrl.trim()
    const fetched = await requestSongs(trimmed, controller.signal)
    if (!fetched || controller.signal.aborted) return

    setSubmitting(false)

    if (fetched.error) {
      setResult({ key: queryKey, ...fetched })
      return
    }

    const shareQuery = buildShareQuery(trimmed, CURRENT_YEAR)
    const nextKey = shareQuery ? serializeShareQuery(shareQuery) : queryKey
    setResult({ key: nextKey, ...fetched })

    if (shareQuery && nextKey !== queryKey) {
      void router.push({ pathname: '/', query: { ...shareQuery } }, undefined, { shallow: true })
    }
  }

  const reset = () => {
    abortControllerRef.current?.abort()
    setSubmitting(false)
    setShareStatus('idle')
    if (queryId || queryYear || querySource) {
      void router.push('/', undefined, { shallow: true })
    } else {
      setResult(EMPTY_RESULT)
    }
  }

  const copyShareUrl = async () => {
    const url = window.location.href

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        const input = document.createElement('textarea')
        input.value = url
        input.style.position = 'fixed'
        input.style.opacity = '0'
        document.body.appendChild(input)
        input.select()
        const copied = document.execCommand('copy')
        input.remove()
        if (!copied) throw new Error('Copy failed')
      }
      setShareStatus('copied')
    } catch {
      setShareStatus('failed')
    }

    window.setTimeout(() => setShareStatus('idle'), 2000)
  }

  const inChart = songList.filter((song) => song.position.current > 0)
  const notInChart = songList.filter((song) => !song.position.current)
  const showResults = songList.length > 0 && !isLoading
  const displayYear = showResults && chartYear ? chartYear : CURRENT_YEAR

  return (
    <>
      <Head>
        <title>{`My Top 2000 — ${displayYear}`}</title>
        <meta name="description" content={`Check if your songs made it to the ${CURRENT_YEAR} NPO Radio 2 Top 2000`} />
        <meta name="theme-color" content="#f4ecdc" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <div className={styles.page}>
        <main className={styles.main}>
          {!showResults ? (
            <section>
              <p className={styles.kicker}>Edition {CURRENT_YEAR} · Your yearly results</p>
              <h1 className={styles.title}>My <em>Top</em><br />2000</h1>
              <div className={styles.rule} />
              <p className={styles.intro}>
                You voted. Now the exciting part: which of your records made the list, at what position, and when will you hear them on the radio?
              </p>
              <form className={styles.form} onSubmit={checkSongs}>
                <label htmlFor="share-url" className={styles.label}>Your NPO Radio 2 Top 2000 sharing link</label>
                <input
                  id="share-url"
                  className={styles.input}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  value={shareUrl}
                  onChange={changeShareUrl}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'share-url-error' : undefined}
                  placeholder={`https://npo.nl/luister/stem/npo-radio-2-top-2000-${CURRENT_YEAR}/inzending/...`}
                />
                <button type="submit" className={styles.button} disabled={shareUrlInvalid() || isLoading} aria-busy={isLoading}>
                  {isLoading ? 'Checking your list…' : 'Show my results'}
                </button>
                {error && <p id="share-url-error" role="alert" className={styles.error}>{error}</p>}
              </form>
            </section>
          ) : (
            <section>
              <div className={styles.resultsBar}>
                <button type="button" className={styles.back} onClick={reset}>
                  <FeatherIcon icon="arrow-left" size={14} /> Back
                </button>
                <button type="button" className={styles.share} onClick={copyShareUrl} aria-live="polite">
                  <FeatherIcon icon={shareStatus === 'copied' ? 'check' : 'share-2'} size={14} />
                  {shareStatus === 'copied' ? 'Copied!' : shareStatus === 'failed' ? 'Copy failed' : 'Share'}
                </button>
              </div>
              <h1 className={styles.resultsTitle}>Your {chartYear} results</h1>
              <div className={styles.rule} />
              {inChart.length > 0 && (
                <>
                  <h2 className={styles.side}>Side A · In the list</h2>
                  <ol className={styles.tracks}>{inChart.map((song) => <Track key={`${song.artist}-${song.title}`} song={song} />)}</ol>
                </>
              )}
              {notInChart.length > 0 && (
                <>
                  <h2 className={styles.side}>Side B · Just missed</h2>
                  <ul className={styles.tracks}>{notInChart.map((song) => <Track key={`${song.artist}-${song.title}`} song={song} />)}</ul>
                </>
              )}
            </section>
          )}
        </main>
        <footer className={styles.footer}>
          No cookies here 🍪, just records. Made with ♥ by{' '}
          <a href="https://github.com/engelrolling" target="_blank" rel="noopener noreferrer">Guillaume</a>.{' '}
          <a href="https://github.com/engelrolling/my-top2000" target="_blank" rel="noopener noreferrer">Source code</a>.
        </footer>
      </div>
    </>
  )
}
