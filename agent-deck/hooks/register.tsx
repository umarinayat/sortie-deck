// The Sortie panel in the Claude app: the roster with its filter, the mission box, the missions,
// and the link that carries missions queued in the browser deck (server/server.js) to this session.
// It draws with the app's own colors, so it sits right in a light app and in a dark one.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { DeckAgent, DeckOp, DeckView } from '../types'

import { face, tint } from './art.js'
import type { Mood } from './art.js'
import { BUILT_INS, MISSIONS, modelOf, parseAgent } from './roster.js'

const PANE = 'agent-deck'
const TITLE = 'Sortie'
// Mid-tones that read on a light app and on a dark one.
const GOOD = '#2f9e44'
const WARN = '#e8590c'
const BAD = '#e03131'
// How many agents the roster shows before "Show all".
const SHOWN = 8

const STATUS: Record<string, string> = { pending: WARN, running: GOOD, waiting: WARN, failed: BAD, killed: BAD }
const WORDS: Record<string, string> = {
  pending: 'Starting',
  running: 'Working',
  waiting: 'Waiting',
  idle: 'Resting',
  completed: 'Done',
  failed: 'Failed',
  killed: 'Stopped',
}
const ACTIVE = new Set(['pending', 'running', 'waiting'])
const TAG: Record<DeckAgent['source'], string> = { user: 'Yours', project: 'Project', 'built-in': 'Built in' }

const agents = atom({ plugin: 'agent-deck', key: 'agents' } as const, [], { shape: 'agents-1' })
const ops = atom({ plugin: 'agent-deck', key: 'ops' } as const, [], { shape: 'ops-1' })
const view = atom(
  { plugin: 'agent-deck', key: 'view' } as const,
  { selected: '', draft: '', isLinked: false, filter: '', isExpanded: false },
  { shape: 'view-3' },
)

// What the person has typed for each agent since the last draw. Lost at a reload, as a draft may be.
const typed = new Map<string, string>()
let seenOps = ''

// The browser deck's local server, when it runs: where it listens and the token it asks for.
type Bridge = { url: string; token: string }
// A mission the browser queued, handed over by the server.
// `title` comes with a step of a flow, whose brief starts with earlier reports' worth of text.
// `model` is the Claude model the agent's file names (an alias or a full id); none: its own default.
type Order = { id: string; agent: string; text: string; title?: string; model?: string }
// What became of an order: the agent it started, or why none did.
type Ack = { mission: string; agentId?: string; deny?: string }
type Report = { agentId: string; text: string }
// What became of a stop the browser deck asked for.
type Stopped = { agentId: string; ok: boolean; note: string }

// The link speaks to this machine only, whatever the file says.
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/
const BRIDGE_FILE = '.claude/agent-deck/bridge.json'

// The roster and missions as last read, for the link's timer, which draws nothing.
let roster: DeckAgent[] = []
let rows: DeckOp[] = []
let sessionId = ''
let sessionCwd = ''
let bridge: Bridge | undefined
// Agents that run in another agent app (the Codex CLI), as the server last said: agent -> app name.
// Their missions go to the server, which runs them; this panel never starts them on Claude.
let elsewhere: Record<string, string> = {}
let isLinked: boolean | undefined
let quietTicks = 0
let isTicking = false
const acks: Ack[] = []
const reports: Report[] = []
const stopped: Stopped[] = []
// Agents this panel has already tried to stop, so a repeated ask runs the stop once.
const stopTried = new Set<string>()

// The roster: the project's agent files, then the person's own, then the built-in types.
const scan = async ($: EngineInterface): Promise<DeckAgent[]> => {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? ''
  const cwd = await $.session.cwd()
  const places: [string, DeckAgent['source']][] = [[`${cwd}/.claude/agents`, 'project']]

  if (home !== '') {
    places.push([`${home}/.claude/agents`, 'user'])
  }
  const found: DeckAgent[] = []

  for (const [folder, source] of places) {
    const entries = await $.fs.list(folder).catch(() => [])

    for (const entry of entries) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.md')) {
        continue
      }
      const text = await $.fs.read(`${folder}/${entry.name}`).catch(() => '')
      const agent = parseAgent(text, source)

      if (agent !== undefined && !found.some(one => one.name === agent.name)) {
        // Every agent leaves here with a body color, its own or one picked by its name.
        found.push({ ...agent, color: tint(agent.name, agent.color) })
      }
    }
  }

  return [...found, ...BUILT_INS.filter(shipped => !found.some(one => one.name === shipped.name))]
}

