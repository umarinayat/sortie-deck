#!/usr/bin/env node
// digest: shrink big data before it reaches an agent's context. Every command prints a short
// summary first, then the few lines that matter, and stops at a character budget.
//
//   node digest.mjs find <words...> [--in <paths>] [--context 1] [--max 40]
//   node digest.mjs logs [file|-] [--top 15] [--words error,timeout] [--all]
//   node digest.mjs json [file|-] [--pick a,b.c] [--grep word] [--max 30]
//   node digest.mjs diff [<git diff args>] [--words <words>] [--lines 30]
//   node digest.mjs text [file|-] [--words <words>] [--context 1]
//
// Common: --budget <chars> (default 6000). Words are case-insensitive; /regex/ is allowed.
// Input "-" or no file reads stdin, so it also works in a pipe: `gh pr view 5 --json files | digest json`.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const HELP = `digest: summarize big data by keywords before reading it.

  find <words...> [--in <paths,...>] [--context N] [--max N]   search files (or stdin) for any word
  logs [file|-] [--top N] [--words a,b] [--all]               group log lines into patterns with counts
  json [file|-] [--pick a,b.c] [--grep word] [--max N]        pick fields from JSON lists
  diff [git diff args] [--words a,b] [--lines N]              git diff: stats, hunk headers, matching hunks
  text [file|-] [--words a,b] [--context N]                   size, headings and matching lines of a text

  --budget N   stop output after N characters (default 6000)`

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '__pycache__', '.venv', 'venv', '.claude'])
const DEFAULT_LOG_WORDS = ['error', 'exception', 'fail', 'fatal', 'timeout', 'timed out', 'refused', 'denied', 'panic', 'traceback', /\b5\d\d\b/, 'warn']

// ---------- arguments ----------

const parse = argv => {
  const flags = {}
  const rest = []

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (arg.startsWith('--') && arg.length > 2) {
      const [key, inline] = arg.slice(2).split(/=(.*)/s)
      const next = argv[index + 1]

      if (inline !== undefined) {
        flags[key] = inline
      } else if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next
        index += 1
      } else {
        flags[key] = true
      }
    } else {
      rest.push(arg)
    }
  }

  return { flags, rest }
}

const num = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback)
const list = value => (typeof value === 'string' ? value.split(',').map(one => one.trim()).filter(Boolean) : [])

const matcher = words => {
  const tests = words.map(word => {
    if (word instanceof RegExp) {
      return word
    }
    const re = /^\/(.+)\/([a-z]*)$/.exec(word)

    return re ? new RegExp(re[1], re[2].includes('i') ? re[2] : `${re[2]}i`) : new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  })

  return line => tests.some(test => test.test(line))
}

// ---------- output with a budget ----------

const makeOut = budget => {
  let used = 0
  let cut = false
  const lines = []

  return {
    line(text = '') {
      if (cut) {
        return false
      }
      const value = String(text)

      if (used + value.length + 1 > budget) {
        cut = true
        lines.push(`… (output stopped at the ${budget}-character budget; narrow the words, lower --max, or raise --budget)`)

        return false
      }
      used += value.length + 1
      lines.push(value)

      return true
    },
    get full() {
      return cut
    },
    print() {
      process.stdout.write(`${lines.join('\n')}\n`)
    },
  }
}

const clip = (text, size = 200) => (text.length > size ? `${text.slice(0, size)}…` : text)

// ---------- input ----------

const readInput = source => {
  if (!source || source === '-') {
    if (process.stdin.isTTY) {
      throw new Error('No input: give a file, or pipe data in.')
    }

    return fs.readFileSync(0, 'utf8')
  }

  return fs.readFileSync(source, 'utf8')
}

const isBinary = buffer => buffer.subarray(0, 8000).includes(0)

const walk = (start, files = []) => {
  let stat

  try {
    stat = fs.statSync(start)
  } catch {
    return files
  }

  if (stat.isFile()) {
    files.push(start)

    return files
  }

  for (const entry of fs.readdirSync(start, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        walk(path.join(start, entry.name), files)
      }
    } else if (entry.isFile()) {
      files.push(path.join(start, entry.name))
    }
  }

  return files
}

// ---------- commands ----------

const find = ({ flags, rest }, out) => {
  if (rest.length === 0) {
    throw new Error('find needs at least one word.')
  }
  const hit = matcher(rest)
  const context = num(flags.context, 0)
  const max = num(flags.max, 40)
  const sources = flags.in ? list(String(flags.in)) : process.stdin.isTTY ? ['.'] : []
  const results = []

  const scan = (name, text) => {
    const lines = text.split(/\r?\n/)
    const rows = []

    lines.forEach((line, index) => {
      if (hit(line)) {
        rows.push(index)
      }
    })

    if (rows.length > 0) {
      results.push({ name, lines, rows })
    }
  }

  if (sources.length === 0) {
    scan('(stdin)', readInput('-'))
  } else {
    for (const source of sources) {
      for (const file of walk(source)) {
        const buffer = fs.readFileSync(file)

        if (buffer.length <= 5 * 1024 * 1024 && !isBinary(buffer)) {
          scan(file, buffer.toString('utf8'))
        }
      }
    }
  }

  const total = results.reduce((sum, one) => sum + one.rows.length, 0)

  out.line(`${total} matching lines in ${results.length} files for: ${rest.join(', ')}`)
  results.sort((a, b) => b.rows.length - a.rows.length)

  for (const one of results.slice(0, 25)) {
    out.line(`  ${String(one.rows.length).padStart(5)}  ${one.name}`)
  }

  if (results.length > 25) {
    out.line(`  … ${results.length - 25} more files`)
  }
  out.line()
  let shown = 0

  for (const one of results) {
    if (shown >= max || out.full) {
      break
    }
    out.line(`== ${one.name}`)
    let last = -1

    for (const row of one.rows) {
      if (shown >= max) {
        break
      }
      const from = Math.max(0, row - context, last + 1)
      const to = Math.min(one.lines.length - 1, row + context)

      if (last !== -1 && from > last + 1) {
        out.line('   --')
      }

      for (let index = from; index <= to; index += 1) {
        out.line(`${String(index + 1).padStart(6)}${index === row ? ':' : '-'} ${clip(one.lines[index].trim(), 220)}`)
      }
      last = to
      shown += 1
    }
  }

  if (total > shown) {
    out.line(`… ${total - shown} more matches not shown (raise --max or add words)`)
  }
}

// Numbers, ids, hashes, times, paths and quoted values vary between lines of one kind.
const shape = line =>
  line
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{1,2}(:\d{1,2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g, '<time>')
    .replace(/\b\d{1,2}:\d{1,2}:\d{1,2}(\.\d+)?\b/g, '<time>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(:\d+)?\b/g, '<ip>')
    .replace(/\b[0-9a-f]{12,}\b/gi, '<hex>')
    .replace(/"[^"]{0,200}"|'[^']{0,200}'/g, '"…"')
    .replace(/\d+(\.\d+)?/g, '<n>')
    .replace(/(<n>)+/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()

const timeOf = line => /\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{1,2}(:\d{1,2})?/.exec(line)?.[0] ?? ''

const logs = ({ flags, rest }, out) => {
  const text = readInput(rest[0])
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== '')
  const keep = flags.all ? () => true : matcher(flags.words ? list(String(flags.words)) : DEFAULT_LOG_WORDS)
  const top = num(flags.top, 15)
  const groups = new Map()
  let kept = 0

  lines.forEach((line, index) => {
    if (!keep(line)) {
      return
    }
    kept += 1
    const key = shape(line).slice(0, 300)
    const group = groups.get(key) ?? { count: 0, first: index + 1, last: 0, sample: line, firstTime: timeOf(line), lastTime: '' }

    group.count += 1
    group.last = index + 1
    group.lastTime = timeOf(line) || group.lastTime
    groups.set(key, group)
  })

  out.line(`${lines.length} lines; ${kept} kept${flags.all ? '' : ' (error-like words; --all keeps every line)'}; ${groups.size} distinct patterns.`)
  const sorted = [...groups.values()].sort((a, b) => b.count - a.count)

  sorted.slice(0, top).forEach((group, index) => {
    const when = group.firstTime ? `  ${group.firstTime} → ${group.lastTime || group.firstTime}` : ''

    out.line('')
    out.line(`#${index + 1}  ×${group.count}  lines ${group.first}–${group.last}${when}`)
    out.line(`    ${clip(group.sample.trim(), 300)}`)
  })

  if (sorted.length > top) {
    const restCount = sorted.slice(top).reduce((sum, group) => sum + group.count, 0)

    out.line('')
    out.line(`… ${sorted.length - top} more patterns (${restCount} lines). Raise --top to see them.`)
  }
}

