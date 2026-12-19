# My Top2000 (2026)

Check if the songs from your NPO Radio 2 Top 2000 voting list made it into the 2026 chart, along with their ranking, movement, and broadcast time.

## Getting Started

Install dependencies and run the development server:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and paste your NPO Radio 2 Top 2000 sharing link (e.g. `https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/...`).

## Top 2000 Data

The `/api/check` endpoint uses the bundled chart snapshot when it matches the requested year. For other years, it fetches the official NPO Radio 2 chart dynamically (cached in memory for 1 hour, with an expired same-year cache as fallback). Override the default year with `TOP2000_YEAR`. It returns the selected `year` and matched `songs`. Voted songs are still retrieved from the user's sharing link.

To refresh the local `positions.json` and `positions_light.json` snapshot files when chart data changes:

```bash
npm run update-data
# or specify a year explicitly:
npm run update-data -- 2026
```

## Contributing

Any contribution is highly appreciated, whether it is by creating an issue or a pull request.