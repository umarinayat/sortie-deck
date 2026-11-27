// Shared by the end-to-end suites. run.mjs sets the folders: a throwaway deck home and a copy of
// the agent files, so no suite ever touches the real deck, its token or your agents.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const HERE = path.dirname(fileURLToPath(import.meta.url))
export const HOME = process.env.E2E_HOME ?? ''
export const AGENTS = process.env.E2E_AGENTS ?? ''
// The test server's stand-in for ~/.claude/agent-memory.
export const MEMORY = process.env.E2E_MEMORY ?? ''
export const BRIEFS = path.join(HOME, 'briefs.log')

if (!HOME || !AGENTS) {
  throw new Error('Run the suites through tests/e2e/run.mjs, which makes their throwaway folders.')
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export const bridgeOf = home => JSON.parse(fs.readFileSync(path.join(home, 'bridge.json'), 'utf8'))

// One API call to a test server; by default the main one.
export const caller = (home = HOME) => {
  const { url, token } = bridgeOf(home)

  if (!/:(734\d)$/.test(url)) {
    throw new Error(`Not a test server: ${url}`)
  }

  return async (method, route, body) => {
    const response = await fetch(`${url}${route}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-deck-token': token },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

    return { status: response.status, body: await response.json() }
  }
}

export const briefs = () =>
  fs.existsSync(BRIEFS)
    ? fs
        .readFileSync(BRIEFS, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line))
    : []

export const waitFor = async (probe, what, seconds = 40) => {
  const end = Date.now() + seconds * 1000

  while (Date.now() < end) {
    const found = await probe()

    if (found) {
      return found
    }
    await sleep(300)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

let passed = 0

export const check = (ok, name, detail = '') => {
  if (!ok) {
    throw new Error(`FAIL ${name} ${detail}`)
  }
  passed += 1
  console.log(`ok  ${name}${detail ? `  (${detail})` : ''}`)
}

export const done = () => console.log(`\n${passed} checks passed`)

// The stand-in for the Claude app's panel; `session` names the Claude session it plays.
export const startPanel = ({ minutes = 6, ticks = 1, session = 'sim-session', home = HOME } = {}) => {
  const child = spawn(process.execPath, [path.join(HERE, 'sim-panel.mjs'), String(minutes)], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, SIM_TICKS: String(ticks), SIM_SESSION: session, E2E_HOME: home },
  })

  child.stdout.on('data', chunk => process.stdout.write(`    [${session}] ${chunk}`))

  return child
}