const pick = (item, fields) => {
  if (fields.length === 0) {
    return item
  }
  const result = {}

  for (const field of fields) {
    const value = field.split('.').reduce((at, key) => (at == null ? undefined : at[key]), item)

    if (value !== undefined) {
      result[field] = value
    }
  }

  return result
}

const json = ({ flags, rest }, out) => {
  let data = JSON.parse(readInput(rest[0]))
  const fields = list(flags.pick)
  const max = num(flags.max, 30)
  const hit = flags.grep ? matcher(list(String(flags.grep))) : null

  if (!Array.isArray(data)) {
    // A wrapper object: use its biggest list, or show its keys.
    const lists = Object.entries(data ?? {}).filter(([, value]) => Array.isArray(value))

    if (lists.length > 0) {
      const [key, value] = lists.sort((a, b) => b[1].length - a[1].length)[0]

      out.line(`Object with keys: ${Object.keys(data).join(', ')}. Using its list "${key}".`)
      data = value
    } else {
      out.line(`Object with ${Object.keys(data ?? {}).length} keys.`)
      out.line(clip(JSON.stringify(fields.length ? pick(data, fields) : data), 3000))

      return
    }
  }
  const rows = data.map(item => pick(item, fields)).filter(item => !hit || hit(JSON.stringify(item)))

  out.line(`${data.length} items${hit ? `, ${rows.length} match` : ''}${fields.length ? `; fields: ${fields.join(', ')}` : ''}.`)

  if (fields.length === 0 && data.length > 0 && typeof data[0] === 'object') {
    out.line(`Fields in the first item: ${Object.keys(data[0]).join(', ')}`)
  }

  for (const row of rows.slice(0, max)) {
    if (!out.line(clip(JSON.stringify(row), 400))) {
      break
    }
  }

  if (rows.length > max) {
    out.line(`… ${rows.length - max} more (raise --max, or filter with --grep)`)
  }
}

