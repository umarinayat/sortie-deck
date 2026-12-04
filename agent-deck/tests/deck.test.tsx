import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const AGENT_FILE = [
  '---',
  'name: senior-qa',
  'description: "Senior QA engineer for pull requests and regression runs."',
  'color: green',
  '---',
  '',
  'You test and report.',
  '',
].join('\n')

const PANE = {
  plugin: 'agent-deck',
  component: 'Pane',
  requestId: 'agent-deck',
  props: {
    title: 'Sortie',
    isFocused: false,
    bodyColumns: 58,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

// The world beneath the deck: one agent file, one running mission. Each hook stands for the engine.
const world = (on: On, bridgeFile?: string) => {
  const clock = mock.clock(on)

  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:/Users/qa' })
  on('command.register', () => ({ value: { command: 'deck' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('fs.list', () => ({
    value: [{ name: 'senior-qa.md', kind: 'file', size: 120, mtimeMs: 1, isLink: false }],
  }))
  // With a bridge file given, the server's file reads as that; every other read is the agent file.
  on('fs.read', (_, e) => ({
    value:
      bridgeFile !== undefined && String((e as unknown as { path: string }).path).endsWith('bridge.json')
        ? bridgeFile
        : AGENT_FILE,
  }))
  on('session.id', () => ({ value: 'session-1' }))
  on('ui.toast', () => ({ value: undefined }))
  on('agent.list', () => ({
    value: [
      {
        id: 'a1',
        description: 'Test PR 1379',
        type: 'senior-qa',
        status: 'running',
        kind: 'local_agent',
        taskStatus: 'running',
        label: 'Reading the ticket',
        startTime: 1,
        cwd: 'C:/proj',
        tokenCount: 0,
        tokenSamples: [],
        hasRow: true,
      },
    ],
  }))

  return clock
}

test('the deck lists the agents and a running mission on every surface', async ($, on) => {
  world(on)
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ key: 'pick-senior-qa' })).toBeDefined()
    expect(await ui.find({ key: 'pick-Explore' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Working/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Reading the ticket/ })).toBeDefined()
    expect(await ui.find({ key: 'deploy' })).toBeDefined()
    await ui.unmount()
  }
})

test('a quick mission then deploy starts the picked agent with that mission', async ($, on) => {
  world(on)
  const started: { subagentType?: string; prompt: string }[] = []

  on('agent.spawn', (_, e) => {
    // Beneath the plugins the spawn is still the Agent tool's own call, spelled as that tool spells it.
    const call = e as unknown as { subagent_type?: string; prompt: string }

    started.push({ subagentType: call.subagent_type, prompt: call.prompt })

    return { model: 'test-model', agentId: 'a2' }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'quick-senior-qa-Short regression' })
  await ui.press({ key: 'deploy' })
  expect(started).toEqual([
    { subagentType: 'senior-qa', prompt: 'Run a short regression of develop against production.' },
  ])
  await ui.unmount()
})

test('deploy with nothing typed starts no agent', async ($, on) => {
  world(on)
  let count = 0

  on('agent.spawn', () => {
    count += 1

    return { model: 'test-model', agentId: 'a3' }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'deploy' })
  expect(count).toBe(0)
  await ui.unmount()
})

test('a mission queued in the browser starts its agent, and the start is confirmed', async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }))
  const sent: { url: string; token?: string; launched: unknown[] }[] = []

  on('http.fetch', (_, e) => {
    const call = e as unknown as { url: string; init?: { headers?: Record<string, string>; body?: string } }
    const body = JSON.parse(call.init?.body ?? '{}') as { launched: unknown[] }

    sent.push({ url: call.url, token: call.init?.headers?.['x-deck-token'], launched: body.launched })
    const missions =
      sent.length === 1
        ? [
            { id: 'm1', agent: 'senior-qa', text: 'Ping' },
            { id: 'm2', agent: 'nobody', text: 'Ping' },
          ]
        : []

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ missions }) } }
  })
  const started: (string | undefined)[] = []

  on('agent.spawn', (_, e) => {
    started.push((e as unknown as { subagent_type?: string }).subagent_type)

    return { model: 'test-model', agentId: 'a9' }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(2000)
  await clock.advance(2000)

  expect(sent[0]?.url).toBe('http://127.0.0.1:7331/bridge/sync')
  expect(sent[0]?.token).toBe('a'.repeat(64))
  expect(started).toEqual(['senior-qa'])
  // The kit starts no real agent, so the confirmation carries no id; the engine fills it in a session.
  expect(sent[1]?.launched).toEqual([
    { mission: 'm1', agentId: '' },
    { mission: 'm2', deny: 'This session has no agent of that name.' },
  ])
})

