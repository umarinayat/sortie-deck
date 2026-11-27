// Each agent's Claude model and effort: read from its file, passed to the app, changed from the deck.
import fs from 'node:fs'
import path from 'node:path'

import { AGENTS, briefs, caller, check, done, sleep, startPanel, waitFor } from './lib.mjs'

const call = caller()
const agent = async name => (await call('GET', '/api/state')).body.agents.find(one => one.name === name)
const panel = startPanel()

await sleep(2500)

const pm = await agent('pm')

check(pm.claudeModel === 'haiku' && pm.canPickModel === true, 'pm reads Haiku from its file, and can be changed')
check((await agent('api-tester')).canPickModel === false, 'an agent with no file here cannot be changed')
check((await agent('local-llama')).claudeModel === '', 'an agent on another model has no Claude model')

const sent = await call('POST', '/api/missions', { agent: 'pm', text: 'Cheap mission' })
const brief = await waitFor(() => briefs().find(one => one.text === 'Cheap mission'), 'the pm brief')

check(brief.model === 'haiku', 'the app is asked to start pm on Haiku')
const fed = await waitFor(async () => (await call('GET', '/api/state')).body.feed.find(op => op.id === sent.body.id && op.tokens > 0), 'tokens on the card')

check(fed.cost > 0 && fed.model === 'claude-test-model', 'the card shows tokens, cost and the model the app used', `${fed.tokens} tokens, $${fed.cost}`)

const pmFile = path.join(AGENTS, 'pm.md')
const before = fs.readFileSync(pmFile, 'utf8')

check((await call('POST', '/api/agents/model', { agent: 'pm', model: 'sonnet' })).status === 200, 'model change accepted')
check(fs.readFileSync(pmFile, 'utf8') === before.replace('model: haiku', 'model: sonnet'), 'only the model line changed')
check((await call('POST', '/api/agents/model', { agent: 'pm', model: '' })).status === 200 && !/^model:/m.test(fs.readFileSync(pmFile, 'utf8')), "the session's model removes the line")
await call('POST', '/api/agents/model', { agent: 'pm', model: 'haiku' })

// Effort, the same way.
check((await call('POST', '/api/agents/effort', { agent: 'pm', effort: 'low' })).status === 200, 'effort change accepted')
check(/^effort: low$/m.test(fs.readFileSync(pmFile, 'utf8')) && (await agent('pm')).claudeEffort === 'low', 'the file and the deck say low effort')
check((await call('POST', '/api/agents/effort', { agent: 'pm', effort: 'turbo' })).status === 400, 'an effort not in the list is refused')
await call('POST', '/api/agents/effort', { agent: 'pm', effort: '' })
check(!/^effort:/m.test(fs.readFileSync(pmFile, 'utf8')), 'default effort removes the line')

// Windows line ends stay Windows line ends.
const crlf = path.join(AGENTS, 'crlf-agent.md')
const crlfBefore = fs.readFileSync(crlf, 'utf8')

await call('POST', '/api/agents/model', { agent: 'crlf-agent', model: 'opus' })
const crlfAfter = fs.readFileSync(crlf, 'utf8')

check(crlfAfter === crlfBefore.replace('model: sonnet', 'model: opus') && !/[^\r]\n/.test(crlfAfter), 'a CRLF file keeps its CRLF line ends')

const odd = await call('POST', '/api/agents/model', { agent: 'pm', model: 'gpt-4' })
const refused = await Promise.all(['api-tester', 'local-llama', '../../pm'].map(name => call('POST', '/api/agents/model', { agent: name, model: 'haiku' })))

check(odd.status === 400 && refused.every(one => one.status === 404), 'odd models and agents with no file of yours are refused')

panel.kill()
done()