const diff = ({ flags, rest }, out) => {
  // git's own warnings (line endings and the like) would only cost tokens.
  const git = args => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  const stat = git(['diff', '--numstat', ...rest]).trim()
  const files = stat === '' ? [] : stat.split('\n').map(line => line.split('\t'))
  const added = files.reduce((sum, [a]) => sum + (Number(a) || 0), 0)
  const removed = files.reduce((sum, [, r]) => sum + (Number(r) || 0), 0)

  out.line(`${files.length} files changed, +${added} −${removed}${rest.length ? ` (git diff ${rest.join(' ')})` : ''}`)

  for (const [a, r, name] of files.sort((x, y) => (Number(y[0]) || 0) + (Number(y[1]) || 0) - (Number(x[0]) || 0) - (Number(x[1]) || 0))) {
    out.line(`  +${a.padEnd(5)} −${r.padEnd(5)} ${name}`)
  }
  const words = list(flags.words)
  const perFile = num(flags.lines, 30)
  const patch = git(['diff', '--unified=2', ...rest])
  const hit = words.length ? matcher(words) : null
  let current = ''
  let named = false
  let hunk = []
  let shownForFile = 0

  // A file's name is printed once, just before its first hunk that is shown.
  const header = () => {
    if (!named) {
      out.line(`== ${current}`)
      named = true
    }
  }

  const flush = () => {
    if (hunk.length === 0) {
      return
    }
    const body = hunk.slice(1)

    if (!hit) {
      header()
      out.line(hunk[0])
    } else if (body.some(line => /^[+-]/.test(line) && hit(line))) {
      header()
      out.line(hunk[0])

      for (const line of body) {
        if (shownForFile >= perFile) {
          out.line('   … (more in this file; raise --lines)')
          break
        }
        out.line(clip(line, 220))
        shownForFile += 1
      }
    }
    hunk = []
  }

  out.line('')
  out.line(hit ? `Hunks whose changed lines mention: ${words.join(', ')}` : 'Hunk headers (add --words to see the matching hunks in full):')

  for (const line of patch.split('\n')) {
    if (out.full) {
      break
    }

    if (line.startsWith('diff --git')) {
      flush()
      current = line.replace(/^diff --git a\/\S+ b\//, '')
      shownForFile = 0
      named = false
    } else if (line.startsWith('@@')) {
      flush()
      hunk = [line]
    } else if (hunk.length > 0) {
      hunk.push(line)
    }
  }
  flush()
}

const text = ({ flags, rest }, out) => {
  const body = readInput(rest[0])
  const lines = body.split(/\r?\n/)
  const words = list(flags.words)

  out.line(`${lines.length} lines, ${body.length} characters, about ${Math.round(body.length / 4)} tokens.`)
  const headings = lines.map((line, index) => [index, line]).filter(([, line]) => /^#{1,4} |^[A-Z][^a-z]{3,60}$/.test(line.trim()))

  if (headings.length > 0) {
    out.line('Headings:')

    for (const [index, line] of headings.slice(0, 40)) {
      out.line(`${String(index + 1).padStart(6)}  ${clip(line.trim(), 120)}`)
    }
  }

  if (words.length > 0) {
    out.line('')
    findOnText({ flags, rest: words, text: body }, out)
  }
}

// `text --words` reuses find on the same text, without reading stdin twice.
const findOnText = (args, out) => {
  const hit = matcher(args.rest)
  const lines = args.text.split(/\r?\n/)
  const context = num(args.flags.context, 0)
  const max = num(args.flags.max, 40)
  const rows = lines.map((line, index) => (hit(line) ? index : -1)).filter(index => index >= 0)

  out.line(`${rows.length} lines mention: ${args.rest.join(', ')}`)

  for (const row of rows.slice(0, max)) {
    for (let index = Math.max(0, row - context); index <= Math.min(lines.length - 1, row + context); index += 1) {
      out.line(`${String(index + 1).padStart(6)}${index === row ? ':' : '-'} ${clip(lines[index].trim(), 220)}`)
    }
  }

  if (rows.length > max) {
    out.line(`… ${rows.length - max} more (raise --max)`)
  }
}

// ---------- main ----------

const [command, ...argv] = process.argv.slice(2)
const args = parse(argv)
const out = makeOut(num(args.flags.budget, 6000))
const commands = {
  find,
  logs,
  json,
  diff,
  text,
}

if (!command || command === 'help' || command === '--help' || !commands[command]) {
  process.stdout.write(`${HELP}\n`)
  process.exit(command && !['help', '--help'].includes(command) ? 1 : 0)
}

try {
  commands[command](args, out)
  out.print()
} catch (error) {
  out.print()
  process.stderr.write(`digest ${command}: ${error.message}\n`)
  process.exit(1)
}