const rescan = async ($: EngineInterface): Promise<void> => {
  const found = await scan($)

  roster = found
  await update($, agents, () => found)
}

// The session's agents as they stand now. Written only when something changed, so a quiet deck does not redraw.
// The browser deck keeps chat history, so it gets the last 30; the panel shows the last 8.
const sync = async ($: EngineInterface): Promise<void> => {
  const list = await $.agent.list().catch(() => [])
  const all: DeckOp[] = list.slice(-30).map(one => ({
    id: one.id,
    type: one.type,
    description: one.description,
    status: one.status,
    label: one.label,
    startTime: one.startTime,
    // What it has used, as /cost counts it: every token it sent and got, and the estimated dollars.
    tokens: (one.usage ?? []).reduce(
      (sum, use) => sum + use.input_tokens + use.output_tokens + (use.cache_read_input_tokens ?? 0) + (use.cache_creation_input_tokens ?? 0),
      0,
    ),
    cost: one.cost?.usd ?? 0,
    model: one.model ?? '',
    effort: one.effort === undefined ? '' : String(one.effort),
  }))
  const text = JSON.stringify(all)

  if (text === seenOps) {
    return
  }
  seenOps = text
  rows = all
  await update($, ops, () => all.slice(-8))
}

const brief = (mission: string): string => {
  const words = mission.split(/\s+/).slice(0, 6).join(' ')

  return words.length > 48 ? `${words.slice(0, 47)}...` : words
}

const readBridge = async ($: EngineInterface): Promise<Bridge | undefined> => {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? ''

  if (home === '') {
    return undefined
  }
  const text = await $.fs.read(`${home}/${BRIDGE_FILE}`).catch(() => '')

  try {
    const saved: unknown = JSON.parse(text)

    if (typeof saved === 'object' && saved !== null) {
      const { url, token } = saved as { url?: unknown; token?: unknown }

      if (typeof url === 'string' && LOOPBACK.test(url) && typeof token === 'string' && token.length >= 32) {
        return { url, token }
      }
    }
  } catch {
    // no server has run yet, or the file is not the server's
  }

  return undefined
}

// The missions in the server's answer, each checked before anything is started from it.
const ordersIn = (text: string): Order[] => {
  try {
    const answer: unknown = JSON.parse(text)
    const list = typeof answer === 'object' && answer !== null ? (answer as { missions?: unknown }).missions : undefined

    if (!Array.isArray(list)) {
      return []
    }

    return list
      .flatMap((one: unknown): Order[] => {
        const { id, agent, text: mission, title, model } = (typeof one === 'object' && one !== null ? one : {}) as Record<
          string,
          unknown
        >
        const isWhole = typeof id === 'string' && typeof agent === 'string' && typeof mission === 'string'
        const name = typeof title === 'string' && title.trim() !== '' ? { title: title.trim().slice(0, 200) } : {}
        // Only a model name the deck knows is passed on; anything else leaves the agent's own default.
        const chosen = modelOf(model)
        const runsOn = chosen === '' ? {} : { model: chosen }

        return isWhole && mission.trim() !== '' ? [{ id, agent, text: mission, ...name, ...runsOn }] : []
      })
      .slice(0, 5)
  } catch {
    return []
  }
}

// The agents the server runs in another agent app: plain names and app names only.
const elsewhereIn = (text: string): Record<string, string> => {
  try {
    const answer: unknown = JSON.parse(text)
    const map = typeof answer === 'object' && answer !== null ? (answer as { elsewhere?: unknown }).elsewhere : undefined

    if (typeof map !== 'object' || map === null) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(map as Record<string, unknown>)
        .filter((pair): pair is [string, string] => /^[\w:.-]{1,80}$/.test(pair[0]) && typeof pair[1] === 'string')
        .map(([name, app]) => [name, app.slice(0, 40)]),
    )
  } catch {
    return {}
  }
}

