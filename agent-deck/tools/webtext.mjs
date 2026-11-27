#!/usr/bin/env node
// webtext: read a web page as plain text, cut down to what matters, so an agent never pastes a
// whole page into its context. Uses the self-hosted Firecrawl (http://localhost:3002) when it is
// running, else fetches the page itself and strips the HTML.
//
//   node webtext.mjs <url> [--words a,b] [--context 1] [--links] [--budget 6000] [--raw]
//
// Prints: the title, the size, the headings, then (with --words) only the lines that mention a
// word, or the start of the text. --links adds the page's links (text and address). Read only:
// one GET per call, no logins, no forms.

const HELP = `webtext: read a web page as short plain text.

  webtext <url> [--words a,b] [--context N] [--links] [--budget N] [--raw]

  --words a,b   keep only lines mentioning a word (case-insensitive; /regex/ allowed)
  --context N   lines kept around each match (default 1)
  --links       list the page's links too
  --raw         skip Firecrawl and fetch the page directly
  --budget N    stop after N characters (default 6000)
  FIRECRAWL_URL overrides http://localhost:3002`

const parse = argv => {
  const flags = {}
  const rest = []

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]

    if (arg.startsWith('--') && arg.length > 2) {
      const [key, inline] = arg.slice(2).split(/=(.*)/s)
      const next = argv[i + 1]

      if (inline !== undefined) flags[key] = inline
      else if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i += 1 }
      else flags[key] = true
    } else rest.push(arg)
  }

  return { flags, rest }
}

const num = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback)

const matcher = raw => {
  const words = String(raw ?? '').split(',').map(w => w.trim()).filter(Boolean)

  return words.map(word => {
    const re = /^\/(.+)\/([a-z]*)$/.exec(word)

    return re ? new RegExp(re[1], re[2].includes('i') ? re[2] : `${re[2]}i`) : word.toLowerCase()
  })
}

const hits = (line, words) => words.some(w => (typeof w === 'string' ? line.toLowerCase().includes(w) : w.test(line)))

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' }

const decode = text =>
  text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all)

// HTML to Markdown-ish text: headings keep a #, list items a -, links are collected apart.
const htmlToText = (html, base) => {
  const links = []
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').trim())
  let body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')

  body = body.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const text = decode(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

    try {
      if (text && !href.startsWith('javascript:') && !href.startsWith('#')) links.push(`${text.slice(0, 80)} -> ${new URL(href, base).href}`)
    } catch {}

    return ` ${text} `
  })
  body = body
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, inner) => `\n${'#'.repeat(Number(n))} ${inner.replace(/<[^>]+>/g, ' ')}\n`)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr|table|ul|ol|header|main|blockquote|pre|dd|dt)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
  const text = decode(body)
    .split('\n')
    .map(line => line.replace(/[ \t ]+/g, ' ').trim())
    .filter((line, i, all) => line !== '' || (all[i - 1] ?? '') !== '')
    .join('\n')
    .trim()

  return { title, text, links }
}

const viaFirecrawl = async url => {
  const base = process.env.FIRECRAWL_URL || 'http://localhost:3002'
  const res = await fetch(`${base}/v1/scrape`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown', 'links'], onlyMainContent: true }),
    signal: AbortSignal.timeout(60000),
  })
  const json = await res.json()

  if (!res.ok || !json.success) throw new Error(json.error || `Firecrawl answered ${res.status}`)

  return {
    title: json.data?.metadata?.title ?? '',
    text: String(json.data?.markdown ?? ''),
    links: (json.data?.links ?? []).slice(0, 200),
    via: 'Firecrawl',
  }
}

const direct = async url => {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) webtext/1.0', accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5' },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  })
  const type = res.headers.get('content-type') ?? ''
  const body = await res.text()

  if (!res.ok) throw new Error(`the page answered ${res.status} ${res.statusText}`)
  if (/json/.test(type)) return { title: '', text: body, links: [], via: 'direct (JSON: pipe it to digest json)' }
  if (!/html|xml/.test(type)) return { title: '', text: body, links: [], via: `direct (${type || 'unknown type'})` }

  return { ...htmlToText(body, res.url || url), via: 'direct' }
}

const main = async () => {
  const { flags, rest } = parse(process.argv.slice(2))
  const url = rest[0]

  if (!url || flags.help) {
    console.log(HELP)
    process.exit(url ? 0 : 1)
  }
  if (!/^https?:\/\//i.test(url)) {
    console.error('webtext: give a full http(s) address.')
    process.exit(1)
  }
  const budget = num(flags.budget, 6000)
  const words = matcher(flags.words)
  const around = num(flags.context, 1)
  let page

  if (!flags.raw) {
    try { page = await viaFirecrawl(url) } catch { page = undefined }
  }
  try {
    page ??= await direct(url)
  } catch (error) {
    console.error(`webtext: could not read ${url}: ${error.message}`)
    process.exit(2)
  }

  const lines = page.text.split('\n')
  const headings = lines.filter(line => /^#{1,4} \S/.test(line)).slice(0, 30)
  const out = []

  out.push(`${page.title || '(no title)'}\n${url}\nRead ${page.via}; ${page.text.length.toLocaleString('en')} characters, ${lines.length} lines.`)
  if (headings.length) out.push(`\nHeadings:\n${headings.join('\n')}`)

  if (words.length) {
    const keep = new Set()

    lines.forEach((line, i) => {
      if (hits(line, words)) for (let j = Math.max(0, i - around); j <= Math.min(lines.length - 1, i + around); j += 1) keep.add(j)
    })
    const sorted = [...keep].sort((a, b) => a - b)
    const shown = []

    sorted.forEach((i, k) => {
      if (k > 0 && i !== sorted[k - 1] + 1) shown.push('…')
      shown.push(lines[i])
    })
    out.push(`\nLines mentioning ${flags.words} (${sorted.length}):\n${shown.join('\n') || '(none)'}`)
  } else {
    out.push(`\nText:\n${page.text}`)
  }
  if (flags.links && page.links.length) out.push(`\nLinks (${page.links.length}):\n${page.links.join('\n')}`)

  let text = out.join('\n')

  if (text.length > budget) {
    text = `${text.slice(0, budget).replace(/\n[^\n]*$/, '')}\n… cut at ${budget} characters (of ${text.length.toLocaleString('en')}). Narrow it with --words, or raise --budget.`
  }
  console.log(text)
}

main()
