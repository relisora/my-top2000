import { Alert, Box, Button, Flex, Heading, Input, Link, Table } from '@chakra-ui/react'
import Head from 'next/head'
import Image from 'next/image'
import { ChangeEvent, FormEvent, useState } from 'react'
import FeatherIcon from 'feather-icons-react';

import { CheckResult, Error as ApiError, Song } from 'npo'

const CURRENT_YEAR = 2026
const DEFAULT_COVER_URL = '/default.png'

function SongCover({ coverUrl, title }: { coverUrl: string | null; title: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const src = coverUrl && failedUrl !== coverUrl ? coverUrl : DEFAULT_COVER_URL

  return (
    <Image
      src={src}
      width={44}
      height={44}
      alt={title}
      unoptimized
      referrerPolicy="no-referrer"
      style={{ objectFit: 'cover' }}
      onError={() => {
        if (coverUrl && failedUrl !== coverUrl) {
          setFailedUrl(coverUrl)
        }
      }}
    />
  )
}

export default function Home() {
  const [isLoading, setLoading] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [songList, setSongList] = useState<Song[]>([])
  const [chartYear, setChartYear] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)


  const changeShareUrl = (event: ChangeEvent<HTMLInputElement>) => {
    setShareUrl(event.target.value)
    if (error) setError(null)
  }

  const shareUrlInvalid = (): boolean => {
    return shareUrl.trim() === ""
  }

  const checkSongs = async (event?: FormEvent) => {
    if (event) event.preventDefault()
    if (shareUrlInvalid()) return

    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/check?share_url=${encodeURIComponent(shareUrl.trim())}`)
      const payload: CheckResult | ApiError = await response.json()
      if (!response.ok || !('songs' in payload) || !Array.isArray(payload.songs) || typeof payload.year !== 'number') {
        const message = 'error' in payload && payload.error
          ? payload.error
          : 'Could not check your song list. Please verify your sharing link and try again.'
        setError(message)
        setSongList([])
        setChartYear(null)
      } else {
        setSongList(payload.songs)
        setChartYear(payload.year)
      }
    } catch {
      setError('Network error while checking your song list. Please try again.')
      setSongList([])
      setChartYear(null)
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setSongList([])
    setChartYear(null)
    setError(null)
  }

  const formatHistoryHref = (historyUrl: string) =>
    historyUrl.startsWith('http') ? historyUrl : `https://www.nporadio2.nl${historyUrl}`

  return (
    <div>
      <Head>
        <title>My Top2000 — {CURRENT_YEAR}</title>
        <meta name="description" content={`Check if your songs made it to the ${CURRENT_YEAR} NPO Radio 2 Top 2000`} />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <main>
        <Flex minHeight="100vh" flexDirection="column">
          <Flex alignItems="center" flexDirection="column" flex={1} wrap="wrap">
            <Heading my={10} as="h1" size="3xl">My TOP2000 ({songList.length > 0 && !isLoading ? chartYear : CURRENT_YEAR})</Heading>
            {(songList.length === 0 || isLoading) &&
              <Flex as="form" onSubmit={checkSongs} alignItems="center" flexDirection="column" width="100%">
                <Box mb={8} maxWidth="95%" textAlign="center">
                  Enter your NPO Radio 2 Top 2000 sharing link in the box below. Once you click on Check, the app will automatically show you the position and broadcasting time of the songs you voted for!
                </Box>
                <Box mb={8} maxWidth="95%" textAlign="center">
                  To see your song broadcasting time, history and ranking, rotate your phone to landscape mode.
                </Box>
                <Input
                  width={750}
                  maxWidth="95%"
                  mb={6}
                  value={shareUrl}
                  onChange={changeShareUrl}
                  aria-invalid={Boolean(error)}
                  borderColor={error ? 'red.500' : undefined}
                  placeholder={`https://npo.nl/luister/stem/npo-radio-2-top-2000-${CURRENT_YEAR}/inzending/...`}
                />
                <Button type="submit" colorPalette="blue" disabled={shareUrlInvalid() || isLoading} loading={isLoading}>Check</Button>
                {error && (
                  <Alert.Root status="error" mt={6} maxWidth="95%" width={750} borderRadius="md">
                    <Alert.Indicator />
                    <Alert.Title>{error}</Alert.Title>
                  </Alert.Root>
                )}
              </Flex>
            }
            {isLoading && <Box mt={4}>Checking your song list...</Box>}
            {songList.length > 0 && <div>
              <Box mb={2} onClick={reset} cursor="pointer"><Flex alignItems="center"><FeatherIcon icon="chevron-left" size={18} /> Back</Flex></Box>
              <Table.ScrollArea>
                <Table.Root size={{ lg: 'md', md: 'sm' }}>
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeader display={{ base: 'none', sm: 'table-cell' }}></Table.ColumnHeader>
                      <Table.ColumnHeader display={{ base: 'none', sm: 'table-cell' }}>Artist</Table.ColumnHeader>
                      <Table.ColumnHeader display={{ base: 'table-cell', sm: 'none' }}>TOP</Table.ColumnHeader>
                      <Table.ColumnHeader>Title</Table.ColumnHeader>
                      <Table.ColumnHeader display={{ base: 'none', sm: 'table-cell' }}>Rank</Table.ColumnHeader>
                      <Table.ColumnHeader display={{ base: 'none', sm: 'table-cell' }}>Broadcast</Table.ColumnHeader>
                      <Table.ColumnHeader display={{ base: 'none', sm: 'table-cell' }}></Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {songList.map(song =>
                      <Table.Row key={`${song.artist}-${song.title}`}>
                        <Table.Cell p={1} display={{ base: 'none', sm: 'table-cell' }}><SongCover coverUrl={song.coverUrl} title={song.title} /></Table.Cell>
                        <Table.Cell display={{ base: 'none', sm: 'table-cell' }}>{song.artist}</Table.Cell>
                        <Table.Cell display={{ base: 'table-cell', sm: 'none' }}>{song.position.current ? <FeatherIcon icon="check" color="green" /> : <FeatherIcon icon="x" color="red" />}</Table.Cell>
                        <Table.Cell>{song.title}</Table.Cell>
                        <Table.Cell display={{ base: 'none', sm: 'table-cell' }}>
                          {!song.position.current && <FeatherIcon icon="x" color="red" />}
                          {(!!song.position.current && song.position.previous === 0)
                            && <Flex><FeatherIcon icon="plus" color="green" />{song.position.current}</Flex>}
                          {(!!song.position.current && song.position.current < song.position.previous)
                            && <Flex><FeatherIcon icon="chevron-up" color="green" />{song.position.current}</Flex>}
                          {(!!song.position.current && song.position.current > song.position.previous && song.position.previous !== 0)
                            && <Flex><FeatherIcon icon="chevron-down" color="orange" />{song.position.current}</Flex>}
                          {(!!song.position.current && song.position.current === song.position.previous)
                            && <Flex><FeatherIcon icon="minus" />{song.position.current}</Flex>}
                        </Table.Cell>
                        <Table.Cell display={{ base: 'none', sm: 'table-cell' }}>{song.broadcastTime &&
                          new Date(song.broadcastTime).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', month: 'short', day: 'numeric', hour: 'numeric', minute: "numeric" })}</Table.Cell>
                        <Table.Cell display={{ base: 'none', sm: 'table-cell' }}>{song.historyUrl &&
                          (song.position.current <= song.position.previous ?
                            <a href={formatHistoryHref(song.historyUrl)} target="_blank" rel="noopener noreferrer"><FeatherIcon icon="trending-up" /></a>
                            : <a href={formatHistoryHref(song.historyUrl)} target="_blank" rel="noopener noreferrer"><FeatherIcon icon="trending-down" /></a>
                          )}</Table.Cell>
                      </Table.Row>
                    )}
                  </Table.Body>
                </Table.Root>
              </Table.ScrollArea>
            </div>}
          </Flex>
          <Box p={2} pt={4}>
            This site does not use any cookie 🍪. <br />
            Made with ♥️ by <Link href="https://github.com/engelrolling" target="_blank" rel="noopener noreferrer" color="teal.500">Guillaume</Link>. Source available <Link href="https://github.com/engelrolling/my-top2000" target="_blank" rel="noopener noreferrer" color="teal.500">here</Link>.
          </Box>
        </Flex>
      </main>
    </div>
  )
}
