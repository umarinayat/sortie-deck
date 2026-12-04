// Runs every end-to-end suite against a throwaway copy of the deck: its own port (7341), its own home
// (token, history, flows, schedules) and a copy of test agent files, with a fake model API (7351)
// and a stand-in for the Claude app's panel. Nothing here touches the real deck or your agents.
//
//   npm run test:e2e            every suite
//   npm run test:e2e -- flows   only the suites named
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SUITES = ['stop', 'flows', 'models', 'more', 'learn', 'files', 'apps', 'create', 'control']
const picked = process.argv.slice(2).filter(name => SUITES.includes(name))
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-e2e-'))
const home = path.join(root, 'home')
const agents = path.join(root, 'agents')
const memory = path.join(root, 'agent-memory')
const env = { ...process.env, E2E_HOME: home, E2E_AGENTS: agents, E2E_MEMORY: memory, DECK_HOME: home, DECK_AGENTS_DIR: agents, DECK_MEMORY_DIR: memory, DECK_PORT: '7341', CODEX_PATH: path.join(HERE, 'fake-codex.mjs'), DECK_CLI_TIMEOUT_MS: '20000', DECK_MINUTE_MS: '1000', LOCAL_MODEL_PORTS: 'ollama=7351,lmstudio=7351,jan=7399,gpt4all=7399,llamacpp=7399,koboldcpp=7399,vllm=7399' }
const children = []

fs.mkdirSync(path.join(home, 'agents'), { recursive: true })
fs.mkdirSync(agents, { recursive: true })
fs.cpSync(path.join(HERE, 'fixtures', 'outside'), path.join(home, 'agents'), { recursive: true })
fs.cpSync(path.join(HERE, 'fixtures', 'agents'), agents, { recursive: true })
fs.writeFileSync(path.join(home, 'keys.env'), 'TEST_API_KEY=test-key-123\n')
// A file with Windows line ends, to check the model picker keeps them.
fs.writeFileSync(path.join(agents, 'crlf-agent.md'), '---\r\nname: crlf-agent\r\ndescription: A file with Windows line ends.\r\nmodel: sonnet\r\n---\r\nBody line one.\r\n')

const start = (file, extra = {}) => {
  const child = spawn(process.execPath, [path.join(HERE, file)], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...env, ...extra } })

  children.push(child)

  return child
}

const stopAll = () => {
  for (const child of children) {
    child.kill()
  }
}

process.on('exit', stopAll)
start('fake-model.mjs')
start('test-server.mjs')

for (let tries = 0; tries < 50 && !fs.existsSync(path.join(home, 'bridge.json')); tries += 1) {
  await new Promise(resolve => setTimeout(resolve, 200))
}
await new Promise(resolve => setTimeout(resolve, 800))
const results = []

for (const suite of picked.length > 0 ? picked : SUITES) {
  console.log(`\n=== ${suite} ===`)
  const code = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(HERE, `${suite}.mjs`)], { stdio: 'inherit', env })

    child.on('exit', resolve)
  })

  results.push([suite, code])
}
stopAll()
await new Promise(resolve => setTimeout(resolve, 500))
fs.rmSync(root, { recursive: true, force: true })
console.log(`\n${results.map(([suite, code]) => `${suite}: ${code === 0 ? 'passed' : 'FAILED'}`).join('\n')}`)
process.exit(results.every(([, code]) => code === 0) ? 0 : 1)
