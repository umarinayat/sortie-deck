// Start, stop and restart the Sortie server from a terminal, on any OS:
//
//   npm run restart          stop the running server (if any) and start it again in the background
//   npm run stop             stop it
//   npm run status           is it running?
//   npm run restart -- --force   also when missions run on the server itself (Codex, a local model,
//                                an API): those are cut off. Claude missions run in the app and carry on.
//
// It stops the server through the server's own /api/shutdown, so history is saved first. A server
// started before that route existed is stopped by the process that holds its port. The background
// server writes to server.log in the deck's data folder (~/.claude/agent-deck), as start-hidden.vbs does.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const DATA = process.env.DECK_HOME ?? path.join(os.homedir(), '.claude', 'agent-deck')
const BRIDGE = path.join(DATA, 'bridge.json')
const LOG = path.join(DATA, 'server.log')
const [command = 'status', ...flags] = process.argv.slice(2)
const force = flags.includes('--force')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Where the server is, from the file it writes on start. DECK_PORT wins, as it does for the server.
const bridge = () => {
  let saved = {}

  try {
    saved = JSON.parse(fs.readFileSync(BRIDGE, 'utf8'))
  } catch {
    // never started here
  }
  const port = process.env.DECK_PORT ?? (/:(\d+)$/.exec(saved.url ?? '')?.[1] || '7331')

  return { url: `http://127.0.0.1:${port}`, port, token: saved.token ?? '' }
}

const isUp = async url => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) })

    return true
  } catch {
    return false
  }
}

const waitFor = async (test, seconds) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(250)) {
    if (await test()) {
      return true
    }
  }

  return false
}

// The process listening on a port, for a server too old to stop itself.
const pidOnPort = port => {
  try {
    if (process.platform === 'win32') {
      const line = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true })
        .split('\n')
        .find(row => new RegExp(`^\\s*TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+\\d+`).test(row))

      return line === undefined ? undefined : Number(line.trim().split(/\s+/).pop())
    }
    const found = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).trim().split('\n')[0]

    return found ? Number(found) : undefined
  } catch {
    return undefined
  }
}

const stop = async () => {
  const { url, port, token } = bridge()

  if (!(await isUp(url))) {
    console.log(`Sortie isn't running on port ${port}.`)

    return true
  }
  let answer

  try {
    const response = await fetch(`${url}/api/shutdown`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-deck-token': token },
      body: JSON.stringify({ force }),
      signal: AbortSignal.timeout(5000),
    })

    answer = { status: response.status, body: await response.json().catch(() => ({})) }
  } catch {
    answer = { status: 0, body: {} }
  }

  if (answer.status === 409) {
    console.log(`Not stopped: ${answer.body.running.length} mission(s) are running on the server itself (${answer.body.running.join(', ')}).`)
    console.log('Wait for them to finish, or run it again with --force to cut them off (for example: npm run restart -- --force).')

    return false
  }

  if (answer.status !== 202) {
    // An older server without /api/shutdown, or one this token doesn't open: stop its process.
    const pid = pidOnPort(port)

    if (pid === undefined) {
      console.log(`Something answers on port ${port}, but it didn't stop and its process wasn't found. Stop it by hand.`)

      return false
    }
    process.kill(pid)
  }

  if (!(await waitFor(async () => !(await isUp(url)), 10))) {
    console.log(`Sortie on port ${port} did not stop within 10 seconds.`)

    return false
  }
  console.log('Sortie stopped.')

  return true
}

// The log, for appending. On Windows a server that was just stopped (above all one started by
// start-hidden.vbs, through cmd) can hold it for a moment, so wait for it rather than fail.
const openLog = async () => {
  for (let tries = 0; ; tries += 1) {
    try {
      return fs.openSync(LOG, 'a')
    } catch (error) {
      if (error.code !== 'EBUSY' || tries >= 40) {
        throw error
      }
      await sleep(250)
    }
  }
}

const start = async () => {
  const { url, port } = bridge()

  if (await isUp(url)) {
    console.log(`Sortie is already running: ${url.replace('127.0.0.1', 'localhost')}`)

    return true
  }
  fs.mkdirSync(DATA, { recursive: true })
  const log = await openLog()

  fs.writeSync(log, `---- start ${new Date().toString()}\n`)
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, DECK_PORT: port },
  })

  child.unref()
  fs.closeSync(log)

  if (!(await waitFor(() => isUp(url), 15))) {
    const tail = fs.readFileSync(LOG, 'utf8').trimEnd().split('\n').slice(-8).join('\n')

    console.log(`Sortie did not start. The end of ${LOG}:\n${tail}`)

    return false
  }
  console.log(`Sortie is up: ${url.replace('127.0.0.1', 'localhost')} (output goes to ${LOG})`)

  return true
}

const status = async () => {
  const { url, port } = bridge()
  const up = await isUp(url)

  console.log(up ? `Sortie is running: ${url.replace('127.0.0.1', 'localhost')}` : `Sortie isn't running on port ${port}.`)

  return true
}

const COMMANDS = {
  start,
  stop,
  status,
  restart: async () => (await stop()) && start(),
}

if (COMMANDS[command] === undefined) {
  console.log('Use: node server/control.mjs start | stop | restart | status [--force]')
  process.exit(2)
}
process.exit((await COMMANDS[command]()) ? 0 : 1)
