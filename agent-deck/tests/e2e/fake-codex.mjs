// A stand-in for the Codex CLI, for the tests: `--version`, and `exec --json … -` with the prompt on
// stdin. It prints Codex-style JSON events and writes its last message to the -o file. It never
// calls any model and touches nothing but that file.
//
// Words in the prompt it reacts to: CODEXFAIL ends with an API error; CODEXSLOW works for a minute
// (to be stopped); otherwise it reports what it was given.
import fs from 'node:fs'

const args = process.argv.slice(2)

if (args.includes('--version')) {
  console.log('codex-cli 9.9.9-fake')
  process.exit(0)
}
const after = flag => {
  const at = args.indexOf(flag)

  return at === -1 ? '' : (args[at + 1] ?? '')
}
const say = event => process.stdout.write(`${JSON.stringify(event)}\n`)
const prompt = fs.readFileSync(0, 'utf8')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

say({ type: 'thread.started', thread_id: 'fake-thread' })
say({ type: 'turn.started' })

if (prompt.includes('CODEXFAIL')) {
  const message = JSON.stringify({ detail: "The 'fake-model' model is not supported when using Codex with a ChatGPT account." })

  say({ type: 'error', message })
  say({ type: 'turn.failed', error: { message } })
  process.stderr.write('2026-01-01T00:00:00Z ERROR codex_api: 400 Bad Request\n')
  process.exit(1)
}
say({ type: 'item.started', item: { id: 'item_1', type: 'command_execution', command: '"C:\\\\Windows\\\\powershell.exe" -Command "Get-ChildItem"', status: 'in_progress' } })
say({ type: 'item.completed', item: { id: 'item_1', type: 'command_execution', aggregated_output: 'a.txt', exit_code: 0, status: 'completed' } })

if (prompt.includes('CODEXSLOW')) {
  await sleep(60000)
}
const mission = prompt.split('The mission, from the user:')[1]?.trim().split('\n')[0] ?? ''
const report = [
  '# Fake Codex report',
  `sandbox=${after('-s')}`,
  `folder=${after('-C')}`,
  `adddir=${after('--add-dir') || 'none'}`,
  `model=${after('-m') || 'default'}`,
  `images=${args.filter(arg => arg === '-i').length}`,
  `instructions=${prompt.includes('FAKEINSTRUCTIONS') ? 'yes' : 'no'}`,
  `mission=${mission}`,
].join('\n')

say({ type: 'item.completed', item: { id: 'item_2', type: 'agent_message', text: report } })
fs.writeFileSync(after('-o'), report)
say({ type: 'turn.completed', usage: { input_tokens: 1200, cached_input_tokens: 1000, output_tokens: 34 } })