// The agents the server asks this session to stop: plain ids only.
const stopsIn = (text: string): string[] => {
  try {
    const answer: unknown = JSON.parse(text)
    const list = typeof answer === 'object' && answer !== null ? (answer as { stops?: unknown }).stops : undefined

    return Array.isArray(list) ? list.filter((one): one is string => typeof one === 'string' && /^[\w-]{1,120}$/.test(one)).slice(0, 10) : []
  } catch {
    return []
  }
}

// Stops one of this session's background agents, the way Claude's own TaskStop tool does.
// Only an agent this session is running: never another task, whatever id is asked for.
const stopAgent = async ($: EngineInterface, agentId: string): Promise<Stopped> => {
  const isOurs = rows.some(row => row.id === agentId && ACTIVE.has(row.status))

  if (!isOurs) {
    return { agentId, ok: false, note: 'It is not running in this session.' }
  }
  const answer = await $.tool
    .call({ tool: 'TaskStop', task_id: agentId })
    .catch((error: unknown) => ({ deny: String(error).slice(0, 200) }))

  if (answer.deny !== undefined) {
    return { agentId, ok: false, note: answer.deny.slice(0, 200) }
  }

  if (answer.isError === true) {
    return { agentId, ok: false, note: String(answer.text ?? 'TaskStop refused.').slice(0, 200) }
  }

  return { agentId, ok: true, note: '' }
}

const stopFromPanel = async ($: EngineInterface, agentId: string): Promise<void> => {
  const result = await stopAgent($, agentId)

  $.ui.toast(result.ok ? 'Agent stopped.' : `Could not stop it: ${result.note}`)
  await sync($)
}

const setLinked = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  if (isLinked === isOn) {
    return
  }
  isLinked = isOn
  await update($, view, now => ({ ...now, isLinked: isOn }))
}

