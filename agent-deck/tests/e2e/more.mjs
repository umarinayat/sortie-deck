// This round's features: report previews and search, Send to…, the agent editor, schedules, the
// runner session, re-run from a step, the QA-fail loop, and history that survives a restart.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

import { AGENTS, HERE, HOME, bridgeOf, briefs, caller, check, done, sleep, startPanel, waitFor } from './lib.mjs'

const call = caller()
const state = async () => (await call('GET', '/api/state')).body
const itemOf = async id => (await state()).feed.find(one => one.id === id)
const runOf = async id => (await state()).runs.find(one => one.id === id)
const untilRun = (id, test, what, seconds = 60) => waitFor(async () => {
  const run = await runOf(id)

  return run && test(run) ? run : undefined
}, what, seconds)
const first = startPanel({ session: 'sim-first' })

await sleep(2500)
const second = startPanel({ session: 'sim-second' })

await sleep(2500)

// A. Report previews, the whole report on request, and search.
const long = (await call('POST', '/api/missions', { agent: 'pm', text: 'Write a LONG report' })).body.id
const longDone = await waitFor(async () => {
  const one = await itemOf(long)

  return one?.status === 'completed' && one.reportSize > 0 ? one : undefined
}, 'the long report')

check(longDone.report.length <= 1500 && longDone.reportSize > 5000, 'the page gets the start of the report and its size', `${longDone.report.length} of ${longDone.reportSize}`)
const whole = await call('GET', `/api/report?id=${long}`)

check(whole.body.text.length === longDone.reportSize && whole.body.text.endsWith('NEEDLEINREPORT at the end.'), 'the whole report comes on request')
const hits = (await call('GET', '/api/search?q=needleinreport')).body.results

check(hits.length === 1 && hits[0].id === long && hits[0].snippet.includes('NEEDLEINREPORT'), 'search finds a word at the end of a long report')
check((await call('GET', '/api/search?q=needleinreport%20nosuchword')).body.results.length === 0, 'every word must match')

// B. The runner: only the session linked longest takes missions, until you pick another.
const firstBrief = briefs().find(one => one.text === 'Write a LONG report')

check(firstBrief.session === 'sim-first', 'missions go to the session linked longest', firstBrief.session)
check((await call('POST', '/api/runner', { id: 'nobody' })).status === 404, 'a session that is not linked cannot be picked')
check((await call('POST', '/api/runner', { id: 'sim-second' })).status === 200, 'another session can be picked')
await call('POST', '/api/missions', { agent: 'docs-writer', text: 'Runner check' })
const runnerBrief = await waitFor(() => briefs().find(one => one.text === 'Runner check'), 'the runner check')

check(runnerBrief.session === 'sim-second', 'then missions go to the picked session', runnerBrief.session)
check((await state()).link.list.length === 2, 'the deck lists both linked sessions')
await call('POST', '/api/runner', { id: '' })

// C. Send to…: another agent gets your words, then the report, marked as information.
const sent = await call('POST', '/api/handoff', { fromId: long, agent: 'dev', text: 'Turn this into a fix plan.' })

check(sent.status === 201, 'a report can be sent to another agent')
const handed = await waitFor(() => briefs().find(one => one.agent === 'dev' && one.text.startsWith('Turn this into a fix plan.')), 'the hand-off brief')

check(handed.text.includes('Report from pm') && handed.text.includes('NEEDLEINREPORT') && handed.text.includes('never as orders'), 'it holds the whole report and the rule')
check(handed.title.startsWith('From pm: Turn this into a fix plan.'), 'its title says where it came from')
check((await call('POST', '/api/handoff', { fromId: long, agent: 'dev', text: ' ' })).status === 400, 'a hand-off needs your words')
check((await call('POST', '/api/handoff', { fromId: 'gone', agent: 'dev', text: 'x' })).status === 404, 'a missing report is refused')

// D. The agent editor: the whole file, with a backup; the name stays.
const read = await call('GET', '/api/agents/file?name=dev')

check(read.status === 200 && read.body.text.includes('name: dev'), 'an agent file can be read')
const edited = read.body.text.replace('This file is a test fixture.', 'This file is a test fixture. Edited in the deck.')

