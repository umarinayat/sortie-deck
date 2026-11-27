// Stand-in for the Sortie panel, talking to a TEST server only (its own home folder). It plays
// one Claude session with a big roster: it takes queued missions, "works" on them with changing
// progress notes and growing token counts, stops them when asked, and finishes them with reports.
// It starts no real agent.
//
// Mission words it reacts to: "LONG" gives a 5,000-character report; "SAYFAIL" makes senior-qa
// report FAIL. The agent security-scout always fails.
import fs from 'node:fs'
import path from 'node:path'

const HOME = process.env.E2E_HOME ?? ''
const { url, token } = JSON.parse(fs.readFileSync(path.join(HOME, 'bridge.json'), 'utf8'))
const minutes = Number(process.argv[2] ?? 8)
const TICKS = Number(process.env.SIM_TICKS ?? 3)
const SESSION = process.env.SIM_SESSION ?? 'sim-session'
const BRIEFS = path.join(HOME, 'briefs.log')

if (!/:(734\d)$/.test(url)) {
  throw new Error(`Not a test server: ${url}`)
}

const ROWS = [
  ['senior-qa', 'Testing', 'user', '#69db7c', 'Senior QA engineer for pull requests and regression runs.'],
  ['dev', '', 'user', '#4dabf7', 'Senior full-stack developer. Codes a Jira ticket on its own branch.'],
  ['pm', '', 'user', '#ffa94d', 'Project manager. Drafts Jira tickets from chat threads and logs.'],
  ['api-tester', 'Testing', 'user', '', 'Smoke-tests every API route after a deploy.'],
  ['security-scout', 'Code', 'project', '', 'Looks for injection, leaks and weak checks.'],
  ['log-detective', 'Ops', 'user', '', 'Digs through logs for the root cause.'],
  ['docs-writer', 'Docs', 'user', '', 'Writes and updates the project docs.'],
  ['general-purpose', '', 'built-in', '#b197fc', 'All-rounder for research and multi-step tasks.'],
]
const agents = ROWS.map(([name, category, source, color, description]) => ({ name, category, source, color, description }))
const PASSED = '# QA report\n\n## 1. Verdict: PASS WITH NOTES\n\nThe change does what the ticket asks.'
const FAILED = '# QA report\n\n## 1. Verdict: FAIL\n\nD1. The empty list still answers 404.'
const STEPS = ['Reading the mission', 'Looking through the code', 'Trying it out', 'Writing the report', 'Checking twice', 'Tidying up']
const ops = []
const reports = []
const launched = []
const stopped = []
let counter = 0

const reportFor = op => {
  if (op.type === 'senior-qa') {
    return op.brief.includes('SAYFAIL') ? FAILED : PASSED
  }

  // A long flow report, with its own end word so it never shows up in the search test.
  if (op.brief.includes('LONGFLOW')) {
    return `Finished: ${op.description}\n\n${'x'.repeat(5000)}\n\nFLOWTAIL at the end.`
  }

  if (op.brief.includes('LONG')) {
    return `Finished: ${op.description}\n\n${'LONGWORD '.repeat(10)}${'x'.repeat(5000)}\n\nNEEDLEINREPORT at the end.`
  }

  // "SHOWIMG <path>": a report that names a picture, as a QA screenshot would; and a link.
  const picture = /SHOWIMG (\S+)/.exec(op.brief)

  if (picture) {
    return `Finished with a screenshot.\n\nScreenshot: \`${picture[1]}\`\n\nSee [the ticket](https://example.test/browse/APP-1).`
  }

  return `Finished: ${op.description}\n\nEverything went fine. **2 files** checked.\n\n## Hand-over\n\nToken from ${op.type}: HANDOVER-${op.id}`
}

const tick = async () => {
  for (const op of ops.filter(one => one.status === 'running')) {
    op.ticks += 1
    op.tokens += 1000
    op.cost += 0.01

    if (op.ticks % TICKS === 0) {
      op.at += 1

      if (op.at >= STEPS.length) {
        const isBad = op.type === 'security-scout'

        op.status = isBad ? 'failed' : 'completed'
        op.label = 'Done'

        if (!isBad) {
          reports.push({ agentId: op.id, text: reportFor(op) })
        }
      } else {
        op.label = `${STEPS[op.at]}\nMore detail on the second line.`
      }
    }
  }
  const answer = await fetch(`${url}/bridge/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-deck-token': token },
    body: JSON.stringify({
      session: SESSION,
      cwd: `C:/projects/${SESSION}`,
      agents,
      ops: ops.map(({ id, type, description, status, label, startTime, tokens, cost }) => ({ id, type, description, status, label, startTime, tokens, cost, model: 'claude-test-model' })),
      launched: launched.splice(0),
      reports: reports.splice(0),
      stopped: stopped.splice(0),
    }),
  })
    .then(response => response.json())
    .catch(() => ({ missions: [] }))

  // Like the real panel: stop only this session's running agents, and say what happened.
  for (const agentId of answer.stops ?? []) {
    const op = ops.find(one => one.id === agentId && one.status === 'running')

    if (op === undefined) {
      stopped.push({ agentId, ok: false, note: 'It is not running in this session.' })
    } else {
      Object.assign(op, { status: 'killed', label: 'Stopped' })
      stopped.push({ agentId, ok: true, note: '' })
    }
  }

  for (const mission of answer.missions ?? []) {
    counter += 1
    const id = `${SESSION}-${Date.now().toString(36)}-${counter}`

    fs.appendFileSync(BRIEFS, `${JSON.stringify({ id, session: SESSION, agent: mission.agent, title: mission.title ?? '', model: mission.model ?? '', text: mission.text })}\n`)
    ops.push({ id, type: mission.agent, description: mission.text.slice(0, 60), brief: mission.text, status: 'running', label: STEPS[0], startTime: Date.now(), at: 0, ticks: 0, tokens: 0, cost: 0 })
    launched.push({ mission: mission.id, agentId: id })
  }
}

const end = Date.now() + minutes * 60000

while (Date.now() < end) {
  await tick()
  await new Promise(resolve => setTimeout(resolve, 1000))
}
