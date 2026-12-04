// npm run stop / restart / status (server/control.mjs) against the test server. Runs last: it stops
// the server run.mjs started and leaves none behind.
import path from 'node:path'
import { execFile } from 'node:child_process'
import { HERE, caller, check, done, waitFor } from './lib.mjs'

const CONTROL = path.join(HERE, '..', '..', 'server', 'control.mjs')
const ctl = (...args) =>
  new Promise(resolve => {
    execFile(process.execPath, [CONTROL, ...args], { env: process.env, timeout: 40000 }, (error, stdout) => {
      resolve({ code: error ? (error.code ?? 1) : 0, out: String(stdout) })
    })
  })
const feedItem = async id => (await caller()('GET', '/api/state')).body.feed.find(one => one.id === id)

check((await ctl('status')).out.includes('Sortie is running'), 'status: the test server is running')

// A Claude mission waits in the queue (no panel here); an agent on another model works on the server.
const call = caller()
const queued = (await call('POST', '/api/missions', { agent: 'pm', text: 'Q: wait for me across a restart' })).body.id
const slow = (await call('POST', '/api/missions', { agent: 'slow-writer', text: 'S: write slowly' })).body.id

await waitFor(async () => (await feedItem(slow))?.status === 'running', 'the slow writer to run', 20)

const refused = await ctl('stop')

check(refused.code !== 0 && refused.out.includes('Not stopped') && refused.out.includes('slow-writer'), 'stop: refused while the server runs a mission', refused.out.trim())
check((await ctl('status')).out.includes('Sortie is running'), 'the server is still up after the refusal')

const restarted = await ctl('restart', '--force')

check(restarted.code === 0 && restarted.out.includes('Sortie stopped.') && restarted.out.includes('Sortie is up'), 'restart --force: stopped and up again', restarted.out.trim())
check((await feedItem(queued))?.status === 'queued', 'the queued mission is still there after the restart')
const cut = await feedItem(slow)

check(cut?.status === 'failed' && /restarted/.test(cut.note), 'the cut-off mission says the deck restarted', `${cut?.status}: ${cut?.note}`)

const again = await ctl('restart')

check(again.code === 0 && again.out.includes('Sortie is up'), 'restart with nothing running on the server', again.out.trim())

const stopped = await ctl('stop')

check(stopped.code === 0 && stopped.out.includes('Sortie stopped.'), 'stop: stopped', stopped.out.trim())
check((await ctl('status')).out.includes("isn't running"), "status: it isn't running")
check((await ctl('stop')).code === 0, 'stop when nothing runs is fine')

const started = await ctl('start')

check(started.code === 0 && started.out.includes('Sortie is up'), 'start: up again in the background', started.out.trim())
check((await ctl('start')).out.includes('already running'), 'start when it runs says so')
check((await ctl('stop')).code === 0, 'and stopped, so no test server is left behind')

done()
