// The Stop button: a mission still queued, one running on Claude, an agent started in the app, and
// one on another model.
import { caller, check, done, sleep, startPanel, waitFor } from './lib.mjs'

const call = caller()
const item = async id => (await call('GET', '/api/state')).body.feed.find(one => one.id === id)
const until = (id, test, what, seconds = 20) => waitFor(async () => {
  const one = await item(id)

  return one && test(one) ? one : undefined
}, what, seconds)

// A. Queued, with no panel yet: cancelled on the server.
const a = await call('POST', '/api/missions', { agent: 'senior-qa', text: 'A: stop me before I start' })
const aStop = await call('POST', '/api/stop', { id: a.body.id })
const aItem = await item(a.body.id)

check(aStop.status === 202 && aStop.body.status === 'cancelled', 'a queued mission stops at once')
check(aItem.status === 'cancelled' && aItem.note === 'Stopped before it started.', 'it shows as cancelled', aItem.note)
check((await call('POST', '/api/stop', { id: a.body.id })).status === 409, 'stopping it twice says it already ended')
check((await call('POST', '/api/stop', { id: 'no-such-id' })).status === 404, 'an unknown id is refused')
check((await call('POST', '/api/stop', { id: '../../etc' })).status === 404, 'an odd id is refused')

const panel = startPanel({ ticks: 3 })

await sleep(2500)

// B. A browser mission running on Claude: the panel stops it.
const b = await call('POST', '/api/missions', { agent: 'senior-qa', text: 'B: a long regression to stop half way' })

await until(b.body.id, one => one.status === 'running', 'B to run')
const bStop = await call('POST', '/api/stop', { id: b.body.id })

check(bStop.status === 202 && bStop.body.status === 'stopping', 'a running Claude mission: stop accepted')
check((await item(b.body.id)).stopping === true, 'the feed shows Stopping… at once')
const bEnd = await until(b.body.id, one => one.status === 'killed', 'B to be stopped')

check(bEnd.note === 'Stopped by you.' && bEnd.stopping === false, 'it ends as Stopped by you', bEnd.note)

// C. An agent started in the app, not from the deck: stopped by its own id, through its session.
let stops = []
const appSync = status =>
  call('POST', '/bridge/sync', {
    session: 'app-only',
    cwd: 'C:/projects/app-only',
    agents: [],
    ops: [{ id: 'app-op-1', type: 'dev', description: 'Find the 503s', status, label: 'Pulling logs', startTime: Date.now() }],
    stopped: stops.splice(0),
  })

await appSync('running')
check((await call('POST', '/api/stop', { id: 'app-op-1' })).status === 202, 'an app agent: stop accepted')
const asked = await appSync('running')

check(JSON.stringify(asked.body.stops) === '["app-op-1"]', 'its own session is asked to stop it', JSON.stringify(asked.body.stops))
stops = [{ agentId: 'app-op-1', ok: true, note: '' }]
await appSync('killed')
check((await item('app-op-1')).status === 'killed', 'it ends as stopped')

// A helper Claude starts by itself (not on the roster) is not shown.
await call('POST', '/bridge/sync', {
  session: 'app-only',
  cwd: 'C:/projects/app-only',
  agents: [],
  ops: [{ id: 'app-op-2', type: 'web-fetch', description: 'Read a page', status: 'running', label: '', startTime: Date.now() }],
  stopped: [],
})
check((await item('app-op-2')) === undefined, "a helper agent that isn't on the roster is not shown")

// D. An agent on another model: its call is cut off here.
const d = await call('POST', '/api/missions', { agent: 'slow-writer', text: 'D: write slowly so I can stop you' })

await until(d.body.id, one => one.status === 'running', 'D to run')
await sleep(1500)
check((await call('POST', '/api/stop', { id: d.body.id })).status === 202, 'another model: stop accepted')
const dEnd = await until(d.body.id, one => !['queued', 'dispatched', 'pending', 'running', 'waiting'].includes(one.status), 'D to end', 8)

check(dEnd.status === 'killed' && dEnd.note === 'Stopped by you.', 'it ends as Stopped by you', `${dEnd.status}: ${dEnd.note}`)

// E. A finished mission cannot be stopped.
const e = await call('POST', '/api/missions', { agent: 'pm', text: 'E: let me finish' })
const eEnd = await until(e.body.id, one => one.status === 'completed', 'E to finish', 40)

check(eEnd.report.length > 0, 'an unstopped mission still ends with a report')
check((await call('POST', '/api/stop', { id: e.body.id })).status === 409, 'a finished mission cannot be stopped')

panel.kill()
done()