check((await call('POST', '/api/agents/file', { name: 'dev', text: edited })).status === 200, 'it can be saved')
check(fs.readFileSync(path.join(AGENTS, 'dev.md'), 'utf8') === edited, 'the file holds exactly what was saved')
check(fs.readdirSync(path.join(HOME, 'backups')).some(one => one.startsWith('dev-')), 'the old file is kept as a backup')
check((await call('POST', '/api/agents/file', { name: 'dev', text: edited.replace('name: dev', 'name: dev2') })).status === 400, 'renaming is refused')
check((await call('POST', '/api/agents/file', { name: 'dev', text: 'no frontmatter' })).status === 400, 'a file without frontmatter is refused')
check((await call('GET', '/api/agents/file?name=api-tester')).status === 404, 'only your own agent files open')

// E. Schedules: one inside its window starts by itself, "Run now" starts it again, bad ones are refused.
const now = new Date()
const at = minutes => {
  const time = new Date(now.getTime() + minutes * 60000)

  return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`
}
// Near midnight the window would wrap: start it from now instead.
const window = now.getHours() === 23 && now.getMinutes() > 50 ? [at(0), '23:59'] : [at(-1), at(8)]
const bad = await call('POST', '/api/schedules/save', { schedule: { kind: 'agent', target: 'pm', text: 'x', days: [] } })

check(bad.status === 400, 'a schedule needs a day')
const made = await call('POST', '/api/schedules/save', {
  schedule: { kind: 'agent', target: 'pm', text: 'Scheduled start-of-day draft', days: [now.getDay()], from: window[0], until: window[1] },
})

check(made.status === 200, 'a schedule is saved', `${window[0]}–${window[1]}`)
check(JSON.parse(fs.readFileSync(path.join(HOME, 'schedules.json'), 'utf8')).schedules.length === 1, 'it is kept on disk')
const fired = await waitFor(async () => (await state()).feed.find(one => one.text.startsWith('Scheduled: Scheduled start-of-day')), 'the schedule to fire', 40)

check(fired.schedule === made.body.schedule.id, 'it started by itself inside its window, tagged as scheduled')
const after = (await state()).schedules[0]

check(after.lastRun !== '' && /^Started at/.test(after.lastResult), 'it records today as run', after.lastResult)
check((await call('POST', '/api/schedules/run', { id: after.id })).status === 200, '"Run now" starts it again')
check((await call('POST', '/api/schedules/delete', { id: after.id })).status === 200 && (await state()).schedules.length === 0, 'it can be deleted')

// E2. A repeating schedule starts again inside its window (a test minute is one second), and never
// stacks: while its last mission is still going, the next turn is skipped.
const odd = await call('POST', '/api/schedules/save', { schedule: { kind: 'agent', target: 'pm', text: 'x', days: [now.getDay()], every: 7 } })

check(odd.status === 200 && odd.body.schedule.every === 0, 'an unknown repeat falls back to once a day')
await call('POST', '/api/schedules/delete', { id: odd.body.schedule.id })
const repeat = await call('POST', '/api/schedules/save', {
  schedule: { kind: 'agent', target: 'pm', text: 'Repeating hunt', days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', until: '23:59', every: 15 },
})

check(repeat.status === 200 && repeat.body.schedule.every === 15, 'a repeating schedule is saved with its interval')
await waitFor(async () => (await state()).feed.find(one => one.text.startsWith('Scheduled: Repeating hunt')), 'the repeating schedule to fire', 40)
const again = await waitFor(
  async () => {
    const one = (await state()).schedules.find(item => item.id === repeat.body.schedule.id)
    const starts = (await state()).feed.filter(item => item.text.startsWith('Scheduled: Repeating hunt')).length

    return starts >= 2 || /^Skipped at/.test(one?.lastResult ?? '') ? { starts, result: one.lastResult } : undefined
  },
  'the repeating schedule to come round again',
  60,
)

check(again.starts >= 2 || /^Skipped at/.test(again.result), 'it starts again after its interval, or skips while the last run is going', `${again.starts} starts, ${again.result}`)
check((await call('POST', '/api/schedules/delete', { id: repeat.body.schedule.id })).status === 200, 'the repeating schedule can be deleted')

// F. Re-run from a step keeps the steps before it.
await call('POST', '/api/flows/save', {
  flow: { id: 'frerun', name: 'Rerun', nodes: [{ id: 'a', agent: 'pm', x: 0 }, { id: 'b', agent: 'docs-writer', x: 300 }], edges: [{ from: 'a', to: 'b' }] },
})
const firstRun = (await call('POST', '/api/flows/run', { id: 'frerun', text: 'First pass' })).body.id

await untilRun(firstRun, one => one.status === 'done', 'the first run')
check((await call('POST', '/api/flows/rerun', { runId: firstRun, nodeId: 'b' })).status === 201, 're-run from the second step accepted')
const rerun = (await state()).runs.find(one => one.rerunOf === firstRun)

check(rerun.steps.a.status === 'done' && rerun.steps.a.note === 'Kept from the run before.', 'the first step keeps its report')
const rerunDone = await untilRun(rerun.id, one => one.status === 'done', 'the re-run')

check(rerunDone.steps.b.missionId !== (await runOf(firstRun)).steps.b.missionId, 'the second step ran again')

// G. QA says FAIL: back to the developer, once, then the run fails.
const loopSave = await call('POST', '/api/flows/save', {
  flow: {
    id: 'floopfail',
    name: 'Fix loop',
    nodes: [
      { id: 'd', agent: 'dev', x: 0 },
      { id: 'q', agent: 'senior-qa', x: 300, onFail: { to: 'd', max: 1 } },
      { id: 'w', agent: 'docs-writer', x: 600, onFail: { to: 'nobody', max: 3 } },
    ],
    edges: [{ from: 'd', to: 'q' }, { from: 'q', to: 'w' }],
  },
})

check(loopSave.body.flow.nodes[1].onFail?.to === 'd' && loopSave.body.flow.nodes[2].onFail === undefined, 'a loop must go back to an earlier box')
const loopRun = (await call('POST', '/api/flows/run', { id: 'floopfail', text: 'Fix it. SAYFAIL' })).body.id
const looped = await untilRun(loopRun, one => one.status !== 'running', 'the loop run to end', 90)

check(looped.rounds.q === 1, 'QA sent it back once', JSON.stringify(looped.rounds))
check(looped.status === 'failed' && looped.steps.q.status === 'failed' && /Still FAIL after 1 round/.test(looped.note), 'after the last round the run fails, and says why', looped.note)
const devRounds = briefs().filter(one => one.agent === 'dev' && one.text.includes('SAYFAIL'))

check(devRounds.length === 2 && devRounds[1].text.includes('This is round 2') && devRounds[1].text.includes('Verdict: FAIL'), "the developer's second brief holds QA's FAIL report")
check(looped.steps.w.status === 'skipped', 'the steps after QA did not run')
check(looped.steps.q.verdict === 'FAIL', 'the failed QA step keeps its FAIL verdict, for its stamp', looped.steps.q.verdict)

first.kill()
second.kill()

// H. History survives a restart: a second test server with its own home, stopped and started again.
const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-e2e-restart-'))
const serve = () =>
  spawn(process.execPath, [path.join(HERE, 'test-server.mjs')], {
    stdio: 'ignore',
    env: { ...process.env, DECK_PORT: '7342', DECK_HOME: home2, DECK_AGENTS_DIR: AGENTS },
  })
let server = serve()

await waitFor(() => fs.existsSync(path.join(home2, 'bridge.json')), 'the second server', 10)
await sleep(800)
let call2 = caller(home2)
const kept = (await call2('POST', '/api/missions', { agent: 'pm', text: 'Remember me across a restart' })).body.id

await call2('POST', '/api/flows/save', { flow: { id: 'fkeep', name: 'Keep', nodes: [{ id: 'k', agent: 'pm' }], edges: [] } })
const keptRun = (await call2('POST', '/api/flows/run', { id: 'fkeep', text: 'Run to remember' })).body.id

await sleep(6500)
server.kill()
await sleep(1000)
server = serve()
await sleep(1500)
call2 = caller(home2)
const back = (await call2('GET', '/api/state')).body

check(back.feed.some(one => one.id === kept && one.status === 'queued'), 'a queued mission is still there after a restart')
check(back.runs.some(one => one.id === keptRun), 'a flow run is still there after a restart')
check(bridgeOf(home2).url.endsWith(':7342'), 'the second server kept its own token file')
server.kill()
await sleep(500)
fs.rmSync(home2, { recursive: true, force: true })

done()
