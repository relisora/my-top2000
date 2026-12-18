/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'radio-images.npo.nl',
      },
      {
        protocol: 'https',
        hostname: 'stem-assets.nporadio.nl',
      },
      {
        protocol: 'https',
        hostname: 'broadcast-images.nporadio.nl',
      },
      {
        protocol: 'https',
        hostname: 'i.scdn.co',
      },
      {
        protocol: 'https',
        hostname: 'images.npo.nl',
      },
      {
        protocol: 'https',
        hostname: 'cms-assets.nporadio.nl',
      },
      {
        protocol: 'https',
        hostname: 'e-cdns-images.dzcdn.net',
      },
      {
        protocol: 'https',
        hostname: 'cdn-images.dzcdn.net',
      },
    ],
  },
}

module.exports = nextConfig