// One exchange with the browser deck's server: this session's state out, queued missions in.
// With no server running it asks again only every ten seconds.
const link = async ($: EngineInterface): Promise<void> => {
  if (quietTicks > 0) {
    quietTicks -= 1

    return
  }
  bridge ??= await readBridge($)

  if (bridge === undefined) {
    quietTicks = 4
    await setLinked($, false)

    return
  }
  const sentAcks = acks.length
  const sentReports = reports.length
  const sentStopped = stopped.length
  const answer = await $.http
    .fetch(`${bridge.url}/bridge/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-deck-token': bridge.token },
      body: JSON.stringify({ session: sessionId, cwd: sessionCwd, agents: roster, ops: rows, launched: acks, reports, stopped }),
    })
    .catch(() => undefined)

  if (answer === undefined || !answer.ok) {
    bridge = undefined
    quietTicks = 4
    await setLinked($, false)

    return
  }
  acks.splice(0, sentAcks)
  reports.splice(0, sentReports)
  stopped.splice(0, sentStopped)
  await setLinked($, true)
  elsewhere = elsewhereIn(answer.text)
  const stops = stopsIn(answer.text).filter(id => !stopTried.has(id))

  for (const agentId of stops) {
    stopTried.add(agentId)
    stopped.push(await stopAgent($, agentId))
  }
  const orders = ordersIn(answer.text)

  for (const order of orders) {
    let agent = roster.find(one => one.name === order.agent)

    // An agent file added after this session started: read the folders again before refusing.
    if (agent === undefined) {
      await rescan($).catch(() => undefined)
      agent = roster.find(one => one.name === order.agent)
    }

    if (agent === undefined) {
      acks.push({ mission: order.id, deny: 'This session has no agent of that name.' })

      continue
    }
    const started = await $.agent
      .spawn({
        subagentType: agent.name,
        prompt: order.text,
        description: order.title === undefined ? brief(order.text) : order.title.slice(0, 60),
        ...(order.model === undefined ? {} : { model: order.model }),
      })
      .catch((error: unknown) => ({ deny: String(error).slice(0, 200) }))

    if (started.deny !== undefined) {
      acks.push({ mission: order.id, deny: started.deny })
    } else {
      acks.push({ mission: order.id, agentId: started.agentId ?? '' })
      $.ui.toast(`Browser deck: ${agent.name} deployed.`)
    }
  }

  if (orders.length > 0 || stops.length > 0) {
    await sync($)
  }
}

// Every two seconds: read the missions, then talk to the browser deck. One at a time.
const tick = async ($: EngineInterface): Promise<void> => {
  if (isTicking) {
    return
  }
  isTicking = true

  try {
    await sync($)
    await link($)
  } catch {
    // the next tick tries again
  } finally {
    isTicking = false
  }
}

// Starts the agent in the background with the mission as its prompt. Its report comes back to the chat.
const deploy = async ($: EngineInterface, agent: DeckAgent, mission: string): Promise<void> => {
  const text = mission.trim()

  if (text === '') {
    $.ui.toast('Type a mission first, or pick a quick mission.')

    return
  }
  const app = elsewhere[agent.name]

  // An agent that runs in another agent app: the server runs its mission, never Claude.
  if (app !== undefined) {
    const sent =
      bridge === undefined
        ? undefined
        : await $.http
            .fetch(`${bridge.url}/api/missions`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-deck-token': bridge.token },
              body: JSON.stringify({ agent: agent.name, text }),
            })
            .catch(() => undefined)

    if (sent === undefined || !sent.ok) {
      $.ui.toast(`${agent.name} runs on the ${app}, and Sortie's server didn't take the mission. Is the server running?`)

      return
    }
    $.ui.toast(`${agent.name} runs on the ${app}: Sortie started it. Follow it in the browser deck.`)
    typed.delete(agent.name)
    await update($, view, now => ({ ...now, selected: agent.name, draft: '' }))

    return
  }
  const started = await $.agent.spawn({ subagentType: agent.name, prompt: text, description: brief(text) })

  if (started.deny !== undefined) {
    // The direct start was refused: hand the same mission to the chat, where Claude starts the agent.
    $.ui.toast(`Direct launch refused. Sent ${agent.name}'s mission through the chat instead.`)
    void $.prompt.submit({ text: `Use the ${agent.name} agent for this: ${text}`, asUser: true })

    return
  }
  $.ui.toast(`${agent.name} deployed.`)
  typed.delete(agent.name)
  await update($, view, now => ({ ...now, selected: agent.name, draft: '' }))
  await sync($)
}

const showAgent = async ($: EngineInterface, agentId: string): Promise<void> => {
  const answer = await $.ui.view({ agentId })

  if (answer.deny !== undefined) {
    $.ui.toast(`Can't open that agent: ${answer.deny}`)
  }
}

