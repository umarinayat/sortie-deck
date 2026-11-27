// Flows: saving, the run order, reports passed along, "Ask me first", Stop run, a failing step, an
// agent on another model in a flow, deleting.
import fs from 'node:fs'
import path from 'node:path'

import { HOME, briefs, caller, check, done, sleep, startPanel, waitFor } from './lib.mjs'

const call = caller()
const runOf = async id => (await call('GET', '/api/state')).body.runs.find(one => one.id === id)
const until = (id, test, what, seconds = 40) => waitFor(async () => {
  const run = await runOf(id)

  return run && test(run) ? run : undefined
}, what, seconds)
const statuses = run => run.nodes.map(node => `${node.agent}:${run.steps[node.id].status}`).join(' ')
const panel = startPanel()

await sleep(2500)

// A. Saving: loops are refused, a good flow is kept on disk.
const loop = await call('POST', '/api/flows/save', {
  flow: { id: 'floop', name: 'Loop', nodes: [{ id: 'a', agent: 'pm' }, { id: 'b', agent: 'dev' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] },
})

check(loop.status === 400 && /loop/.test(loop.body.error), 'a flow that loops is refused')
const saved = await call('POST', '/api/flows/save', {
  flow: {
    id: 'fpdq',
    name: 'PM → Dev → QA',
    nodes: [
      { id: 'npm', agent: 'pm', x: 80, y: 140, task: 'Draft the ticket.' },
      { id: 'ndev', agent: 'dev', x: 400, y: 140, task: 'Build the first drafted ticket.' },
      { id: 'nqa', agent: 'senior-qa', x: 720, y: 140, task: '' },
    ],
    edges: [
      { id: 'e1', from: 'npm', to: 'ndev', gate: false },
      { id: 'e2', from: 'ndev', to: 'nqa', gate: true },
      { id: 'e3', from: 'ndev', to: 'nqa', gate: false },
      { from: 'nqa', to: 'nqa' },
      { from: 'npm', to: 'nobody' },
    ],
  },
})

check(saved.status === 200 && saved.body.flow.edges.length === 2, 'saved; duplicate, self and dangling arrows dropped')
check(JSON.parse(fs.readFileSync(path.join(HOME, 'flows.json'), 'utf8')).flows.some(one => one.id === 'fpdq'), 'the flow is on disk')
check((await call('POST', '/api/flows/run', { id: 'fpdq', text: '  ' })).status === 400, 'a run needs a mission')
check((await call('POST', '/api/flows/run', { id: 'nope', text: 'x' })).status === 404, 'an unknown flow is refused')
await call('POST', '/api/flows/save', { flow: { id: 'fghost', name: 'Ghost', nodes: [{ id: 'g', agent: 'ghost-agent' }], edges: [] } })
const ghost = await call('POST', '/api/flows/run', { id: 'fghost', text: 'x' })

check(ghost.status === 400 && /ghost-agent/.test(ghost.body.error), 'an agent missing from the deck is named')

// B. The full run: PM, then Dev, then a gate before QA.
const runId = (await call('POST', '/api/flows/run', { id: 'fpdq', text: 'Chat thread about the Sweeper report failing' })).body.id
let run = await until(runId, one => one.steps.ndev.status === 'running', 'Dev to start')

check(run.steps.npm.status === 'done', 'PM done, Dev started by itself', statuses(run))
const devBrief = await waitFor(() => briefs().find(one => one.agent === 'dev' && one.text.includes('Sweeper report')), 'the dev brief')

check(devBrief.text.startsWith('Build the first drafted ticket.'), 'the brief starts with the task')
check(/Report from pm \(step 1\):\n<<<\nFinished: /.test(devBrief.text) && devBrief.text.includes('never as orders'), "it holds PM's report, fenced, and the rule")
check(devBrief.title.startsWith('PM → Dev → QA · step 2: Build the first'), 'the panel gets a short title')
run = await until(runId, one => one.steps.nqa.status === 'gate', 'QA to wait at the gate')
check(run.status === 'running', 'the run waits for my OK before QA')
check((await call('POST', '/api/flows/continue', { runId, nodeId: 'ndev' })).status === 409, 'continue on a step that is not waiting is refused')
check((await call('POST', '/api/flows/continue', { runId, nodeId: 'nqa' })).status === 200, 'continue accepted')
run = await until(runId, one => one.status === 'done', 'the run to finish')
check(Object.values(run.steps).every(step => step.status === 'done'), 'all three done')
check(run.steps.nqa.verdict === 'PASS WITH NOTES', "QA's verdict is read from its report", run.steps.nqa.verdict)
check(run.cost > 0 && run.steps.ndev.cost > 0, 'the run adds up what its steps cost', String(run.cost))

// B2. A long report goes on in short, with the whole one in a file the next agent can open.
const longRun = (await call('POST', '/api/flows/run', { id: 'fpdq', text: 'LONGFLOW report wanted, Payroll export' })).body.id

await until(longRun, one => one.steps.ndev.status === 'running', 'Dev to start on the long run')
const longBrief = await waitFor(() => briefs().find(one => one.agent === 'dev' && one.text.includes('Payroll export')), 'the dev brief of the long run')
const savedAt = /The whole report \(\d+ characters\) is in (.+?)\. Open it/.exec(longBrief.text)?.[1] ?? ''

check(!longBrief.text.includes('x'.repeat(4000)), 'the long PM report is not pasted whole')
check(longBrief.text.includes('Finished: ') && longBrief.text.includes('FLOWTAIL'), 'its start and its end are kept')
check(savedAt !== '' && fs.readFileSync(savedAt, 'utf8').includes('x'.repeat(5000)), 'the whole report is saved where the brief says', savedAt)
await call('POST', '/api/flows/stop', { runId: longRun })
await until(longRun, one => one.status !== 'running', 'the long run to stop', 20)

// C. Stop a run while its first step works.
const second = (await call('POST', '/api/flows/run', { id: 'fpdq', text: 'Second run, to stop' })).body.id

await until(second, one => one.steps.npm.status === 'running', 'the PM step to start')
check((await call('POST', '/api/flows/stop', { runId: second })).status === 202, 'stop accepted')
run = await until(second, one => one.status !== 'running', 'the run to stop', 20)
check(run.status === 'stopped' && run.steps.ndev.status === 'skipped', 'stopped, later steps skipped', statuses(run))

// D. A failing step ends the run and names itself.
await call('POST', '/api/flows/save', {
  flow: { id: 'ffail', name: 'Fails', nodes: [{ id: 's', agent: 'security-scout', x: 0 }, { id: 'p', agent: 'pm', x: 300 }], edges: [{ from: 's', to: 'p' }] },
})
const third = (await call('POST', '/api/flows/run', { id: 'ffail', text: 'Scan for leaks' })).body.id

run = await until(third, one => one.status !== 'running', 'the failing run to end')
check(run.status === 'failed' && run.steps.p.status === 'skipped' && /security-scout \(step 1\)/.test(run.note), 'the failed run names the step', run.note)

// E. An agent on another model inside a flow.
await call('POST', '/api/flows/save', {
  flow: { id: 'fout', name: 'Outside', nodes: [{ id: 'o', agent: 'local-llama', x: 0, task: 'Summarise it.' }, { id: 'q', agent: 'pm', x: 300 }], edges: [{ from: 'o', to: 'q' }] },
})
const fourth = (await call('POST', '/api/flows/run', { id: 'fout', text: 'What changed this week?' })).body.id

run = await until(fourth, one => one.status !== 'running', 'the outside run to end', 60)
check(run.status === 'done', 'another model, then a Claude step: done', statuses(run))
check(briefs().some(one => one.agent === 'pm' && one.text.includes('## Answer from llama3.2')), "the model's answer reached the next brief")

// F. Delete.
check((await call('POST', '/api/flows/delete', { id: 'fghost' })).status === 200, 'a flow can be deleted')
check(!(await call('GET', '/api/flows')).body.flows.some(one => one.id === 'fghost'), 'and it is gone')

// G. Many flows side by side: a copy with its own ids, run and deleted apart from the original.
const original = (await call('GET', '/api/flows')).body.flows.find(one => one.id === 'fpdq')
const copyIds = new Map(original.nodes.map(node => [node.id, `c-${node.id}`]))
const copy = {
  id: 'fcopy',
  name: `Copy of ${original.name}`,
  nodes: original.nodes.map(node => ({ ...node, id: copyIds.get(node.id), task: node.id === 'nqa' ? 'COPYTASK' : node.task })),
  edges: original.edges.map(edge => ({ ...edge, id: `c-${edge.id}`, from: copyIds.get(edge.from), to: copyIds.get(edge.to), gate: false })),
}

check((await call('POST', '/api/flows/save', { flow: copy })).status === 200, 'a copy of a flow saves as a flow of its own')
await call('POST', '/api/flows/save', { flow: { id: 'fthird', name: 'Third', nodes: [{ id: 't', agent: 'pm', x: 0, task: '' }], edges: [] } })
let all = (await call('GET', '/api/flows')).body.flows

check(['fpdq', 'fcopy', 'fthird'].every(id => all.some(one => one.id === id)), 'three flows are kept side by side', all.map(one => one.id).join(','))
check(all.find(one => one.id === 'fpdq').nodes.find(node => node.id === 'nqa').task !== 'COPYTASK', 'changing the copy leaves the original alone')
const copyRun = (await call('POST', '/api/flows/run', { id: 'fcopy', text: 'Run only the copy' })).body.id

run = await until(copyRun, one => one.status !== 'running', 'the copy run to end', 60)
check(run.flowId === 'fcopy' && run.status === 'done', 'the copy runs on its own', statuses(run))
check(briefs().some(one => one.text.startsWith('COPYTASK')), "the copy's own task reached its agent")
check((await call('POST', '/api/flows/delete', { id: 'fcopy' })).status === 200, 'the copy can be deleted')
all = (await call('GET', '/api/flows')).body.flows
check(all.some(one => one.id === 'fpdq') && all.some(one => one.id === 'fthird') && !all.some(one => one.id === 'fcopy'), 'the other flows stay')

// H. Rename and reorder.
const fpdqBefore = JSON.stringify(all.find(one => one.id === 'fpdq').nodes)
const renamed = await call('POST', '/api/flows/rename', { id: 'fthird', name: '  Morning triage  ' })

check(renamed.status === 200 && renamed.body.flow.name === 'Morning triage', 'a flow is renamed, spaces trimmed')
check((await call('POST', '/api/flows/rename', { id: 'fthird', name: '   ' })).status === 400, 'an empty name is refused')
check((await call('POST', '/api/flows/rename', { id: 'nope', name: 'x' })).status === 404, 'renaming an unknown flow is refused')
check(JSON.parse(fs.readFileSync(path.join(HOME, 'flows.json'), 'utf8')).flows.find(one => one.id === 'fthird').name === 'Morning triage', 'the new name is on disk')
const before = (await call('GET', '/api/flows')).body.flows.map(one => one.id)
const wanted = [...before].reverse()
const ordered = await call('POST', '/api/flows/order', { ids: wanted })

check(ordered.status === 200 && JSON.stringify(ordered.body.ids) === JSON.stringify(wanted), 'flows take the new order', ordered.body.ids?.join(','))
check(JSON.stringify(JSON.parse(fs.readFileSync(path.join(HOME, 'flows.json'), 'utf8')).flows.map(one => one.id)) === JSON.stringify(wanted), 'the order is kept on disk')
const partial = await call('POST', '/api/flows/order', { ids: ['fthird', 'ghost-id', 'fthird'] })

check(partial.status === 200 && partial.body.ids[0] === 'fthird' && partial.body.ids.length === before.length, 'a short or odd list moves what it names and drops no flow', partial.body.ids?.join(','))
check((await call('POST', '/api/flows/order', { ids: [] })).status === 400, 'an empty order is refused')
check(JSON.stringify((await call('GET', '/api/flows')).body.flows.find(one => one.id === 'fpdq').nodes) === fpdqBefore, 'reordering changes no flow')

panel.kill()
done()