test('an agent file added after the session started is found when its mission arrives', async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }))
  let added = false

  // Only senior-qa at the start; upwork.md appears once the first sync has gone out.
  on('fs.list', () => ({
    value: [
      { name: 'senior-qa.md', kind: 'file', size: 120, mtimeMs: 1, isLink: false },
      ...(added ? [{ name: 'upwork.md', kind: 'file', size: 120, mtimeMs: 2, isLink: false }] : []),
    ],
  }))
  on('fs.read', (_, e) => {
    const path = String((e as unknown as { path: string }).path)

    if (path.endsWith('bridge.json')) {
      return { value: JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }) }
    }

    return { value: path.endsWith('upwork.md') ? AGENT_FILE.replace('senior-qa', 'upwork') : AGENT_FILE }
  })
  const sent: unknown[][] = []

  on('http.fetch', (_, e) => {
    const call = e as unknown as { init?: { body?: string } }

    sent.push((JSON.parse(call.init?.body ?? '{}') as { launched: unknown[] }).launched)
    added = true
    const missions = sent.length === 1 ? [{ id: 'm1', agent: 'upwork', text: 'Hunt' }] : []

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ missions }) } }
  })
  const started: (string | undefined)[] = []

  on('agent.spawn', (_, e) => {
    started.push((e as unknown as { subagent_type?: string }).subagent_type)

    return { model: 'test-model', agentId: 'a9' }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(2000)
  await clock.advance(2000)

  expect(started).toEqual(['upwork'])
  expect(sent[1]).toEqual([{ mission: 'm1', agentId: '' }])
})

test("a flow step starts with its full brief, and the app lists it by the step's short title", async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }))
  const brief = `Test the change.\n\n---\nYou are step 3 of 3 in the flow "PM → Dev → QA".\n\nReport from dev (step 2):\n<<<\n${'x'.repeat(5000)}\n>>>`
  let calls = 0

  on('http.fetch', () => {
    calls += 1
    const missions = calls === 1 ? [{ id: 'm7', agent: 'senior-qa', text: brief, title: 'PM → Dev → QA · step 3: Test the change.' }] : []

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ missions }) } }
  })
  const started: { prompt?: string; description?: string }[] = []

  on('agent.spawn', (_, e) => {
    started.push(e as unknown as { prompt?: string; description?: string })

    return { model: 'test-model', agentId: 'a7' }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(2000)

  expect(started.length).toBe(1)
  expect(started[0]?.prompt).toBe(brief)
  expect(started[0]?.description).toBe('PM → Dev → QA · step 3: Test the change.')
})

test("a mission starts its agent on the model the deck names, and an unknown name is not passed on", async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }))
  let calls = 0

  on('http.fetch', () => {
    calls += 1
    const missions =
      calls === 1
        ? [
            { id: 'm1', agent: 'senior-qa', text: 'Cheap one', model: 'haiku' },
            { id: 'm2', agent: 'senior-qa', text: 'Odd one', model: 'gpt-4' },
            { id: 'm3', agent: 'senior-qa', text: 'Default one' },
          ]
        : []

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ missions }) } }
  })
  const started: { prompt?: string; model?: string }[] = []

  on('agent.spawn', (_, e) => {
    started.push(e as unknown as { prompt?: string; model?: string })

    return { model: 'test-model', agentId: `a${started.length}` }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(2000)

  expect(started.map(one => [one.prompt, one.model])).toEqual([
    ['Cheap one', 'haiku'],
    ['Odd one', undefined],
    ['Default one', undefined],
  ])
})

test('the link ignores a server file that points off this machine', async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://example.com:7331', token: 'a'.repeat(64) }))
  let calls = 0

  on('http.fetch', () => {
    calls += 1

    return { value: { status: 200, ok: true, headers: {}, text: '{}' } }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(12000)
  expect(calls).toBe(0)
})

test("a stop from the browser deck stops this session's running agent, and nothing else", async ($, on) => {
  const clock = world(on, JSON.stringify({ url: 'http://127.0.0.1:7331', token: 'a'.repeat(64) }))
  const sent: { stopped: unknown[] }[] = []

  on('http.fetch', (_, e) => {
    const call = e as unknown as { init?: { body?: string } }
    const body = JSON.parse(call.init?.body ?? '{}') as { stopped: unknown[] }

    sent.push({ stopped: body.stopped })
    // The first answer asks to stop the running agent and one that is not this session's.
    const stops = sent.length === 1 ? ['a1', 'not-ours'] : []

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ missions: [], stops }) } }
  })
  const calls: [string, string | undefined][] = []

  on('tool.call', (_, e) => {
    const call = e as unknown as { tool: string; task_id?: string }

    calls.push([call.tool, call.task_id])

    return { result: { message: 'stopped', task_id: call.task_id ?? '', task_type: 'local_agent' } }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await clock.advance(2000)
  await clock.advance(2000)

  expect(calls).toEqual([['TaskStop', 'a1']])
  expect(sent[1]?.stopped).toEqual([
    { agentId: 'a1', ok: true, note: '' },
    { agentId: 'not-ours', ok: false, note: 'It is not running in this session.' },
  ])
})
