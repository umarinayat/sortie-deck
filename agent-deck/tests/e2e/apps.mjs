// Agents that run in another agent app: the Codex CLI (here a stand-in, fake-codex.mjs, which
// calls no model). Picking it, running missions with no Claude app linked, access and folder,
// errors, Stop, flows, and the panel being told to send these missions to the server.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { AGENTS, MEMORY, caller, check, done, waitFor } from './lib.mjs'

const call = caller()
const state = async () => (await call('GET', '/api/state')).body
const agent = async name => (await state()).agents.find(one => one.name === name)
const item = async id => (await state()).feed.find(one => one.id === id)
const ended = id => waitFor(async () => {
  const one = await item(id)

  return one && !['queued', 'pending', 'running'].includes(one.status) ? one : undefined
}, `mission ${id} to end`, 30)
const reportOf = async id => (await call('GET', `/api/report?id=${encodeURIComponent(id)}`)).body.text ?? ''
const file = path.join(AGENTS, 'coder.md')

fs.writeFileSync(file, '---\nname: coder\ndescription: A coding agent for the app tests.\nmemory: user\nmodel: sonnet\n---\nFAKEINSTRUCTIONS: you write code.\n')

// A. The app is found, and an agent can be set to run on it.
const found = await waitFor(async () => (await state()).runners?.find(one => one.id === 'codex'), 'the Codex CLI to be found', 20)

check(/9\.9\.9-fake/.test(found.version), 'the Codex CLI on this PC is listed, with its version', found.version)
check((await call('POST', '/api/agents/runner', { agent: 'coder', runner: 'gemini' })).status === 400, 'an unknown app is refused')
check((await call('POST', '/api/agents/runner', { agent: 'coder', runner: 'codex', folder: 'Z:/no/such/folder' })).status === 400, 'a folder that is not there is refused')
check((await call('POST', '/api/agents/runner', { agent: 'nobody', runner: 'codex' })).status === 404, 'an agent with no file here is refused')
const set = await call('POST', '/api/agents/runner', { agent: 'coder', runner: 'codex' })

check(set.status === 200 && set.body.runsOn === 'codex' && set.body.access === 'read', 'coder now runs on the Codex CLI, read only', JSON.stringify(set.body))
check(/^runs_on: codex$/m.test(fs.readFileSync(file, 'utf8')) && /^model: sonnet$/m.test(fs.readFileSync(file, 'utf8')), 'its file says runs_on: codex and keeps its Claude model')
const coder = await agent('coder')

check(coder.runsOn === 'codex' && coder.runnerAccess === 'read', 'the deck shows where it runs')

// B. A mission runs with no Claude app linked, and its last message is the report.
const first = await call('POST', '/api/missions', { agent: 'coder', text: 'List the files here' })
let one = await ended(first.body.id)
let report = await reportOf(first.body.id)

check(one.status === 'completed', 'the mission finishes with no Claude app linked', one.note)
check(one.outside === true && one.runner === 'codex', 'it ran on this server, through the Codex CLI')
check(report.includes('sandbox=read-only') && report.includes(`folder=${os.homedir()}`), 'read only, starting in the home folder', report)
check(report.includes('instructions=yes') && report.includes('mission=List the files here'), "Codex got the agent's instructions and the mission")
check(report.includes('adddir=none') && report.includes('model=default'), 'read only: no writable notes folder; its own default model')
check(one.tokens === 1234, 'the tokens Codex counted are kept', String(one.tokens))
check(one.trail.some(step => step === 'Running: Get-ChildItem'), 'its commands show as progress, without the shell wrapper', one.trail.join(' | '))

// C. It may write, in a folder of your choice, and use another model.
const write = await call('POST', '/api/agents/runner', { agent: 'coder', runner: 'codex', access: 'write', folder: AGENTS, model: 'gpt-test' })

check(write.status === 200 && write.body.access === 'write', 'access can be set to write')
const second = await call('POST', '/api/missions', { agent: 'coder', text: 'Fix the bug' })

one = await ended(second.body.id)
report = await reportOf(second.body.id)
check(report.includes('sandbox=workspace-write') && report.includes(`folder=${path.resolve(AGENTS)}`), 'write: workspace-write sandbox, in the chosen folder', report)
check(report.includes(`adddir=${path.join(MEMORY, 'coder')}`) && report.includes('model=gpt-test'), 'its notes folder is writable too, and the model is passed')

// D. Errors and Stop.
const bad = await call('POST', '/api/missions', { agent: 'coder', text: 'CODEXFAIL please' })

one = await ended(bad.body.id)
check(one.status === 'failed' && /not supported/.test(one.note), "a Codex error ends the mission with Codex's own words", one.note)
const slow = await call('POST', '/api/missions', { agent: 'coder', text: 'CODEXSLOW job' })

await waitFor(async () => (await item(slow.body.id))?.status === 'running', 'the slow mission to start', 15)
check((await call('POST', '/api/stop', { id: slow.body.id })).status === 202, 'Stop is accepted')
one = await ended(slow.body.id)
check(one.status === 'killed', 'Stop ends the Codex run', one.status)

// E. A flow step on Codex.
await call('POST', '/api/flows/save', { flow: { id: 'fapp', name: 'App flow', nodes: [{ id: 'c', agent: 'coder', x: 0, task: 'Review it.' }], edges: [] } })
const runId = (await call('POST', '/api/flows/run', { id: 'fapp', text: 'Check the login page' })).body.id
const run = await waitFor(async () => {
  const found = (await state()).runs.find(r => r.id === runId)

  return found && found.status !== 'running' ? found : undefined
}, 'the flow run to end', 30)

check(run.status === 'done', 'a flow step runs on the Codex CLI too', run.status)

// F. The panel is told to hand these missions to the server, not start them on Claude.
const synced = await call('POST', '/bridge/sync', { session: 'apps-test', cwd: '', agents: [], ops: [] })

check(synced.body.elsewhere?.coder === 'Codex CLI', 'the panel learns coder runs on the Codex CLI', JSON.stringify(synced.body.elsewhere))

// G. Back to Claude.
const back = await call('POST', '/api/agents/runner', { agent: 'coder', runner: '' })
const text = fs.readFileSync(file, 'utf8')

check(back.status === 200 && back.body.runsOn === '' && !/^runs_on:/m.test(text) && !/^runner_access:/m.test(text), 'back on Claude: the runs_on and access lines are gone')
check(/^runner_folder: /m.test(text) && /^runner_model: gpt-test$/m.test(text), 'its folder and model are kept for next time')
fs.rmSync(file, { force: true })
done()
