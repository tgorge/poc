# Image Scraper Dashboard

A web application that systematically discovers and downloads every image from any given website, stores the highest resolution versions on Cloudflare R2, and displays them in a thumbnail dashboard with full-size preview and download on hover.

## Features

- **Sitemap-first discovery** — parses `sitemap.xml`, `robots.txt`, and sitemap indexes to find all pages
- **Crawl fallback** — follows internal links when no sitemap is available
- **Smart image extraction** — pulls from `<img>`, `<picture>`, `srcset`, `data-src`, CSS backgrounds, and Open Graph meta tags; selects highest resolution variant
- **Thumbnail generation** — creates 400px thumbnails via Sharp for fast gallery loading
- **R2 storage** — uploads full-size originals and thumbnails to Cloudflare R2 (S3-compatible)
- **Local demo mode** — works without R2 configured (stores in `/tmp`)
- **Residential proxy rotation** — round-robin rotation across SOCKS5/HTTP proxies for IP diversity
- **Real-time progress** — SSE streaming of job status, page counts, and image arrivals
- **Dashboard UI** — responsive thumbnail grid with hover preview, full-size view, and download buttons
- **Job management** — filter gallery by scrape job, view history, track progress

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), paste a URL, and click **Scrape Images**.

## Deployment

### Vercel

```bash
npm i -g vercel
vercel
```

Set environment variables in the Vercel dashboard (Settings > Environment Variables).

### Environment Variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Required | Description |
|---|---|---|
| `R2_ACCOUNT_ID` | For R2 | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | For R2 | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | For R2 | R2 API token secret |
| `R2_BUCKET_NAME` | For R2 | R2 bucket name (default: `image-scraper`) |
| `R2_PUBLIC_URL` | No | Custom domain for serving R2 images |
| `PROXY_LIST` | No | Comma or newline separated proxy URLs |

### Cloudflare R2 Setup

1. Go to Cloudflare Dashboard > R2
2. Create a bucket (e.g., `image-scraper`)
3. Create an API token with read/write access
4. (Optional) Set up a custom domain or enable public access
5. Fill in the `R2_*` environment variables

### Proxy Configuration

For residential IP rotation, set `PROXY_LIST` with your provider's gateway:

```
# Single rotating gateway (provider rotates IPs per request)
socks5://user:pass@gate.smartproxy.com:7000

# Multiple static residential IPs
socks5://user:pass@ip1.example.com:1080,socks5://user:pass@ip2.example.com:1080

# HTTP proxies
http://user:pass@proxy.oxylabs.io:7777
```

Compatible with SmartProxy, Oxylabs, Bright Data, IPRoyal, and similar services.

### Google Cloud / Other Platforms

The app is a standard Next.js application. Deploy anywhere that supports Node.js:

```bash
npm run build
npm start
```

For Docker:

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

## Architecture

```
src/
├── app/
│   ├── api/
│   │   ├── scrape/           POST to start job, GET for status
│   │   │   └── progress/     SSE stream for real-time updates
│   │   └── images/           GET gallery, download endpoints
│   │       ├── download/     Signed URL redirects
│   │       └── local/        Local file serving (demo mode)
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── Dashboard.tsx         Main gallery + job management
│   ├── ImageCard.tsx         Thumbnail with hover preview
│   ├── JobProgress.tsx       Real-time job progress tracker
│   └── ScrapeForm.tsx        URL input + settings
└── lib/
    ├── downloader.ts         Image download + R2 upload pipeline
    ├── engine.ts             Orchestrates the full scrape flow
    ├── proxy.ts              Proxy rotation + fetch wrapper
    ├── r2.ts                 Cloudflare R2 / S3 client
    ├── scraper.ts            Sitemap parser + page crawler + image extractor
    └── store.ts              In-memory job/image store + SSE events
```
