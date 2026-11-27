#!/usr/bin/env node
// agent-check: is everything each agent needs on this PC? Checks programs, folders, Python
// packages and local servers, and says how to fix what is missing. Changes nothing.
//
//   node agent-check.mjs [agent ...] [--json]
//
// With no agent, checks them all. An agent runs its own line before a mission it can't do
// without a tool, and says what is missing instead of guessing.
//
// The general checks are built in. Checks for your own setup (your project folders, your Python,
// your local servers) go in ~/.claude/agent-deck/agent-check.json (AGENT_CHECK_FILE overrides it):
//   { "video-producer": [ { "what": "Channel knowledge base", "file": "C:/work/channel/KB.md",
//                           "fix": "Clone the channel repo there." },
//                         { "what": "Pillow", "python": "C:/work/.venv/Scripts/python.exe", "module": "PIL" },
//                         { "what": "ffmpeg", "program": "ffmpeg", "args": ["-version"], "optional": true },
//                         { "what": "Firecrawl", "url": "http://localhost:3002/", "optional": true } ] }
// Each check has one of file, program (+ args), python + module, or url; `fix` and `optional` are optional.
// `~` at the start of a path means your home folder.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const TOOLS = path.join(HOME, '.claude', 'agent-deck', 'tools')
const CONFIG = process.env.AGENT_CHECK_FILE || path.join(HOME, '.claude', 'agent-deck', 'agent-check.json')
const home = value => (typeof value === 'string' && value.startsWith('~') ? path.join(HOME, value.slice(1)) : value)

const run = (cmd, args) => {
  try {
    return { ok: true, out: execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, windowsHide: true }).toString().trim() }
  } catch (error) {
    return { ok: false, out: String(error.stderr ?? error.message).trim().split('\n').pop() }
  }
}

// Each check: what, how to test, and the fix. `optional` ones have a fallback, so they only warn.
const file = (what, where, fix, optional = false) => ({ what, optional, fix, test: () => ({ ok: fs.existsSync(where), out: where }) })
const program = (what, cmd, args, fix, optional = false) => ({ what, optional, fix, test: () => run(cmd, args) })
const pyModule = (what, python, mod, fix, optional = false) => ({ what, optional, fix, test: () => (fs.existsSync(python) || !/[\\/]/.test(python) ? run(python, ['-c', `import ${mod}`]) : { ok: false, out: `no ${python}` }) })
const server = (what, url, fix, optional = false) => ({
  what,
  optional,
  fix,
  test: async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) })

      return { ok: true, out: `${url} answered ${res.status}` }
    } catch {
      return { ok: false, out: `${url} not answering` }
    }
  },
})

const COMMON = [
  program('Node', process.execPath, ['--version'], 'Install Node 20+.'),
  file('Sortie helper tools (digest, webtext, postcheck)', path.join(TOOLS, 'webtext.mjs'), 'Start Sortie once (npm start); it copies its tools folder there.'),
]
const GIT = [program('git', 'git', ['--version'], 'Install Git.'), program('GitHub CLI signed in', 'gh', ['auth', 'status'], 'Install the GitHub CLI, then run gh auth login.')]
const PYTHON = program('Python 3', process.platform === 'win32' ? 'python' : 'python3', ['--version'], 'Install Python 3 (only for agents that run Python scripts).', true)

// What every copy of the deck can check: no paths of anyone's own.
const NEEDS = {
  pm: [...GIT],
  dev: [...GIT],
  'pr-reviewer': [...GIT],
  'senior-qa': [...GIT],
  'daily-update': [...GIT, server('Sortie API', 'http://127.0.0.1:7331/', 'Start the deck: npm start in the agent-deck folder.')],
  'video-producer': [PYTHON],
  'store-optimizer': [PYTHON, server('Google Play search page', 'https://play.google.com/store', 'Check the internet connection.')],
  'social-media': [PYTHON],
  'freelance-bd': [],
  'market-researcher': [server('Firecrawl (page reader)', 'http://localhost:3002/', 'Optional: run a self-hosted Firecrawl. Without it webtext reads pages directly.', true)],
}

// Your own checks, from the config file. A broken file is reported, never fatal.
const loadOwn = () => {
  if (!fs.existsSync(CONFIG)) {
    return { checks: {}, note: '' }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG, 'utf8'))
    const checks = {}

    for (const [agent, list] of Object.entries(raw ?? {})) {
      if (!Array.isArray(list)) continue
      checks[agent] = list.flatMap(one => {
        const what = String(one?.what ?? 'check')
        const fix = String(one?.fix ?? '')
        const optional = one?.optional === true

        if (one?.file) return [file(what, home(one.file), fix || `Expected at ${one.file}.`, optional)]
        if (one?.program) return [program(what, home(one.program), Array.isArray(one.args) ? one.args.map(String) : ['--version'], fix || `Install ${one.program}.`, optional)]
        if (one?.python && one?.module) return [pyModule(what, home(one.python), String(one.module), fix || `pip install ${one.module}`, optional)]
        if (one?.url) return [server(what, String(one.url), fix || `Start the server at ${one.url}.`, optional)]

        return []
      })
    }

    return { checks, note: `Your own checks: ${CONFIG}` }
  } catch (error) {
    return { checks: {}, note: `Could not read ${CONFIG}: ${error.message}` }
  }
}

const main = async () => {
  const args = process.argv.slice(2)
  const asJson = args.includes('--json')
  const names = args.filter(a => !a.startsWith('--'))
  const own = loadOwn()
  const known = [...new Set([...Object.keys(NEEDS), ...Object.keys(own.checks)])]
  const pick = names.length ? names : known
  const unknown = pick.filter(n => !known.includes(n))

  if (unknown.length) {
    console.error(`agent-check: no checks for ${unknown.join(', ')}. Known: ${known.join(', ')}`)
    process.exit(1)
  }
  const report = {}
  let missing = 0

  for (const name of pick) {
    report[name] = []
    for (const check of [...COMMON, ...(NEEDS[name] ?? []), ...(own.checks[name] ?? [])]) {
      const result = await check.test()
      const state = result.ok ? 'ok' : check.optional ? 'warn' : 'missing'

      if (state === 'missing') missing += 1
      report[name].push({ what: check.what, state, detail: result.ok ? '' : result.out, fix: result.ok ? '' : check.fix })
    }
  }
  if (asJson) {
    console.log(JSON.stringify({ config: own.note, report }, null, 2))
  } else {
    for (const [name, rows] of Object.entries(report)) {
      const bad = rows.filter(r => r.state !== 'ok')

      console.log(`${name}: ${bad.length ? `${rows.length - bad.length}/${rows.length} ready` : 'ready'}`)
      for (const r of bad) console.log(`  ${r.state === 'missing' ? '✗' : '!'} ${r.what}: ${r.fix}`)
    }
    if (own.note) console.log(`\n${own.note}`)
    console.log(missing ? `\n${missing} required tool(s) missing.` : '\nEvery required tool is there (! marks optional ones with a fallback).')
  }
  process.exit(missing ? 1 : 0)
}

main()