const openDeck = ($: EngineInterface) => $.ui.open({ id: PANE, title: TITLE, columns: 58 })

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'deck', description: 'Open Sortie: pick an agent, brief it, send it off' })
    await rescan($).catch(() => undefined)
    await sync($).catch(() => undefined)
    sessionId = await $.session.id().catch(() => '')
    sessionCwd = await $.session.cwd().catch(() => '')
    // Missions change while nobody presses anything, and the browser deck may queue one.
    $.clock.every(2000, () => {
      void tick($)
    })

    // The panel loads in every session; its pane opens only when you type /deck.
    return next(e)
  })

  // An agent's answer, kept for the browser deck: the hook changes nothing and passes the turn on.
  on('turn.complete', ($, e, next) => {
    if (e.agentId !== undefined && e.answer !== '') {
      reports.push({ agentId: e.agentId, text: e.answer.slice(0, 20000) })

      if (reports.length > 20) {
        reports.shift()
      }
    }

    return next(e)
  })

  on('command.run', { command: 'deck' }, async $ => {
    await rescan($).catch(() => undefined)
    await openDeck($)

    return { text: 'Sortie opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const all = await read($, agents)
    const missions = await read($, ops)
    const state = await read($, view)
    const live = missions.filter(one => ACTIVE.has(one.status))
    const busy = new Set(live.map(one => one.type))
    const words = state.filter
      .toLowerCase()
      .split(/\s+/)
      .filter(word => word !== '')
    // A roster grows: the filter narrows it, and only the first few show until asked for all.
    const matching = all.filter(agent => {
      const hay = `${agent.name} ${agent.description}`.toLowerCase()

      return words.every(word => hay.includes(word))
    })
    const visible = state.isExpanded ? matching : matching.slice(0, SHOWN)
    const chosen = all.find(one => one.name === state.selected) ?? matching[0] ?? all[0]

    // The agent's face where the surface draws pictures; nothing where it does not.
    const picture = (agent: { name: string; color?: string }, mood: Mood, size: number) => {
      if (e.surface === 'terminal') {
        return false
      }
      const { Svg } = $.ui.resolve(e)

      return <Svg source={face(agent, mood)} alt={`The face of ${agent.name}`} width={size} height={size} />
    }

    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" paddingX="sm">
          <Text weight="bold">Sortie</Text>
          <Text size="caption" dimColor>
            {all.length} agents, {live.length} working
          </Text>
        </Box>
      )
    }
    const quick = chosen === undefined ? [] : (MISSIONS[chosen.name] ?? [])
    const draft = chosen === undefined ? '' : (typed.get(chosen.name) ?? state.draft)

    return (
      <Box flexDirection="column" gap="md" paddingBottom="md">
        <Box flexDirection="row" alignItems="center" gap="sm" paddingX="md">
          {picture({ name: 'agent-deck', color: '#ff6b6b' }, live.length > 0 ? 'busy' : 'idle', 40)}
          <Box flexDirection="column">
            <Text size="heading" weight="bold">
              Sortie
            </Text>
            <Text size="caption" dimColor>
              {all.length} agents, {live.length} working
            </Text>
          </Box>
        </Box>

        <Box flexDirection="column" paddingX="md" gap="xs">
          <Input
            key="filter"
            placeholder="Filter agents, then press Enter"
            value={state.filter}
            submitLabel="filter"
            onSubmit={value => {
              void update($, view, now => ({ ...now, filter: value.trim(), isExpanded: false }))
            }}
          />
          {matching.length === 0 && (
            <Text size="caption" dimColor>
              No agent matches. Clear the filter to see them all.
            </Text>
          )}
          {visible.map((agent, index) => {
            const isChosen = agent.name === chosen?.name
            const color = tint(agent.name, agent.color)
            const keys = index < 9 ? { hotkey: String(index + 1) } : {}
            const edge = isChosen ? { borderColor: color } : { borderDimColor: true }

            return (
              <Box
                key={`row-${agent.name}`}
                flexDirection="row"
                alignItems="center"
                gap="sm"
                paddingX="sm"
                borderStyle="round"
                {...edge}
                hover={{ borderColor: color }}
              >
                <Text color={color}>{isChosen ? '●' : '○'}</Text>
                <Box flexGrow={1}>
                  <Button
                    key={`pick-${agent.name}`}
                    plain
                    {...keys}
                    onPress={() =>
                      update($, view, now => ({ ...now, selected: agent.name, draft: typed.get(agent.name) ?? '' }))
                    }
                  >
                    <Text weight={isChosen ? 'bold' : 'medium'}>{agent.name}</Text>
                  </Button>
                </Box>
                {busy.has(agent.name) ? (
                  <Text size="caption" color={GOOD}>
                    Working
                  </Text>
                ) : (
                  <Text size="caption" dimColor>
                    {TAG[agent.source]}
                  </Text>
                )}
              </Box>
            )
          })}
          {matching.length > SHOWN && (
            <Button key="more" plain onPress={() => update($, view, now => ({ ...now, isExpanded: !now.isExpanded }))}>
              {state.isExpanded ? 'Show fewer' : `Show all ${matching.length}`}
            </Button>
          )}
        </Box>

        {chosen !== undefined && (
          <Box flexDirection="column" paddingX="md" gap="xs">
            <Box flexDirection="row" alignItems="center" gap="md">
              {picture(chosen, busy.has(chosen.name) ? 'busy' : 'idle', 64)}
              <Box flexDirection="column" flexGrow={1}>
                <Text size="heading" weight="bold">
                  {chosen.name}
                </Text>
                <Text size="caption" dimColor>
                  {TAG[chosen.source]}
                </Text>
              </Box>
            </Box>
            <Text size="footnote" dimColor>
              {chosen.description === '' ? 'No description in its file yet.' : chosen.description}
            </Text>
            {quick.length > 0 && (
              <Box flexDirection="row" flexWrap="wrap" gap="xs">
                {quick.map(mission => (
                  <Button
                    key={`quick-${chosen.name}-${mission.label}`}
                    onPress={() => {
                      typed.set(chosen.name, mission.text)

                      return update($, view, now => ({ ...now, selected: chosen.name, draft: mission.text }))
                    }}
                  >
                    {mission.label}
                  </Button>
                ))}
              </Box>
            )}
            <Input
              key={`mission-${chosen.name}`}
              placeholder={`What should ${chosen.name} do?`}
              value={draft}
              rows={3}
              submitLabel="send"
              onInput={value => {
                typed.set(chosen.name, value)
              }}
              onSubmit={value => {
                void deploy($, chosen, value)
              }}
            />
            <Box flexDirection="row" gap="sm">
              <Button
                key="deploy"
                variant="primary"
                onPress={() => deploy($, chosen, typed.get(chosen.name) ?? state.draft)}
              >
                Send on mission
              </Button>
              <Button key="to-chat" onPress={() => $.prompt.fill({ text: `Use the ${chosen.name} agent to ` })}>
                Brief in chat
              </Button>
            </Box>
          </Box>
        )}

        <Box flexDirection="column" paddingX="md" gap="xs">
          <Text weight="bold">Missions</Text>
          {missions.length === 0 && (
            <Text size="caption" dimColor>
              Nothing running. Pick an agent and send it off.
            </Text>
          )}
          {[...missions].reverse().map(op => {
            const tone = STATUS[op.status]
            const shade = tone === undefined ? { dimColor: true } : { color: tone }
            const edge = ACTIVE.has(op.status) ? { borderColor: GOOD } : { borderDimColor: true }

            return (
              <Box key={`op-${op.id}`} flexDirection="column" paddingX="sm" borderStyle="round" {...edge}>
                <Box flexDirection="row" alignItems="center" gap="sm">
                  <Text size="caption" weight="bold" {...shade}>
                    {WORDS[op.status] ?? op.status}
                  </Text>
                  <Box flexGrow={1}>
                    <Text weight="semibold" wrap="truncate-end">
                      {op.type}
                    </Text>
                  </Box>
                  <Button key={`view-${op.id}`} plain onPress={() => showAgent($, op.id)}>
                    View
                  </Button>
                  {ACTIVE.has(op.status) && (
                    <Button key={`stop-${op.id}`} plain onPress={() => stopFromPanel($, op.id)}>
                      <Text color={BAD}>Stop</Text>
                    </Button>
                  )}
                </Box>
                <Text size="caption" dimColor wrap="truncate-end">
                  {op.label === '' ? op.description : op.label}
                </Text>
              </Box>
            )
          })}
        </Box>

        <Box flexDirection="row" flexWrap="wrap" paddingX="md" gap="xs">
          <Button key="main-view" onPress={() => $.ui.view({})}>
            Main view
          </Button>
          <Button key="rescan" onPress={() => rescan($)}>
            Rescan agents
          </Button>
        </Box>

        <Box paddingX="md">
          {state.isLinked ? (
            <Text size="caption" color={GOOD}>
              Browser deck linked: http://localhost:7331
            </Text>
          ) : (
            <Text size="caption" dimColor>
              Browser deck off. Run npm start in the agent-deck folder.
            </Text>
          )}
        </Box>
      </Box>
    )
  })
}
