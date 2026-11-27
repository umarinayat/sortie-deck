// "New agent" and the scan for local model apps: the fake model API (7351) stands in for Ollama and
// LM Studio. Agents on Claude, in the Codex CLI, on a local model and on an API are made from the
// page's form route, and what is refused is refused.
import fs from 'node:fs'
import path from 'node:path'

import { AGENTS, HOME, caller, check, done, waitFor } from './lib.mjs'

const call = caller()
const state = async () => (await call('GET', '/api/state')).body
const agent = async name => (await state()).agents.find(one => one.name === name)
const made = []
const create = async body => {
  const answer = await call('POST', '/api/agents/create', body)

  if (answer.status === 201) made.push(answer.body.name)

  return answer
}

// A. The scan finds the running apps and their models.
const scan = (await call('GET', '/api/local-models')).body
const ollama = scan.apps.find(one => one.id === 'ollama')
const lmstudio = scan.apps.find(one => one.id === 'lmstudio')

check(ollama?.running && ollama.models.some(one => one.id === 'fake-llama:3b' && one.size === 2000000000), "Ollama is found running, with its model and size", JSON.stringify(ollama))
check(lmstudio?.running && lmstudio.models.map(one => one.id).join(',') === 'fake-local-7b,fake-coder', 'LM Studio is found running, with its models')
check(lmstudio.baseUrl === 'http://127.0.0.1:7351/v1', 'each app comes with its address', lmstudio.baseUrl)
check(!scan.apps.some(one => one.running && one.id === 'vllm'), 'an app that does not answer is not shown as running')

// B. A Claude agent.
const claude = await create({ name: 'notes-writer', kind: 'claude', description: 'Writes "meeting" notes.\nFrom transcripts.', instructions: 'NOTESBODY', model: 'haiku', effort: 'low', color: 'blue', category: 'Docs' })
const claudeFile = fs.readFileSync(path.join(AGENTS, 'notes-writer.md'), 'utf8')

check(claude.status === 201 && claude.body.file === '~/.claude/agents/notes-writer.md', 'a Claude agent is made in the agents folder')
check(/^description: "Writes 'meeting' notes\. From transcripts\."$/m.test(claudeFile), 'its description is one safe line', claudeFile.split('\n')[2])
check(['memory: user', 'model: haiku', 'effort: low', 'color: blue', 'category: Docs'].every(line => claudeFile.includes(`\n${line}\n`)) && claudeFile.includes('NOTESBODY'), 'with its notes, model, effort, colour, group and instructions')
const writer = await agent('notes-writer')

check(writer?.claudeModel === 'haiku' && writer.canPickModel === true, 'the deck shows it at once, on Haiku')

// C. What is refused.
check((await create({ name: 'notes-writer', kind: 'claude', description: 'x', model: '', effort: '' })).status === 409, 'a name that is taken is refused')
check((await create({ name: 'general-purpose', kind: 'claude', description: 'x', model: '', effort: '' })).status === 409, "Claude Code's own agent names are refused")
check((await create({ name: 'Bad Name', kind: 'claude', description: 'x', model: '', effort: '' })).status === 400, 'a name with capitals or spaces is refused')
check((await create({ name: 'no-words', kind: 'claude', description: '  ', model: '', effort: '' })).status === 400, 'an empty description is refused')
check((await create({ name: 'odd-colour', kind: 'claude', description: 'x', color: 'mauve', model: '', effort: '' })).status === 400, 'an unknown colour is refused')
check((await create({ name: 'far-model', kind: 'local', description: 'x', baseUrl: 'https://example.com/v1', remoteModel: 'm' })).status === 400, 'a "local" model that is not on this PC is refused')

// D. An agent in the Codex CLI.
const codex = await create({ name: 'codex-made', kind: 'codex', description: 'Fixes small bugs.', access: 'write', folder: AGENTS, codexModel: 'gpt-test' })
const codexFile = fs.readFileSync(path.join(AGENTS, 'codex-made.md'), 'utf8')

check(codex.status === 201 && /^runs_on: codex$/m.test(codexFile) && /^runner_access: write$/m.test(codexFile) && /^runner_model: gpt-test$/m.test(codexFile), 'a Codex agent is made, with write access and its model')
check((await agent('codex-made'))?.runsOn === 'codex', 'the deck shows it runs in the Codex CLI')

// E. An agent on a local model, which answers a mission.
const local = await create({ name: 'local-made', kind: 'local', description: 'Answers quickly.', baseUrl: lmstudio.baseUrl, providerName: 'LM Studio', remoteModel: 'fake-local-7b', instructions: 'Be short.' })
const localFile = fs.readFileSync(path.join(HOME, 'agents', 'local-made.md'), 'utf8')

check(local.status === 201 && localFile.includes(`base_url: ${lmstudio.baseUrl}`) && localFile.includes('provider_name: LM Studio') && localFile.includes('category: Local'), 'a local-model agent is made beside the other-model agents')
const shown = await agent('local-made')

check(shown?.source === 'outside' && shown.provider === 'LM Studio' && shown.model === 'fake-local-7b', 'the deck shows it on LM Studio')
const mission = await call('POST', '/api/missions', { agent: 'local-made', text: 'Say hi' })
const finished = await waitFor(async () => {
  const one = (await state()).feed.find(item => item.id === mission.body.id)

  return one && one.status === 'completed' ? one : undefined
}, 'the local-model mission to finish', 30)

check(finished.status === 'completed', 'its first mission gets an answer from the local model')
const viaOllama = await create({ name: 'ollama-made', kind: 'local', description: 'On Ollama.', provider: 'ollama', baseUrl: ollama.baseUrl, providerName: 'Ollama', remoteModel: 'fake-llama:3b' })

check(viaOllama.status === 201 && /^provider: ollama$/m.test(fs.readFileSync(path.join(HOME, 'agents', 'ollama-made.md'), 'utf8')), 'an Ollama model is saved as provider: ollama')

// F. An agent on an API: the key goes to keys.env, never into the agent file.
const api = await create({ name: 'api-made', kind: 'api', description: 'On a custom API.', provider: 'custom', baseUrl: 'https://api.example.com/v1', providerName: 'Example', keyEnv: 'example_api_key', key: 'sk-test-999', remoteModel: 'ex-1' })
const apiFile = fs.readFileSync(path.join(HOME, 'agents', 'api-made.md'), 'utf8')

check(api.status === 201 && apiFile.includes('api_key_env: EXAMPLE_API_KEY') && !apiFile.includes('sk-test-999'), 'a custom API agent names its key, without the key')
check(/^EXAMPLE_API_KEY=sk-test-999$/m.test(fs.readFileSync(path.join(HOME, 'keys.env'), 'utf8')) && /^TEST_API_KEY=/m.test(fs.readFileSync(path.join(HOME, 'keys.env'), 'utf8')), 'the key is saved in keys.env, beside the keys already there')
check((await create({ name: 'bad-key', kind: 'api', description: 'x', provider: 'custom', baseUrl: 'https://a.b/v1', keyEnv: 'NOTAKEYNAME', remoteModel: 'm' })).status === 400, 'a key name that does not end in KEY is refused')

for (const name of made) {
  fs.rmSync(path.join(AGENTS, `${name}.md`), { force: true })
  fs.rmSync(path.join(HOME, 'agents', `${name}.md`), { force: true })
}
done()
